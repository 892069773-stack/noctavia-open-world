// ===== MODULE: interiors.js =====
// ============================================================================
// 《十一月的萧邦 · 夜曲》 — INTERIOR ARCHITECTURE & DOORS  (src/interiors.js)
// Owner: interiors-arch.  Pure JS, no libraries.  Contract: board post #32 / #37.
//
//   NOCTURNE.buildInteriors(staticWorld) -> { interiorVerts, interiorChunks, wallColliders,
//        obbColliders, doors, lights, spots, stats }
//   NOCTURNE.writeDoorVerts(doorStates, outF32, offsetFloats) -> floatsWritten
//   NOCTURNE.doorVertFloatsMax  (floats needed for all door leaves, valid after buildInteriors)
//
// Vertex format: 18 floats  [pos3, normal3, tangent4, uv2, texLayerId, ao, rgb3, emissive]
// Every interior surface uses texLayerId = layer + 32 (interior flag).
// OBB collider convention: hx is measured along right(yaw) = (cos yaw, 0, sin yaw),
//                          hz along forward(yaw) = (sin yaw, 0, -cos yaw).
// Door convention: leaf direction (hinge -> free edge) = right(leafYaw),
//                  leafYaw = closedYaw + swing * open0to1 * 100deg (always opens INTO the room).
// ============================================================================
(function (root) {
  'use strict';

  const NS = (root.NOCTURNE = root.NOCTURNE || {});
  const INTERIOR_LAYER_FLAG = NS.INTERIOR_LAYER_FLAG || 32;
  if (NS.INTERIOR_LAYER_FLAG === undefined) NS.INTERIOR_LAYER_FLAG = INTERIOR_LAYER_FLAG;
  const STRIDE = 18;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;
  const DOOR_OPEN_MAX = 100 * DEG;

  // --------------------------------------------------------------------------
  // 0. small utils
  // --------------------------------------------------------------------------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function smooth(e0, e1, x) { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); }
  function pick(rnd, arr) { return arr[Math.min(arr.length - 1, (rnd() * arr.length) | 0)]; }
  function jit(rnd, c, a) { return [clamp(c[0] * (1 + (rnd() - 0.5) * a), 0, 1.4), clamp(c[1] * (1 + (rnd() - 0.5) * a), 0, 1.4), clamp(c[2] * (1 + (rnd() - 0.5) * a), 0, 1.4)]; }
  function bez2(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]];
  }

  // Palette (Round 10 photoreal: desaturated historic Venetian linear-albedo tints multiplied with PBR maps)
  const C = {
    oak: [0.54, 0.38, 0.24], darkOak: [0.33, 0.21, 0.13], walnut: [0.38, 0.24, 0.15], mahogany: [0.36, 0.19, 0.13],
    ebony: [0.035, 0.033, 0.036], iron: [0.10, 0.10, 0.11], brass: [0.84, 0.67, 0.38], gold: [0.88, 0.71, 0.38],
    linen: [0.84, 0.80, 0.73], wax: [0.92, 0.87, 0.76], porcelain: [0.88, 0.86, 0.82], marble: [0.84, 0.83, 0.80],
    crimson: [0.32, 0.095, 0.10], velvetGreen: [0.11, 0.21, 0.15], navy: [0.10, 0.13, 0.23], plaster: [0.78, 0.74, 0.66],
    stone: [0.74, 0.73, 0.75], zinc: [0.56, 0.59, 0.62], rose: [0.93, 0.91, 0.86], leaf: [0.14, 0.24, 0.12],
    stem: [0.15, 0.26, 0.13], flame: [1.0, 0.68, 0.26], ember: [1.0, 0.34, 0.07], paper: [0.82, 0.77, 0.66],
    leather: [0.30, 0.16, 0.095], green: [0.10, 0.26, 0.16],
    taupe: [0.34, 0.29, 0.24], olive: [0.22, 0.25, 0.17], slate: [0.16, 0.19, 0.24], ochre: [0.42, 0.31, 0.17], umber: [0.24, 0.17, 0.13]
  };

  // --------------------------------------------------------------------------
  // 1. Growable 18-float vertex buffer
  // --------------------------------------------------------------------------
  class VBuf {
    constructor(capVerts) { this.f = new Float32Array(Math.max(1024, capVerts) * STRIDE); this.n = 0; }
    ensure(k) {
      if (this.n + k <= this.f.length) return;
      let c = this.f.length * 2;
      while (c < this.n + k) c *= 2;
      const nf = new Float32Array(c);
      nf.set(this.f.subarray(0, this.n));
      this.f = nf;
    }
    get verts() { return (this.n / STRIDE) | 0; }
  }

  // --------------------------------------------------------------------------
  // 2. Geometry builder with an orthonormal transform stack.
  //    Object convention: local +z = object front.  ry(a): front faces (sin a, cos a).
  //    Normals are always supplied/derived in local space and transformed; output
  //    triangles are re-ordered so winding is CCW w.r.t. their normal in world space
  //    (the building frame of #32 is mirrored, det = -1, this is handled here).
  // --------------------------------------------------------------------------
  class Geo {
    constructor(vb) {
      this.vb = vb;
      this.m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
      this.stack = [];
      this.flip = false;
      this.layerOffset = INTERIOR_LAYER_FLAG;
      this.L = INTERIOR_LAYER_FLAG; this.cr = 1; this.cg = 1; this.cb = 1; this.em = 0; this.uvs = 0.5; this.ao = 1;
      this.floorY = 0; this.aoFloor = true; this.roomAO = null;
    }
    setRoomAO(O, ex, ez, W, D, H, noCeilAO) {
      this.roomAO = O ? { ox: O[0], oy: O[1], oz: O[2], ex0: ex[0], ex1: ex[1], ez0: ez[0], ez1: ez[1], W, D, H, noCeilAO: !!noCeilAO } : null;
    }
    mat(layer, c, em, uvs) {
      this.L = layer + this.layerOffset; this.cr = c[0]; this.cg = c[1]; this.cb = c[2];
      this.em = em || 0; if (uvs !== undefined) this.uvs = uvs;
      return this;
    }
    push() { this.stack.push(this.m.slice()); }
    pop() { this.m = this.stack.pop(); this._upd(); }
    setFrame(O, ex, ez) {
      this.m = [ex[0], 0, ez[0], 0, 1, 0, ex[1], 0, ez[1], O[0], O[1], O[2]];
      this.stack.length = 0; this._upd();
    }
    _upd() {
      const m = this.m;
      const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
      this.flip = det < 0;
    }
    _mul(t) {
      const m = this.m, r = new Array(12);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) r[i * 3 + j] = m[i * 3] * t[j] + m[i * 3 + 1] * t[3 + j] + m[i * 3 + 2] * t[6 + j];
        r[9 + i] = m[i * 3] * t[9] + m[i * 3 + 1] * t[10] + m[i * 3 + 2] * t[11] + m[9 + i];
      }
      this.m = r; this._upd();
    }
    tr(x, y, z) { this._mul([1, 0, 0, 0, 1, 0, 0, 0, 1, x, y, z]); return this; }
    ry(a) { const c = Math.cos(a), s = Math.sin(a); this._mul([c, 0, s, 0, 1, 0, -s, 0, c, 0, 0, 0]); return this; }
    rx(a) { const c = Math.cos(a), s = Math.sin(a); this._mul([1, 0, 0, 0, c, -s, 0, s, c, 0, 0, 0]); return this; }
    rz(a) { const c = Math.cos(a), s = Math.sin(a); this._mul([c, -s, 0, s, c, 0, 0, 0, 1, 0, 0, 0]); return this; }
    sc(sx, sy, sz) {
      const ax = sx === undefined ? 1 : sx, ay = sy === undefined ? ax : sy, az = sz === undefined ? ax : sz;
      this._mul([ax, 0, 0, 0, ay, 0, 0, 0, az, 0, 0, 0]);
      return this;
    }
    // world position of a local point (for lights / colliders)
    wpos(x, y, z) {
      const m = this.m;
      return [m[0] * x + m[1] * y + m[2] * z + m[9], m[3] * x + m[4] * y + m[5] * z + m[10], m[6] * x + m[7] * y + m[8] * z + m[11]];
    }
    wdir(x, y, z) { const m = this.m; return [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z]; }

    emit(x, y, z, nx, ny, nz, tx, ty, tz, u, v) {
      const m = this.m, vb = this.vb, f = vb.f, i = vb.n;
      const wx = m[0] * x + m[1] * y + m[2] * z + m[9];
      const wy = m[3] * x + m[4] * y + m[5] * z + m[10];
      const wz = m[6] * x + m[7] * y + m[8] * z + m[11];
      let Nx = m[0] * nx + m[1] * ny + m[2] * nz, Ny = m[3] * nx + m[4] * ny + m[5] * nz, Nz = m[6] * nx + m[7] * ny + m[8] * nz;
      let nl = Math.sqrt(Nx * Nx + Ny * Ny + Nz * Nz);
      if (!(nl > 1e-8)) { Nx = 0; Ny = 1; Nz = 0; nl = 1; }
      Nx /= nl; Ny /= nl; Nz /= nl;
      let Tx = m[0] * tx + m[1] * ty + m[2] * tz, Ty = m[3] * tx + m[4] * ty + m[5] * tz, Tz = m[6] * tx + m[7] * ty + m[8] * tz;
      let d = Tx * Nx + Ty * Ny + Tz * Nz;
      Tx -= Nx * d; Ty -= Ny * d; Tz -= Nz * d;
      let tl = Math.sqrt(Tx * Tx + Ty * Ty + Tz * Tz);
      if (!(tl > 1e-6)) {
        if (Math.abs(Ny) < 0.9) { Tx = Nz; Ty = 0; Tz = -Nx; } else { Tx = 1; Ty = 0; Tz = 0; }
        d = Tx * Nx + Ty * Ny + Tz * Nz; Tx -= Nx * d; Ty -= Ny * d; Tz -= Nz * d;
        tl = Math.sqrt(Tx * Tx + Ty * Ty + Tz * Tz) || 1;
      }
      let ao = this.ao;
      if (this.aoFloor && this.em < 0.20) {
        const r = this.roomAO;
        if (r && this.layerOffset !== 0) {
          const dx = wx - r.ox, dz = wz - r.oz;
          const lx = dx * r.ex0 + dz * r.ex1;
          const lz = dx * r.ez0 + dz * r.ez1;
          const ly = wy - r.oy;
          if (Math.abs(lx) <= r.W + 0.35 && Math.abs(lz) <= r.D + 0.35 && ly >= -0.15 && ly <= r.H + 0.25) {
            const dFloor = Math.max(0, ly - 0.02);
            const fAo = dFloor < 0.78 ? (0.56 + 0.44 * smooth(0.0, 0.78, dFloor)) : 1.0;
            const cSpan = Math.min(0.85, r.H * 0.22);
            const dCeil = Math.max(0, r.H - ly);
            const cAo = (!r.noCeilAO && dCeil < cSpan) ? (0.62 + 0.38 * smooth(0.0, cSpan, dCeil)) : 1.0;
            const dxW = Math.max(0, r.W - Math.abs(lx));
            const dzW = Math.max(0, r.D - Math.abs(lz));
            const dCor = Math.hypot(dxW, dzW);
            const corR = Math.min(2.15, Math.min(r.W, r.D) * 0.52);
            const corAo = dCor < corR ? (0.42 + 0.58 * smooth(0.0, corR, dCor)) : 1.0;
            const dWall = dxW < dzW ? dxW : dzW;
            const wAo = dWall < 0.48 ? (0.86 + 0.14 * smooth(0.0, 0.48, dWall)) : 1.0;
            ao = clamp(ao * fAo * cAo * corAo * wAo, 0.28, 1.0);
          } else {
            const h = wy - this.floorY;
            if (h < 0.75) ao *= 0.6 + 0.4 * smooth(-0.02, 0.75, h);
          }
        } else {
          const h = wy - this.floorY;
          if (h < 0.75) ao *= 0.6 + 0.4 * smooth(-0.02, 0.75, h);
        }
      }
      f[i] = wx; f[i + 1] = wy; f[i + 2] = wz;
      f[i + 3] = Nx; f[i + 4] = Ny; f[i + 5] = Nz;
      f[i + 6] = Tx / tl; f[i + 7] = Ty / tl; f[i + 8] = Tz / tl; f[i + 9] = 1.0;
      f[i + 10] = u; f[i + 11] = v;
      f[i + 12] = this.L; f[i + 13] = ao;
      f[i + 14] = this.cr; f[i + 15] = this.cg; f[i + 16] = this.cb; f[i + 17] = this.em;
      vb.n = i + STRIDE;
    }

    // a,b,c = [x,y,z,nx,ny,nz,u,v]
    triV(a, b, c) {
      const e1x = b[0] - a[0], e1y = b[1] - a[1], e1z = b[2] - a[2];
      const e2x = c[0] - a[0], e2y = c[1] - a[1], e2z = c[2] - a[2];
      const cx = e1y * e2z - e1z * e2y, cy = e1z * e2x - e1x * e2z, cz = e1x * e2y - e1y * e2x;
      if (cx * cx + cy * cy + cz * cz < 1e-16) return;
      let swap = (cx * (a[3] + b[3] + c[3]) + cy * (a[4] + b[4] + c[4]) + cz * (a[5] + b[5] + c[5])) < 0;
      if (this.flip) swap = !swap;
      const du1 = b[6] - a[6], dv1 = b[7] - a[7], du2 = c[6] - a[6], dv2 = c[7] - a[7];
      const det = du1 * dv2 - du2 * dv1;
      let tx, ty, tz;
      if (Math.abs(det) > 1e-10) { const id = 1 / det; tx = (dv2 * e1x - dv1 * e2x) * id; ty = (dv2 * e1y - dv1 * e2y) * id; tz = (dv2 * e1z - dv1 * e2z) * id; }
      else { tx = e1x; ty = e1y; tz = e1z; }
      this.vb.ensure(STRIDE * 3);
      this.emit(a[0], a[1], a[2], a[3], a[4], a[5], tx, ty, tz, a[6], a[7]);
      if (swap) {
        this.emit(c[0], c[1], c[2], c[3], c[4], c[5], tx, ty, tz, c[6], c[7]);
        this.emit(b[0], b[1], b[2], b[3], b[4], b[5], tx, ty, tz, b[6], b[7]);
      } else {
        this.emit(b[0], b[1], b[2], b[3], b[4], b[5], tx, ty, tz, b[6], b[7]);
        this.emit(c[0], c[1], c[2], c[3], c[4], c[5], tx, ty, tz, c[6], c[7]);
      }
    }
    boxUV(p, n) {
      const s = this.uvs, ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
      if (ay > ax && ay > az) return [p[0] * s, (n[1] > 0 ? p[2] : -p[2]) * s];
      if (ax >= az) return [(n[0] > 0 ? -p[2] : p[2]) * s, -p[1] * s];
      return [(n[2] > 0 ? p[0] : -p[0]) * s, -p[1] * s];
    }
    V(p, n, uvN) { const uv = this.uvFn ? this.uvFn(p, uvN || n) : this.boxUV(p, uvN || n); return [p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1]]; }
    faceN(p0, p1, p2, p3) {
      let ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
      let bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-12 && p3) {
        ax = p2[0] - p0[0]; ay = p2[1] - p0[1]; az = p2[2] - p0[2];
        bx = p3[0] - p0[0]; by = p3[1] - p0[1]; bz = p3[2] - p0[2];
        nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx; l = Math.hypot(nx, ny, nz);
      }
      if (l < 1e-12) return [0, 1, 0];
      return [nx / l, ny / l, nz / l];
    }
    tri(p0, p1, p2, n) { n = n || this.faceN(p0, p1, p2); this.triV(this.V(p0, n), this.V(p1, n), this.V(p2, n)); }
    quad(p0, p1, p2, p3, n) {
      n = n || this.faceN(p0, p1, p2, p3);
      const A = this.V(p0, n), B = this.V(p1, n), Cc = this.V(p2, n), D = this.V(p3, n);
      this.triV(A, B, Cc); this.triV(A, Cc, D);
    }
    // smooth quad with per-corner normals, uv projected with face normal fn
    quadS(p0, p1, p2, p3, n0, n1, n2, n3, fn) {
      fn = fn || this.faceN(p0, p1, p2, p3);
      const A = this.V(p0, n0, fn), B = this.V(p1, n1, fn), Cc = this.V(p2, n2, fn), D = this.V(p3, n3, fn);
      this.triV(A, B, Cc); this.triV(A, Cc, D);
    }
    // double-sided thin sheet (curtains, paper, leaves)
    sheet(p0, p1, p2, p3) {
      const n = this.faceN(p0, p1, p2, p3);
      this.quad(p0, p1, p2, p3, n);
      this.quad(p0, p3, p2, p1, [-n[0], -n[1], -n[2]]);
    }

    // Axis-aligned (local) box from min/max with optional chamfer bevel.
    // skip bits: 1:-x 2:+x 4:-y 8:+y 16:-z 32:+z
    box(x0, y0, z0, x1, y1, z1, bev, skip) {
      bev = bev || 0; skip = skip || 0;
      if (x1 < x0) { const t = x0; x0 = x1; x1 = t; }
      if (y1 < y0) { const t = y0; y0 = y1; y1 = t; }
      if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
      const c = [(x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5];
      const h = [(x1 - x0) * 0.5, (y1 - y0) * 0.5, (z1 - z0) * 0.5];
      const mn = Math.min(h[0], h[1], h[2]);
      if (bev > mn * 0.45) bev = mn * 0.45;
      if (bev < 0.0025) bev = 0;
      const hi = [h[0] - bev, h[1] - bev, h[2] - bev];
      const P = (a) => [c[0] + a[0], c[1] + a[1], c[2] + a[2]];
      const sg = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (let ax = 0; ax < 3; ax++) {
        for (let si = 0; si < 2; si++) {
          const s = si ? 1 : -1;
          if (skip & (1 << (ax * 2 + si))) continue;
          const u = (ax + 1) % 3, v = (ax + 2) % 3;
          const pts = [];
          for (let k = 0; k < 4; k++) { const a = [0, 0, 0]; a[ax] = s * h[ax]; a[u] = sg[k][0] * hi[u]; a[v] = sg[k][1] * hi[v]; pts.push(P(a)); }
          const n = [0, 0, 0]; n[ax] = s;
          this.quad(pts[0], pts[1], pts[2], pts[3], n);
        }
      }
      if (bev <= 0) return;
      for (let ax = 0; ax < 3; ax++) {
        const bx = (ax + 1) % 3, cx3 = (ax + 2) % 3;
        for (let sa = -1; sa <= 1; sa += 2) {
          for (let sb = -1; sb <= 1; sb += 2) {
            const A0 = [0, 0, 0]; A0[ax] = sa * h[ax]; A0[bx] = sb * hi[bx]; A0[cx3] = -hi[cx3];
            const A1 = A0.slice(); A1[cx3] = hi[cx3];
            const B0 = [0, 0, 0]; B0[ax] = sa * hi[ax]; B0[bx] = sb * h[bx]; B0[cx3] = -hi[cx3];
            const B1 = B0.slice(); B1[cx3] = hi[cx3];
            const nA = [0, 0, 0]; nA[ax] = sa * 0.8944; nA[bx] = sb * 0.4472;
            const nB = [0, 0, 0]; nB[ax] = sa * 0.4472; nB[bx] = sb * 0.8944;
            const fn = [0, 0, 0]; fn[ax] = sa * 0.7071; fn[bx] = sb * 0.7071;
            this.quadS(P(A0), P(A1), P(B1), P(B0), nA, nA, nB, nB, fn);
          }
        }
      }
      const r3 = 0.57735;
      for (let sx = -1; sx <= 1; sx += 2) for (let sy = -1; sy <= 1; sy += 2) for (let sz = -1; sz <= 1; sz += 2) {
        this.tri(P([sx * h[0], sy * hi[1], sz * hi[2]]), P([sx * hi[0], sy * h[1], sz * hi[2]]), P([sx * hi[0], sy * hi[1], sz * h[2]]), [sx * r3, sy * r3, sz * r3]);
      }
    }
    // centred box helper: (cx, bottomY, cz) + size
    bx(cx, y0, cz, sx, sy, sz, bev, skip) { this.box(cx - sx * 0.5, y0, cz - sz * 0.5, cx + sx * 0.5, y0 + sy, cz + sz * 0.5, bev, skip); }

    // Surface of revolution about local Y. prof = [[r, y], ...] bottom -> top.
    lathe(prof, segs, o) {
      o = o || {};
      const a0 = o.a0 || 0, a1 = o.a1 === undefined ? TAU : o.a1;
      const crease = Math.cos((o.crease || 50) * DEG);
      const m = prof.length;
      if (m < 2) return;
      const snr = new Array(m - 1), sny = new Array(m - 1), ok = new Array(m - 1);
      for (let k = 0; k < m - 1; k++) {
        const dr = prof[k + 1][0] - prof[k][0], dy = prof[k + 1][1] - prof[k][1];
        const l = Math.hypot(dr, dy);
        ok[k] = l > 1e-6;
        snr[k] = ok[k] ? dy / l : 0; sny[k] = ok[k] ? -dr / l : 1;
      }
      const ca = new Array(segs + 1), sa = new Array(segs + 1);
      for (let i = 0; i <= segs; i++) { const a = a0 + (a1 - a0) * i / segs; ca[i] = Math.cos(a); sa[i] = Math.sin(a); }
      let arc = 0;
      const s = this.uvs;
      for (let k = 0; k < m - 1; k++) {
        const segLen = Math.hypot(prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1]);
        if (!ok[k]) continue;
        let br = snr[k], by = sny[k], tr2 = snr[k], ty2 = sny[k];
        if (k > 0 && ok[k - 1] && snr[k - 1] * snr[k] + sny[k - 1] * sny[k] > crease) {
          br = snr[k - 1] + snr[k]; by = sny[k - 1] + sny[k]; const l = Math.hypot(br, by) || 1; br /= l; by /= l;
        }
        if (k < m - 2 && ok[k + 1] && snr[k + 1] * snr[k] + sny[k + 1] * sny[k] > crease) {
          tr2 = snr[k + 1] + snr[k]; ty2 = sny[k + 1] + sny[k]; const l = Math.hypot(tr2, ty2) || 1; tr2 /= l; ty2 /= l;
        }
        const r0 = prof[k][0], y0 = prof[k][1], r1 = prof[k + 1][0], y1 = prof[k + 1][1];
        const ravg = Math.max(0.03, (r0 + r1) * 0.5);
        const v0 = arc * s, v1 = (arc + segLen) * s;
        for (let i = 0; i < segs; i++) {
          const u0 = (a1 - a0) * i / segs * ravg * s, u1 = (a1 - a0) * (i + 1) / segs * ravg * s;
          const A = [r0 * ca[i], y0, r0 * sa[i], br * ca[i], by, br * sa[i], u0, v0];
          const B = [r0 * ca[i + 1], y0, r0 * sa[i + 1], br * ca[i + 1], by, br * sa[i + 1], u1, v0];
          const Cq = [r1 * ca[i + 1], y1, r1 * sa[i + 1], tr2 * ca[i + 1], ty2, tr2 * sa[i + 1], u1, v1];
          const D = [r1 * ca[i], y1, r1 * sa[i], tr2 * ca[i], ty2, tr2 * sa[i], u0, v1];
          if (r0 > 1e-5) this.triV(A, B, Cq);
          if (r1 > 1e-5) this.triV(A, Cq, D);
        }
        arc += segLen;
      }
      const cap = (r, y, dn) => {
        if (r < 1e-4) return;
        const n = [0, dn, 0];
        for (let i = 0; i < segs; i++) {
          this.tri([0, y, 0], [r * ca[i], y, r * sa[i]], [r * ca[i + 1], y, r * sa[i + 1]], n);
        }
      };
      if (o.capB) cap(prof[0][0], prof[0][1], -1);
      if (o.capT) cap(prof[m - 1][0], prof[m - 1][1], 1);
    }
    // vertical cylinder at (x,y0,z)
    cyl(x, y0, z, r, h, segs, caps) {
      this.push(); this.tr(x, y0, z);
      this.lathe([[r, 0], [r, h]], segs || 12, { capB: caps !== false && caps !== 'top', capT: caps !== false });
      this.pop();
    }
    sphere(x, y, z, r, segs, rings, ySquash) {
      const prof = [];
      rings = rings || 8; ySquash = ySquash || 1;
      for (let k = 0; k <= rings; k++) { const a = -Math.PI / 2 + Math.PI * k / rings; prof.push([Math.cos(a) * r, Math.sin(a) * r * ySquash]); }
      prof[0][0] = 0; prof[rings][0] = 0;
      this.push(); this.tr(x, y, z); this.lathe(prof, segs || 12, { crease: 89 }); this.pop();
    }
    // Swept tube along polyline (parallel transport).  rad: number | array
    tube(pts, rad, segs, o) {
      o = o || {};
      const n = pts.length; if (n < 2) return;
      const loop = !!o.loop;
      const T = new Array(n), R = new Array(n), U = new Array(n);
      for (let i = 0; i < n; i++) {
        const a = loop ? pts[(i - 1 + n) % n] : pts[Math.max(0, i - 1)];
        const b = loop ? pts[(i + 1) % n] : pts[Math.min(n - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
        const l = Math.hypot(tx, ty, tz) || 1; T[i] = [tx / l, ty / l, tz / l];
      }
      {
        const t = T[0]; let rf = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
        if (o.ref) rf = o.ref;
        let rx = rf[1] * t[2] - rf[2] * t[1], ryy = rf[2] * t[0] - rf[0] * t[2], rz = rf[0] * t[1] - rf[1] * t[0];
        let l = Math.hypot(rx, ryy, rz);
        if (l < 1e-6) { rf = [0, 0, 1]; rx = rf[1] * t[2] - rf[2] * t[1]; ryy = rf[2] * t[0] - rf[0] * t[2]; rz = rf[0] * t[1] - rf[1] * t[0]; l = Math.hypot(rx, ryy, rz) || 1; }
        R[0] = [rx / l, ryy / l, rz / l];
        U[0] = [t[1] * R[0][2] - t[2] * R[0][1], t[2] * R[0][0] - t[0] * R[0][2], t[0] * R[0][1] - t[1] * R[0][0]];
      }
      for (let i = 1; i < n; i++) {
        const t = T[i], p = R[i - 1];
        const d = p[0] * t[0] + p[1] * t[1] + p[2] * t[2];
        let rx = p[0] - t[0] * d, ryy = p[1] - t[1] * d, rz = p[2] - t[2] * d;
        const l = Math.hypot(rx, ryy, rz) || 1;
        R[i] = [rx / l, ryy / l, rz / l];
        U[i] = [t[1] * R[i][2] - t[2] * R[i][1], t[2] * R[i][0] - t[0] * R[i][2], t[0] * R[i][1] - t[1] * R[i][0]];
      }
      const rr = (i) => (typeof rad === 'number' ? rad : rad[Math.min(rad.length - 1, i)]);
      const ca = [], sa = [];
      for (let k = 0; k <= segs; k++) { const a = TAU * k / segs; ca.push(Math.cos(a)); sa.push(Math.sin(a)); }
      const s = this.uvs;
      let arc = 0;
      const ring = (i, k) => {
        const r = rr(i), c = ca[k], sn = sa[k];
        const nx = c * R[i][0] + sn * U[i][0], ny = c * R[i][1] + sn * U[i][1], nz = c * R[i][2] + sn * U[i][2];
        return [pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, (k / segs) * TAU * Math.max(0.03, r) * s, arc * s];
      };
      const last = loop ? n : n - 1;
      for (let i = 0; i < last; i++) {
        const j = (i + 1) % n;
        const segLen = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1], pts[j][2] - pts[i][2]);
        for (let k = 0; k < segs; k++) {
          const a = ring(i, k), b = ring(i, k + 1);
          arc += segLen; const c2 = ring(j, k + 1), d = ring(j, k); arc -= segLen;
          this.triV(a, b, c2); this.triV(a, c2, d);
        }
        arc += segLen;
      }
      if (!loop) {
        const capAt = (i, sign) => {
          const r = rr(i); if (r < 1e-4) return;
          const n2 = [T[i][0] * sign, T[i][1] * sign, T[i][2] * sign];
          for (let k = 0; k < segs; k++) {
            const a = ring(i, k), b = ring(i, k + 1);
            this.tri(pts[i], [a[0], a[1], a[2]], [b[0], b[1], b[2]], n2);
          }
        };
        if (o.capS !== false) capAt(0, -1);
        if (o.capE !== false) capAt(n - 1, 1);
      }
    }
    // Sweep closed 2D profile [[b, n],...] along path with fixed binormal Bv (path lies in plane _|_ Bv)
    sweep(path, prof, Bv, o) {
      o = o || {};
      const n = path.length, m = prof.length;
      const rings = [];
      let pcx = 0, pcy = 0;
      for (const q of prof) { pcx += q[0]; pcy += q[1]; }
      pcx /= m; pcy /= m;
      const Ns = [];
      for (let i = 0; i < n; i++) {
        const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
        let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
        const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        // N = Bv x T
        let nx = Bv[1] * tz - Bv[2] * ty, ny = Bv[2] * tx - Bv[0] * tz, nz = Bv[0] * ty - Bv[1] * tx;
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        Ns.push([nx, ny, nz]);
      }
      if (o.nRef) {
        const mid = Ns[n >> 1];
        if (mid[0] * o.nRef[0] + mid[1] * o.nRef[1] + mid[2] * o.nRef[2] < 0) for (const q of Ns) { q[0] = -q[0]; q[1] = -q[1]; q[2] = -q[2]; }
      }
      for (let i = 0; i < n; i++) {
        const nx = Ns[i][0], ny = Ns[i][1], nz = Ns[i][2];
        const r = [];
        for (const q of prof) r.push([path[i][0] + q[0] * Bv[0] + q[1] * nx, path[i][1] + q[0] * Bv[1] + q[1] * ny, path[i][2] + q[0] * Bv[2] + q[1] * nz]);
        rings.push(r);
      }
      for (let i = 0; i < n - 1; i++) {
        for (let k = 0; k < m; k++) {
          const k2 = (k + 1) % m;
          const p0 = rings[i][k], p1 = rings[i][k2], p2 = rings[i + 1][k2], p3 = rings[i + 1][k];
          let fn = this.faceN(p0, p1, p2, p3);
          // outward reference: profile edge midpoint minus centroid
          const ob = (prof[k][0] + prof[k2][0]) * 0.5 - pcx, on = (prof[k][1] + prof[k2][1]) * 0.5 - pcy;
          const Nn = Ns[i];
          const ox = ob * Bv[0] + on * Nn[0], oy = ob * Bv[1] + on * Nn[1], oz = ob * Bv[2] + on * Nn[2];
          if (fn[0] * ox + fn[1] * oy + fn[2] * oz < 0) fn = [-fn[0], -fn[1], -fn[2]];
          this.quad(p0, p1, p2, p3, fn);
        }
      }
      if (o.caps) {
        for (const [i, sgn] of [[0, -1], [n - 1, 1]]) {
          const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
          let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
          const l = Math.hypot(tx, ty, tz) || 1;
          const nn = [tx / l * sgn, ty / l * sgn, tz / l * sgn];
          const c = [0, 0, 0];
          for (const p of rings[i]) { c[0] += p[0] / m; c[1] += p[1] / m; c[2] += p[2] / m; }
          for (let k = 0; k < m; k++) this.tri(c, rings[i][k], rings[i][(k + 1) % m], nn);
        }
      }
    }
    // Extrude 2D outline [[x,y],...] (local xy) along local z from z0 to z1.
    prism(outline, z0, z1, o) {
      o = o || {};
      let pts = outline.slice();
      let area = 0;
      for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
      if (area < 0) pts.reverse();
      const n = pts.length;
      const en = [];
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        en.push([dy / l, -dx / l]);
      }
      const smoothCos = Math.cos((o.smooth || 0) * DEG);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const a = pts[i], b = pts[j];
        let na = en[i], nb = en[i];
        if (o.smooth) {
          const pi = en[(i - 1 + n) % n], nj = en[j];
          if (pi[0] * en[i][0] + pi[1] * en[i][1] > smoothCos) { na = [pi[0] + en[i][0], pi[1] + en[i][1]]; const l = Math.hypot(na[0], na[1]); na = [na[0] / l, na[1] / l]; }
          if (nj[0] * en[i][0] + nj[1] * en[i][1] > smoothCos) { nb = [nj[0] + en[i][0], nj[1] + en[i][1]]; const l = Math.hypot(nb[0], nb[1]); nb = [nb[0] / l, nb[1] / l]; }
        }
        if (o.sides !== false) {
          this.quadS([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1],
            [na[0], na[1], 0], [nb[0], nb[1], 0], [nb[0], nb[1], 0], [na[0], na[1], 0], [en[i][0], en[i][1], 0]);
        }
      }
      const tris = earClip(pts);
      for (const t of tris) {
        const A = pts[t[0]], B = pts[t[1]], Cc = pts[t[2]];
        if (o.capF !== false) this.tri([A[0], A[1], z1], [B[0], B[1], z1], [Cc[0], Cc[1], z1], [0, 0, 1]);
        if (o.capB !== false) this.tri([A[0], A[1], z0], [Cc[0], Cc[1], z0], [B[0], B[1], z0], [0, 0, -1]);
      }
    }
    // Planar rectangle with holes at local z=0 facing +z; u along x, y up.
    // holes: {u0,u1,yb,yt,shape:'rect'|'round'|'pointed'|'circle'}
    holedRect(u0, u1, y0, y1, holes) {
      const brk = [u0, u1];
      // Subtle perimeter breakpoints so baked corner AO smoothly darkens wall corners without banding
      const spanU = u1 - u0;
      if (spanU > 1.4) { brk.push(u0 + 0.55, u1 - 0.55); }
      if (spanU > 3.6) { brk.push(u0 + 1.55, u1 - 1.55); }
      if (spanU > 6.5) { brk.push((u0 + u1) * 0.5); }
      for (const h of holes) {
        if (h.u1 <= u0 || h.u0 >= u1) continue;
        brk.push(clamp(h.u0, u0, u1), clamp(h.u1, u0, u1));
        if (h.shape !== 'rect') {
          const nseg = clamp(Math.round((h.u1 - h.u0) * 5), 8, 16);
          const uc = (h.u0 + h.u1) * 0.5, r = (h.u1 - h.u0) * 0.5;
          for (let k = 1; k < nseg; k++) {
            const u = h.shape === 'pointed' ? h.u0 + (h.u1 - h.u0) * k / nseg : uc - r * Math.cos(Math.PI * k / nseg);
            if (u > u0 && u < u1) brk.push(u);
          }
        }
      }
      brk.sort((a, b) => a - b);
      const us = [];
      for (const u of brk) if (!us.length || u - us[us.length - 1] > 1e-4) us.push(u);
      const n = [0, 0, 1];
      // Emit vertical strip with subtle floor/ceiling AO band splits so skirting & cornice coves shade cleanly
      const ySplits = [];
      if (y1 - y0 > 1.2) {
        if (y0 + 0.62 < y1 - 0.35) ySplits.push(y0 + 0.62);
        if (y1 - 0.68 > y0 + 0.70) ySplits.push(y1 - 0.68);
      }
      const emitBand = (ua, ub, ya0, yb0, ya1, yb1) => {
        if (ya1 - ya0 <= 1e-5 && yb1 - yb0 <= 1e-5) return;
        if (!ySplits.length) { this.quad([ua, ya0, 0], [ub, yb0, 0], [ub, yb1, 0], [ua, ya1, 0], n); return; }
        let ca = ya0, cb = yb0;
        for (const ys of ySplits) {
          if (ys > ca + 0.08 && ys < ya1 - 0.08 && ys > cb + 0.08 && ys < yb1 - 0.08) {
            this.quad([ua, ca, 0], [ub, cb, 0], [ub, ys, 0], [ua, ys, 0], n);
            ca = ys; cb = ys;
          }
        }
        if (ya1 - ca > 1e-5 || yb1 - cb > 1e-5) this.quad([ua, ca, 0], [ub, cb, 0], [ub, yb1, 0], [ua, ya1, 0], n);
      };
      for (let i = 0; i < us.length - 1; i++) {
        const ua = us[i], ub = us[i + 1], um = (ua + ub) * 0.5;
        const cov = [];
        for (const h of holes) {
          if (um > h.u0 && um < h.u1) cov.push({ ba: holeBot(h, ua), bb: holeBot(h, ub), ta: holeTop(h, ua), tb: holeTop(h, ub), bm: holeBot(h, um) });
        }
        cov.sort((a, b) => a.bm - b.bm);
        let la = y0, lb = y0;
        for (const c of cov) {
          const ba = clamp(c.ba, y0, y1), bb = clamp(c.bb, y0, y1);
          emitBand(ua, ub, la, lb, Math.max(la, ba), Math.max(lb, bb));
          la = Math.max(la, clamp(c.ta, y0, y1)); lb = Math.max(lb, clamp(c.tb, y0, y1));
        }
        emitBand(ua, ub, la, lb, y1, y1);
      }
    }
    // Moulding: 2D profile [[s, d], ...] (s across, away from path; d depth toward +z) swept along a
    // 2D path [[u,y],...] lying on the plane z=0. Uses true arc-length x profile-length UVs (ZERO UV stretch on jambs/arches!).
    moulding(path, closed, prof) {
      const n = path.length;
      if (n < 2) return;
      const segN = [];
      const cnt = closed ? n : n - 1;
      const pathArc = new Array(cnt + 1);
      pathArc[0] = 0;
      for (let i = 0; i < cnt; i++) {
        const a = path[i], b = path[(i + 1) % n];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        segN.push([-dy / l, dx / l]);
        pathArc[i + 1] = pathArc[i] + l;
      }
      const vN = [];
      for (let i = 0; i < n; i++) {
        let na, nb;
        if (closed) { na = segN[(i - 1 + cnt) % cnt]; nb = segN[i % cnt]; }
        else { na = segN[Math.max(0, i - 1)]; nb = segN[Math.min(cnt - 1, i)]; }
        let mx = na[0] + nb[0], my = na[1] + nb[1];
        const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
        const cosH = mx * nb[0] + my * nb[1];
        const sc = 1 / Math.max(0.5, cosH);
        vN.push([mx * sc, my * sc]);
      }
      const m = prof.length;
      const profArc = new Array(m);
      profArc[0] = 0;
      for (let k = 0; k < m - 1; k++) {
        profArc[k + 1] = profArc[k] + Math.hypot(prof[k + 1][0] - prof[k][0], prof[k + 1][1] - prof[k][1]);
      }
      const sUV = this.uvs;
      for (let i = 0; i < cnt; i++) {
        const j = (i + 1) % n;
        const sn = segN[i];
        const uA = pathArc[i] * sUV, uB = pathArc[i + 1] * sUV;
        for (let k = 0; k < m - 1; k++) {
          const s0 = prof[k][0], d0 = prof[k][1], s1 = prof[k + 1][0], d1 = prof[k + 1][1];
          const ds = s1 - s0, dd = d1 - d0, pl = Math.hypot(ds, dd);
          if (pl < 1e-6) continue;
          const v0 = profArc[k] * sUV, v1 = profArc[k + 1] * sUV;
          const ns = -dd / pl, nd = ds / pl;
          const nx = ns * sn[0], ny = ns * sn[1], nz = nd;
          const A = [path[i][0] + vN[i][0] * s0, path[i][1] + vN[i][1] * s0, d0, nx, ny, nz, uA, v0];
          const B = [path[j][0] + vN[j][0] * s0, path[j][1] + vN[j][1] * s0, d0, nx, ny, nz, uB, v0];
          const Cq = [path[j][0] + vN[j][0] * s1, path[j][1] + vN[j][1] * s1, d1, nx, ny, nz, uB, v1];
          const D = [path[i][0] + vN[i][0] * s1, path[i][1] + vN[i][1] * s1, d1, nx, ny, nz, uA, v1];
          this.triV(A, B, Cq);
          this.triV(A, Cq, D);
        }
      }
    }
  }

  function holeTop(h, u) {
    u = clamp(u, h.u0, h.u1);
    if (h.shape === 'rect') return h.yt;
    const uc = (h.u0 + h.u1) * 0.5, r = (h.u1 - h.u0) * 0.5;
    if (h.shape === 'round') { const ys = h.yt - r; return ys + Math.sqrt(Math.max(0, r * r - (u - uc) * (u - uc))); }
    if (h.shape === 'pointed') {
      const w = h.u1 - h.u0, ys = h.yt - 0.8660254 * w;
      return u < uc ? ys + Math.sqrt(Math.max(0, w * w - (u - h.u1) * (u - h.u1))) : ys + Math.sqrt(Math.max(0, w * w - (u - h.u0) * (u - h.u0)));
    }
    if (h.shape === 'circle') { const yc = (h.yb + h.yt) * 0.5; return yc + Math.sqrt(Math.max(0, r * r - (u - uc) * (u - uc))); }
    return h.yt;
  }
  function holeBot(h, u) {
    if (h.shape === 'circle') {
      u = clamp(u, h.u0, h.u1);
      const uc = (h.u0 + h.u1) * 0.5, r = (h.u1 - h.u0) * 0.5, yc = (h.yb + h.yt) * 0.5;
      return yc - Math.sqrt(Math.max(0, r * r - (u - uc) * (u - uc)));
    }
    return h.yb;
  }
  // Clockwise outline path of a hole (left jamb up, head, right jamb down); closed adds the sill edge.
  function holePath(h, closed) {
    const pts = [];
    const uc = (h.u0 + h.u1) * 0.5, r = (h.u1 - h.u0) * 0.5, w = h.u1 - h.u0;
    if (h.shape === 'circle') {
      const yc = (h.yb + h.yt) * 0.5, nseg = clamp(Math.round(r * 7), 16, 28);
      for (let k = 0; k < nseg; k++) { const a = Math.PI - TAU * k / nseg; pts.push([uc + Math.cos(a) * r, yc + Math.sin(a) * r]); }
      return pts;
    }
    pts.push([h.u0, h.yb]);
    if (h.shape === 'rect') { pts.push([h.u0, h.yt], [h.u1, h.yt]); }
    else if (h.shape === 'round') {
      const ys = h.yt - r, nseg = clamp(Math.round(r * 10), 8, 16);
      for (let k = 0; k <= nseg; k++) { const a = Math.PI - Math.PI * k / nseg; pts.push([uc + Math.cos(a) * r, ys + Math.sin(a) * r]); }
    } else if (h.shape === 'pointed') {
      const ys = h.yt - 0.8660254 * w, nseg = clamp(Math.round(w * 5), 6, 12);
      for (let k = 0; k <= nseg; k++) { const a = Math.PI - (Math.PI / 3) * k / nseg; pts.push([h.u1 + Math.cos(a) * w, ys + Math.sin(a) * w]); }
      for (let k = 1; k <= nseg; k++) { const a = Math.PI / 3 - (Math.PI / 3) * k / nseg; pts.push([h.u0 + Math.cos(a) * w, ys + Math.sin(a) * w]); }
    }
    pts.push([h.u1, h.yb]);
    if (!closed) return pts;
    return pts;
  }

  // Ear clipping for simple CCW polygons
  function earClip(pts) {
    const n = pts.length;
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    const out = [];
    const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0;
    while (idx.length > 3 && guard++ < n * n) {
      let found = false;
      for (let k = 0; k < idx.length; k++) {
        const i0 = idx[(k - 1 + idx.length) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
        const a = pts[i0], b = pts[i1], c = pts[i2];
        if (cross(a, b, c) <= 1e-12) continue;
        let inside = false;
        for (const j of idx) {
          if (j === i0 || j === i1 || j === i2) continue;
          const p = pts[j];
          if (cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0) { inside = true; break; }
        }
        if (inside) continue;
        out.push([i0, i1, i2]);
        idx.splice(k, 1);
        found = true;
        break;
      }
      if (!found) break;
    }
    if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
    return out;
  }

  // --------------------------------------------------------------------------
  // 3. Room model: walls in building-local frame, floor-plan occupancy (OBB SAT)
  // --------------------------------------------------------------------------
  function obbAxes(o) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); return [[c, -s], [s, c]]; }
  function obbOverlap(A, B) {
    const aa = obbAxes(A), ba = obbAxes(B);
    const dx = B.x - A.x, dz = B.z - A.z;
    for (const L of [aa[0], aa[1], ba[0], ba[1]]) {
      const dist = Math.abs(dx * L[0] + dz * L[1]);
      const ra = A.hx * Math.abs(aa[0][0] * L[0] + aa[0][1] * L[1]) + A.hz * Math.abs(aa[1][0] * L[0] + aa[1][1] * L[1]);
      const rb = B.hx * Math.abs(ba[0][0] * L[0] + ba[0][1] * L[1]) + B.hz * Math.abs(ba[1][0] * L[0] + ba[1][1] * L[1]);
      if (dist >= ra + rb) return false;
    }
    return true;
  }

  class Room {
    constructor(b) {
      this.b = b;
      this.t = b.wallThickness;
      this.W = b.width * 0.5 - b.wallThickness;
      this.D = b.depth * 0.5 - b.wallThickness;
      this.H = b.interiorHeight;
      this.items = [];
      this.keep = [];
      this.walls = makeWalls(this);
      this.solids = [];  // {x,z,hx,hz,yaw,h}
    }
    inBounds(o, margin) {
      const ax = obbAxes(o);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const x = o.x + sx * o.hx * ax[0][0] + sz * o.hz * ax[1][0];
        const z = o.z + sx * o.hx * ax[0][1] + sz * o.hz * ax[1][1];
        if (Math.abs(x) > this.W - margin + 1e-6 || Math.abs(z) > this.D - margin + 1e-6) return false;
      }
      return true;
    }
    fits(o, opt) {
      opt = opt || {};
      if (!this.inBounds(o, opt.margin === undefined ? 0.035 : opt.margin)) return false;
      for (const it of this.items) if (!(opt.ignoreSoft && it.soft) && obbOverlap(o, it)) return false;
      if (!opt.ignoreKeep) for (const k of this.keep) if (obbOverlap(o, k)) return false;
      return true;
    }
    add(o) { this.items.push(o); }
    // try to reserve footprint; returns true if placed
    take(x, z, hx, hz, yaw, opt) {
      const o = { x, z, hx, hz, yaw: yaw || 0 };
      if (!this.fits(o, opt)) return false;
      this.add(o);
      return true;
    }
  }

  // wall: { key, ry, uMin, uMax, holes:[], occ:[], toB(u, s) -> [x,z] , inward:[x,z] }
  function makeWalls(room) {
    const W = room.W, D = room.D;
    return {
      front: { key: 'front', ry: Math.PI, uMin: -W, uMax: W, holes: [], occ: [], toB: (u, s) => [-u, D - s], inward: [0, -1], origin: [0, D] },
      back: { key: 'back', ry: 0, uMin: -W, uMax: W, holes: [], occ: [], toB: (u, s) => [u, -D + s], inward: [0, 1], origin: [0, -D] },
      right: { key: 'right', ry: -Math.PI / 2, uMin: -D, uMax: D, holes: [], occ: [], toB: (u, s) => [W - s, u], inward: [-1, 0], origin: [W, 0] },
      left: { key: 'left', ry: Math.PI / 2, uMin: -D, uMax: D, holes: [], occ: [], toB: (u, s) => [-W + s, -u], inward: [1, 0], origin: [-W, 0] }
    };
  }
  // building-local (lx, lz) -> wall u for given wall
  function wallU(wall, lx, lz) {
    switch (wall.key) { case 'front': return -lx; case 'back': return lx; case 'right': return lz; default: return -lz; }
  }
  // free [u0,u1] intervals on a wall for a vertical band, avoiding holes and occupied ranges
  function wallFree(wall, yLo, yHi, margin) {
    const blocks = [];
    for (const h of wall.holes) if (h.yb < yHi + margin && h.yt > yLo - margin) blocks.push([h.u0 - margin - (h.casing || 0), h.u1 + margin + (h.casing || 0)]);
    for (const o of wall.occ) if (o.y0 < yHi && o.y1 > yLo) blocks.push([o.u0 - margin * 0.3, o.u1 + margin * 0.3]);
    blocks.sort((a, b) => a[0] - b[0]);
    const out = [];
    let cur = wall.uMin + margin;
    for (const bl of blocks) {
      if (bl[0] > cur) out.push([cur, Math.min(bl[0], wall.uMax - margin)]);
      cur = Math.max(cur, bl[1]);
    }
    if (cur < wall.uMax - margin) out.push([cur, wall.uMax - margin]);
    return out.filter((iv) => iv[1] - iv[0] > 0.05);
  }
  function wallSpanFree(wall, u0, u1, yLo, yHi, margin) {
    for (const iv of wallFree(wall, yLo, yHi, margin || 0.05)) if (u0 >= iv[0] - 1e-6 && u1 <= iv[1] + 1e-6) return true;
    return false;
  }

  // --------------------------------------------------------------------------
  // 4. FURNITURE & PROP LIBRARY  (object-local: origin = floor centre, front = +z)
  // --------------------------------------------------------------------------
  const LEG_PROF = [[0.016, 0], [0.021, 0.10], [0.017, 0.30], [0.022, 0.39]];

  // Emit a baked CC0 3D prop from NOCTURNE.PROP_ASSETS into Geo/VBuf with automatic
  // geo.flip winding reversal, interior layerOffset (+32), roomAO, and exact floor seating.
  function emitCC0(g, propId, o) {
    const pa = NS.PROP_ASSETS;
    if (!pa || typeof pa.emitPropToVBuf !== 'function' || typeof pa.getPropMesh !== 'function') return false;
    const mesh = pa.getPropMesh(propId);
    if (!mesh) return false;
    o = o || {};
    const sx = o.sx !== undefined ? o.sx : (o.s !== undefined ? o.s : 1.0);
    const sy = o.sy !== undefined ? o.sy : (o.s !== undefined ? o.s : 1.0);
    const sz = o.sz !== undefined ? o.sz : (o.s !== undefined ? o.s : 1.0);
    g.push();
    if (o.x || o.y || o.z) g.tr(o.x || 0, o.y || 0, o.z || 0);
    if (o.ry) g.ry(o.ry);
    if (o.rx) g.rx(o.rx);
    if (o.rz) g.rz(o.rz);
    if (sx !== 1.0 || sy !== 1.0 || sz !== 1.0) g.sc(sx, sy, sz);
    if (o.groundZero !== false && mesh.bounds) {
      const minY = mesh.bounds.min[1] || 0;
      if (Math.abs(minY) > 1e-4) g.tr(0, -minY, 0);
    }
    const n = pa.emitPropToVBuf(propId, g, o.layer, o.color, o.ao, o.em);
    g.pop();
    return n > 0;
  }

  function fOilLamp(g, lit) {
    if (emitCC0(g, 'oil_lamp', { layer: 25, color: [0.88, 0.72, 0.42], s: 1.08 })) {
      if (lit !== false) {
        g.mat(15, C.flame, 5.2);
        g.sphere(0, 0.23, 0, 0.019, 6, 4);
      }
      return;
    }
    fHurricaneLantern(g, lit !== false);
  }

  function fWineBottles(g, col, s) {
    s = s || 1.0;
    if (emitCC0(g, 'wine_bottles', { layer: 3, color: col || [0.22, 0.48, 0.24], em: 0.10, s, x: 0.089 * s })) return;
    fFiascoBottle(g, col || [0.16, 0.42, 0.18]);
  }

  function fWoodenCrate(g, sx, sy, sz) {
    if (emitCC0(g, 'wooden_crate', {
      layer: 6, color: [0.62, 0.46, 0.30],
      sx: sx || 0.76, sy: sy || 0.85, sz: sz || 0.76
    })) return;
    g.mat(6, C.oak, 0, 1.4);
    g.box(-0.38, 0, -0.22, 0.38, 0.38, 0.22, 0.01, 4);
  }

  function fCommode(g, rnd, o) {
    o = o || {};
    const col = o.color || (rnd && rnd() < 0.5 ? [0.58, 0.40, 0.26] : [0.50, 0.32, 0.21]);
    if (!emitCC0(g, 'gothic_commode', { layer: 6, color: col, sx: o.sx || 0.96, sy: o.sy || 0.96, sz: o.sz || 0.96 })) {
      g.mat(6, C.walnut, 0, 1.4);
      g.box(-0.54, 0, -0.26, 0.54, 1.08, 0.26, 0.012, 4);
    }
    const topY = 1.15 * (o.sy || 0.96) + 0.002;
    if (o.top === 'lamp') {
      g.push(); g.tr(-0.28, topY, 0.02); fOilLamp(g, true); g.pop();
      g.push(); g.tr(0.24, topY, 0.02); fVaseRoses(g, rnd, { n: 4 }); g.pop();
    } else if (o.top === 'bust') {
      g.push(); g.tr(0, topY, 0.02);
      emitCC0(g, 'marble_bust', { layer: 5, color: [0.88, 0.86, 0.82], s: 0.92 });
      g.pop();
    } else if (o.top === 'bottles') {
      g.push(); g.tr(-0.18, topY, 0.04); fWineBottles(g, [0.22, 0.48, 0.24], 0.92); g.pop();
      g.push(); g.tr(0.28, topY, 0.0); fOilLamp(g, true); g.pop();
    }
  }

  function fGothicBed(g, rnd) {
    if (!emitCC0(g, 'gothic_bed', { layer: 6, color: [0.54, 0.36, 0.24], sx: 0.92, sy: 0.96, sz: 0.92 })) {
      g.mat(6, C.darkOak, 0, 1.4);
      g.box(-0.70, 0, -0.95, 0.70, 0.42, 0.95, 0.012, 4);
      g.box(-0.72, 0.42, -0.95, 0.72, 1.25, -0.85, 0.012, 4);
    }
    void rnd;
  }

  function fMarbleBustPedestal(g, rnd, o) {
    o = o || {};
    // Carved Venetian terrazzo & stone pedestal (L27 + 32)
    g.mat(27, [0.84, 0.82, 0.78], 0, pbrUV(27, 1.60, 1.0));
    g.box(-0.26, 0.0, -0.26, 0.26, 0.10, 0.26, 0.012, 4);
    g.lathe([[0.21, 0.10], [0.16, 0.18], [0.15, 0.80], [0.21, 0.90]], 8, { a0: Math.PI / 8, a1: Math.PI / 8 + TAU, crease: 35 });
    g.box(-0.24, 0.90, -0.24, 0.24, 0.97, 0.24, 0.012);
    g.push(); g.tr(0, 0.972, 0);
    if (o.ry) g.ry(o.ry);
    if (!emitCC0(g, 'marble_bust', { layer: 5, color: [0.89, 0.87, 0.83], s: 1.12 })) {
      g.mat(5, C.marble, 0, 1.2);
      g.sphere(0, 0.24, 0, 0.14, 10, 8);
    }
    g.pop();
    void rnd;
  }

  function fWallLanternSconce(g, y) {
    g.push(); g.tr(0, y - 0.26, 0.148);
    if (emitCC0(g, 'wall_sconce', { layer: 26, color: [0.54, 0.56, 0.62], s: 0.38 })) {
      g.mat(15, C.flame, 5.4);
      g.sphere(0, 0.12, 0.04, 0.024, 6, 4);
      g.pop();
      return;
    }
    g.pop();
    fSconce(g, y);
  }

  function fFlame(g, x, y, z, s) {
    s = s || 1;
    g.mat(15, C.flame, 7.0);
    g.push(); g.tr(x, y, z);
    g.lathe([
      [0, 0],
      [0.0085 * s, 0.008 * s],
      [0.0098 * s, 0.017 * s],
      [0.0062 * s, 0.030 * s],
      [0.0022 * s, 0.042 * s],
      [0, 0.050 * s]
    ], 8, { crease: 85 });
    g.pop();
  }
  // candle standing at (x,y,z); returns flame top y
  function fCandle(g, x, y, z, h, r, lit, col) {
    g.mat(15, col || C.wax, 0.05);
    g.push(); g.tr(x, y, z);
    g.lathe([[r, 0], [r, h]], 6, { capB: false, capT: true });
    g.pop();
    if (lit) fFlame(g, x, y + h + 0.004, z, Math.max(0.7, r / 0.012));
    return y + h + 0.04;
  }
  function fBobeche(g, x, y, z, r) {
    g.mat(11, C.brass, 0);
    g.push(); g.tr(x, y, z);
    g.lathe([[0.005, -0.018], [r, 0.002]], 6, { capT: true });
    g.pop();
  }

  // ---- seating ----
  function fChair(g, o) {
    const wood = o.wood || C.walnut;
    g.mat(6, wood, 0, 1.4);
    for (const [x, z] of [[-0.19, 0.17], [0.19, 0.17]]) { g.push(); g.tr(x, 0, z); g.lathe([[0.016, 0], [0.022, 0.39]], 12, {}); g.pop(); }
    for (const x of [-0.185, 0.185]) {
      g.push(); g.tr(x, 0, -0.185);
      g.lathe([[0.017, 0], [0.019, 0.42], [0.018, 0.94]], 12, { capT: true });
      g.pop();
    }
    g.box(-0.215, 0.385, -0.21, 0.215, 0.425, 0.205, o.cushion ? 0 : 0.012, 4);
    g.box(-0.18, 0.14, -0.188, 0.18, 0.165, -0.168, 0);
    g.box(-0.205, 0.14, -0.165, -0.18, 0.165, 0.16, 0);
    g.box(0.18, 0.14, -0.165, 0.205, 0.165, 0.16, 0);
    g.box(-0.175, 0.80, -0.205, 0.175, 0.90, -0.17, 0);
    g.box(-0.06, 0.44, -0.198, 0.06, 0.80, -0.178, 0);
    if (o.cushion) { g.mat(10, o.cushion, 0, 2.0); g.box(-0.2, 0.426, -0.19, 0.2, 0.46, 0.2, 0.014, 4); }
  }
  // Thonet bentwood bistro chair
  function fBistroChair(g, o) {
    const wood = o.wood || C.darkOak;
    g.mat(6, wood, 0, 1.6);
    g.push(); g.tr(0, 0.43, 0);
    g.lathe([[0.195, -0.02], [0.205, 0.025]], 12, {});
    g.mat(15, [0.78, 0.62, 0.38], 0, 6); g.lathe([[0.195, 0.024], [0.0, 0.026]], 12, {});
    g.pop();
    g.mat(6, wood, 0, 1.6);
    for (const [x, z, fx, fz] of [[-0.15, 0.13, -0.2, 0.19], [0.15, 0.13, 0.2, 0.19], [-0.14, -0.13, -0.19, -0.2], [0.14, -0.13, 0.19, -0.2]]) {
      g.tube([[x, 0.42, z], [fx, 0.015, fz]], 0.0145, 12, { capS: false, capE: false });
    }
    const ring = [];
    for (let k = 0; k < 8; k++) { const a = TAU * k / 8; ring.push([Math.cos(a) * 0.175, 0.17, Math.sin(a) * 0.175]); }
    g.tube(ring, 0.008, 4, { loop: true });
    const back = [];
    for (let k = 0; k <= 5; k++) {
      const a = Math.PI * k / 5;
      back.push([-Math.cos(a) * 0.16, 0.45 + Math.sin(a) * 0.42 + (k === 0 || k === 5 ? 0 : 0.03), -0.17 - Math.sin(a) * 0.05]);
    }
    g.tube(back, 0.013, 5, { capS: false, capE: false });
    const inner = [];
    for (let k = 0; k <= 4; k++) { const a = Math.PI * k / 4; inner.push([-Math.cos(a) * 0.1, 0.56 + Math.sin(a) * 0.2, -0.185 - Math.sin(a) * 0.035]); }
    g.tube(inner, 0.009, 4, { capS: false, capE: false });
  }
  function fArmchair(g, o) {
    o = o || {};
    const fab = o.fabric || C.crimson;
    const useLeather = !!o.leather;
    const layer = useLeather ? 24 : 10;
    const tint = useLeather
      ? [clamp(fab[0] * 1.65 + 0.22, 0.25, 0.95), clamp(fab[1] * 1.65 + 0.18, 0.20, 0.90), clamp(fab[2] * 1.65 + 0.14, 0.16, 0.85)]
      : fab;
    if (emitCC0(g, 'armchair', { layer, color: tint, sx: 0.96, sy: 0.96, sz: 0.96 })) return;
    const wood = o.wood || C.walnut;
    g.mat(6, wood, 0, 1.4);
    for (const [x, z] of [[-0.32, 0.30], [0.32, 0.30], [-0.32, -0.30], [0.32, -0.30]]) {
      g.push(); g.tr(x, 0, z); g.lathe([[0.022, 0], [0.026, 0.09], [0.03, 0.17]], 12, {}); g.pop();
    }
    g.mat(10, fab, 0, 1.8);
    g.box(-0.38, 0.17, -0.36, 0.38, 0.40, 0.36, 0, 4);
    g.box(-0.28, 0.40, -0.22, 0.28, 0.47, 0.34, 0.028, 4);
    g.push(); g.tr(0, 0.40, -0.30); g.rx(-0.16); g.box(-0.36, 0, -0.07, 0.36, 0.62, 0.07, 0.035); g.pop();
    for (const s of [-1, 1]) {
      g.box(s > 0 ? 0.29 : -0.38, 0.40, -0.30, s > 0 ? 0.38 : -0.29, 0.54, 0.34, 0, 4);
      g.push(); g.tr(s * 0.335, 0.60, -0.30); g.rx(Math.PI / 2);
      g.lathe([[0.06, 0], [0.06, 0.64]], 12, { capB: true, capT: true }); g.pop();
    }
  }
  function fStool(g, o) {
    g.mat(6, o.wood || C.darkOak, 0, 1.5);
    for (let k = 0; k < 3; k++) {
      const a = TAU * k / 3 + 0.5;
      g.tube([[Math.cos(a) * 0.1, 0.70, Math.sin(a) * 0.1], [Math.cos(a) * 0.19, 0.016, Math.sin(a) * 0.19]], 0.016, 12, { capS: false, capE: false });
    }
    g.mat(11, C.brass, 0);
    const ring = []; for (let k = 0; k < 8; k++) { const a = TAU * k / 8; ring.push([Math.cos(a) * 0.165, 0.24, Math.sin(a) * 0.165]); }
    g.tube(ring, 0.009, 4, { loop: true });
    g.mat(10, o.fabric || C.crimson, 0, 2);
    g.push(); g.tr(0, 0.70, 0); g.lathe([[0.17, 0], [0.18, 0.045], [0, 0.075]], 12, { capB: true }); g.pop();
  }

  // ---- tables ----
  function fBistroTable(g, rnd, o) {
    g.mat(4, C.iron, 0, 1);
    g.push(); g.tr(0, 0, 0);
    g.lathe([[0.24, 0], [0.045, 0.08], [0.026, 0.64], [0.12, 0.69]], 12, { capB: false, capT: false });
    g.pop();
    g.mat(5, C.marble, 0, 1.2);
    g.push(); g.tr(0, 0.69, 0);
    g.lathe([[0.33, 0], [0.335, 0.04], [0.0, 0.04]], 14, { capB: true, crease: 60 });
    g.pop();
    // table dressing
    if (rnd() < 0.7) {
      g.mat(3, [1.0, 0.75, 0.45], 0.6, 2);
      g.push(); g.tr(0.05, 0.73, -0.04); g.lathe([[0.032, 0], [0.035, 0.07]], 8, {}); g.pop();
      fCandle(g, 0.05, 0.733, -0.04, 0.04, 0.012, true);
    }
    if (rnd() < 0.45) fBudVase(g, -0.08, 0.73, 0.06);
    if (rnd() < 0.55) fCupSaucer(g, 0.12 - rnd() * 0.3, 0.73, 0.12);
  }
  function fCupSaucer(g, x, y, z) {
    g.mat(15, C.porcelain, 0, 4);
    g.push(); g.tr(x, y, z);
    g.lathe([[0.0, 0], [0.062, 0.01], [0.024, 0.014], [0.04, 0.06]], 8, { crease: 50 });
    g.mat(6, [0.18, 0.09, 0.04], 0); g.lathe([[0.037, 0.054], [0, 0.054]], 8, {});
    g.pop();
  }
  function fBudVase(g, x, y, z) {
    g.mat(3, [0.85, 0.92, 1.0], 0.15, 3);
    g.push(); g.tr(x, y, z); g.lathe([[0.022, 0], [0.029, 0.045], [0.013, 0.13]], 8, {}); g.pop();
    fRose(g, x + 0.01, y + 0.2, z, 0.9, 0.0);
    g.mat(6, C.stem, 0); g.tube([[x, y + 0.1, z], [x + 0.01, y + 0.2, z]], 0.003, 3, { capS: false, capE: false });
  }
  function fTable(g, w, d, h, o) {
    o = o || {};
    const wood = o.wood || C.walnut;
    g.mat(6, wood, 0, 1.3);
    const lx = w * 0.5 - 0.07, lz = d * 0.5 - 0.07;
    for (const [x, z] of [[-lx, -lz], [lx, -lz], [-lx, lz], [lx, lz]]) {
      g.push(); g.tr(x, 0, z);
      g.lathe([[0.024, 0], [0.026, h * 0.5], [0.03, h - 0.04]], 12, {});
      g.pop();
    }
    // non-overlapping aprons
    g.box(-lx, h - 0.13, -lz, lx, h - 0.035, -lz + 0.03, 0);
    g.box(-lx, h - 0.13, lz - 0.03, lx, h - 0.035, lz, 0);
    g.box(-lx, h - 0.13, -lz + 0.031, -lx + 0.03, h - 0.035, lz - 0.031, 0);
    g.box(lx - 0.03, h - 0.13, -lz + 0.031, lx, h - 0.035, lz - 0.031, 0);
    if (o.top) g.mat(o.top[0], o.top[1], 0, o.top[2] || 1.2);
    g.box(-w * 0.5, h - 0.035, -d * 0.5, w * 0.5, h, d * 0.5, 0.012);
    if (o.inset) { g.mat(10, o.inset, 0, 2.5); g.box(-w * 0.5 + 0.08, h + 0.001, -d * 0.5 + 0.08, w * 0.5 - 0.08, h + 0.006, d * 0.5 - 0.08, 0, 4); }
  }

  // ---- lamps & lights ----
  function fBankerLamp(g, x, y, z, yaw) {
    g.push(); g.tr(x, y, z); g.ry(yaw || 0);
    g.mat(11, C.brass, 0);
    g.push(); g.tr(0, 0, 0); g.lathe([[0.075, 0], [0.06, 0.022], [0.012, 0.035], [0.011, 0.30]], 12, { capB: true, capT: true }); g.pop();
    g.tube([[0, 0.30, 0], [0, 0.34, 0.06]], 0.006, 6, {});
    g.mat(3, [0.12, 0.62, 0.30], 1.1, 3);
    g.push(); g.tr(0, 0.35, 0.065); g.rz(Math.PI / 2);
    g.lathe([[0.0, -0.13], [0.075, -0.115], [0.08, 0], [0.075, 0.115], [0, 0.13]], 12, { a0: Math.PI * 0.5, a1: Math.PI * 1.5, crease: 70 });
    g.pop();
    g.mat(15, [1.0, 0.9, 0.7], 5.0); g.box(-0.1, 0.30, 0.04, 0.1, 0.306, 0.09);
    g.pop();
  }
  // Chandelier hung from origin (ceiling, y=0) downward; returns light local y (negative)
  function fChandelier(g, drop, arms, rad, o) {
    o = o || {};
    const metalLayer = o.iron ? 26 : 25;
    const metalCol = o.iron ? [0.54, 0.56, 0.62] : [0.92, 0.78, 0.46];
    // Sculpted Venetian plaster ceiling rosette (L15) + cast brass/iron canopy cup
    g.mat(15, C.plaster, 0, pbrUV(15, 1.20, 1.0));
    g.lathe([[0.0, -0.055], [0.10, -0.050], [0.17, -0.032], [0.24, -0.014], [0.28, 0]], 10, { crease: 65 });
    g.mat(metalLayer, metalCol, 0);
    g.lathe([[0.022, -0.10], [0.055, -0.072], [0.075, -0.055]], 8, { capB: false, capT: false });
    const s = clamp((rad || 0.44) / 0.44, 0.90, 1.55);
    const chH = 0.908 * s;
    const botY = -drop - 0.14;
    const topY = botY + chH;
    if (topY < -0.09) {
      g.cyl(0, topY - 0.02, 0, 0.010, -0.08 - topY, 6, false);
    }
    if (emitCC0(g, 'chandelier', { layer: metalLayer, color: metalCol, s, y: botY })) {
      // Warm emissive candle flame tips around the sculpted chandelier ring
      const nFl = Math.min(arms || 6, 6);
      const rFl = 0.36 * s;
      const yFl = botY + 0.34 * s;
      g.mat(15, C.flame, 6.2);
      for (let i = 0; i < nFl; i++) {
        const a = TAU * i / nFl + 0.26;
        g.sphere(Math.cos(a) * rFl, yFl, Math.sin(a) * rFl, 0.022 * s, 5, 3);
      }
      return botY + 0.28 * s;
    }
    const bodyY = -drop;
    g.mat(metalLayer, metalCol, 0);
    g.cyl(0, bodyY + 0.40, 0, 0.009, -bodyY - 0.49, 6, false);
    g.push(); g.tr(0, bodyY, 0);
    g.lathe([[0.0, -0.22], [0.09, 0.0], [0.04, 0.12], [0.014, 0.42]], 10, { crease: 60 });
    const ringR = rad;
    const nArms = Math.min(arms, 4);
    for (let i = 0; i < nArms; i++) {
      const a = TAU * i / nArms;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pts = [];
      for (let k = 0; k <= 3; k++) {
        const t = k / 3;
        const r = 0.08 + (ringR - 0.08) * t;
        const yy = 0.02 - Math.sin(t * Math.PI) * 0.14 + t * 0.12;
        pts.push([ca * r, yy, sa * r]);
      }
      g.mat(metalLayer, metalCol, 0);
      g.tube(pts, 0.009, 4, { capS: false, capE: false });
      const tip = pts[pts.length - 1];
      fBobeche(g, tip[0], tip[1] + 0.005, tip[2], 0.035);
      fCandle(g, tip[0], tip[1] + 0.009, tip[2], 0.11, 0.0105, true);
    }
    g.pop();
    return bodyY + 0.12;
  }
  function fPendantLamp(g, drop, o) {
    o = o || {};
    // Carved Venetian plaster ceiling rosette medallion + cast brass canopy & chain rod
    g.mat(15, C.plaster, 0, pbrUV(15, 1.20, 1.0));
    g.lathe([[0.0, -0.042], [0.11, -0.034], [0.18, -0.014], [0.22, 0]], 12, { crease: 65 });
    g.mat(11, C.brass, 0);
    g.lathe([[0.018, -0.095], [0.052, -0.062], [0.072, -0.042]], 10, { capB: false, capT: false });
    g.cyl(0, -drop + 0.25, 0, 0.0075, Math.max(0.08, drop - 0.34), 6, false);
    g.push(); g.tr(0, -drop, 0);
    if (o.globe) {
      // Venetian filigree brass-caged opalescent glass lantern pendant (replaces bare white ball!)
      g.mat(11, C.brass, 0);
      g.lathe([[0.076, 0.195], [0.088, 0.215], [0.058, 0.245], [0.026, 0.275], [0.016, 0.29]], 10, { crease: 55 });
      g.lathe([[0.0, -0.105], [0.020, -0.068], [0.046, -0.038], [0.062, -0.018]], 10, { crease: 55 });
      // Equatorial riveted antique-brass gallery band & 4 vertical meridian cage ribs around orb
      g.lathe([[0.126, 0.084], [0.138, 0.090], [0.138, 0.110], [0.126, 0.116]], 12, { capB: false, capT: false, crease: 50 });
      for (let k = 0; k < 4; k++) {
        const a = TAU * k / 4 + Math.PI * 0.25;
        const ca = Math.cos(a), sa = Math.sin(a);
        const rib = [];
        for (let s = 0; s <= 5; s++) {
          const th = -Math.PI * 0.44 + Math.PI * 0.88 * s / 5;
          const r = Math.cos(th) * 0.133;
          rib.push([ca * r, 0.10 + Math.sin(th) * 0.133, sa * r]);
        }
        g.tube(rib, 0.0055, 4, { capS: false, capE: false });
      }
      g.mat(3, o.glass || [0.98, 0.84, 0.58], 1.55, 3);
      g.sphere(0, 0.10, 0, 0.122, 10, 6);
    } else {
      // Fluted Venetian glass bell shade with antique-brass crown gallery & beaded lower rim
      g.mat(11, C.brass, 0);
      g.lathe([[0.028, 0.22], [0.052, 0.24], [0.032, 0.268]], 10, { crease: 55 });
      g.lathe([[0.175, -0.006], [0.190, 0.002], [0.184, 0.018], [0.172, 0.018]], 12, { capB: false, capT: false, crease: 50 });
      g.mat(3, o.glass || [0.95, 0.72, 0.40], 1.45, 3);
      g.lathe([[0.178, 0.012], [0.158, 0.06], [0.074, 0.165], [0.026, 0.225]], 12, { crease: 60 });
      g.mat(15, [1.0, 0.88, 0.64], 4.6); g.sphere(0, 0.065, 0, 0.035, 6, 4);
    }
    g.pop();
    return -drop + 0.05;
  }
  // Twin-arm Venetian brass candle wall sconce at wall surface z=0 facing +z (centre at y)
  function fSconce(g, y) {
    g.push(); g.tr(0, y, 0);
    g.mat(11, C.brass, 0.04);
    // Stepped baroque wall backplate & raised specular reflector boss + flat crest (strictly z >= 0.002 -> 0 protrusion!)
    g.box(-0.058, -0.135, 0.002, 0.058, 0.135, 0.020, 0, 16);
    g.box(-0.036, -0.095, 0.020, 0.036, 0.095, 0.034, 0, 16);
    g.box(-0.036, 0.135, 0.002, 0.036, 0.165, 0.022, 0, 4 | 16);
    g.box(-0.018, 0.165, 0.004, 0.018, 0.192, 0.020, 0, 4 | 16);
    // Twin graceful S-curved antique-brass candle arms + drip bobeches + glowing wax tapers
    for (const sx of [-1, 1]) {
      g.mat(11, C.brass, 0.04);
      g.tube([[sx * 0.020, -0.025, 0.032], [sx * 0.075, -0.052, 0.095], [sx * 0.110, 0.015, 0.155]], 0.007, 4, { capS: false, capE: false });
      fBobeche(g, sx * 0.110, 0.018, 0.155, 0.030);
      fCandle(g, sx * 0.110, 0.022, 0.155, 0.105, 0.0095, true);
    }
    g.pop();
  }

  // ---- roses ----
  function fRose(g, x, y, z, s, tilt) {
    g.push(); g.tr(x, y, z); if (tilt) g.rx(tilt);
    g.mat(15, C.rose, 0.14, 6);
    const sc = 0.03 * s;
    g.lathe([[0, -0.55 * sc], [1.02 * sc, 0.22 * sc], [0, 0.56 * sc]], 5, { crease: 75 });
    g.pop();
  }
  function fRoseBunch(g, x, y, z, n, spread, h, rnd, noLeaves) {
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + rnd() * 0.5, r = spread * (i === 0 ? 0 : 0.5 + 0.5 * rnd());
      const rx = x + Math.cos(a) * r, rz = z + Math.sin(a) * r, ry = y + h * (0.85 + rnd() * 0.25);
      g.mat(6, C.stem, 0, 4);
      g.tube([[x + Math.cos(a) * r * 0.25, y, z + Math.sin(a) * r * 0.25], [rx, ry - 0.02, rz]], 0.0035, 3, { capS: false, capE: false });
      if (!noLeaves && i % 3 === 0) {
        g.mat(6, C.leaf, 0, 4);
        const ly = lerp(y, ry, 0.6), lx = lerp(x, rx, 0.6) + 0.002, lz = lerp(z, rz, 0.6);
        g.sheet([lx, ly, lz], [lx + 0.05 * Math.cos(a + 0.6), ly + 0.02, lz + 0.05 * Math.sin(a + 0.6)], [lx + 0.07 * Math.cos(a), ly + 0.035, lz + 0.07 * Math.sin(a)], [lx + 0.04 * Math.cos(a - 0.5), ly + 0.03, lz + 0.04 * Math.sin(a - 0.5)]);
      }
      fRose(g, rx, ry, rz, 0.95 + rnd() * 0.25, (r / Math.max(spread, 0.01)) * 0.35);
    }
  }
  function fBucketRoses(g, rnd, o) {
    o = o || {};
    const r = o.r || 0.15, h = o.h || 0.32;
    g.mat(11, C.zinc, 0, 3);
    g.lathe([[r * 0.78, 0.003], [r, h - 0.015], [r * 1.04, h]], 12, { capB: false });
    g.mat(4, C.iron, 0); g.lathe([[r * 0.97, h - 0.005], [0.0, h - 0.005]], 6, {});
    fRoseBunch(g, 0, h - 0.01, 0, o.n || 4, r * 0.6, 0.32 + rnd() * 0.08, rnd);
  }
  function fVaseRoses(g, rnd, o) {
    o = o || {};
    g.mat(5, o.col || C.porcelain, 0, 2);
    g.lathe([[0.05, 0], [0.09, 0.12], [0.045, 0.24], [0.06, 0.29]], 12, { capB: false, crease: 70 });
    g.mat(4, [0.05, 0.06, 0.05], 0); g.lathe([[0.05, 0.27], [0, 0.27]], 6, {});
    fRoseBunch(g, 0, 0.27, 0, o.n || 5, 0.06, 0.24, rnd);
  }

  // ---- pianos ----
  function fUprightPiano(g, rnd) {
    const W = 1.48, Dp = 0.6, Hp = 1.28;
    g.mat(4, [0.06, 0.035, 0.03], 0, 1);
    g.box(-W / 2, 0.0, -Dp / 2, W / 2, 0.08, Dp / 2, 0, 4);                      // plinth
    g.box(-W / 2 + 0.051, 0.08, -Dp / 2, W / 2 - 0.051, 0.6, Dp / 2 - 0.18, 0, 4); // lower case
    g.box(-W / 2, 0.82, -Dp / 2, W / 2, Hp, Dp / 2 - 0.14, 0.014);               // upper case
    g.box(-W / 2 - 0.014, Hp, -Dp / 2 - 0.012, W / 2 + 0.014, Hp + 0.036, Dp / 2 - 0.115, 0.008); // beveled lid
    for (const s of [-1, 1]) g.box(s > 0 ? W / 2 - 0.05 : -W / 2, 0.08, -Dp / 2, s > 0 ? W / 2 : -W / 2 + 0.05, 0.82, Dp / 2, 0); // cheeks
    for (const s of [-1, 1]) g.box(s * 0.33 - 0.27, 0.16, Dp / 2 - 0.175, s * 0.33 + 0.27, 0.54, Dp / 2 - 0.158, 0.005, 16);
    g.box(-W / 2 + 0.051, 0.62, -Dp / 2 + 0.2, W / 2 - 0.051, 0.69, Dp / 2 - 0.02, 0.006);
    fKeyboard(g, 0, 0.69, Dp / 2 - 0.03, W - 0.14);
    g.box(-W / 2 + 0.051, 0.715, Dp / 2 - 0.18, W / 2 - 0.051, 0.82, Dp / 2 - 0.15, 0); // fallboard back (2mm above white keys)
    // gilt brass maker's nameplate & music desk clasps
    g.mat(11, C.gold, 0.04, 2);
    g.box(-0.18, 0.755, Dp / 2 - 0.146, 0.18, 0.782, Dp / 2 - 0.138, 0, 16);
    g.mat(4, [0.06, 0.035, 0.03], 0, 1);
    g.box(-0.42, 0.95, Dp / 2 - 0.135, 0.42, 1.14, Dp / 2 - 0.118, 0.004, 16);
    g.mat(11, C.brass, 0, 2);
    for (const s of [-1, 1]) g.box(s * 0.34 - 0.025, 0.95, Dp / 2 - 0.116, s * 0.34 + 0.025, 0.985, Dp / 2 - 0.104, 0, 16);
    g.mat(15, C.paper, 0.06, 3); g.push(); g.tr(0, 0.985, Dp / 2 - 0.108); g.rx(-0.12); g.box(-0.2, 0, 0, 0.2, 0.28, 0.005); g.pop();
    for (const s of [-1, 1]) {
      g.mat(11, C.brass, 0);
      g.tube([[s * 0.55, 1.0, Dp / 2 - 0.14], [s * 0.6, 1.08, Dp / 2 + 0.04]], 0.007, 4, { capS: false, capE: false });
      fBobeche(g, s * 0.6, 1.085, Dp / 2 + 0.04, 0.03);
      fCandle(g, s * 0.6, 1.09, Dp / 2 + 0.04, 0.12, 0.011, rnd() < 0.7);
    }
    // triple brass pedals + protective brass toe-plate
    g.mat(11, C.brass, 0, 2);
    g.box(-0.16, 0.015, Dp / 2 - 0.176, 0.16, 0.105, Dp / 2 - 0.168, 0, 16);
    for (const x of [-0.085, 0.0, 0.085]) g.box(x - 0.018, 0.04, Dp / 2 - 0.168, x + 0.018, 0.058, Dp / 2 - 0.065, 0.003);
  }
  function fKeyboard(g, cx, y, zFront, w) {
    const n = 28, kw = w / n;
    g.mat(15, C.porcelain, 0.05, 6);
    g.box(cx - w / 2, y, zFront - 0.15, cx + w / 2, y + 0.022, zFront, 0, 4);
    g.mat(4, C.ebony, 0, 4);
    const pat = [1, 1, 0, 1, 1, 1, 0];
    for (let i = 0; i < n - 1; i++) {
      const x = cx - w / 2 + (i + 1) * kw;
      if (pat[(i + 5) % 7]) g.box(x - kw * 0.28, y + 0.0225, zFront - 0.15, x + kw * 0.28, y + 0.035, zFront - 0.055, 0, 4);
    }
  }
  function fGrandPiano(g, rnd) {
    // outline in (x, zz) with keyboard edge at zz=0, tail toward -zz.  Prism extruded along y.
    const out = [];
    out.push([-0.74, 0.0], [0.74, 0.0], [0.74, -0.32]);
    for (let k = 1; k <= 6; k++) out.push(bez2([0.74, -0.32], [0.74, -0.95], [0.08, -0.95], [0.02, -1.6], k / 6));
    for (let k = 1; k <= 5; k++) out.push(bez2([0.02, -1.6], [-0.05, -2.0], [-0.62, -2.02], [-0.74, -1.72], k / 5));
    const xy = out.map((p) => [p[0], -p[1]]);
    g.push(); g.rx(-Math.PI / 2); // local z -> +y, local y -> -z
    g.mat(4, C.ebony, 0, 0.8);
    g.prism(xy, 0.60, 0.97, { smooth: 35 });
    g.pop();
    // cast-gold iron harp plate (cleanly 6mm above ebony rim at 0.976 -> zero z-fight!) + diagonal brass piano strings + lid hinges
    const inset = xy.map((p) => [p[0] * 0.90 - 0.005, p[1] * 0.92 + 0.05]);
    g.push(); g.rx(-Math.PI / 2);
    g.mat(11, C.gold, 0.04, 2); g.prism(inset, 0.975, 0.977, { sides: false, capB: false });
    g.pop();
    g.mat(11, C.brass, 0.05, 2);
    for (let si = 0; si < 9; si++) {
      const f = si / 8;
      const sx0 = lerp(-0.56, 0.36, f), sz0 = -0.24;
      const sx1 = lerp(-0.58, -0.08, f), sz1 = lerp(-1.72, -0.96, f);
      g.tube([[sx0, 0.980, sz0], [sx1, 0.980, sz1]], 0.0035, 4, { capS: false, capE: false });
    }
    // brass hinge straps along straight bass rim
    for (const hz of [-0.36, -1.24]) g.box(-0.748, 0.960, hz - 0.045, -0.730, 0.984, hz + 0.045, 0.003);
    // lid propped open, hinged on the straight bass side (x=-0.74)
    g.push(); g.tr(-0.74, 0.982, 0); g.rz(0.62); g.tr(0.74, 0, 0);
    g.rx(-Math.PI / 2);
    g.mat(4, C.ebony, 0, 0.8);
    g.prism(xy, 0.0, 0.022, { smooth: 35 });
    g.pop();
    // prop stick + brass socket collar
    g.mat(4, C.ebony, 0);
    {
      const ang = 0.62, px = 0.3;
      const topY = 0.982 + Math.tan(ang) * (px + 0.74) - 0.012;
      g.tube([[px, 0.978, -0.9], [px, topY, -0.9]], 0.011, 8, {});
      g.mat(11, C.brass, 0); g.cyl(px, 0.977, -0.9, 0.020, 0.026, 8, 'top');
    }
    // 12-sided legs with brass caster collars
    for (const [x, z] of [[-0.62, -0.12], [0.62, -0.12], [-0.5, -1.62]]) {
      g.push(); g.tr(x, 0, z);
      g.mat(4, C.ebony, 0);
      g.lathe([[0.045, 0.055], [0.056, 0.11], [0.042, 0.35], [0.075, 0.6]], 12, { capB: true });
      g.mat(11, C.brass, 0.04); g.lathe([[0.028, 0], [0.046, 0.055], [0.052, 0.072]], 12, { capB: true });
      g.pop();
    }
    // key bed, keyboard, cheek blocks, brass maker's inlay strip, music desk (offset +4mm from z=0 body front)
    g.mat(4, C.ebony, 0);
    g.box(-0.735, 0.62, 0.004, 0.735, 0.69, 0.3, 0.01, 16);
    for (const s of [-1, 1]) g.box(s > 0 ? 0.68 : -0.735, 0.69, 0.004, s > 0 ? 0.735 : -0.68, 0.79, 0.3, 0.01, 16);
    fKeyboard(g, 0, 0.69, 0.29, 1.34);
    g.box(-0.62, 0.715, 0.004, 0.62, 0.84, 0.025, 0, 16);
    g.mat(11, C.gold, 0.05, 2); g.box(-0.18, 0.765, 0.029, 0.18, 0.788, 0.034, 0, 16);
    g.mat(4, C.ebony, 0);
    g.push(); g.tr(0, 0.980, -0.05); g.rx(-0.25); g.box(-0.42, 0, -0.012, 0.42, 0.26, 0.012, 0);
    g.mat(15, C.paper, 0.06, 3); g.box(-0.21, 0.03, 0.015, 0.21, 0.29, 0.02); g.pop();
    // pedal lyre + twin brass pedal rods
    g.mat(4, C.ebony, 0);
    g.box(-0.1, 0.05, -0.28, 0.1, 0.62, -0.22, 0.01);
    g.mat(11, C.brass, 0);
    for (const x of [-0.06, 0, 0.06]) {
      g.box(x - 0.012, 0.05, -0.22, x + 0.012, 0.066, -0.095, 0.003);
      g.cyl(x, 0.066, -0.21, 0.005, 0.55, 6, false);
    }
    // candelabra seated squarely on the flat treble case/plate (clear of rim, music desk, and open lid)
    fCandelabra(g, rnd, 0.58, 0.978, -0.26, 3, 0.14);
    // sculpted mahogany & brass pyramid metronome + stacked Chopin sheet music folios on treble case plate
    g.push(); g.tr(0.24, 0.978, -0.15); g.ry(-0.22);
    g.mat(6, C.mahogany, 0, 1.8);
    g.lathe([[0.072, 0.0], [0.056, 0.12], [0.022, 0.24], [0.0, 0.255]], 4, { a0: Math.PI * 0.25, a1: Math.PI * 0.25 + TAU, crease: 35 });
    g.mat(11, C.brass, 0.04);
    g.box(-0.024, 0.03, 0.042, 0.024, 0.20, 0.052, 0, 16);
    g.push(); g.tr(0, 0.04, 0.055); g.rz(0.18); g.box(-0.004, 0, 0, 0.004, 0.18, 0.004, 0);
    g.box(-0.012, 0.11, -0.002, 0.012, 0.135, 0.006, 0); g.pop();
    g.pop();
    // stacked sheet music folios on piano
    for (let sm = 0; sm < 4; sm++) {
      g.push(); g.tr(0.32, 0.978 + sm * 0.013, -0.52); g.ry(0.12 + (sm - 1.5) * 0.09);
      g.mat(sm === 3 ? 10 : 15, sm === 3 ? C.crimson : C.paper, 0.05, 3);
      g.box(-0.125, 0, -0.165, 0.125, 0.012, 0.165, 0.002, 4);
      g.pop();
    }
  }
  function fCandelabra(g, rnd, x, y, z, arms, span) {
    g.push(); g.tr(x, y, z);
    g.mat(11, C.brass, 0);
    g.lathe([[0.06, 0], [0.03, 0.03], [0.014, 0.12], [0.01, 0.22], [0.02, 0.26]], 12, { capB: true });
    const tips = [[0, 0.28, 0]];
    for (let i = 0; i < arms - 1; i++) {
      const side = i % 2 ? -1 : 1, rr = span * (1 + (i >> 1) * 0.6);
      g.tube([[0, 0.2, 0], [side * rr * 0.5, 0.17, 0], [side * rr, 0.25, 0]], 0.007, 6, {});
      tips.push([side * rr, 0.255, 0]);
    }
    for (const t of tips) { fBobeche(g, t[0], t[1], t[2], 0.028); fCandle(g, t[0], t[1] + 0.004, t[2], 0.16, 0.0105, true); }
    g.pop();
  }
  function fPianoBench(g, w, o) {
    o = o || {};
    g.mat(4, C.ebony, 0);
    for (const [x, z] of [[-w / 2 + 0.05, -0.13], [w / 2 - 0.05, -0.13], [-w / 2 + 0.05, 0.13], [w / 2 - 0.05, 0.13]]) {
      g.push(); g.tr(x, 0, z); g.lathe([[0.018, 0], [0.024, 0.10], [0.024, 0.42]], 12, {}); g.pop();
    }
    g.box(-w / 2, 0.40, -0.17, w / 2, 0.44, 0.17, 0);
    g.mat(10, o.fabric || C.umber, 0, 2); g.box(-w / 2 + 0.02, 0.44, -0.15, w / 2 - 0.02, 0.48, 0.15, 0.016, 4);
  }

  // ---- bookcases ----
  // wall-backed bookcase: width w, height h, depth dp.  Back panel shows the 4-tier book texture
  // (layer 13), geometric shelves align with the painted shelf boards.
  function fBookcase(g, rnd, w, h, dp, o) {
    o = o || {};
    const wood = o.wood || [0.58, 0.40, 0.26];
    const base = 0.12, top = h - 0.14;
    const tiers = Math.max(4, Math.round((top - base) / 0.42));
    const tierH = (top - base) / tiers;
    // Use sculpted CC0 Poly Haven wooden_bookshelf_worn + crisp L13 book-spine rows seated strictly inside shelf clear spans
    const sx = w / 1.365, sy = h / 2.05, sz = dp / 0.574;
    g.push(); g.sc(sx, sy, sz);
    if (emitCC0(g, 'bookshelf', { layer: 6, color: wood })) {
      const shelves = [
        [0.109, 0.320], [0.391, 0.600], [0.669, 0.890],
        [0.956, 1.200], [1.270, 1.585], [1.655, 1.970]
      ];
      const uOff = o.uOff || 0;
      for (let k = 0; k < shelves.length; k++) {
        const y0 = shelves[k][0], y1 = shelves[k][1];
        const fill = 0.82 + rnd() * 0.14;
        const x1 = -0.57 + 1.14 * fill;
        g.mat(13, [1, 1, 1], 0, 1.6);
        g.uvFn = (p) => [(p[0] + uOff + k * 0.31) * 0.95, ((p[1] - y0) / Math.max(0.15, y1 - y0)) * 0.25 + (k % 4) * 0.25];
        g.box(-0.57, y0, -0.095, x1, y1 - 0.018, 0.145, 0, 4 | 16);
      }
      g.uvFn = null;
      g.pop();
      return { tierH, base };
    }
    g.pop();
    g.mat(6, wood, 0, 1.4);
    g.box(-w / 2, 0, -dp / 2, w / 2, base, dp / 2 + 0.01, 0.008, 4);               // beveled plinth (flush X)
    g.box(-w / 2, top, -dp / 2, w / 2, h - 0.06, dp / 2 + 0.02, 0.008);            // beveled frieze (flush X)
    g.box(-w / 2, h - 0.06, -dp / 2, w / 2, h, dp / 2 + 0.05, 0.012);              // beveled cornice (flush X, zero overlap with neighbors)
    g.box(-w / 2, base, -dp / 2, -w / 2 + 0.035, top, dp / 2, 0.004);              // sides
    g.box(w / 2 - 0.035, base, -dp / 2, w / 2, top, dp / 2, 0.004);
    // molded pilaster front reeds & gilded brass capital bands on left/right stiles (strictly flush X -> zero neighbor overlap)
    g.mat(11, C.brass, 0.03, 2.2);
    for (const sx2 of [-1, 1]) {
      const px0 = sx2 < 0 ? -w / 2 + 0.004 : w / 2 - 0.031;
      const px1 = sx2 < 0 ? -w / 2 + 0.031 : w / 2 - 0.004;
      g.box(px0, top - 0.055, dp / 2 + 0.002, px1, top - 0.012, dp / 2 + 0.014, 0, 16);
      g.box(px0, base + 0.012, dp / 2 + 0.002, px1, base + 0.045, dp / 2 + 0.012, 0, 16);
    }
    // back with book texture (v aligned to tiers: one texture tile = 4 tiers; slender book spine proportion)
    g.mat(13, [1, 1, 1], 0);
    const bw = w - 0.07;
    g.push(); g.tr(0, base, -dp / 2 + 0.022);
    const tileH = tierH * 4, tileW = tileH * 0.68;
    const pts = [[-bw / 2, 0, 0], [bw / 2, 0, 0], [bw / 2, top - base, 0], [-bw / 2, top - base, 0]];
    const uvs = pts.map((p) => [(p[0] + (o.uOff || 0)) / tileW, p[1] / tileH]);
    const A = [...pts[0], 0, 0, 1, ...uvs[0]], B = [...pts[1], 0, 0, 1, ...uvs[1]], Cc = [...pts[2], 0, 0, 1, ...uvs[2]], D = [...pts[3], 0, 0, 1, ...uvs[3]];
    g.triV(A, B, Cc); g.triV(A, Cc, D);
    g.pop();
    // shelves aligned to painted boards (board = bottom 13.5% of each tier) with chamfered front lip & brass catalog label plates
    for (let k = 1; k < tiers; k++) {
      const y = base + k * tierH;
      const shH = tierH * 0.135;
      g.mat(6, wood, 0, 1.4);
      g.box(-w / 2 + 0.036, y, -dp / 2 + 0.026, w / 2 - 0.036, y + shH, dp / 2, 0.006, 1 | 2 | 16);
      g.mat(11, C.brass, 0.03, 2.5);
      g.box(-0.075, y + shH * 0.22, dp / 2 + 0.003, 0.075, y + shH * 0.78, dp / 2 + 0.011, 0, 16);
    }
    // accent 3D leather books standing proud in front of the POM book rows
    const pal = [[0.48, 0.13, 0.14], [0.14, 0.29, 0.2], [0.15, 0.2, 0.34], [0.5, 0.29, 0.15], [0.64, 0.54, 0.39], [0.39, 0.16, 0.24]];
    for (let k = 1; k < tiers; k++) {
      if (rnd() < 0.80) continue;
      const y = base + k * tierH + tierH * 0.135;
      let x = -w / 2 + 0.06 + rnd() * Math.max(0.05, w - 0.38);
      const nb = 2 + ((rnd() * 2) | 0);
      const lean = rnd() < 0.4;
      for (let i = 0; i < nb; i++) {
        const bwid = 0.028 + rnd() * 0.022, bh = tierH * (0.58 + rnd() * 0.22), bd = Math.min(dp - 0.07, 0.17 + rnd() * 0.05);
        if (x + bwid > w / 2 - 0.06) break;
        g.mat(15, pick(rnd, pal), 0, 3);
        if (lean && i === nb - 1) {
          g.push(); g.tr(x, y, dp / 2 - 0.02 - bd / 2); g.rz(-0.3); g.box(0, 0, -bd / 2, bwid, bh, bd / 2, 0, 4); g.pop();
        } else {
          g.box(x, y, dp / 2 - 0.015 - bd, x + bwid, y + bh, dp / 2 - 0.015, 0, 4);
        }
        x += bwid + 0.004;
      }
    }
    return { tierH, base };
  }
  function fLadder(g, h, lean) {
    const ang = Math.atan2(lean, 1);
    const len = h / Math.cos(ang);
    g.push(); g.rx(-ang);
    g.mat(6, C.walnut, 0, 1.4);
    for (const s of [-1, 1]) g.box(s * 0.22 - 0.022, 0.01, -0.032, s * 0.22 + 0.022, len, 0.032, 0);
    for (let y = 0.30; y < len - 0.1; y += 0.32) { g.push(); g.tr(-0.2, y, 0); g.rz(-Math.PI / 2); g.lathe([[0.016, 0], [0.016, 0.4]], 8, {}); g.pop(); }
    g.mat(11, C.brass, 0);
    for (const s of [-1, 1]) { g.push(); g.tr(s * 0.22, len - 0.02, -0.02); g.tube([[0, 0, 0], [0, 0.06, -0.04], [0, 0.04, -0.07]], 0.008, 6, {}); g.pop(); }
    g.pop();
  }
  function fGlobe(g) {
    g.mat(6, C.walnut, 0, 1.5);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3; g.tube([[Math.cos(a) * 0.08, 0.5, Math.sin(a) * 0.08], [Math.cos(a) * 0.24, 0.02, Math.sin(a) * 0.24]], 0.02, 12, {}); }
    g.push(); g.tr(0, 0.5, 0); g.lathe([[0.1, 0], [0.12, 0.03], [0.05, 0.08]], 12, { capB: true }); g.pop();
    g.mat(15, [0.62, 0.52, 0.32], 0.0, 2); g.sphere(0, 0.82, 0, 0.24, 16, 10);
    g.mat(11, C.brass, 0);
    const mer = []; for (let k = 0; k < 16; k++) { const a = TAU * k / 16; mer.push([Math.cos(a) * 0.26, 0.82 + Math.sin(a) * 0.26, 0]); }
    g.push(); g.tr(0, 0.82, 0); g.rz(0.41); g.tr(0, -0.82, 0); g.tube(mer, 0.008, 5, { loop: true }); g.pop();
  }

  // ---- fireplace (wall-backed, back at z=-0.3; strictly disjoint layers, zero z-fighting) ----
  function fFireplace(g, rnd, H) {
    const zB = -0.3, zF = 0.3;
    g.mat(5, [0.2, 0.2, 0.22], 0, 1.4); g.box(-1.0, 0, zB, 1.0, 0.04, zF + 0.32, 0.01, 4);      // hearth slab
    g.mat(5, [0.93, 0.91, 0.88], 0, 1.2);
    g.box(-0.85, 0.04, zB, -0.5, 1.06, zF - 0.06, 0, 4);                                        // jambs
    g.box(0.5, 0.04, zB, 0.85, 1.06, zF - 0.06, 0, 4);
    g.box(-0.498, 0.86, zB, 0.498, 1.06, zF - 0.06, 0);                                         // lintel
    g.box(-0.9, 1.06, zB, 0.9, 1.12, zF - 0.02, 0, 4);                                          // under-mantel frieze
    g.box(-0.95, 1.12, zB, 0.95, 1.18, zF + 0.02, 0.012, 4);                                    // mantel shelf
    for (const s of [-1, 1]) { g.box(s * 0.675 - 0.12, 0.08, zF - 0.056, s * 0.675 + 0.12, 1.02, zF - 0.035, 0, 16); } // pilaster faces
    // firebox (sooty, strictly inset inside jambs & lintel)
    g.mat(1, [0.12, 0.1, 0.09], 0, 1.4);
    g.box(-0.494, 0.042, zB + 0.004, 0.494, 0.856, zB + 0.04, 0, 4);
    g.box(-0.494, 0.042, zB + 0.042, -0.468, 0.856, zF - 0.062, 0, 4);
    g.box(0.468, 0.042, zB + 0.042, 0.494, 0.856, zF - 0.062, 0, 4);
    g.box(-0.466, 0.828, zB + 0.042, 0.466, 0.856, zF - 0.062, 0, 4);
    // grate + logs + embers
    g.mat(4, C.iron, 0);
    for (let i = 0; i < 4; i++) { const x = -0.21 + i * 0.14; g.box(x - 0.008, 0.13, zB + 0.1, x + 0.008, 0.155, zF - 0.14, 0); }
    g.box(-0.26, 0.042, zF - 0.16, 0.26, 0.155, zF - 0.14, 0, 4);
    g.mat(6, [0.22, 0.12, 0.07], 0.0, 2);
    for (const [x, a] of [[-0.12, 0.25], [0.12, -0.2]]) { g.push(); g.tr(x, 0.2, zB + 0.2); g.ry(a); g.rz(Math.PI / 2); g.tr(0, -0.22, 0); g.lathe([[0.055, 0], [0.06, 0.44]], 8, { capB: true, capT: true }); g.pop(); }
    g.mat(15, C.ember, 3.8, 2);
    g.box(-0.24, 0.158, zB + 0.1, 0.24, 0.175, zB + 0.32, 0);
    // mantel garniture
    fMantelClock(g, 0, 1.18, zB + 0.17);
    for (const sx of [-0.7, 0.7]) {
      g.mat(11, C.brass, 0);
      g.push(); g.tr(sx, 1.18, zB + 0.17); g.lathe([[0.055, 0], [0.016, 0.08], [0.012, 0.2], [0.03, 0.23]], 10, { capB: false }); g.pop();
      fCandle(g, sx, 1.41, zB + 0.17, 0.15, 0.011, true);
    }
    // gilt mirror above
    g.push(); g.tr(0, 1.75, zB + 0.005); fGiltFrame(g, 1.1, 0.9, 0.07, true); g.pop();
    return [0, 0.35, zB + 0.35];
  }
  function fMantelClock(g, x, y, z) {
    g.push(); g.tr(x, y, z);
    g.mat(5, [0.12, 0.11, 0.1], 0, 2); g.box(-0.16, 0, -0.06, 0.16, 0.05, 0.06, 0); g.box(-0.11, 0.05, -0.05, 0.11, 0.26, 0.05, 0.01);
    g.mat(11, C.gold, 0); g.push(); g.tr(0, 0.16, 0.052); g.rx(Math.PI / 2); g.lathe([[0.068, 0], [0.062, 0.012]], 14, {}); g.pop();
    g.mat(15, C.porcelain, 0.15, 3); g.push(); g.tr(0, 0.16, 0.058); g.rx(Math.PI / 2); g.lathe([[0.058, 0], [0.0, 0.0]], 14, {}); g.pop();
    g.mat(4, C.ebony, 0); g.box(-0.003, 0.16, 0.061, 0.003, 0.205, 0.065, 0, 16); g.box(-0.003, 0.156, 0.061, 0.032, 0.163, 0.065, 0, 16);
    g.pop();
  }
  // Museum-grade Venetian gilt wall piece centred at origin on plane z=0 facing +z.
  // variant: 'mirror' (beveled antique mercury glass), 'tapestry' (plush L10 velvet + gilt medallion),
  //          'relief' (carved Venetian alabaster bas-relief), 'chiaroscuro' (glazed Old Master nocturne), 'retable' (Byzantine gold-leaf altar panel)
  function fGiltFrame(g, w, h, fw, mirror, rnd, variant) {
    const mode = variant || (mirror ? 'mirror' : (rnd ? pick(rnd, ['mirror', 'tapestry', 'relief', 'chiaroscuro']) : 'mirror'));
    if (mode === 'chiaroscuro') {
      const fx = (w + fw * 1.4) / 0.8055, fy = (h + fw * 1.4) / 0.62;
      if (emitCC0(g, 'picture_frame', { layer: 25, color: [0.88, 0.72, 0.38], y: -0.31 * fy, z: 0.028, sx: fx, sy: fy, sz: 1.6, groundZero: false })) {
        fChiaroscuroCanvas(g, 0.62 * fx, 0.45 * fy, rnd || (() => 0.3), false, 0.028);
        return;
      }
    }
    g.mat(11, C.gold, 0.03, 3);
    const d = 0.058;
    const prof = [[0, 0.018], [fw * 0.25, 0.036], [fw * 0.48, d], [fw * 0.78, 0.038], [fw, 0.002]];
    g.moulding([[-w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]], true, prof);
    // Corner baroque gilt acanthus bosses proud of frame crest (0 z-fight)
    const bs = fw * 0.48;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const cx = sx * (w * 0.5 + fw * 0.48), cy = sy * (h * 0.5 + fw * 0.48);
      g.box(cx - bs * 0.5, cy - bs * 0.5, d, cx + bs * 0.5, cy + bs * 0.5, d + 0.010, 0, 16);
    }
    const slipW = Math.min(0.024, fw * 0.32);
    const iw = w * 0.5 - slipW, ih = h * 0.5 - slipW;
    // Dark antique walnut inner rebate slip
    g.mat(6, C.darkOak, 0, 1.8);
    g.moulding([[-iw, -ih], [-iw, ih], [iw, ih], [iw, -ih]], true, [[0, 0.024], [slipW, 0.020]]);

    if (mode === 'mirror') {
      // Beveled antique Venetian mercury-glass mirror (sloped mitered bevel border + subtle candlelit specular center)
      const bw = Math.min(0.046, iw * 0.16, ih * 0.16);
      const zOut = 0.022, zIn = 0.030;
      const ox = iw, oy = ih, ix = iw - bw, iy = ih - bw;
      g.mat(11, [0.54, 0.57, 0.62], 0.03, 1.5);
      g.quad([-ox, -oy, zOut], [ox, -oy, zOut], [ix, -iy, zIn], [-ix, -iy, zIn], [0, -0.22, 0.975]);
      g.quad([ox, oy, zOut], [-ox, oy, zOut], [-ix, iy, zIn], [ix, iy, zIn], [0, 0.22, 0.975]);
      g.quad([-ox, oy, zOut], [-ox, -oy, zOut], [-ix, -iy, zIn], [-ix, iy, zIn], [-0.22, 0, 0.975]);
      g.quad([ox, -oy, zOut], [ox, oy, zOut], [ix, iy, zIn], [ix, -iy, zIn], [0.22, 0, 0.975]);
      const V = (x, y) => [x, y, zIn, 0, 0, 1, (x + ix) / (2 * ix), (y + iy) / (2 * iy)];
      const cTL = [0.48, 0.49, 0.52], cTR = [0.40, 0.43, 0.47], cBL = [0.35, 0.38, 0.42], cBR = [0.29, 0.32, 0.37];
      triCol(g, V(-ix, -iy), V(ix, -iy), V(ix, iy), cBL, cBR, cTR, 11, 0.025);
      triCol(g, V(-ix, -iy), V(ix, iy), V(-ix, iy), cBL, cTR, cTL, 11, 0.025);
    } else if (mode === 'tapestry') {
      // Framed Venetian velvet damask wall hanging (metric L10 velvet weave + gilt fillet + 3D Venetian rosette crest)
      const tCol = rnd ? pick(rnd, [[0.25, 0.08, 0.085], [0.09, 0.18, 0.13], [0.09, 0.12, 0.20], [0.34, 0.25, 0.13]]) : [0.25, 0.08, 0.085];
      g.mat(10, tCol, 0, pbrUV(10, 0.45, 1.0));
      g.quad([-iw, -ih, 0.020], [iw, -ih, 0.020], [iw, ih, 0.020], [-iw, ih, 0.020], [0, 0, 1]);
      // Inner gilded filigree border bars (14mm proud -> zero z-fight)
      const ins = Math.min(0.055, iw * 0.18, ih * 0.18), bar = 0.014;
      const ux0 = -iw + ins, ux1 = iw - ins, uy0 = -ih + ins, uy1 = ih - ins;
      g.mat(11, C.gold, 0.04, 3);
      if (ux1 - ux0 > 0.14 && uy1 - uy0 > 0.14) {
        g.box(ux0, uy1 - bar, 0.020, ux1, uy1, 0.034, 0, 16);
        g.box(ux0, uy0, 0.020, ux1, uy0 + bar, 0.034, 0, 16);
        g.box(ux0, uy0 + bar + 0.001, 0.020, ux0 + bar, uy1 - bar - 0.001, 0.034, 0, 4 | 8 | 16);
        g.box(ux1 - bar, uy0 + bar + 0.001, 0.020, ux1, uy1 - bar - 0.001, 0.034, 0, 4 | 8 | 16);
      }
      // Central 3D carved gilt Venetian rosette medallion
      const mr = Math.min(iw, ih) * 0.34;
      if (mr > 0.06) {
        g.push(); g.tr(0, 0, 0.020); g.rx(Math.PI * 0.5);
        g.lathe([[mr, 0], [mr, 0.014], [mr * 0.72, 0.020], [mr * 0.45, 0.016], [mr * 0.28, 0.028], [0, 0.032]], 12, { capB: false, crease: 50 });
        g.pop();
      }
    } else if (mode === 'relief') {
      // Carved Venetian alabaster & gilt architectural bas-relief plaque (real 3D sculpture catching lantern light!)
      g.mat(10, [0.10, 0.085, 0.075], 0, pbrUV(10, 0.45, 1.0));
      g.quad([-iw, -ih, 0.018], [iw, -ih, 0.018], [iw, ih, 0.018], [-iw, ih, 0.018], [0, 0, 1]);
      const ins = Math.min(0.045, iw * 0.15, ih * 0.15), bw = 0.022;
      const rx0 = -iw + ins, rx1 = iw - ins, ry0 = -ih + ins, ry1 = ih - ins;
      g.mat(15, [0.80, 0.76, 0.68], 0.02, pbrUV(15, 1.20, 1.0));
      if (rx1 - rx0 > 0.16 && ry1 - ry0 > 0.16) {
        g.box(rx0, ry1 - bw, 0.018, rx1, ry1, 0.036, 0, 16);
        g.box(rx0, ry0, 0.018, rx1, ry0 + bw, 0.036, 0, 16);
        g.box(rx0, ry0 + bw + 0.001, 0.018, rx0 + bw, ry1 - bw - 0.001, 0.036, 0, 4 | 8 | 16);
        g.box(rx1 - bw, ry0 + bw + 0.001, 0.018, rx1, ry1 - bw - 0.001, 0.036, 0, 4 | 8 | 16);
      }
      const cr = Math.min(iw, ih) * 0.46;
      if (cr > 0.08) {
        g.push(); g.tr(0, 0, 0.018); g.rx(Math.PI * 0.5);
        g.lathe([[cr, 0], [cr, 0.016], [cr * 0.80, 0.024], [cr * 0.58, 0.018], [cr * 0.42, 0.032], [cr * 0.20, 0.036], [0, 0.034]], 14, { capB: false, crease: 45 });
        g.pop();
        g.mat(11, C.gold, 0.05);
        g.push(); g.tr(0, 0, 0.052); g.rx(Math.PI * 0.5);
        g.lathe([[cr * 0.22, 0], [cr * 0.18, 0.012], [0, 0.018]], 10, { capB: false });
        g.pop();
      }
    } else {
      // Old Master Chiaroscuro Atmospheric Nocturne / Retable Gold-Leaf Panel (ZERO clipart silhouettes!)
      fChiaroscuroCanvas(g, iw * 2, ih * 2, rnd || (() => 0.3), mode === 'retable');
      // Brushed-brass museum plaque centered on bottom gilt rail
      const pw = Math.min(0.14, w * 0.26);
      g.mat(11, C.brass, 0.03);
      g.box(-pw * 0.5, -h * 0.5 - fw * 0.66, d - 0.004, pw * 0.5, -h * 0.5 - fw * 0.30, d + 0.010, 0, 16);
    }
  }
  // Painterly Old Master chiaroscuro glazed oil canvas (single smooth mesh on z=0.020 -> 0.00 m² z-fight, ZERO clipart!)
  function fChiaroscuroCanvas(g, w, h, rnd, isRetable, zOverride) {
    const hw = w * 0.5, hh = h * 0.5, z0 = zOverride !== undefined ? zOverride : 0.020;
    const mixC = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
    const pal = isRetable
      ? { edge: [0.06, 0.025, 0.025], mid: [0.24, 0.14, 0.06], glow: [0.58, 0.44, 0.18], fx: 0, fy: 0.18, em: 0.10 }
      : pick(rnd, [
          { edge: [0.04, 0.032, 0.028], mid: [0.16, 0.11, 0.065], glow: [0.42, 0.28, 0.14], fx: -0.15, fy: 0.12, em: 0.05 }, // Rembrandt amber umber
          { edge: [0.035, 0.045, 0.065], mid: [0.11, 0.14, 0.18], glow: [0.34, 0.30, 0.22], fx: 0.12, fy: 0.20, em: 0.05 },  // Venetian twilight lagoon mist
          { edge: [0.055, 0.028, 0.030], mid: [0.18, 0.09, 0.075], glow: [0.38, 0.24, 0.16], fx: 0.0, fy: 0.14, em: 0.05 }   // Titian crimson chiaroscuro
        ]);
    const nx = isRetable ? 6 : 4, ny = isRetable ? 6 : 4;
    const colAt = (u, v) => {
      const d = Math.hypot((u - pal.fx) * 0.95, (v - pal.fy) * 0.85);
      const wave = Math.sin(u * 2.4 + v * 1.7) * 0.06;
      const gT = Math.exp(-d * d * 2.35);
      const mT = clamp(1.0 - d * 0.82 + wave, 0, 1);
      return mixC(mixC(pal.edge, pal.mid, mT), pal.glow, gT * 0.85);
    };
    const V = (x, y) => [x, y, z0, 0, 0, 1, (x + hw) / w, (y + hh) / h];
    for (let j = 0; j < ny; j++) {
      const v0 = -1 + 2 * j / ny, v1 = -1 + 2 * (j + 1) / ny;
      const y0 = v0 * hh, y1 = v1 * hh;
      for (let i = 0; i < nx; i++) {
        const u0 = -1 + 2 * i / nx, u1 = -1 + 2 * (i + 1) / nx;
        const x0 = u0 * hw, x1 = u1 * hw;
        const cBL = colAt(u0, v0), cBR = colAt(u1, v0), cTR = colAt(u1, v1), cTL = colAt(u0, v1);
        triCol(g, V(x0, y0), V(x1, y0), V(x1, y1), cBL, cBR, cTR, 15, pal.em);
        triCol(g, V(x0, y0), V(x1, y1), V(x0, y1), cBL, cTR, cTL, 15, pal.em);
      }
    }
    if (isRetable) {
      // Sculptural 3D antique-gold sanctuary cross & halo relief for Cathedral altarpiece (22mm proud -> 0 z-fight)
      const s = Math.min(hw, hh);
      g.mat(11, C.gold, 0.12, 2);
      g.box(-s * 0.07, -hh * 0.52, z0, s * 0.07, hh * 0.56, z0 + 0.022, 0, 16);
      g.box(-s * 0.36, hh * 0.14, z0, -s * 0.071, hh * 0.25, z0 + 0.022, 0, 16);
      g.box(s * 0.071, hh * 0.14, z0, s * 0.36, hh * 0.25, z0 + 0.022, 0, 16);
    }
  }
  // Carved walnut wall-mounted display shelf with theme-tailored 3D Venetian props (wall frame z=0, +z into room)
  function fWallDisplayShelf(g, rnd, w, theme) {
    const hw = w * 0.5;
    const shelfWood = [Math.min(0.65, C.walnut[0] * 1.25), Math.min(0.48, C.walnut[1] * 1.25), Math.min(0.34, C.walnut[2] * 1.25)];
    g.mat(6, shelfWood, 0, pbrUV(6, 1.55, 1.0));
    // Carved backboard (18mm proud -> 0 z-fight) + crown rail + cantilevered shelf plank + twin corbel brackets
    g.box(-hw, -0.14, 0.002, hw, 0.15, 0.020, 0, 16);
    g.box(-hw - 0.018, 0.15, 0.002, hw + 0.018, 0.185, 0.036, 0, 16);
    g.box(-hw - 0.020, -0.060, 0.020, hw + 0.020, -0.020, 0.22, 0, 16);
    for (const sx of [-hw * 0.66, hw * 0.66]) {
      g.box(sx - 0.024, -0.14, 0.020, sx + 0.024, -0.060, 0.18, 0, 8 | 16);
      g.box(sx - 0.020, -0.22, 0.020, sx + 0.020, -0.14, 0.11, 0, 8 | 16);
    }
    // Delicate antique-brass gallery guard rail along front lip
    g.mat(11, C.brass, 0.04);
    g.tube([[-hw + 0.02, 0.018, 0.205], [hw - 0.02, 0.018, 0.205]], 0.005, 5, {});
    for (const sx of [-hw + 0.02, 0, hw - 0.02]) g.cyl(sx, -0.020, 0.205, 0.005, 0.038, 5, false);

    // Theme-matched 3D curated props seated strictly at y = -0.018 (z in [0.06..0.16])
    const sy = -0.018;
    if (theme === 'flower_shop') {
      g.push(); g.tr(-hw * 0.56, sy, 0.11);
      g.mat(15, C.porcelain, 0.04, 2); g.lathe([[0.042, 0], [0.056, 0.07], [0.028, 0.15], [0.038, 0.18]], 8, { capB: false });
      fRose(g, 0, 0.21, 0, 0.9, 0.1); fRose(g, 0.03, 0.20, 0.02, 0.8, -0.2);
      g.pop();
      g.push(); g.tr(0.0, sy, 0.11);
      g.mat(5, [0.64, 0.38, 0.25], 0, 2); g.lathe([[0.048, 0], [0.064, 0.11], [0.070, 0.13]], 8, { capB: false });
      fRose(g, -0.02, 0.16, 0, 0.9, 0.15); fRose(g, 0.025, 0.17, 0.01, 0.85, -0.15);
      g.pop();
      g.push(); g.tr(hw * 0.56, sy, 0.11);
      g.mat(3, [0.22, 0.44, 0.26], 0.12, 2); g.lathe([[0.038, 0], [0.050, 0.08], [0.022, 0.17]], 8, { capB: false });
      fRose(g, 0, 0.20, 0, 0.85, 0.08);
      g.pop();
    } else if (theme === 'cafe' || theme === 'bacaro') {
      g.push(); g.tr(-hw * 0.55, sy, 0.11); fFiascoBottle(g, [0.16, 0.42, 0.18]); g.pop();
      g.push(); g.tr(-hw * 0.14, sy, 0.11); fFiascoBottle(g, [0.46, 0.14, 0.10]); g.pop();
      fCupSaucer(g, hw * 0.28, sy, 0.12);
      fCandle(g, hw * 0.62, sy, 0.11, 0.12, 0.012, true);
    } else if (theme === 'apothecary') {
      const fCols = [[0.16, 0.86, 0.44], [1.0, 0.60, 0.18], [0.22, 0.48, 0.96]];
      for (let i = 0; i < 3; i++) {
        g.push(); g.tr((-0.55 + i * 0.55) * hw, sy, 0.11);
        fAlembicFlask(g, fCols[i], 0.54, 0.18 + (i === 1 ? 0.04 : 0), 7);
        g.pop();
      }
    } else if (theme === 'watchmaker') {
      g.push(); g.tr(-hw * 0.25, sy, 0.11); fMantelClock(g, 0, 0, 0); g.pop();
      g.mat(11, C.brass, 0.05);
      g.push(); g.tr(hw * 0.52, sy + 0.09, 0.08); g.rx(Math.PI * 0.5); g.lathe([[0.08, -0.008], [0.08, 0.008], [0, 0.008]], 10, { capB: true }); g.pop();
    } else if (theme === 'mask_shop') {
      g.push(); g.tr(-hw * 0.35, sy, 0.11); fVenetianMaskStand(g, rnd() < 0.5 ? 'bauta' : 'moretta', 0.22); g.pop();
      const pCols = [C.gold, [0.76, 0.14, 0.12], [0.14, 0.26, 0.62]];
      for (let i = 0; i < 3; i++) {
        g.mat(15, pCols[i], 0.04, 2); g.cyl(hw * (0.15 + i * 0.26), sy, 0.11, 0.028, 0.082, 8, 'top');
        g.mat(6, C.darkOak, 0); g.cyl(hw * (0.15 + i * 0.26), sy + 0.082, 0.11, 0.022, 0.016, 8, 'top');
      }
    } else {
      // Library / bookshop / apartment / music_salon / guardhouse: antique bound volumes + candlestick + ceramic urn
      const bCols = [[0.42, 0.12, 0.12], [0.13, 0.25, 0.17], [0.14, 0.18, 0.30], [0.46, 0.30, 0.14]];
      for (let i = 0; i < 4; i++) {
        const bx = -hw * 0.68 + i * 0.046;
        const bh = 0.18 + (i % 2) * 0.035;
        g.mat(15, bCols[i], 0, 3);
        g.box(bx, sy, 0.05, bx + 0.038, sy + bh, 0.17, 0, 4);
      }
      g.push(); g.tr(hw * 0.20, sy, 0.11);
      g.mat(15, C.porcelain, 0.04, 2); g.lathe([[0.044, 0], [0.062, 0.08], [0.032, 0.16], [0.042, 0.19]], 8, { capB: false });
      g.pop();
      fCandle(g, hw * 0.62, sy, 0.11, 0.13, 0.012, true);
    }
  }
  // triangle with per-vertex colours (layer given)
  function triCol(g, a, b, c, ca, cb, cc, layer, em) {
    const start = g.vb.n;
    g.mat(layer, [1, 1, 1], em || 0.0, g.uvs);
    g.triV(a, b, c);
    const f = g.vb.f;
    if (g.vb.n - start !== STRIDE * 3) return;
    for (let k = 0; k < 3; k++) {
      const o = start + k * STRIDE;
      let col = ca;
      const wx = f[o], wy = f[o + 1], wz = f[o + 2];
      const pb = g.wpos(b[0], b[1], b[2]), pc = g.wpos(c[0], c[1], c[2]);
      if (Math.abs(wx - pb[0]) + Math.abs(wy - pb[1]) + Math.abs(wz - pb[2]) < 1e-5) col = cb;
      else if (Math.abs(wx - pc[0]) + Math.abs(wy - pc[1]) + Math.abs(wz - pc[2]) < 1e-5) col = cc;
      f[o + 14] = col[0]; f[o + 15] = col[1]; f[o + 16] = col[2];
    }
  }
  // Woven Persian/Venetian rug: strictly non-overlapping 4-strip border frame + center field at y=0.026 (0.00 m² z-fight!)
  function fRug(g, w, d, c1, c2) {
    const bw = Math.min(0.14, w * 0.12, d * 0.12);
    const y0 = 0.020, y1 = 0.026;
    const rugUV = pbrUV(10, 0.55, 1.0);
    g.mat(10, c2, 0, rugUV);
    g.box(-w / 2, y0, -d / 2, w / 2, y1, -d / 2 + bw, 0, 4);
    g.box(-w / 2, y0, d / 2 - bw, w / 2, y1, d / 2, 0, 4);
    g.box(-w / 2, y0, -d / 2 + bw, -w / 2 + bw, y1, d / 2 - bw, 0, 4);
    g.box(w / 2 - bw, y0, -d / 2 + bw, w / 2, y1, d / 2 - bw, 0, 4);
    g.mat(10, c1, 0, rugUV * 0.85);
    g.quad([-w / 2 + bw, y1, d / 2 - bw], [w / 2 - bw, y1, d / 2 - bw], [w / 2 - bw, y1, -d / 2 + bw], [-w / 2 + bw, y1, -d / 2 + bw], [0, 1, 0]);
  }
  function fPottedPlant(g, rnd, h) {
    g.mat(5, [0.62, 0.36, 0.24], 0, 2);
    g.lathe([[0.12, 0], [0.17, 0.30], [0.185, 0.34]], 14, { capB: true });
    g.mat(6, [0.12, 0.08, 0.05], 0); g.lathe([[0.17, 0.31], [0, 0.31]], 12, {});
    g.mat(6, [0.12, 0.3, 0.1], 0, 2);
    const n = 5;
    for (let i = 0; i < n; i++) {
      // keep horizontal reach strictly <= 0.32m so fronds never touch walls
      const a = TAU * i / n + rnd() * 0.35, el = 0.95 + rnd() * 0.38, L = Math.min(0.62, h * (0.48 + rnd() * 0.22));
      const ca = Math.cos(a), sa = Math.sin(a);
      const base = [ca * 0.02, 0.31, sa * 0.02];
      const tip = [ca * L * Math.cos(el), 0.31 + L * Math.sin(el), sa * L * Math.cos(el)];
      const mid = [(base[0] + tip[0]) / 2, (base[1] + tip[1]) / 2 + 0.05, (base[2] + tip[2]) / 2];
      const px = -sa * 0.055, pz = ca * 0.055;
      g.sheet(base, [mid[0] + px, mid[1], mid[2] + pz], tip, [mid[0] - px, mid[1], mid[2] - pz]);
    }
  }
  function fCoatRack(g, rnd) {
    g.mat(6, C.darkOak, 0, 1.5);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3; g.tube([[0, 0.3, 0], [Math.cos(a) * 0.18, 0.08, Math.sin(a) * 0.18], [Math.cos(a) * 0.26, 0.017, Math.sin(a) * 0.26]], 0.016, 12, {}); }
    g.push(); g.lathe([[0.03, 0.2], [0.025, 1.72], [0.04, 1.80], [0, 1.9]], 12, { crease: 60 }); g.pop();
    for (let k = 0; k < 4; k++) {
      const a = TAU * k / 4 + 0.4;
      g.tube([[0, 1.62, 0], [Math.cos(a) * 0.14, 1.66, Math.sin(a) * 0.14], [Math.cos(a) * 0.19, 1.74, Math.sin(a) * 0.19]], 0.012, 6, {});
    }
    if (rnd() < 0.8) {
      g.mat(7, [0.12, 0.12, 0.14], 0, 2);
      g.push(); g.tr(0.12, 1.06, 0.08); g.ry(0.4);
      g.lathe([[0.19, 0], [0.15, 0.35], [0.07, 0.6], [0.03, 0.62]], 12, { capB: false });
      g.pop();
    }
    g.mat(7, [0.06, 0.06, 0.07], 0, 3);
    g.push(); g.tr(-0.13, 1.74, -0.1); g.rz(0.3); g.lathe([[0.17, 0], [0.09, 0.02], [0.085, 0.11], [0, 0.135]], 12, { capB: true }); g.pop();
  }
  function fUmbrellaStand(g, rnd) {
    g.mat(11, C.brass, 0, 2);
    g.lathe([[0.13, 0], [0.12, 0.05], [0.12, 0.52], [0.135, 0.56]], 14, { capB: true });
    g.mat(4, [0.03, 0.03, 0.03], 0); g.lathe([[0.118, 0.5], [0, 0.5]], 12, {});
    const cols = [[0.05, 0.05, 0.06], [0.35, 0.05, 0.06], [0.08, 0.1, 0.2]];
    for (let i = 0; i < 3; i++) {
      const a = TAU * i / 3 + 0.3, ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.05;
      g.push(); g.tr(ox, 0.06, oz); g.rx(Math.sin(a) * 0.12); g.rz(-Math.cos(a) * 0.12);
      g.mat(7, cols[i], 0, 3);
      g.lathe([[0.006, 0], [0.034, 0.15], [0.008, 0.82]], 8, {});
      g.mat(6, C.darkOak, 0); g.tube([[0, 0.82, 0], [0, 0.95, 0], [0.04, 0.97, 0]], 0.009, 6, {});
      g.pop();
    }
  }
  function fConsoleMirror(g, rnd) {
    if (emitCC0(g, 'console_table', { layer: 6, color: [0.56, 0.38, 0.24], sx: 0.78, sy: 0.90, sz: 0.78, x: -0.028 })) {
      const topY = 0.92 * 0.90 + 0.002;
      g.push(); g.tr(0, 1.48, -0.175); fGiltFrame(g, 0.8, 0.95, 0.07, true); g.pop();
      g.push(); g.tr(-0.28, topY, 0.02); fOilLamp(g, true); g.pop();
      g.push(); g.tr(0.28, topY, 0.0); fVaseRoses(g, rnd, { n: 4 }); g.pop();
      return;
    }
    g.mat(6, C.walnut, 0, 1.4);
    for (const s of [-1, 1]) { g.push(); g.tr(s * 0.42, 0, 0.0); g.lathe([[0.02, 0], [0.026, 0.06], [0.02, 0.4], [0.026, 0.76]], 12, {}); g.pop(); }
    g.box(-0.5, 0.76, -0.18, 0.5, 0.82, 0.18, 0.012);
    g.box(-0.47, 0.66, -0.16, 0.47, 0.76, 0.14, 0);
    g.box(-0.42, 0.14, -0.015, 0.42, 0.18, 0.015, 0);
    g.push(); g.tr(0, 1.45, -0.175); fGiltFrame(g, 0.8, 0.95, 0.07, true); g.pop();
    g.push(); g.tr(0.28, 0.82, 0.0); fVaseRoses(g, rnd, { n: 4 }); g.pop();
  }
  function fMailboxes(g, cols, rows) {
    g.mat(6, C.walnut, 0, 1.4);
    const cw = 0.24, rh = 0.2;
    const W = cols * cw + 0.06, Hh = rows * rh + 0.06;
    g.box(-W / 2, 0, 0.002, W / 2, Hh, 0.16, 0.01, 16);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = -W / 2 + 0.03 + i * cw + cw / 2, y = 0.03 + j * rh + rh / 2;
      g.mat(11, C.brass, 0, 3);
      g.box(x - cw / 2 + 0.012, y - rh / 2 + 0.012, 0.162, x + cw / 2 - 0.012, y + rh / 2 - 0.012, 0.174, 0, 16);
      g.mat(4, C.ebony, 0); g.box(x - 0.05, y + 0.03, 0.176, x + 0.05, y + 0.042, 0.182, 0, 16);
      g.mat(15, C.paper, 0.05, 3); g.box(x - 0.035, y - 0.05, 0.176, x + 0.035, y - 0.02, 0.181, 0, 16);
    }
  }

  // ---- clocks & watchmaker ----
  // wall clock centred at origin on the wall plane (z=0), facing +z (multi-hand ornate dial + 12 Roman tick markers!)
  function fWallClock(g, rnd, r, o) {
    o = o || {};
    g.push();
    g.rx(Math.PI / 2); // lathe axis (y) -> +z
    g.mat(o.caseLayer || 6, o.caseCol || C.walnut, 0, 2);
    g.lathe([[r * 1.14, 0.002], [r * 1.04, 0.064]], 16, { capB: false, crease: 60 });
    g.pop();
    g.mat(11, C.brass, 0);
    g.push(); g.rx(Math.PI / 2); g.lathe([[r * 1.04, 0.058], [r * 0.96, 0.072]], 16, {}); g.pop();
    g.mat(15, C.porcelain, 0.14, 2);
    g.push(); g.rx(Math.PI / 2); g.lathe([[r * 0.96, 0.046], [0, 0.046]], 16, {}); g.pop();
    // Inner brass chapter ring + 12 crisp hour numerals/ticks
    g.mat(4, C.ebony, 0);
    for (let hr = 0; hr < 12; hr++) {
      const a = (hr / 12) * TAU;
      const isCard = (hr % 3 === 0);
      g.push(); g.tr(Math.sin(a) * r * 0.77, Math.cos(a) * r * 0.77, 0.049); g.rz(-a);
      g.box(isCard ? -r * 0.032 : -r * 0.018, -r * 0.08, 0, isCard ? r * 0.032 : r * 0.018, r * 0.08, 0.0025, 0, 16);
      g.pop();
    }
    // Hour, minute & delicate brass sweep-seconds hands + center brass boss (clean z-separation)
    const hh = rnd() * TAU, mm = rnd() * TAU, ss = rnd() * TAU;
    g.push(); g.tr(0, 0, 0.054); g.rz(-hh); g.box(-r * 0.034, -r * 0.08, 0, r * 0.034, r * 0.50, 0.003, 0, 16); g.pop();
    g.push(); g.tr(0, 0, 0.060); g.rz(-mm); g.box(-r * 0.022, -r * 0.10, 0, r * 0.022, r * 0.76, 0.003, 0, 16); g.pop();
    g.mat(11, C.gold, 0.06);
    g.push(); g.tr(0, 0, 0.066); g.rz(-ss); g.box(-r * 0.010, -r * 0.14, 0, r * 0.010, r * 0.80, 0.002, 0, 16); g.pop();
    g.push(); g.tr(0, 0, 0.069); g.rx(Math.PI / 2); g.lathe([[r * 0.055, 0], [0, 0.008]], 10, {}); g.pop();
  }
  function fRegulator(g, rnd) {
    // tall wall regulator clock, back on z=0
    g.mat(6, C.walnut, 0, 1.5);
    g.box(-0.2, -0.75, 0.002, 0.2, 0.25, 0.15, 0.01, 16);
    g.box(-0.24, 0.25, 0.002, 0.24, 0.32, 0.17, 0, 16);
    g.box(-0.22, -0.82, 0.002, 0.22, -0.75, 0.16, 0, 16);
    g.mat(11, C.brass, 0);
    g.push(); g.tr(0, -0.65, 0.07); g.box(-0.008, 0, -0.004, 0.008, 0.6, 0.004); g.pop();
    g.push(); g.tr(0, -0.62, 0.07); g.rx(Math.PI / 2); g.lathe([[0.07, -0.01], [0.075, 0], [0.07, 0.01]], 12, { capB: true, capT: true }); g.pop();
    g.push(); g.tr(0, 0.07, 0.152); fWallClock(g, rnd, 0.14, {}); g.pop();
  }
  function fGrandfatherClock(g, rnd) {
    if (emitCC0(g, 'grandfather_clock', { layer: 6, color: [0.54, 0.33, 0.22], sx: 0.96, sy: 1.0, sz: 0.96 })) return;
    g.mat(6, C.mahogany, 0, 1.4);
    g.box(-0.26, 0, -0.14, 0.26, 0.34, 0.14, 0, 4);
    g.box(-0.2, 0.34, -0.11, 0.2, 1.42, 0.11, 0);
    g.box(-0.24, 1.42, -0.14, 0.24, 1.48, 0.14, 0);
    g.box(-0.24, 1.48, -0.13, 0.24, 1.96, 0.13, 0.012);
    g.box(-0.26, 1.96, -0.15, 0.26, 2.02, 0.15, 0);
    g.box(-0.24, 2.02, -0.12, -0.06, 2.1, 0.12, 0); g.box(0.06, 2.02, -0.12, 0.24, 2.1, 0.12, 0);
    g.mat(11, C.gold, 0);
    for (const x of [-0.2, 0, 0.2]) { g.push(); g.tr(x, x === 0 ? 2.02 : 2.1, 0); g.lathe([[0.025, 0], [0.028, 0.035], [0.0, 0.1]], 6, {}); g.pop(); }
    g.mat(4, [0.03, 0.03, 0.03], 0); g.box(-0.12, 0.5, 0.110, 0.12, 1.3, 0.121, 0, 16);
    g.mat(11, C.brass, 0); g.box(-0.006, 0.75, 0.122, 0.006, 1.32, 0.129, 0, 16);
    g.push(); g.tr(0, 0.75, 0.134); g.rx(Math.PI / 2); g.lathe([[0.075, -0.005], [0.075, 0.005]], 12, { capB: true, capT: true }); g.pop();
    g.push(); g.tr(0, 1.72, 0.132); fWallClock(g, rnd, 0.17, { caseLayer: 11, caseCol: C.brass }); g.pop();
  }
  function fWorkbench(g, rnd, w) {
    g.mat(6, C.oak, 0, 1.4);
    g.box(-w / 2, 0.0, -0.32, -w / 2 + 0.06, 0.88, -0.26, 0, 4);
    g.box(w / 2 - 0.06, 0.0, -0.32, w / 2, 0.88, -0.26, 0, 4);
    g.box(-w / 2, 0, 0.22, -w / 2 + 0.06, 0.88, 0.28, 0, 4);
    g.box(w / 2 - 0.06, 0, 0.22, w / 2, 0.88, 0.28, 0, 4);
    g.box(-w / 2, 0.88, -0.34, w / 2, 0.94, 0.32, 0.012);
    // beveled brass anti-roll watchmaker's rim along left/right bench top edges
    g.mat(11, C.brass, 0.03, 2.2);
    g.box(-w / 2, 0.94, -0.30, -w / 2 + 0.024, 0.972, 0.30, 0.004, 4);
    g.box(w / 2 - 0.024, 0.94, -0.30, w / 2, 0.972, 0.30, 0.004, 4);
    g.mat(6, C.oak, 0, 1.4);
    g.box(-w / 2 + 0.06, 0.1, -0.3, w / 2 - 0.06, 0.13, 0.26, 0);
    // drawer bank with beveled walnut fronts & brass cup pulls
    g.box(w / 2 - 0.62, 0.48, -0.3, w / 2 - 0.08, 0.88, 0.27, 0);
    for (let i = 0; i < 3; i++) {
      const y = 0.52 + i * 0.12;
      g.mat(6, C.walnut, 0, 1.4); g.box(w / 2 - 0.6, y, 0.273, w / 2 - 0.1, y + 0.1, 0.289, 0.004, 16);
      g.mat(11, C.brass, 0.03);
      g.box(w / 2 - 0.41, y + 0.036, 0.290, w / 2 - 0.29, y + 0.064, 0.304, 0.003, 16);
    }
    // back board with brass rail & tool rack
    g.mat(6, C.oak, 0, 1.4); g.box(-w / 2, 0.94, -0.34, w / 2, 1.32, -0.3, 0);
    g.mat(11, C.brass, 0.03); g.box(-w / 2 + 0.12, 1.15, -0.298, w / 2 - 0.12, 1.172, -0.282, 0, 16);
    g.mat(4, C.iron, 0);
    for (let i = 0; i < 6; i++) { const x = -w / 2 + 0.22 + i * 0.11; g.box(x - 0.005, 1.0, -0.295, x + 0.005, 1.148, -0.285, 0, 16); }
    // precision brass watchmaker's lathe & vise on right end of bench
    g.push(); g.tr(w / 2 - 0.36, 0.94, 0.04);
    g.mat(4, C.iron, 0); g.box(-0.18, 0, -0.055, 0.18, 0.035, 0.055, 0.004, 4);
    g.mat(11, C.brass, 0.04, 2);
    g.box(-0.15, 0.035, -0.038, -0.09, 0.13, 0.038, 0.004);
    g.box(0.09, 0.035, -0.032, 0.14, 0.12, 0.032, 0.004);
    g.tube([[-0.12, 0.095, 0], [0.12, 0.095, 0]], 0.011, 8, {});
    g.push(); g.tr(-0.16, 0.095, 0); g.rz(Math.PI / 2); g.lathe([[0.048, -0.01], [0.048, 0.01]], 12, { capB: true, capT: true }); g.pop();
    g.pop();
    // jeweler's articulated brass magnifying desk lamp (twin scissor arms + brass hood + glowing lens)
    g.mat(11, C.brass, 0); g.cyl(-w / 2 + 0.3, 0.94, -0.18, 0.068, 0.032, 12);
    g.mat(4, C.iron, 0); g.cyl(-w / 2 + 0.3, 0.972, -0.18, 0.026, 0.04, 10);
    g.mat(11, C.brass, 0);
    g.tube([[-w / 2 + 0.3, 0.98, -0.18], [-w / 2 + 0.26, 1.24, -0.20], [-w / 2 + 0.36, 1.40, -0.04], [-w / 2 + 0.42, 1.32, 0.06]], 0.009, 6, {});
    g.tube([[-w / 2 + 0.32, 0.98, -0.16], [-w / 2 + 0.28, 1.23, -0.18], [-w / 2 + 0.38, 1.38, -0.02]], 0.006, 5, {});
    g.push(); g.tr(-w / 2 + 0.42, 1.28, 0.07); g.rx(0.24);
    g.mat(11, C.brass, 0); g.lathe([[0.095, -0.012], [0.105, 0.012], [0.088, 0.024]], 14, { capT: false });
    g.mat(3, [0.85, 0.95, 1.0], 0.55, 3); g.lathe([[0.086, 0.006], [0, 0.012]], 12, {});
    g.mat(3, [1.0, 0.92, 0.72], 2.2, 3); g.lathe([[0.092, 0.024], [0.032, 0.072]], 12, {});
    g.pop();
    // watch parts: brass discs, loupe, mat
    g.mat(10, [0.1, 0.25, 0.14], 0, 2); g.box(-0.3, 0.942, -0.2, 0.25, 0.948, 0.18, 0, 4);
    for (let i = 0; i < 5; i++) {
      g.mat(11, C.brass, 0);
      g.push(); g.tr(-0.24 + rnd() * 0.42, 0.95, -0.14 + rnd() * 0.26);
      const rr = 0.015 + rnd() * 0.022;
      g.lathe([[rr, 0], [rr, 0.005], [0, 0.005]], 10, {}); g.pop();
    }
    g.mat(4, C.ebony, 0); g.push(); g.tr(0.15, 0.95, 0.1); g.lathe([[0.016, 0], [0.018, 0.032]], 10, { capT: true }); g.pop();
  }
  function fDisplayCase(g, rnd, w) {
    g.mat(6, C.mahogany, 0, 1.4);
    g.box(-w / 2, 0, -0.3, w / 2, 0.86, 0.3, 0.01, 4);
    g.box(-w / 2 - 0.02, 0.86, -0.32, w / 2 + 0.02, 0.9, 0.32, 0.01);
    g.mat(10, C.navy, 0, 2); g.box(-w / 2 + 0.05, 0.903, -0.26, w / 2 - 0.05, 0.912, 0.26, 0, 4);
    for (let i = 0; i < 4; i++) {
      const px = -w / 2 + 0.20 + i * (w - 0.40) / 3;
      const pz = (i % 2 ? 0.08 : -0.08);
      g.mat(11, C.gold, 0);
      g.push(); g.tr(px, 0.915, pz);
      g.lathe([[0.032, 0], [0.030, 0.013], [0, 0.013]], 10, {});
      g.mat(15, C.porcelain, 0.12); g.lathe([[0.023, 0.018], [0, 0.018]], 10, {});
      g.mat(11, C.brass, 0); g.box(-0.004, 0.005, -0.042, 0.004, 0.014, -0.030, 0);
      g.pop();
    }
    g.mat(11, C.brass, 0);
    for (const [x, z] of [[-w / 2, -0.3], [w / 2, -0.3], [-w / 2, 0.3], [w / 2, 0.3]]) g.box(x - 0.012, 0.9, z - 0.012, x + 0.012, 1.18, z + 0.012, 0);
    g.box(-w / 2 - 0.012, 1.18, -0.312, w / 2 + 0.012, 1.2, -0.288, 0); g.box(-w / 2 - 0.012, 1.18, 0.288, w / 2 + 0.012, 1.2, 0.312, 0);
    g.box(-w / 2 - 0.012, 1.18, -0.288, -w / 2 + 0.012, 1.2, 0.288, 0); g.box(w / 2 - 0.012, 1.18, -0.288, w / 2 + 0.012, 1.2, 0.288, 0);
  }
  function fTowerGears(g, rnd) {
    g.mat(4, C.iron, 0);
    g.box(-0.7, 0.0, 0.002, 0.7, 0.06, 0.3, 0.008); g.box(-0.7, 1.3, 0.002, 0.7, 1.36, 0.3, 0.008);
    g.box(-0.7, 0.06, 0.002, -0.64, 1.3, 0.3, 0.008); g.box(0.64, 0.06, 0.002, 0.7, 1.3, 0.3, 0.008);
    const gears = [[-0.3, 0.75, 0.38, 20, 5], [0.22, 0.95, 0.24, 16, 4], [0.3, 0.42, 0.18, 12, 4], [-0.05, 0.3, 0.12, 10, 3]];
    for (const [x, y, r, teeth, spokes] of gears) {
      g.mat(11, C.brass, 0, 2);
      g.push(); g.tr(x, y, 0.17);
      // Outer geared brass rim ring + inner hub
      const rim = [];
      for (let s = 0; s < 20; s++) { const a = TAU * s / 20; rim.push([Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84, 0]); }
      g.tube(rim, r * 0.08, 6, { loop: true });
      g.push(); g.rx(Math.PI / 2);
      g.lathe([[r * 0.22, -0.015], [r * 0.22, 0.015], [0.025, 0.015], [0.025, 0.024], [0, 0.024]], 12, { capB: true, crease: 30 });
      g.pop();
      // Radial brass spokes
      for (let sp = 0; sp < spokes; sp++) {
        g.push(); g.rz(TAU * sp / spokes);
        g.box(-r * 0.045, r * 0.18, -0.010, r * 0.045, r * 0.82, 0.010, 0);
        g.pop();
      }
      // Crisp involute-tapered gear teeth around perimeter
      for (let k = 0; k < teeth; k++) {
        g.push(); g.rz(TAU * k / teeth);
        g.box(-r * 0.045, r * 0.88, -0.012, r * 0.045, r * 1.01, 0.012, 0.003);
        g.pop();
      }
      g.mat(4, C.iron, 0); g.push(); g.rx(Math.PI / 2); g.lathe([[0.012, -0.17], [0.012, 0.03]], 6, {}); g.pop();
      g.pop();
    }
    // Escapement anchor fork + pendulum bob
    g.mat(4, C.iron, 0);
    g.tube([[-0.46, 1.14, 0.21], [-0.30, 1.24, 0.21], [-0.14, 1.14, 0.21]], 0.014, 5, {});
    g.box(-0.02, 0.0, 0.2, 0.02, 0.75, 0.22, 0);
    g.mat(11, C.brass, 0); g.push(); g.tr(0, -0.05, 0.21); g.rx(Math.PI / 2); g.lathe([[0.095, -0.015], [0.095, 0.015]], 14, { capB: true, capT: true }); g.pop();
  }

  // ---- stairs ----
  function fStair(g, rnd, n, rise, tread, width) {
    g.mat(9, [0.86, 0.82, 0.74], 0, 1.0);
    for (let i = 0; i < n; i++) {
      const z1 = -i * tread, z0 = z1 - tread;
      g.box(0, 0, z0, width, (i + 1) * rise - 0.03, z1, 0, 4 | 16);
    }
    g.mat(6, C.oak, 0, 1.3);
    for (let i = 0; i < n; i++) {
      const z1 = -i * tread, z0 = z1 - tread;
      g.box(0, (i + 1) * rise - 0.03, z0, width + 0.03, (i + 1) * rise, z1 + 0.03, 0);
    }
    const L = n * tread;
    g.push(); g.tr(width + 0.01, 0, 0); g.ry(-Math.PI / 2);
    g.mat(6, C.walnut, 0, 1.3);
    g.prism([[0, 0], [0, rise * 0.6], [-L, n * rise + 0.05], [-L, n * rise - 0.25]], 0, 0.04, {});
    g.pop();
    g.mat(6, C.walnut, 0, 1.4);
    const railH = 0.9;
    for (let i = 0; i < n; i++) {
      const z = -i * tread - tread * 0.5, y = (i + 1) * rise;
      g.push(); g.tr(width - 0.05, y, z);
      g.lathe([[0.018, 0], [0.022, 0.10], [0.016, railH - 0.05]], 12, {});
      g.pop();
    }
    g.push(); g.tr(width - 0.05, 0, 0.12);
    g.box(-0.07, 0, -0.07, 0.07, 1.0, 0.07, 0.01, 4);
    g.lathe([[0.08, 1.0], [0.05, 1.08], [0.06, 1.15], [0, 1.2]], 12, { crease: 60 });
    g.pop();
    const rail = [[width - 0.05, 1.0, 0.1], [width - 0.05, rise + railH, -tread * 0.25], [width - 0.05, n * rise + railH, -L + tread * 0.25]];
    g.tube(rail, 0.032, 12, {});
  }

  // ---- crypt ----
  function fSarcophagus(g, rnd) {
    g.mat(5, [0.82, 0.82, 0.84], 0, 1.0);
    g.box(-0.62, 0, -1.25, 0.62, 0.16, 1.25, 0.02, 4);
    g.box(-0.5, 0.16, -1.12, 0.5, 0.84, 1.12, 0.02);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const z = -0.7 + k * 0.7;
      g.box(s > 0 ? 0.501 : -0.516, 0.28, z - 0.26, s > 0 ? 0.516 : -0.501, 0.68, z - 0.22, 0);
      g.box(s > 0 ? 0.501 : -0.516, 0.28, z + 0.22, s > 0 ? 0.516 : -0.501, 0.68, z + 0.26, 0);
      g.box(s > 0 ? 0.501 : -0.516, 0.68, z - 0.26, s > 0 ? 0.516 : -0.501, 0.72, z + 0.26, 0);
    }
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) { g.push(); g.tr(sx * 0.5, 0.16, sz * 1.12); g.lathe([[0.08, 0], [0.09, 0.05], [0, 0.11]], 12, { capB: false }); g.pop(); }
    g.box(-0.56, 0.84, -1.18, 0.56, 0.96, 1.18, 0.03);
    g.push(); g.tr(0, 0.96, 0);
    g.prism([[-0.5, 0], [0.5, 0], [0.3, 0.1], [-0.3, 0.1]], -1.1, 1.1, {});
    g.pop();
    g.mat(5, [0.9, 0.9, 0.92], 0, 1.0);
    g.box(-0.04, 1.06, -0.9, 0.04, 1.09, 0.9, 0, 4);
    g.box(-0.24, 1.06, -0.5, -0.041, 1.09, -0.42, 0, 4);
    g.box(0.041, 1.06, -0.5, 0.24, 1.09, -0.42, 0, 4);
    g.mat(11, C.gold, 0); g.box(-0.18, 0.4, 1.122, 0.18, 0.58, 1.138, 0, 16);
    // white-rose offering cradle & memorial ledger on sarcophagus lid
    g.mat(11, C.brass, 0);
    g.box(-0.24, 1.07, 0.24, 0.24, 1.10, 0.64, 0.008, 4);
    for (const sx of [-0.22, 0.22]) g.tube([[sx, 1.10, 0.28], [sx, 1.17, 0.44], [sx, 1.10, 0.60]], 0.010, 6, {});
    for (let k = 0; k < 8; k++) { const a = TAU * k / 8; fRose(g, Math.cos(a) * 0.12, 1.135 + (k % 2) * 0.02, 0.44 + Math.sin(a) * 0.13, 1.15, 0.35); }
    fRose(g, 0, 1.16, 0.44, 1.25, 0.1);
  }
  function fCandleCluster(g, rnd, n) {
    g.mat(5, [0.84, 0.84, 0.86], 0, 1.0);
    g.lathe([[0.22, 0], [0.21, 0.08], [0.18, 0.12], [0, 0.12]], 12, { capB: true });
    const count = n || 5;
    for (let i = 0; i < count; i++) {
      const a = TAU * i / count + 0.3, r = i === 0 ? 0.0 : 0.11;
      const h = i === 0 ? 0.24 : 0.11 + (i % 3) * 0.05;
      fCandle(g, Math.cos(a) * r, 0.12, Math.sin(a) * r, h, 0.022, true);
    }
  }
  function fReadingLectern(g, rnd, o) {
    o = o || {};
    g.mat(6, C.walnut, 0, 1.4);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3 + 0.2; g.tube([[0, 0.26, 0], [Math.cos(a) * 0.22, 0.02, Math.sin(a) * 0.22]], 0.022, 8, {}); }
    g.lathe([[0.05, 0.18], [0.036, 0.55], [0.055, 0.64], [0.034, 1.02], [0.09, 1.08]], 12, { capB: true });
    g.push(); g.tr(0, 1.10, 0.02); g.rx(0.42);
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-0.32, -0.02, -0.22, 0.32, 0.02, 0.22, 0.008);
    g.box(-0.32, 0.02, 0.19, 0.32, 0.055, 0.22, 0.004);
    g.mat(10, o.cloth || C.crimson, 0, 2);
    g.box(-0.29, 0.020, -0.19, 0.29, 0.031, 0.18, 0, 4);
    if (o.missal) {
      g.mat(15, [0.46, 0.08, 0.10], 0, 3); g.box(-0.22, 0.031, -0.14, 0.22, 0.056, 0.14, 0.004, 4);
      g.mat(15, C.paper, 0.08, 3);
      g.box(-0.20, 0.056, -0.12, -0.004, 0.072, 0.12, 0.002, 4);
      g.box(0.004, 0.056, -0.12, 0.20, 0.072, 0.12, 0.002, 4);
      g.mat(11, C.gold, 0.08); g.box(-0.004, 0.056, -0.12, 0.004, 0.068, 0.16, 0, 4);
    } else {
      // Unfurled illuminated parchment scroll with curled roller ends & crimson wax seal
      g.mat(15, C.paper, 0.10, 3);
      g.box(-0.24, 0.031, -0.15, 0.24, 0.043, 0.15, 0.002, 4);
      for (const sz of [-0.155, 0.155]) {
        g.push(); g.tr(-0.25, 0.053, sz); g.rz(-Math.PI * 0.5); g.lathe([[0.018, 0], [0.018, 0.50]], 10, { capB: true, capT: true }); g.pop();
      }
      g.mat(10, C.crimson, 0.05); g.cyl(0.14, 0.043, 0.08, 0.024, 0.010, 8);
    }
    g.pop();
    // Brass candlestick mounted on right lectern corner
    g.push(); g.tr(0.28, 1.08, -0.10);
    g.mat(11, C.brass, 0); g.lathe([[0.045, 0], [0.018, 0.04], [0.035, 0.08]], 10, { capB: true });
    fCandle(g, 0, 0.08, 0, 0.14, 0.014, true);
    g.pop();
    return [0.28, 1.32, -0.10];
  }
  function fFolioStack(g, rnd, n) {
    const pal = [[0.48, 0.11, 0.12], [0.12, 0.28, 0.18], [0.13, 0.18, 0.34], [0.44, 0.24, 0.12], [0.36, 0.14, 0.22]];
    let y = 0;
    const count = n || 5;
    for (let i = 0; i < count; i++) {
      const bw = 0.20 + rnd() * 0.05, bd = 0.26 + rnd() * 0.05, th = 0.042 + rnd() * 0.018;
      g.push(); g.tr((rnd() - 0.5) * 0.025, y, (rnd() - 0.5) * 0.025); g.ry((i - count * 0.5) * 0.16 + (rnd() - 0.5) * 0.12);
      g.mat(15, pal[i % pal.length], 0, 3); g.box(-bw, 0, -bd, bw, th, bd, 0.005, 4);
      g.mat(15, C.paper, 0.04, 3); g.box(-bw + 0.014, 0.010, -bd + 0.014, bw - 0.012, th - 0.010, bd - 0.012, 0, 16 | 4 | 8);
      g.mat(11, C.gold, 0.05); g.box(-bw - 0.0055, th * 0.25, -bd * 0.58, -bw + 0.002, th * 0.75, bd * 0.58, 0, 2 | 16);
      g.pop();
      y += th;
    }
  }
  function fLoculi(g, rnd, cols, rows, w, h) {
    const cw = w / cols, rh = h / rows;
    g.mat(1, [0.72, 0.72, 0.76], 0, 0.8);
    g.box(-w / 2 - 0.08, 0, 0.002, w / 2 + 0.08, 0.12, 0.36, 0.015, 4);
    g.box(-w / 2 - 0.08, h, 0.002, w / 2 + 0.08, h + 0.16, 0.36, 0.018);
    for (let i = 0; i <= cols; i++) { const x = -w / 2 + i * cw; g.box(x - 0.06, 0.12, 0.002, x + 0.06, h, 0.32, 0); }
    for (let j = 1; j < rows; j++) { const y = j * rh; g.box(-w / 2 + 0.062, y - 0.04, 0.015, w / 2 - 0.062, y + 0.04, 0.312, 0); }
    g.mat(1, [0.22, 0.21, 0.22], 0, 0.8);
    g.quad([-w / 2, 0.12, 0.012], [w / 2, 0.12, 0.012], [w / 2, h, 0.012], [-w / 2, h, 0.012], [0, 0, 1]);
    const lights = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const cx = -w / 2 + (i + 0.5) * cw, y0 = (j === 0 ? 0.12 : j * rh + 0.04);
      g.mat(5, [0.9, 0.89, 0.86], 0, 2);
      g.box(cx - cw * 0.3, y0 + rh * 0.35, 0.016, cx + cw * 0.3, y0 + rh * 0.62, 0.032, 0, 16);
      g.mat(11, C.gold, 0); g.box(cx - cw * 0.18, y0 + rh * 0.45, 0.034, cx + cw * 0.18, y0 + rh * 0.52, 0.039, 0, 16);
      const r = rnd();
      if (r < 0.45) { fCandle(g, cx - cw * 0.25, y0, 0.2, 0.08 + rnd() * 0.1, 0.022, true); lights.push([cx, y0 + 0.2, 0.2]); }
      else if (r < 0.75) { g.mat(5, [0.3, 0.32, 0.34], 0, 2); g.push(); g.tr(cx + cw * 0.2, y0, 0.18); g.lathe([[0.04, 0], [0.07, 0.10], [0.04, 0.2], [0, 0.24]], 12, { capB: true }); g.pop(); }
      else { fRoseBunch(g, cx, y0, 0.2, 3, 0.03, 0.08, rnd); }
    }
    return lights;
  }
  function fCandleStand(g, h) {
    const s = (h || 1.35) / 1.389;
    if (emitCC0(g, 'candelabra', { layer: 25, color: [0.90, 0.74, 0.42], s })) {
      const topY = 1.389 * s;
      fFlame(g, 0, topY + 0.01, 0, 1.05);
      for (let k = 0; k < 4; k++) {
        const a = TAU * k / 4;
        fFlame(g, Math.cos(a) * 0.26 * s, topY - 0.08 * s, Math.sin(a) * 0.26 * s, 0.85);
      }
      return topY + 0.04;
    }
    g.mat(4, C.iron, 0);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3; g.tube([[0, 0.25, 0], [Math.cos(a) * 0.2, 0.015, Math.sin(a) * 0.2]], 0.014, 12, {}); }
    g.push(); g.lathe([[0.022, 0.2], [0.018, h - 0.05], [0.11, h - 0.01], [0.115, h]], 12, { crease: 60 }); g.pop();
    return fCandle(g, 0, h, 0, 0.22, 0.032, true, [0.95, 0.9, 0.78]);
  }
  function fPrieDieu(g) {
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-0.3, 0, -0.18, 0.3, 0.06, 0.25, 0.01, 4);
    g.mat(10, C.crimson, 0, 2); g.box(-0.28, 0.06, -0.05, 0.28, 0.14, 0.24, 0.02, 4);
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-0.3, 0.06, -0.24, -0.26, 0.85, -0.18, 0); g.box(0.26, 0.06, -0.24, 0.3, 0.85, -0.18, 0);
    g.box(-0.26, 0.4, -0.24, 0.26, 0.82, -0.2, 0);
    g.push(); g.tr(0, 0.85, -0.2); g.rx(0.35); g.box(-0.32, 0, -0.08, 0.32, 0.03, 0.12, 0.008); g.pop();
  }

  // ---- tram station ----
  function fBench(g, L, o) {
    o = o || {};
    const wood = o.wood || C.oak;
    const ends = [-L / 2 + 0.08, L / 2 - 0.08];
    if (L > 2.0) ends.push(0);
    g.mat(4, C.iron, 0, 1.2);
    for (const x of ends) {
      g.push(); g.tr(x, 0, 0); g.ry(Math.PI / 2);
      g.prism([[0.22, 0.0], [0.26, 0.0], [0.205, 0.38], [0.165, 0.38]], -0.02, 0.02, {});
      g.prism([[-0.22, 0.0], [-0.18, 0.0], [-0.165, 0.38], [-0.205, 0.38]], -0.02, 0.02, {});
      g.prism([[-0.23, 0.38], [0.23, 0.38], [0.23, 0.43], [-0.23, 0.43]], -0.02, 0.02, {});
      g.prism([[-0.2, 0.43], [-0.16, 0.43], [-0.22, 0.95], [-0.26, 0.95]], -0.02, 0.02, {});
      g.pop();
    }
    g.mat(6, wood, 0, 1.4);
    for (let i = 0; i < 4; i++) { const z = -0.11 + i * 0.105; g.box(-L / 2, 0.43, z - 0.042, L / 2, 0.46, z + 0.042, 0); }
    for (let i = 0; i < 3; i++) { const y = 0.56 + i * 0.13; const zz = -0.205 - (y - 0.43) * 0.11; g.push(); g.tr(0, y, zz); g.rx(-0.11); g.box(-L / 2, 0, -0.016, L / 2, 0.09, 0.016, 0); g.pop(); }
  }
  function fTicketBooth(g, rnd, w, d, h) {
    g.mat(6, C.walnut, 0, 1.3);
    g.box(-w / 2, 0, -d / 2, w / 2, 0.08, d / 2, 0.01, 4);
    g.box(-w / 2 + 0.06, 0.08, d / 2 - 0.06, w / 2 - 0.06, 1.05, d / 2, 0);
    g.box(-w / 2, 0.08, -d / 2, -w / 2 + 0.06, h, d / 2, 0);
    g.box(w / 2 - 0.06, 0.08, -d / 2, w / 2, h, d / 2, 0);
    for (let i = 0; i < 2; i++) g.box(-w / 2 + 0.15 + i * (w - 0.3) / 2, 0.2, d / 2 + 0.002, -w / 2 + 0.15 + (i + 1) * (w - 0.3) / 2 - 0.08, 0.9, d / 2 + 0.016, 0, 16);
    g.box(-w / 2 - 0.03, 1.05, d / 2 - 0.08, w / 2 + 0.03, 1.1, d / 2 + 0.14, 0.01);
    g.box(-w / 2 - 0.04, h, -d / 2 - 0.04, w / 2 + 0.04, h + 0.12, d / 2 + 0.06, 0.016);
    g.box(-w / 2 + 0.06, 1.1, d / 2 - 0.05, w / 2 - 0.06, 1.16, d / 2, 0);
    g.box(-w / 2 + 0.06, h - 0.34, d / 2 - 0.05, w / 2 - 0.06, h, d / 2, 0);
    g.mat(4, [0.03, 0.03, 0.04], 0); g.box(-w / 2 + 0.12, h - 0.28, d / 2 + 0.002, w / 2 - 0.12, h - 0.06, d / 2 + 0.008, 0, 16);
    g.mat(11, C.gold, 0.9);
    for (let i = 0; i < 7; i++) { const x = -w / 2 + 0.22 + i * (w - 0.44) / 7; g.box(x, h - 0.22, d / 2 + 0.010, x + (w - 0.44) / 7 * 0.7, h - 0.12, d / 2 + 0.014, 0, 16); }
    g.mat(6, C.walnut, 0, 1.3);
    for (let i = 0; i <= 3; i++) { const x = -w / 2 + 0.06 + i * (w - 0.12) / 3; g.box(x - 0.02, 1.16, d / 2 - 0.04, x + 0.02, h - 0.34, d / 2 - 0.01, 0); }
    g.mat(11, C.brass, 0);
    for (let i = 0; i < 7; i++) { const x = -0.22 + i * 0.073; g.cyl(x, 1.16, d / 2 - 0.02, 0.005, 0.32, 6, false); }
    g.box(-0.24, 1.47, d / 2 - 0.03, 0.24, 1.49, d / 2 - 0.01, 0);
    g.mat(9, [0.6, 0.5, 0.36], 0, 1); g.box(-w / 2 + 0.06, 0.08, -d / 2, w / 2 - 0.06, h, -d / 2 + 0.03, 0, 4);
    g.mat(6, C.oak, 0, 1.3); g.box(-w / 2 + 0.06, 0.8, -d / 2 + 0.03, w / 2 - 0.06, 0.85, d / 2 - 0.08, 0);
    g.mat(9, [0.7, 0.66, 0.6], 0, 1); g.box(-w / 2 + 0.06, h - 0.02, -d / 2 + 0.03, w / 2 - 0.06, h, d / 2 - 0.05, 0, 0);
    g.push(); g.tr(0.2, 0.85, -d / 2 + 0.25); fBankerLamp(g, 0, 0, 0, 0); g.pop();
    g.mat(15, C.paper, 0.1, 3); g.box(-0.3, 0.852, -0.05, 0.0, 0.858, 0.15, 0, 4);
  }
  function fTimetable(g, rnd, w, h) {
    g.mat(6, C.walnut, 0, 1.4);
    g.moulding([[-w / 2, -h / 2], [-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2]], true, [[0, 0.012], [0.04, 0.048], [0.08, 0.02], [0.08, 0.002]]);
    g.mat(4, [0.02, 0.025, 0.03], 0); g.quad([-w / 2, -h / 2, 0.015], [w / 2, -h / 2, 0.015], [w / 2, h / 2, 0.015], [-w / 2, h / 2, 0.015], [0, 0, 1]);
    g.mat(11, C.gold, 0.6); g.box(-w * 0.35, h / 2 - 0.14, 0.017, w * 0.35, h / 2 - 0.06, 0.022, 0, 16);
    const rows = Math.max(4, Math.floor((h - 0.25) / 0.10));
    for (let r = 0; r < rows; r++) {
      const y = h / 2 - 0.22 - r * 0.10;
      g.mat(15, [0.95, 0.92, 0.8], 1.1, 6);
      g.box(-w / 2 + 0.08, y, 0.017, -w / 2 + 0.38 + rnd() * 0.18, y + 0.032, 0.021, 0, 16);
      g.box(-0.05, y, 0.017, 0.18 + rnd() * 0.1, y + 0.032, 0.021, 0, 16);
      g.mat(15, [1.0, 0.75, 0.3], 1.4, 6); g.box(w / 2 - 0.3, y, 0.017, w / 2 - 0.1, y + 0.032, 0.021, 0, 16);
    }
  }
  function fStove(g, H) {
    g.mat(4, C.iron, 0, 1.2);
    for (let k = 0; k < 4; k++) { const a = TAU * k / 4 + Math.PI / 4; g.tube([[Math.cos(a) * 0.14, 0.18, Math.sin(a) * 0.14], [Math.cos(a) * 0.22, 0.018, Math.sin(a) * 0.22]], 0.018, 12, {}); }
    g.push(); g.tr(0, 0.15, 0);
    g.lathe([[0.2, 0], [0.26, 0.06], [0.22, 0.1], [0.27, 0.45], [0.24, 0.72], [0.27, 0.78], [0.16, 0.86], [0.08, 0.9]], 16, { capB: true, crease: 45 });
    g.pop();
    g.mat(15, C.ember, 3.2); g.push(); g.tr(0, 0.5, 0.266); g.rx(Math.PI / 2); g.lathe([[0.07, 0], [0, 0.0]], 12, {}); g.pop();
    g.mat(11, C.brass, 0); g.push(); g.tr(0, 0.5, 0.262); g.rx(Math.PI / 2); g.lathe([[0.09, 0], [0.095, 0.01], [0.075, 0.02]], 14, {}); g.pop();
    g.mat(4, C.iron, 0, 1.2);
    const topY = (H && H > 2.25) ? H - 0.02 : 2.9;
    g.tube([[0, 1.02, 0], [0, 1.9, 0], [0, 2.1, -0.08], [0, 2.25, -0.3], [0, topY, -0.3]], 0.065, 12, { capS: false, capE: false });
    g.push(); g.tr(0, topY, -0.3); g.lathe([[0.066, -0.045], [0.125, -0.035], [0.125, 0.0], [0.066, 0.0]], 12, { capB: true }); g.pop();
    return [0, 0.5, 0.35];
  }

  // ---- lighthouse ----
  function fSpiralStair(g, rnd, H, R, startA) {
    const rise = 0.2, stepA = 28 * DEG;
    const n = Math.floor((H - 0.35) / rise);
    const maxRailY = H - 0.05;
    g.mat(4, C.iron, 0, 1.2);
    g.lathe([[0.1, 0], [0.08, 0.06], [0.07, H - 0.01]], 14, { capB: true });
    for (let i = 0; i < n; i++) {
      const a0 = startA + i * stepA, a1 = a0 + stepA * 1.05, y = (i + 1) * rise;
      const pts = [[Math.cos(a0) * 0.06, Math.sin(a0) * 0.06]];
      for (let k = 0; k <= 3; k++) { const a = lerp(a0, a1, k / 3); pts.push([Math.cos(a) * R, Math.sin(a) * R]); }
      pts.push([Math.cos(a1) * 0.06, Math.sin(a1) * 0.06]);
      g.push(); g.tr(0, y, 0); g.rx(Math.PI / 2);
      g.prism(pts, 0.0, 0.045, {});
      g.pop();
      const am = (a0 + a1) * 0.5;
      const balH = Math.min(0.9, maxRailY - y);
      if (balH > 0.12) {
        g.push(); g.tr(Math.cos(am) * (R - 0.04), y, Math.sin(am) * (R - 0.04));
        g.lathe([[0.008, 0], [0.008, balH]], 6, {});
        g.pop();
      }
    }
    const rail = [];
    for (let i = 0; i <= n * 2; i++) {
      const t = i / 2, a = startA + (t + 0.5) * stepA;
      const ry = Math.min(maxRailY, (t + 1) * rise + 0.9);
      rail.push([Math.cos(a) * (R - 0.04), ry, Math.sin(a) * (R - 0.04)]);
      if (ry >= maxRailY - 0.001) break;
    }
    g.mat(11, C.brass, 0); if (rail.length >= 2) g.tube(rail, 0.022, 8, {});
    return n;
  }
  function fHurricaneLantern(g, lit) {
    g.mat(11, C.brass, 0);
    g.lathe([[0.07, 0], [0.07, 0.06], [0.04, 0.08]], 12, { capB: true });
    g.mat(3, [1.0, 0.85, 0.6], lit ? 1.8 : 0.2, 3);
    g.lathe([[0.04, 0.08], [0.065, 0.16], [0.04, 0.26]], 12, {});
    g.mat(11, C.brass, 0);
    g.lathe([[0.04, 0.26], [0.055, 0.28], [0.0, 0.32]], 12, {});
    for (const s of [-1, 1]) g.tube([[s * 0.07, 0.05, 0], [s * 0.075, 0.2, 0], [s * 0.05, 0.3, 0]], 0.004, 5, {});
    if (lit) { fFlame(g, 0, 0.12, 0, 1.6); }
  }
  function fRopeCoil(g, r, turns, thick) {
    g.mat(6, [0.62, 0.5, 0.32], 0, 6);
    const pts = [];
    const n = turns * 12;
    for (let i = 0; i <= n; i++) {
      const t = i / 12, a = t * TAU;
      const rr = r - (i / n) * r * 0.45;
      pts.push([Math.cos(a) * rr, thick + (i / n) * thick * 1.4, Math.sin(a) * rr]);
    }
    g.tube(pts, thick, 6, {});
  }
  function fLifeRing(g) {
    const R = 0.3, r = 0.065;
    for (let s = 0; s < 8; s++) {
      g.mat(15, s % 2 ? [0.95, 0.94, 0.9] : [0.75, 0.08, 0.06], 0, 3);
      const pts = [];
      for (let k = 0; k <= 3; k++) { const a = TAU * (s + k / 3) / 8; pts.push([Math.cos(a) * R, Math.sin(a) * R, r]); }
      g.tube(pts, r, 10, { capS: false, capE: false });
    }
  }
  function fBarrel(g, h, r) {
    if (emitCC0(g, 'wooden_barrel', { layer: 6, color: [0.60, 0.42, 0.26], sx: r / 0.365, sy: h / 0.879, sz: r / 0.365 })) return;
    g.mat(6, [0.5, 0.33, 0.18], 0, 2);
    const prof = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4; prof.push([r * (0.84 + 0.16 * Math.sin(t * Math.PI)), t * h]); }
    g.lathe(prof, 14, { capB: true, capT: true });
    g.mat(4, C.iron, 0);
    for (const t of [0.15, 0.85]) { const rr = r * (0.84 + 0.16 * Math.sin(t * Math.PI)) + 0.006; g.push(); g.tr(0, t * h - 0.02, 0); g.lathe([[rr, 0], [rr, 0.04]], 14, {}); g.pop(); }
  }
  function fChartTable(g, rnd) {
    fTable(g, 1.1, 0.75, 0.86, { wood: C.darkOak });
    g.mat(15, [0.9, 0.84, 0.66], 0.03, 1);
    g.push(); g.tr(-0.05, 0.864, 0.0); g.ry(0.08); g.box(-0.42, 0, -0.28, 0.42, 0.004, 0.28, 0, 4); g.pop();
    g.mat(15, [0.92, 0.88, 0.72], 0.03, 1);
    g.push(); g.tr(0.38, 0.869, 0.18); g.ry(-0.4); g.box(-0.2, 0, -0.14, 0.2, 0.005, 0.14, 0, 4); g.pop();
    g.mat(11, C.brass, 0);
    g.push(); g.tr(0.25, 0.862, -0.2); g.lathe([[0.06, 0], [0.062, 0.025], [0, 0.035]], 12, {}); g.pop();
    g.push(); g.tr(-0.38, 0.862, -0.2); fOilLamp(g, true); g.pop();
    return [-0.38, 0.862 + 0.22, -0.2];
  }

  // ---- glasshouse ----
  function fFountain(g, rnd) {
    // Nero Marquina black-marble octagonal/circular basin filled with glowing white roses
    g.mat(5, [0.10, 0.11, 0.13], 0, 0.8);
    g.lathe([[1.42, 0], [1.46, 0.42], [1.50, 0.50], [1.32, 0.54], [1.32, 0.20], [0, 0.20]], 24, { crease: 40 });
    g.mat(11, C.brass, 0.04);
    g.lathe([[1.48, 0.48], [1.51, 0.50], [1.48, 0.52]], 24, {});
    g.lathe([[1.325, 0.45], [1.345, 0.465], [1.325, 0.48]], 24, {});
    // Dark reflective obsidian-toned water inside black marble basin (no stained-glass mosaic)
    g.mat(5, [0.06, 0.09, 0.14], 0.05, 0.6);
    g.lathe([[1.32, 0.44], [0, 0.44]], 24, {});
    g.mat(5, [0.10, 0.11, 0.13], 0, 0.8);
    g.lathe([[0.32, 0.2], [0.16, 0.9], [0.64, 1.12], [0.6, 1.18], [0.12, 1.12], [0.14, 1.56], [0.0, 1.6]], 20, { crease: 50 });
    g.mat(11, C.brass, 0.04);
    g.lathe([[0.61, 1.15], [0.645, 1.175], [0.60, 1.195]], 20, {});
    g.mat(5, [0.06, 0.09, 0.14], 0.06, 0.6);
    g.lathe([[0.58, 1.15], [0.12, 1.15]], 16, {});
    // Floating & blooming glowing white roses inside lower & upper black-marble fountain basins!
    for (let i = 0; i < 16; i++) {
      const a = TAU * i / 16 + 0.15, rr = 0.58 + (i % 3) * 0.24;
      const rx = Math.cos(a) * rr, rz = Math.sin(a) * rr;
      g.mat(6, C.leaf, 0, 4);
      g.sheet([rx, 0.445, rz], [rx + Math.cos(a + 0.5) * 0.10, 0.46, rz + Math.sin(a + 0.5) * 0.10], [rx + Math.cos(a) * 0.14, 0.47, rz + Math.sin(a) * 0.14], [rx + Math.cos(a - 0.5) * 0.10, 0.46, rz + Math.sin(a - 0.5) * 0.10]);
      g.push(); g.tr(rx, 0.48 + (i % 2) * 0.03, rz);
      g.mat(15, C.rose, 0.42, 6);
      const sc = 0.042;
      g.lathe([[0, -0.5 * sc], [1.05 * sc, 0.22 * sc], [0, 0.58 * sc]], 6, { crease: 75 });
      g.pop();
    }
    for (let i = 0; i < 8; i++) {
      const a = TAU * i / 8, rr = 0.34;
      g.push(); g.tr(Math.cos(a) * rr, 1.18, Math.sin(a) * rr);
      g.mat(15, C.rose, 0.48, 6);
      const sc = 0.038;
      g.lathe([[0, -0.5 * sc], [1.05 * sc, 0.22 * sc], [0, 0.58 * sc]], 6, { crease: 75 });
      g.pop();
    }
    g.mat(5, [0.14, 0.15, 0.18], 0, 1);
    g.push(); g.tr(0, 1.6, 0);
    g.lathe([[0.12, 0], [0.07, 0.35], [0.1, 0.45], [0.03, 0.58], [0.065, 0.68], [0.0, 0.74]], 12, { crease: 60 });
    for (const s of [-1, 1]) g.sheet([s * 0.04, 0.5, -0.02], [s * 0.3, 0.68, -0.08], [s * 0.32, 0.3, -0.1], [s * 0.06, 0.38, -0.04]);
    g.pop();
  }
  function fRoseMechanismPlinth(g, rnd, seasonIdx) {
    // Carved limestone pedestal + rotating brass compass dial + glowing white rose emblem
    const gemCols = [[0.95, 0.64, 0.24], [0.54, 0.80, 1.0], [0.88, 0.94, 1.0], [1.0, 0.98, 0.92]];
    const gc = gemCols[(seasonIdx || 0) % 4];
    g.mat(1, [0.82, 0.82, 0.84], 0, 0.9);
    g.box(-0.34, 0.0, -0.34, 0.34, 0.14, 0.34, 0.02, 4);
    g.lathe([[0.25, 0.14], [0.20, 0.24], [0.18, 0.96], [0.26, 1.08]], 8, { a0: Math.PI / 8, a1: Math.PI / 8 + TAU, crease: 35 });
    g.box(-0.32, 1.08, -0.32, 0.32, 1.18, 0.32, 0.018);
    g.mat(11, C.brass, 0.06, 2);
    g.push(); g.tr(0, 1.185, 0);
    g.lathe([[0.24, 0], [0.25, 0.03], [0.0, 0.03]], 16, { capB: true, capT: true });
    for (let k = 0; k < 4; k++) {
      const a = TAU * k / 4;
      g.push(); g.ry(a); g.box(-0.015, 0.03, 0.06, 0.015, 0.05, 0.24, 0, 16); g.pop();
    }
    g.mat(15, gc, 1.2, 3);
    g.sphere(0, 0.06, 0, 0.048, 10, 6);
    g.mat(15, C.rose, 0.45, 6);
    for (let p = 0; p < 5; p++) {
      const pa = TAU * p / 5;
      g.push(); g.tr(Math.cos(pa) * 0.065, 0.05, Math.sin(pa) * 0.065); g.rx(0.35);
      g.lathe([[0, -0.015], [0.032, 0.008], [0, 0.02]], 5, {});
      g.pop();
    }
    g.pop();
  }
  function fRoseBed(g, rnd, w, d) {
    g.mat(5, [0.78, 0.78, 0.76], 0, 1);
    g.box(-w / 2, 0, -d / 2, w / 2, 0.38, -d / 2 + 0.12, 0.015, 4);
    g.box(-w / 2, 0, d / 2 - 0.12, w / 2, 0.38, d / 2, 0.015, 4);
    g.box(-w / 2, 0, -d / 2 + 0.12, -w / 2 + 0.12, 0.38, d / 2 - 0.12, 0.015, 4);
    g.box(w / 2 - 0.12, 0, -d / 2 + 0.12, w / 2, 0.38, d / 2 - 0.12, 0.015, 4);
    g.mat(6, [0.1, 0.07, 0.05], 0, 2); g.box(-w / 2 + 0.12, 0, -d / 2 + 0.12, w / 2 - 0.12, 0.32, d / 2 - 0.12, 0, 4);
    const nx = Math.max(1, Math.round((w - 0.4) / 0.75)), nz = Math.max(1, Math.round((d - 0.4) / 0.75));
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = -w / 2 + 0.25 + (i + 0.5) * (w - 0.5) / nx, z = -d / 2 + 0.25 + (j + 0.5) * (d - 0.5) / nz;
      g.mat(6, [0.1, 0.22, 0.08], 0, 2);
      for (let k = 0; k < 4; k++) {
        const a = TAU * k / 4 + rnd(), L = 0.2 + rnd() * 0.07;
        const bx = x + Math.cos(a) * 0.03, bz = z + Math.sin(a) * 0.03;
        g.sheet([bx, 0.36, bz], [bx + Math.cos(a + 0.5) * L * 0.6, 0.45, bz + Math.sin(a + 0.5) * L * 0.6], [bx + Math.cos(a) * L, 0.52, bz + Math.sin(a) * L], [bx + Math.cos(a - 0.5) * L * 0.6, 0.47, bz + Math.sin(a - 0.5) * L * 0.6]);
      }
      fRoseBunch(g, x, 0.32, z, 3, 0.11, 0.32 + rnd() * 0.12, rnd, true);
    }
  }
  function fIronBench(g, L) {
    g.mat(4, C.iron, 0, 1.2);
    for (const x of [-L / 2 + 0.06, L / 2 - 0.06]) {
      g.tube([[x, 0.018, 0.22], [x, 0.43, 0.2], [x, 0.43, -0.2], [x, 0.9, -0.28]], 0.018, 8, {});
      g.tube([[x, 0.018, -0.22], [x, 0.43, -0.12]], 0.016, 8, {});
    }
    for (let i = 0; i < 5; i++) { const z = -0.18 + i * 0.09; g.box(-L / 2, 0.43, z - 0.028, L / 2, 0.455, z + 0.028, 0); }
    for (let i = 0; i < 3; i++) { const t = (i + 0.5) / 3; const y = lerp(0.52, 0.86, t), z = lerp(-0.21, -0.27, t); g.box(-L / 2, y - 0.025, z - 0.012, L / 2, y + 0.025, z + 0.012, 0); }
  }

  // ---- café bar ----
  function fBottle(g, rnd, x, y, z) {
    const col = pick(rnd, [[0.12, 0.35, 0.14], [0.55, 0.3, 0.08], [0.85, 0.85, 0.8], [0.35, 0.08, 0.1], [0.2, 0.22, 0.12]]);
    const h = 0.24 + rnd() * 0.1, r = 0.032 + rnd() * 0.01;
    g.mat(3, col, 0.12, 3);
    g.push(); g.tr(x, y, z);
    g.lathe([[r, 0], [r, h * 0.62], [r * 0.34, h * 0.82], [r * 0.36, h]], 6, { capB: false, capT: false });
    g.pop();
  }
  function fBarCounter(g, rnd, L) {
    g.mat(6, C.mahogany, 0, 1.3);
    g.box(-L / 2 + 0.04, 0, -0.24, L / 2 - 0.04, 0.12, 0.22, 0.006, 4);
    g.box(-L / 2, 0.12, -0.28, L / 2, 1.02, 0.28, 0.010);
    const np = Math.max(2, Math.round(L / 0.75));
    for (let i = 0; i < np; i++) {
      const x0 = -L / 2 + 0.08 + i * (L - 0.16) / np, x1 = x0 + (L - 0.16) / np - 0.08;
      g.box(x0, 0.22, 0.284, x1, 0.9, 0.3, 0.004, 16);
      g.box(x0 + 0.06, 0.28, 0.304, x1 - 0.06, 0.84, 0.318, 0.004, 16);
    }
    // brass pilaster trim collars & gleaming brass under-counter nose rail
    g.mat(11, C.brass, 0.04, 2.2);
    for (let i = 0; i <= np; i++) {
      const px = -L / 2 + 0.04 + i * (L - 0.08) / np;
      g.box(px - 0.022, 0.14, 0.284, px + 0.022, 0.18, 0.312, 0, 16);
      g.box(px - 0.022, 0.94, 0.284, px + 0.022, 0.98, 0.312, 0, 16);
    }
    g.box(-L / 2 - 0.02, 0.995, 0.284, L / 2 + 0.02, 1.020, 0.348, 0.004, 16);
    g.mat(5, [0.2, 0.18, 0.17], 0, 1.0);
    g.box(-L / 2 - 0.04, 1.02, -0.32, L / 2 + 0.04, 1.07, 0.36, 0.014);
    g.mat(11, C.brass, 0.03);
    g.tube([[-L / 2 + 0.05, 0.2, 0.42], [L / 2 - 0.05, 0.2, 0.42]], 0.022, 12, {});
    for (let i = 0; i <= 2; i++) { const x = -L / 2 + 0.15 + i * (L - 0.3) / 2; g.tube([[x, 0.2, 0.42], [x, 0.21, 0.3]], 0.012, 6, { capS: false, capE: false }); }
    // espresso machine (brass dome boiler + twin steam wands + drip tray), cake dome, glasses, ornate brass register
    g.push(); g.tr(-L / 2 + 0.45, 1.07, -0.05);
    g.mat(11, C.brass, 0.04); g.lathe([[0.16, 0], [0.15, 0.42], [0.12, 0.5], [0.04, 0.62], [0, 0.66]], 12, { capB: false, crease: 55 });
    g.box(-0.18, 0, 0.14, 0.18, 0.024, 0.26, 0.004, 4);
    g.mat(4, C.ebony, 0);
    for (const sx of [-0.07, 0.07]) g.tube([[sx, 0.28, 0.12], [sx * 1.4, 0.22, 0.24]], 0.010, 5, { capS: false });
    g.pop();
    g.push(); g.tr(L / 2 - 0.5, 1.07, 0.05);
    g.mat(5, C.marble, 0, 2); g.lathe([[0.14, 0], [0.02, 0.02], [0.02, 0.1], [0.16, 0.11], [0.0, 0.12]], 12, { capB: false });
    g.mat(3, [0.9, 0.95, 1.0], 0.15, 3); g.lathe([[0.15, 0.12], [0.15, 0.24], [0.08, 0.31], [0, 0.34]], 12, {});
    g.pop();
    g.mat(3, [0.9, 0.95, 1.0], 0.2, 3);
    for (let i = 0; i < 3; i++) { g.push(); g.tr(-0.15 + i * 0.14, 1.07, 0.12); g.lathe([[0.025, 0], [0.006, 0.04], [0.036, 0.15]], 8, {}); g.pop(); }
    g.push(); g.tr(0.35, 1.07, -0.12); g.mat(11, C.brass, 0.04); g.box(-0.17, 0, -0.13, 0.17, 0.16, 0.13, 0.008, 4); g.push(); g.tr(0, 0.16, -0.02); g.rx(-0.5); g.box(-0.14, 0, -0.06, 0.14, 0.13, 0.06, 0.006); g.pop(); g.pop();
  }
  function fBackBar(g, rnd, L, H) {
    g.mat(6, C.mahogany, 0, 1.3);
    g.box(-L / 2, 0, -0.21, L / 2, 0.92, 0.21, 0, 4);
    const nd = Math.max(2, Math.round(L / 0.65));
    for (let i = 0; i < nd; i++) { const x0 = -L / 2 + 0.05 + i * (L - 0.1) / nd, x1 = x0 + (L - 0.1) / nd - 0.04; g.box(x0, 0.1, 0.214, x1, 0.86, 0.228, 0, 16); }
    g.mat(5, [0.2, 0.18, 0.17], 0, 1); g.box(-L / 2 - 0.02, 0.92, -0.21, L / 2 + 0.02, 0.96, 0.24, 0.006);
    g.mat(6, C.mahogany, 0, 1.3);
    g.box(-L / 2, 0.96, -0.21, -L / 2 + 0.07, H - 0.16, 0.0, 0);
    g.box(L / 2 - 0.07, 0.96, -0.21, L / 2, H - 0.16, 0.0, 0);
    g.box(-L / 2 - 0.05, H - 0.16, -0.21, L / 2 + 0.05, H, 0.04, 0.012);
    // fluted brass pilaster strips, brass pediment finial & warm under-cornice bar light bar
    g.mat(11, C.brass, 0.04, 2.2);
    for (const sx of [-1, 1]) {
      const bx0 = sx < 0 ? -L / 2 + 0.016 : L / 2 - 0.054;
      g.box(bx0, 1.00, 0.002, bx0 + 0.038, H - 0.20, 0.014, 0, 16);
    }
    g.push(); g.tr(0, H, -0.06); g.lathe([[0.055, 0], [0.032, 0.08], [0, 0.15]], 10, {}); g.pop();
    g.mat(15, [1.0, 0.82, 0.48], 1.6, 2);
    g.box(-L / 2 + 0.12, H - 0.176, -0.14, L / 2 - 0.12, H - 0.162, -0.08, 0, 8);
    g.mat(11, [0.5, 0.52, 0.55], 0.03, 1); g.quad([-L / 2 + 0.07, 0.96, -0.19], [L / 2 - 0.07, 0.96, -0.19], [L / 2 - 0.07, H - 0.16, -0.19], [-L / 2 + 0.07, H - 0.16, -0.19], [0, 0, 1]);
    const shelves = [1.38, 1.8].filter((y) => y < H - 0.45);
    for (const y of shelves) {
      g.mat(6, C.mahogany, 0, 1.3); g.box(-L / 2 + 0.072, y - 0.03, -0.185, L / 2 - 0.072, y, 0.0, 0.004);
      g.mat(11, C.brass, 0.03); g.tube([[-L / 2 + 0.08, y + 0.055, -0.016], [L / 2 - 0.08, y + 0.055, -0.016]], 0.006, 6, { capS: false, capE: false });
      for (let x = -L / 2 + 0.18; x < L / 2 - 0.15; x += 0.28 + rnd() * 0.12) fBottle(g, rnd, x, y, -0.09);
    }
    for (let x = -L / 2 + 0.22; x < L / 2 - 0.18; x += 0.36 + rnd() * 0.14) if (rnd() < 0.65) fBottle(g, rnd, x, 0.96, -0.08);
  }
  function fDisplayTable(g, rnd, w, d) {
    fTable(g, w, d, 0.78, { wood: C.oak });
    const pal = [[0.48, 0.13, 0.14], [0.14, 0.29, 0.2], [0.15, 0.2, 0.34], [0.5, 0.29, 0.15], [0.64, 0.54, 0.39]];
    const n = 4;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.2 + (i + 0.5) * (w - 0.4) / n, z = (rnd() - 0.5) * (d - 0.4);
      let y = 0.78; const k = 1 + ((rnd() * 3) | 0);
      for (let j = 0; j < k; j++) { const th = 0.028 + rnd() * 0.018, bw = 0.14 + rnd() * 0.04, bd = 0.19 + rnd() * 0.04; g.mat(15, pick(rnd, pal), 0, 3); g.push(); g.tr(x, y, z); g.ry((rnd() - 0.5) * 0.3); g.box(-bw / 2, 0, -bd / 2, bw / 2, th, bd / 2, 0, 4); g.pop(); y += th; }
    }
  }
  function fTieredStand(g, rnd, w, roses) {
    g.mat(6, C.oak, 0, 1.4);
    const tiers = [[0.0, 0.3, 0.45], [0.3, 0.6, 0.2], [0.6, 0.9, -0.05]];
    g.box(-w / 2, 0, -0.42, w / 2, 0.3, 0.42, 0, 4);
    g.box(-w / 2, 0.3, -0.42, w / 2, 0.6, 0.12, 0, 4);
    g.box(-w / 2, 0.6, -0.42, w / 2, 0.9, -0.16, 0, 4);
    const nb = Math.max(2, Math.floor(w / 0.65));
    for (let t = 0; t < 3; t++) {
      const y = tiers[t][1], z = [0.25, -0.12, -0.29][t];
      for (let i = 0; i < nb; i++) {
        if (rnd() < 0.25) continue;
        const x = -w / 2 + (i + 0.5) * w / nb;
        g.push(); g.tr(x, y, z); fBucketRoses(g, rnd, { r: 0.12, h: 0.26, n: Math.min(roses, 3) }); g.pop();
      }
    }
  }
  function fFlowerIsland(g, rnd, w, d) {
    fTable(g, w, d, 0.76, { wood: C.oak });
    // lower slatted flower crate shelf
    g.mat(6, C.oak, 0, 1.3);
    g.box(-w * 0.42, 0.22, -d * 0.36, w * 0.42, 0.25, d * 0.36, 0.005);
    for (const sx of [-1, 1]) {
      g.push(); g.tr(sx * w * 0.24, 0.25, 0);
      g.mat(6, C.darkOak, 0, 1.4);
      g.box(-0.22, 0, -0.17, 0.22, 0.14, 0.17, 0.006, 4);
      g.mat(6, [0.1, 0.07, 0.05], 0, 2);
      g.box(-0.19, 0.11, -0.14, 0.19, 0.145, 0.14, 0, 4);
      fRoseBunch(g, 0, 0.145, 0, 4, 0.10, 0.17, rnd);
      g.pop();
    }
    // tabletop display vases, zinc rose bucket, and brass watering can
    g.push(); g.tr(-w * 0.30, 0.76, -d * 0.10); fVaseRoses(g, rnd, { n: 7 }); g.pop();
    g.push(); g.tr(0.02, 0.76, -0.02); fBucketRoses(g, rnd, { r: 0.14, h: 0.26, n: 6 }); g.pop();
    g.push(); g.tr(w * 0.32, 0.76, d * 0.08); fVaseRoses(g, rnd, { n: 6, col: [0.88, 0.90, 0.86] }); g.pop();
    g.push(); g.tr(-w * 0.34, 0.76, d * 0.22);
    g.mat(11, C.brass, 0, 2);
    g.lathe([[0.075, 0], [0.08, 0.14], [0.055, 0.18]], 12, { capB: true, capT: true });
    g.tube([[0.065, 0.04, 0], [0.17, 0.15, 0]], 0.011, 6, {});
    g.tube([[-0.065, 0.15, 0], [-0.11, 0.12, 0], [-0.075, 0.04, 0]], 0.009, 6, {});
    g.pop();
  }
  function fParlorSideTable(g, rnd) {
    g.mat(6, C.walnut, 0, 1.3);
    g.lathe([[0.22, 0], [0.07, 0.07], [0.036, 0.34], [0.055, 0.48], [0.034, 0.61]], 14, { capB: true });
    g.push(); g.tr(0, 0.61, 0);
    g.lathe([[0.32, 0], [0.33, 0.03], [0.0, 0.03]], 16, { capB: true, capT: true, crease: 60 });
    g.pop();
    // warm parlor table lamp
    g.push(); g.tr(-0.07, 0.64, -0.04);
    g.mat(11, C.brass, 0, 2);
    g.lathe([[0.065, 0], [0.022, 0.08], [0.016, 0.26]], 12, { capB: true });
    g.mat(3, [1.0, 0.88, 0.64], 1.5, 3);
    g.lathe([[0.14, 0.24], [0.08, 0.40], [0.02, 0.41]], 14, { crease: 50 });
    g.mat(15, [1.0, 0.92, 0.72], 4.2); g.sphere(0, 0.29, 0, 0.03, 8, 6);
    g.pop();
    fBudVase(g, 0.14, 0.64, 0.10);
  }
  function fWallDoor(g, w, h) {
    g.mat(6, C.walnut, 0, 1.4);
    g.moulding([[-w / 2 - 0.1, 0], [-w / 2 - 0.1, h + 0.1], [w / 2 + 0.1, h + 0.1], [w / 2 + 0.1, 0]].reverse(), false, [[0, 0.002], [0, 0.04], [0.08, 0.05], [0.1, 0.002]]);
    g.mat(14, [0.7, 0.55, 0.45], 0, 1);
    g.box(-w / 2, 0, 0.002, w / 2, h, 0.036, 0, 16);
    g.mat(6, C.walnut, 0, 1.4);
    for (const [y0, y1] of [[0.15, h * 0.42], [h * 0.5, h - 0.15]]) for (const s of [-1, 1]) g.box(s > 0 ? 0.06 : -w / 2 + 0.1, y0, 0.038, s > 0 ? w / 2 - 0.1 : -0.06, y1, 0.052, 0, 16);
    g.mat(11, C.brass, 0); g.push(); g.tr(w / 2 - 0.12, h * 0.46, 0.055); g.sphere(0, 0, 0.025, 0.028, 10, 6); g.pop();
  }
  function fConfessional(g, rnd) {
    g.mat(6, C.darkOak, 0, 1.3);
    // Back, side panels, stepped cornice crown & Gothic spirelet cross
    g.box(-0.66, 0, -0.52, 0.66, 2.28, -0.42, 0.012, 4);
    for (const sx of [-1, 1]) {
      g.box(sx > 0 ? 0.56 : -0.66, 0, -0.42, sx > 0 ? 0.66 : -0.56, 2.28, 0.48, 0.012, 4);
      g.box(sx > 0 ? 0.30 : -0.58, 0, 0.42, sx > 0 ? 0.58 : -0.30, 2.24, 0.50, 0.01, 4);
    }
    g.box(-0.72, 2.28, -0.56, 0.72, 2.42, 0.54, 0.018);
    g.box(-0.60, 2.42, -0.44, 0.60, 2.52, 0.42, 0.015);
    // Velvet curtain over confessional entrance & interior kneeling bench
    g.mat(10, C.crimson, 0, 1.8);
    g.box(-0.31, 0.14, 0.43, -0.02, 2.12, 0.47, 0.008);
    g.box(0.02, 0.14, 0.43, 0.31, 2.12, 0.47, 0.008);
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-0.46, 0.42, -0.36, 0.46, 0.47, -0.06, 0.008);
    // Pierced lattice grille & brass cross finial
    g.mat(11, C.brass, 0.04, 2);
    g.box(-0.04, 2.52, 0.24, 0.04, 2.78, 0.30, 0.006);
    g.box(-0.12, 2.66, 0.24, 0.12, 2.71, 0.30, 0.006);
    void rnd;
  }

  function fWardrobe(g, rnd) {
    const col = rnd && rnd() < 0.5 ? [0.58, 0.42, 0.28] : [0.52, 0.34, 0.22];
    if (emitCC0(g, 'gothic_cabinet', { layer: 6, color: col, sx: 0.82, sy: 1.02, sz: 0.72 })) return;
    const wood = rnd() < 0.5 ? C.walnut : C.mahogany;
    g.mat(6, wood, 0, 1.3);
    // Turned feet & plinth base
    for (const [fx, fz] of [[-0.54, -0.30], [0.54, -0.30], [-0.54, 0.30], [0.54, 0.30]]) {
      g.push(); g.tr(fx, 0, fz); g.lathe([[0.045, 0], [0.055, 0.05], [0.04, 0.10]], 10, { capB: true }); g.pop();
    }
    g.box(-0.62, 0.10, -0.36, 0.62, 0.18, 0.36, 0.012);
    // Main cabinet body + recessed double door panels
    g.box(-0.60, 0.18, -0.34, 0.60, 2.12, 0.32, 0.012, 4);
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -0.57 : 0.02, x1 = sx < 0 ? -0.02 : 0.57;
      g.box(x0, 0.22, 0.32, x1, 2.08, 0.355, 0.008, 16);
      g.mat(6, C.darkOak, 0, 1.4);
      g.box(x0 + 0.06, 0.32, 0.356, x1 - 0.06, 1.12, 0.37, 0.005, 16);
      g.box(x0 + 0.06, 1.22, 0.356, x1 - 0.06, 1.98, 0.37, 0.005, 16);
      g.mat(6, wood, 0, 1.3);
    }
    // Molded pediment cornice crown & brass handles
    g.box(-0.66, 2.12, -0.39, 0.66, 2.24, 0.39, 0.018);
    g.box(-0.52, 2.24, -0.30, 0.52, 2.32, 0.30, 0.015);
    g.mat(11, C.brass, 0.04, 2);
    for (const hx of [-0.07, 0.07]) {
      g.box(hx - 0.018, 1.05, 0.36, hx + 0.018, 1.22, 0.39, 0.006);
    }
  }

  function fMusicStand(g) {
    g.mat(4, C.iron, 0);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3; g.tube([[0, 0.3, 0], [Math.cos(a) * 0.22, 0.01, Math.sin(a) * 0.22]], 0.008, 8, {}); }
    g.cyl(0, 0.3, 0, 0.009, 0.8, 12, false);
    g.push(); g.tr(0, 1.08, 0.02); g.rx(-0.35); g.box(-0.24, 0, -0.006, 0.24, 0.34, 0.006, 0);
    g.mat(15, C.paper, 0.06, 3); g.box(-0.21, 0.04, 0.007, 0.21, 0.32, 0.018, 0, 16); g.pop();
  }
  // curtains + brass rod + turned finials + rings + sculptural multi-fold smooth drapery (wall frame: z=0, +z into room)
  function fCurtains(g, rnd, h, wallU0, wallU1, fabric) {
    const rodY = Math.min(h.yt + 0.2, h.ceil - 0.25);
    const ua = Math.max(wallU0 + 0.19, h.u0 - 0.44), ub = Math.min(wallU1 - 0.19, h.u1 + 0.44);
    if (ub - ua < 0.40) return null;
    const zRod = 0.242; // clears projecting 0.20m window sill cleanly (>=11mm backface margin) & display benches (>=18mm)
    const tieY = Math.min(rodY - 0.30, Math.max(h.yb + 0.24, lerp(0.035, rodY - 0.025, 0.38)));
    const ys = [
      0.032,
      Math.max(0.08, tieY - 0.14),
      tieY,
      lerp(tieY, rodY - 0.025, 0.38),
      rodY - 0.025
    ];
    const gathers = [1.04, 0.72, 0.48, 0.76, 0.90];
    const amps    = [0.024, 0.019, 0.013, 0.021, 0.018];
    const billows = [0.003, 0.002, -0.002, 0.006, 0.000];
    const ancMix  = [0.0, 0.0, 0.0, 0.55, 1.0];

    // Antique brass curtain rod, wall brackets & turned acorn finials
    g.mat(11, C.brass, 0);
    g.tube([[ua, rodY, zRod], [ub, rodY, zRod]], 0.013, 6, {});
    for (const [u, sgn] of [[ua, -1], [ub, 1]]) {
      g.box(u - 0.012, rodY - 0.018, 0.004, u + 0.012, rodY + 0.018, zRod, 0, 16);
      g.push(); g.tr(u, rodY, zRod); g.rz(sgn < 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
      g.lathe([[0.014, 0], [0.024, 0.024], [0, 0.064]], 6, { capB: false });
      g.pop();
    }

    const cols = 8, rows = ys.length - 1;
    const freq = Math.PI * 5.0; // 2.5 deep smooth vertical velvet pleats per panel (quadS smooth normals)
    const prevAO = g.ao;
    for (const [p0, p1, outerU, phase] of [[ua + 0.03, h.u0 + 0.22, ua + 0.05, 0.25], [h.u1 - 0.22, ub - 0.03, ub - 0.05, 0.85]]) {
      const wv = p1 - p0;
      if (wv < 0.16) continue;
      const midU = (p0 + p1) * 0.5;
      // Compute smooth pleated grid positions & analytical surface normals
      const gridP = new Array(cols + 1);
      const gridN = new Array(cols + 1);
      const gridBack = new Array(cols + 1);
      const backOff = 0.0105; // >=10.5mm cloth separation -> zero front/back z-fight!
      for (let i = 0; i <= cols; i++) {
        gridP[i] = new Array(rows + 1);
        gridN[i] = new Array(rows + 1);
        gridBack[i] = new Array(rows + 1);
        const t = i / cols;
        const sWave = Math.sin(t * freq + phase);
        const sSub = Math.sin(t * freq * 2.0 + phase * 1.3) * 0.16;
        for (let j = 0; j <= rows; j++) {
          const anchor = lerp(outerU, midU, ancMix[j]);
          const u = clamp(anchor + (lerp(p0, p1, t) - anchor) * gathers[j], wallU0 + 0.16, wallU1 - 0.16);
          const yy = ys[j];
          const z = zRod + billows[j] + (sWave + sSub) * amps[j];
          gridP[i][j] = [u, yy, z];
          gridBack[i][j] = [u, yy, z - backOff];
        }
      }
      for (let i = 0; i <= cols; i++) {
        const i0 = Math.max(0, i - 1), i1 = Math.min(cols, i + 1);
        for (let j = 0; j <= rows; j++) {
          const j0 = Math.max(0, j - 1), j1 = Math.min(rows, j + 1);
          const pL = gridP[i0][j], pR = gridP[i1][j];
          const pD = gridP[i][j0], pU = gridP[i][j1];
          const tux = pR[0] - pL[0], tuy = pR[1] - pL[1], tuz = pR[2] - pL[2];
          const tvx = pU[0] - pD[0], tvy = pU[1] - pD[1], tvz = pU[2] - pD[2];
          let nx = tuy * tvz - tuz * tvy, ny = tuz * tvx - tux * tvz, nz = tux * tvy - tuy * tvx;
          const nl = Math.hypot(nx, ny, nz) || 1;
          nx /= nl; ny /= nl; nz /= nl;
          if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
          gridN[i][j] = [nx, ny, nz];
        }
      }
      // Sculptural velvet drapery with per-fold valley AO shading & Round 13 metric L10 velvet UVs (0.45m tile!)
      const cUV = pbrUV(10, 0.45, 1.0);
      g.mat(10, fabric, 0, cUV);
      g.uvFn = (p) => [p[0] * cUV, p[1] * cUV];
      for (let i = 0; i < cols; i++) {
        const tMid = (i + 0.5) / cols;
        const valley = 0.5 + 0.5 * Math.sin(tMid * freq + phase);
        g.ao = prevAO * (0.72 + 0.28 * valley);
        for (let j = 0; j < rows; j++) {
          const a = gridP[i][j], b = gridP[i + 1][j], c = gridP[i + 1][j + 1], d = gridP[i][j + 1];
          const na = gridN[i][j], nb = gridN[i + 1][j], nc = gridN[i + 1][j + 1], nd = gridN[i][j + 1];
          g.quadS(a, b, c, d, na, nb, nc, nd, [0, 0, 1]);
          const ab = gridBack[i][j], bb = gridBack[i + 1][j], cb = gridBack[i + 1][j + 1], db = gridBack[i][j + 1];
          g.quadS(ab, db, cb, bb, [-na[0], -na[1], -na[2]], [-nd[0], -nd[1], -nd[2]], [-nc[0], -nc[1], -nc[2]], [-nb[0], -nb[1], -nb[2]], [0, 0, -1]);
        }
      }
      g.ao = prevAO;
      g.uvFn = null;
      // Brass hanging curtain rings strung along rod over the top pleat header
      g.mat(11, C.brass, 0);
      const nRings = 4;
      for (let rk = 0; rk < nRings; rk++) {
        const ru = lerp(gridP[0][rows][0] + 0.02, gridP[cols][rows][0] - 0.02, rk / (nRings - 1));
        g.push(); g.tr(ru, rodY, zRod); g.rz(Math.PI * 0.5);
        g.lathe([[0.022, -0.005], [0.022, 0.005]], 6, { capB: false, capT: false });
        g.pop();
      }
      // Sculpted brass tie-back clasp cleanly hugging pinched waist above window sill yb
      const uA = gridP[0][2][0], uB = gridP[cols][2][0];
      g.box(Math.min(uA, uB) - 0.010, tieY - 0.017, zRod - 0.026, Math.max(uA, uB) + 0.010, tieY + 0.017, zRod + 0.024, 0);
    }
    return { u0: ua - 0.04, u1: ub + 0.04, y0: 0.02, y1: rodY + 0.07 };
  }

  // --------------------------------------------------------------------------
  // 5. Building context, placement helpers
  // --------------------------------------------------------------------------
  function put(ctx, x, z, yaw, hx, hz, h, fn, opt) {
    opt = opt || {};
    const off = opt.off || [0, 0];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const fx = x + off[0] * c + off[1] * s, fz = z - off[0] * s + off[1] * c;
    const o = { x: fx, z: fz, hx, hz, yaw };
    if (!ctx.room.fits(o, opt)) return false;
    ctx.room.add(o);
    const g = ctx.g;
    const yBase = opt.y === undefined ? 0.02 : opt.y;
    g.push(); g.tr(x, yBase, z); g.ry(yaw); fn(g); g.pop();
    if (opt.solid !== false && h > 0.25) ctx.room.solids.push({ x: fx, z: fz, hx, hz, yaw, y0: yBase, y1: yBase + h });
    return true;
  }
  function putWall(ctx, key, u, w, dp, h, fn, opt) {
    opt = opt || {};
    const wall = ctx.room.walls[key];
    const gap = opt.gap === undefined ? 0.04 : opt.gap;
    if (u - w / 2 < wall.uMin + 0.03 || u + w / 2 > wall.uMax - 0.03) return false;
    if (!opt.ignoreHoles && !wallSpanFree(wall, u - w / 2, u + w / 2, 0, opt.holeH === undefined ? h : opt.holeH, opt.holeMargin === undefined ? 0.04 : opt.holeMargin)) return false;
    const p = wall.toB(u, gap + dp / 2);
    const putOpt = opt.margin === undefined ? Object.assign({}, opt, { margin: Math.min(0.02, gap - 0.002) }) : opt;
    if (!put(ctx, p[0], p[1], wall.ry, w / 2, dp / 2, h, fn, putOpt)) return false;
    wall.occ.push({ u0: u - w / 2, u1: u + w / 2, y0: 0, y1: h });
    return true;
  }
  function putOnWall(ctx, key, u, y, w, h, fn, opt) {
    opt = opt || {};
    const wall = ctx.room.walls[key];
    if (u - w / 2 < wall.uMin + 0.15 || u + w / 2 > wall.uMax - 0.15) return false;
    if (!wallSpanFree(wall, u - w / 2, u + w / 2, y - h / 2, y + h / 2, opt.margin === undefined ? 0.1 : opt.margin)) return false;
    const g = ctx.g;
    g.push(); g.tr(wall.origin[0], 0, wall.origin[1]); g.ry(wall.ry); g.tr(u, y, opt.s || 0); fn(g); g.pop();
    wall.occ.push({ u0: u - w / 2, u1: u + w / 2, y0: y - h / 2, y1: y + h / 2 });
    return true;
  }
  function inWallFrame(ctx, key, fn) {
    const wall = ctx.room.walls[key], g = ctx.g;
    g.push(); g.tr(wall.origin[0], 0, wall.origin[1]); g.ry(wall.ry); fn(g, wall); g.pop();
  }
  function addLight(ctx, p, col, radius, intensity, extra) {
    const L = { x: p[0], y: p[1], z: p[2], r: col[0], g: col[1], b: col[2], radius, intensity: intensity || 1.0, indoor: true, buildingId: ctx.b.id };
    if (extra) Object.assign(L, extra);
    ctx.lights.push(L);
  }
  function addFireEmitter(ctx, p, opts) {
    if (!ctx || !ctx.fireEmitters || !p) return;
    const o = opts || {};
    ctx.fireEmitters.push({
      x: p[0],
      y: p[1],
      z: p[2],
      scale: o.scale !== undefined ? o.scale : 0.75,
      radius: o.radius !== undefined ? o.radius : 0.26,
      height: o.height !== undefined ? o.height : 0.56,
      kind: o.kind || 'hearth',
      seed: o.seed !== undefined ? o.seed : ((hashStr(ctx.b.id) + ctx.fireEmitters.length * 97) & 0xffff),
      buildingId: ctx.b.id
    });
  }
  function addSeat(ctx, g, kind, label, seatHeight, localZForward = 1) {
    if (!ctx || !ctx.seats) return;
    const wp = g.wpos(0, 0, 0);
    const wd = g.wdir(0, 0, localZForward);
    ctx.seats.push({
      id: 'seat_' + ctx.b.id + '_' + ctx.seats.length,
      kind: kind || 'chair',
      label: label || '座椅',
      x: wp[0],
      y: wp[1],
      z: wp[2],
      yaw: Math.atan2(wd[0], -wd[2]),
      seatHeight: seatHeight !== undefined ? seatHeight : 0.45,
      buildingId: ctx.b.id,
      indoor: true
    });
  }
  function hidingExitClear(ctx, x, z, yaw, exitDist = 0.92, r = 0.42) {
    const ex = x + Math.sin(yaw) * exitDist, ez = z + Math.cos(yaw) * exitDist;
    return ctx.room.fits({ x: ex, z: ez, hx: r, hz: r, yaw: 0 }, { margin: 0.36 });
  }
  function reserveHidingExit(ctx, x, z, yaw, exitDist = 0.92, r = 0.44) {
    const ex = x + Math.sin(yaw) * exitDist, ez = z + Math.cos(yaw) * exitDist;
    ctx.room.keep.push({ x: ex, z: ez, hx: r, hz: r, yaw: 0 });
  }
  function bistroEnsembleFits(room, x, z, yaw) {
    // Bistro table (hx=0.36) + 2 chairs at +/-0.68 (hx=0.24) => tight OBB (hx=0.92, hz=0.36).
    // Enforce >= 0.66m (> 2 * R_player = 0.64m) clearance against all walls, keepouts, bar stools & adjacent tables.
    return room.fits({ x, z, hx: 0.92 + 0.66, hz: 0.36 + 0.66, yaw }, { margin: 0.68 });
  }
  function addHidingSpot(ctx, g, kind, label, exitDist = 0.92) {
    if (!ctx || !ctx.hidingSpots) return;
    const wp = g.wpos(0, 0, 0);
    const wd = g.wdir(0, 0, 1);
    const ex = g.wpos(0, 0, exitDist);
    ctx.hidingSpots.push({
      id: 'hide_' + ctx.b.id + '_' + ctx.hidingSpots.length,
      kind: kind || 'wardrobe',
      label: label || (kind === 'confessional' ? '忏悔室' : '雕花衣柜'),
      x: wp[0],
      y: wp[1],
      z: wp[2],
      yaw: Math.atan2(wd[0], -wd[2]),
      exitX: ex[0],
      exitY: ex[1],
      exitZ: ex[2],
      buildingId: ctx.b.id,
      indoor: true
    });
  }
  function addPropAnchor(ctx, g, lx, ly, lz, type, label) {
    if (!ctx || !ctx.propAnchors) return;
    const wp = g.wpos(lx, ly, lz);
    const wd = g.wdir(0, 0, 1);
    ctx.propAnchors.push({
      id: 'prop_' + ctx.b.id + '_' + ctx.propAnchors.length,
      type,
      label: label || type,
      x: wp[0],
      y: wp[1],
      z: wp[2],
      yaw: Math.atan2(wd[0], -wd[2]),
      buildingId: ctx.b.id,
      indoor: true
    });
  }
  const WARM = [1.0, 0.62, 0.28], CANDLE = [1.0, 0.54, 0.20], FIRE = [1.0, 0.40, 0.12];

  // Curated Venetian wall dressing: beveled mercury mirrors, velvet tapestries, carved alabaster reliefs,
  // theme-matched carved display shelves, Old Master chiaroscuro panels & twin-arm glowing brass sconces.
  function hangArt(ctx, keys, rnd, o) {
    o = o || {};
    const H = ctx.room.H;
    const yDadoTop = (ctx.room.dado || 1.06) + 0.036;
    const yFriezeBot = H - 0.475;
    const py0 = yDadoTop + 0.12, py1 = yFriezeBot - 0.12;
    const maxPanelH = Math.max(0.56, (py1 - py0) - 0.18);
    const yc = clamp((py0 + py1) * 0.5 - 0.04, 1.62, Math.min(2.00, py1 - 0.38));
    const theme = o.theme || (ctx.b && ctx.b.interiorType) || 'apartment';
    let sconceCount = 0, artCount = 0, shelfCount = 0;
    const maxArt = o.maxArt || 5;
    const maxSconces = o.maxSconces || 4;
    const artPool = ['mirror', 'tapestry', 'relief', 'chiaroscuro'];
    const narrowBays = [];

    for (const key of keys) {
      const wall = ctx.room.walls[key];
      // Use the EXACT same bay intervals as dressUpperWalls so every frame/shelf/sconce centers strictly inside its boiserie bay!
      const free = wallFree(wall, yDadoTop + 0.04, yFriezeBot - 0.04, 0.05).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0]));
      let wallArt = 0;
      for (const iv of free) {
        const len = iv[1] - iv[0];
        if (len < 0.42) continue;
        if (len < 0.94) {
          narrowBays.push({ key, u: (iv[0] + iv[1]) * 0.5, len });
          continue;
        }
        if (artCount >= maxArt || wallArt >= 2) continue;
        const u = (iv[0] + iv[1]) * 0.5;
        // Keep strictly inside the upper boiserie panel moulding frame (inset 0.075 + 0.026 = 0.101m per side -> >=0.13m margin!)
        const availW = len - 0.30;
        const useShelf = shelfCount < 1 && availW >= 0.72 && (artCount === 1 || (wallArt === 0 && rnd() < 0.42));
        if (useShelf) {
          const sw = clamp(availW * 0.72, 0.72, 1.12);
          const sy = clamp(yc - 0.08, py0 + 0.30, py1 - 0.30);
          if (putOnWall(ctx, key, u, sy, sw + 0.08, 0.52, (g) => { fWallDisplayShelf(g, rnd, sw, theme); }, { margin: 0.02 })) {
            artCount++; wallArt++; shelfCount++;
            continue;
          }
        }
        const w = clamp(Math.min(len * 0.48, availW - 0.18), 0.56, 1.24);
        const h = clamp(w * (0.76 + rnd() * 0.26), 0.56, Math.min(1.06, maxPanelH));
        const ay = clamp(yc + (rnd() - 0.5) * 0.04, py0 + h * 0.5 + 0.11, py1 - h * 0.5 - 0.11);
        const variant = artPool[(artCount + ((rnd() * 2) | 0)) % artPool.length];
        if (putOnWall(ctx, key, u, ay, w + 0.16, h + 0.16, (g) => { fGiltFrame(g, w, h, 0.072, variant === 'mirror', rnd, variant); }, { margin: 0.02 })) {
          artCount++; wallArt++;
          if (o.sconces && sconceCount < maxSconces && len >= 2.15) {
            const su = u - w * 0.5 - 0.30;
            if (su > iv[0] + 0.26 && putOnWall(ctx, key, su, ay + 0.08, 0.28, 0.36, (g) => { fSconce(g, 0); }, { margin: 0.02 })) sconceCount++;
          }
        }
      }
    }
    // Mount glowing twin-arm brass wall sconces centered inside narrow corner bays (0.42..0.94m) so corners glow warmly!
    if (o.sconces && sconceCount < maxSconces) {
      narrowBays.sort((a, b) => b.len - a.len);
      for (const nb of narrowBays) {
        if (sconceCount >= maxSconces) break;
        const sy = clamp(yc + 0.06, py0 + 0.26, py1 - 0.26);
        if (putOnWall(ctx, nb.key, nb.u, sy, 0.26, 0.36, (g) => { fSconce(g, 0); }, { margin: 0.02 })) sconceCount++;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6. Room shell: floor, ceiling, inner wall faces with holes, trims, casings
  // --------------------------------------------------------------------------
  function collectHoles(room, b) {
    const W = room.W, D = room.D;
    for (const d of b.doors || []) {
      const wall = room.walls.front;
      const u = -d.lx;
      wall.holes.push({ u0: u - d.width / 2, u1: u + d.width / 2, yb: 0, yt: d.height, shape: d.archTop ? 'round' : 'rect', door: d, casing: 0.14 });
    }
    for (const w of b.windows || []) {
      let key;
      const nx = w.nx || 0, nz = w.nz || 0;
      if (Math.abs(nx) > 0.5 || Math.abs(nz) > 0.5) key = Math.abs(nz) >= Math.abs(nx) ? (nz > 0 ? 'front' : 'back') : (nx > 0 ? 'right' : 'left');
      else if (Math.abs(Math.abs(w.lz) - b.depth / 2) < 0.6) key = w.lz > 0 ? 'front' : 'back';
      else key = w.lx > 0 ? 'right' : 'left';
      const wall = room.walls[key];
      const u = wallU(wall, w.lx, w.lz);
      const shape = w.arch === 'circle' ? 'circle' : w.arch === 'none' ? 'rect' : w.stained ? 'pointed' : 'round';
      const hh = shape === 'circle' ? w.w : w.h;
      wall.holes.push({ u0: u - w.w / 2, u1: u + w.w / 2, yb: w.ly - hh / 2, yt: w.ly + hh / 2, shape, win: w, casing: 0.14, ceil: room.H });
    }
    // sanity: clip holes to the wall
    for (const k in room.walls) {
      const wall = room.walls[k];
      wall.holes = wall.holes.filter((h) => h.u1 > wall.uMin + 0.05 && h.u0 < wall.uMax - 0.05 && h.yt > 0.05 && h.yb < room.H - 0.05);
    }
    void W; void D;
  }
  function keepOuts(room, b) {
    const D = room.D;
    for (const d of b.doors || []) {
      const x0 = d.lx, z0 = D;
      const dx = 0 - x0, dz = 0 - z0, len = Math.hypot(dx, dz);
      room.keep.push({ x: (x0) / 2, z: z0 / 2, hx: 0.52, hz: len / 2 + 0.1, yaw: Math.atan2(dx, dz) });
      const leaf = d.width / (d.leaves || 1);
      room.keep.push({ x: d.lx, z: D - (leaf + 0.15) / 2, hx: d.width / 2 + 0.12, hz: (leaf + 0.15) / 2, yaw: 0 });
    }
    room.keep.push({ x: 0, z: 0, hx: 0.55, hz: 0.55, yaw: 0 });
    // keep floor strips under windows / in front of curtains clear of furniture
    for (const k in room.walls) {
      const wall = room.walls[k];
      for (const h of wall.holes) {
        if (h.door || h.yb > 1.6) continue;
        const um = (h.u0 + h.u1) / 2, hw = (h.u1 - h.u0) / 2 + 0.5;
        const p = wall.toB(um, 0.16);
        const alongX = k === 'front' || k === 'back';
        room.items.push({ x: p[0], z: p[1], hx: alongX ? hw : 0.16, hz: alongX ? 0.16 : hw, yaw: 0, soft: true });
      }
    }
  }

  const SKIRT = [[0, 0.032], [0.135, 0.032], [0.160, 0.025], [0.18, 0.002]];
  const DADO = [[0, 0.002], [0.015, 0.030], [0.045, 0.030], [0.06, 0.002]];
  const CORNICE = [[0, 0.17], [0.045, 0.15], [0.095, 0.085], [0.165, 0.045], [0.21, 0.002]];
  function casingProfile(fw, d) { return [[0, 0.002], [0, d * 0.58], [fw * 0.24, d], [fw * 0.68, d * 0.78], [fw, 0.002]]; }

  // segments of [uMin,uMax] not interrupted by holes intersecting the band [y0,y1]
  function trimSegments(wall, y0, y1) {
    const cuts = [];
    for (const h of wall.holes) if (h.yb < y1 && h.yt > y0) cuts.push([h.u0 - (h.casing || 0), h.u1 + (h.casing || 0)]);
    cuts.sort((a, b) => a[0] - b[0]);
    const segs = [];
    let cur = wall.uMin;
    for (const c of cuts) { if (c[0] > cur + 0.02) segs.push([cur, Math.min(c[0], wall.uMax)]); cur = Math.max(cur, c[1]); }
    if (cur < wall.uMax - 0.02) segs.push([cur, wall.uMax]);
    return segs;
  }

  // Physical PBR UV scale helpers synced to NOCTURNE.PBR_LAYER_WORLD_SCALE (Round 10 #136/#138)
  function pbrMeters(layer, fallbackMeters, scaleMul) {
    const tbl = NS.PBR_LAYER_WORLD_SCALE;
    const raw = (tbl && tbl[layer] > 0.05) ? tbl[layer] : fallbackMeters;
    return raw * (scaleMul || 1.0);
  }
  function pbrUV(layer, fallbackMeters, scaleMul) {
    return 1.0 / pbrMeters(layer, fallbackMeters, scaleMul);
  }
  function aoGridBreaks(half) {
    const pts = [-half, half];
    if (half > 0.85) { pts.push(-half + 0.52, half - 0.52); }
    if (half > 2.2) { pts.push(-half + 1.55, half - 1.55); }
    const inner = half - 1.55;
    if (inner > 1.4) {
      const segs = clamp(Math.round(inner / 2.2), 1, 6);
      for (let k = -segs + 1; k < segs; k++) pts.push((inner * k) / segs);
    } else if (half > 1.3) {
      pts.push(0);
    }
    pts.sort((a, b) => a - b);
    const out = [];
    for (const v of pts) if (!out.length || v - out[out.length - 1] > 0.08) out.push(v);
    return out;
  }

  function buildShell(ctx, st) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const xs = aoGridBreaks(W), zs = aoGridBreaks(D);
    room.dado = st.dado || 0;
    room.hasPilasters = !!st.pilasters;
    room.cornerPilasters = {};
    // Lift dark walnut/oak trim slightly so 3D recessed boiserie & pilasters catch warm lantern highlights instead of crushing black
    const trimHi = st.trimLayer === 6
      ? [Math.min(0.64, st.trim[0] * 1.30), Math.min(0.47, st.trim[1] * 1.30), Math.min(0.34, st.trim[2] * 1.28)]
      : st.trim;
    // floor (subdivided with perimeter AO rings so room corners & skirting darken smoothly)
    g.mat(st.floor[0], st.floor[1], 0, st.floor[2]);
    for (let ix = 0; ix < xs.length - 1; ix++) {
      const x0 = xs[ix], x1 = xs[ix + 1];
      for (let iz = 0; iz < zs.length - 1; iz++) {
        const z0 = zs[iz], z1 = zs[iz + 1];
        g.quad([x0, 0.02, z1], [x1, 0.02, z1], [x1, 0.02, z0], [x0, 0.02, z0], [0, 1, 0]);
      }
    }
    // ceiling (subdivided with perimeter AO rings so ceiling coves & corners fall into shadow)
    if (!st.noCeiling) {
      g.mat(st.ceil[0], st.ceil[1], 0, st.ceil[2]);
      for (let ix = 0; ix < xs.length - 1; ix++) {
        const x0 = xs[ix], x1 = xs[ix + 1];
        for (let iz = 0; iz < zs.length - 1; iz++) {
          const z0 = zs[iz], z1 = zs[iz + 1];
          g.quad([x0, H, z0], [x1, H, z0], [x1, H, z1], [x0, H, z1], [0, -1, 0]);
        }
      }
    }
    // Round 13: Stepped fluted vertical corner pilasters (ZERO raw 90-degree flat wall corners!)
    const cornerScale = {};
    if (st.pilasters) {
      const pLayer = st.pilasterLayer !== undefined ? st.pilasterLayer : st.trimLayer;
      const pCol = st.pilasterCol || trimHi;
      const pUV = pLayer === 6 ? pbrUV(6, 1.55, 1.0) : pLayer === 1 ? 0.55 : 1.4;
      const pTop = st.pilasterTop || H;
      const pRad = st.pilasterSize || 0.144; // base plinth extent from corner
      const cBox = (sx, sz, y0, y1, szExt, skipExtra) => {
        const xA = sx < 0 ? -W : W - szExt, xB = sx < 0 ? -W + szExt : W;
        const zA = sz < 0 ? -D : D - szExt, zB = sz < 0 ? -D + szExt : D;
        const wSkip = (sx < 0 ? 1 : 2) | (sz < 0 ? 16 : 32) | (skipExtra || 0);
        g.box(xA, y0, zA, xB, y1, zB, 0, wSkip);
      };
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          if (st.skipCorner && st.skipCorner[0] === sx && st.skipCorner[1] === sz) continue;
          const kX = sx < 0 ? 'left' : 'right', kZ = sz < 0 ? 'back' : 'front';
          let dMin = 99;
          for (const wk of [kX, kZ]) {
            const wall = room.walls[wk];
            const uc = wallU(wall, sx * W, sz * D);
            for (const h of wall.holes) {
              const hc = h.casing || st.casingW || 0.13;
              const d = Math.min(Math.abs(uc - (h.u0 - hc)), Math.abs(uc - (h.u1 + hc)));
              if (uc >= h.u0 - hc && uc <= h.u1 + hc) dMin = 0;
              else if (d < dMin) dMin = d;
            }
          }
          const capNom = pRad * 1.19;
          if (dMin < 0.095) continue;
          const sc = dMin >= capNom + 0.015 ? 1.0 : (dMin - 0.012) / capNom;
          const base = pRad * sc, ped = base * 0.90, collar = base * 1.015, shaft = base * 0.86, neck = base * 0.97, cap = capNom * sc;
          cornerScale[sx + ',' + sz] = { base, collar, cap };
          room.cornerPilasters[sx + ',' + sz] = cap;

          g.mat(pLayer, pCol, 0, pUV);
          if (st.dado && st.dado > 0.25) {
            const yd = st.dado;
            cBox(sx, sz, 0.02, 0.205, base, 4);
            cBox(sx, sz, 0.205, yd - 0.032, ped, 4 | 8);
            cBox(sx, sz, yd - 0.032, yd + 0.034, collar, 0);
            cBox(sx, sz, yd + 0.034, pTop - 0.23, shaft, 4 | 8);
            // Proud 13mm fluted vertical reeds on both room-facing shaft faces
            const fY0 = yd + 0.085, fY1 = pTop - 0.275, fW = shaft * 0.34, fOff = shaft * 0.50;
            if (fY1 > fY0 + 0.20) {
              const rX0 = sx < 0 ? -W + shaft : W - shaft - 0.013, rX1 = sx < 0 ? -W + shaft + 0.013 : W - shaft;
              const czM = sz < 0 ? -D + fOff : D - fOff;
              g.box(rX0, fY0, czM - fW * 0.5, rX1, fY1, czM + fW * 0.5, 0, sx < 0 ? 1 : 2);
              const rZ0 = sz < 0 ? -D + shaft : D - shaft - 0.013, rZ1 = sz < 0 ? -D + shaft + 0.013 : D - shaft;
              const cxM = sx < 0 ? -W + fOff : W - fOff;
              g.box(cxM - fW * 0.5, fY0, rZ0, cxM + fW * 0.5, fY1, rZ1, 0, sz < 0 ? 16 : 32);
            }
            // Antique gilt necking astragal band + stepped walnut capital abacus
            if (pLayer === 6) {
              g.mat(11, C.gold, 0.04, 2.5);
              cBox(sx, sz, pTop - 0.23, pTop - 0.195, neck, 4 | 8);
              g.mat(pLayer, pCol, 0, pUV);
            } else {
              cBox(sx, sz, pTop - 0.23, pTop - 0.195, neck, 4 | 8);
            }
            cBox(sx, sz, pTop - 0.195, pTop, cap, 8);
          } else {
            const bH = Math.min(0.32, pTop * 0.08), cH = Math.min(0.24, pTop * 0.07);
            cBox(sx, sz, 0.02, 0.02 + bH, base, 4);
            cBox(sx, sz, 0.02 + bH, pTop - cH - 0.05, shaft, 4 | 8);
            cBox(sx, sz, pTop - cH - 0.05, pTop - cH, neck, 4 | 8);
            cBox(sx, sz, pTop - cH, pTop, cap, 8);
          }
          // Register corner pilaster footprints in adjacent wall.occ & room.items (NOT room.solids so player never snags)
          const occPad = cap + 0.012;
          for (const wk of [kX, kZ]) {
            const wall = room.walls[wk];
            const uc = wallU(wall, sx * W, sz * D);
            if (uc < (wall.uMin + wall.uMax) * 0.5) wall.occ.push({ u0: wall.uMin, u1: wall.uMin + occPad, y0: 0, y1: pTop });
            else wall.occ.push({ u0: wall.uMax - occPad, u1: wall.uMax, y0: 0, y1: pTop });
          }
          const hFoot = base * 0.55;
          room.items.push({ x: sx * (W - hFoot), z: sz * (D - hFoot), hx: hFoot, hz: hFoot, yaw: 0 });
        }
      }
    }
    const cornerClamp = (wall, key, kind) => {
      let cMin = 0, cMax = 0;
      const ends = key === 'front' ? [[1, 1], [-1, 1]] : key === 'back' ? [[-1, -1], [1, -1]] : key === 'left' ? [[-1, 1], [-1, -1]] : [[1, -1], [1, 1]];
      const cs0 = cornerScale[ends[0][0] + ',' + ends[0][1]];
      const cs1 = cornerScale[ends[1][0] + ',' + ends[1][1]];
      if (cs0) cMin = kind === 'cap' ? cs0.cap + 0.004 : kind === 'wain' ? cs0.base + 0.014 : cs0.collar + 0.004;
      if (cs1) cMax = kind === 'cap' ? cs1.cap + 0.004 : kind === 'wain' ? cs1.base + 0.014 : cs1.collar + 0.004;
      return [wall.uMin + cMin, wall.uMax - cMax];
    };
    const clampSegs = (segs, uA, uB) => {
      const out = [];
      for (const s of segs) {
        const a = Math.max(s[0], uA), b = Math.min(s[1], uB);
        if (b - a > 0.04) out.push([a, b]);
      }
      return out;
    };
    // walls
    for (const key of ['front', 'back', 'left', 'right']) {
      inWallFrame(ctx, key, (g2, wall) => {
        const wallTop = st.wallTop || H;
        const trimUV = st.trimLayer === 6 ? pbrUV(6, 1.55, 1.0) : 1.45;
        if (st.dado && st.dado > 0.25 && st.wall[0] === 9) {
          // Lower band (0..dado): warm satin walnut backing (L6) behind true 3D panelled boiserie woodwork
          const wainBack = [trimHi[0] * 0.78, trimHi[1] * 0.76, trimHi[2] * 0.74];
          g2.mat(st.trimLayer, wainBack, 0, trimUV);
          g2.uvFn = null;
          g2.holedRect(wall.uMin, wall.uMax, 0, st.dado, wall.holes);
          // Upper band (dado..wallTop): Round 13 1024^2 Venetian marmorino lime plaster (L9) at 1:1 physical metric scale (1.40m/tile)
          g2.mat(st.wall[0], st.wall[1], 0, st.wall[2]);
          const tH = st.wallUV || pbrMeters(9, 1.40, 1.0);
          const tW = st.wallUVW || tH;
          const yOff = st.dado;
          g2.uvFn = (p) => [p[0] / tW, (p[1] - yOff) / tH];
          g2.holedRect(wall.uMin, wall.uMax, st.dado, wallTop, wall.holes);
          g2.uvFn = null;
        } else {
          g2.mat(st.wall[0], st.wall[1], 0, st.wall[2]);
          if (st.wallUV) {
            const tH = st.wallUV;
            const tW = st.wallUVW || tH;
            g2.uvFn = (p) => [p[0] / tW, p[1] / tH];
          }
          g2.holedRect(wall.uMin, wall.uMax, 0, wallTop, wall.holes);
          g2.uvFn = null;
        }
        if (st.skirting) {
          const [uA, uB] = cornerClamp(wall, key, 'base');
          g2.mat(st.trimLayer, trimHi, 0, trimUV);
          for (const s of clampSegs(trimSegments(wall, 0.02, 0.20), uA, uB)) g2.moulding([[s[0], 0.02], [s[1], 0.02]], false, SKIRT);
        }
        if (st.dado) {
          const y = st.dado;
          const [uA, uB] = cornerClamp(wall, key, 'base');
          g2.mat(st.trimLayer, trimHi, 0, trimUV);
          for (const s of clampSegs(trimSegments(wall, y - 0.03, y + 0.03), uA, uB)) g2.moulding([[s[0], y - 0.03], [s[1], y - 0.03]], false, DADO);
          // True 3D recessed panelled Venetian boiserie wainscoting between skirting (0.205) and chair rail (y - 0.036)
          // Rails/stiles front at z=0.019 (19mm off wall -> 0 z-fight), raised center fields at z=0.013 inside 42mm recessed shadow channel
          const yBot = 0.205, yTop = y - 0.036;
          if (yTop - yBot >= 0.40) {
            const [wA, wB] = cornerClamp(wall, key, 'wain');
            const railH = 0.066, stileW = 0.066;
            const yIn0 = yBot + railH, yIn1 = yTop - railH;
            const panelCol = [Math.min(0.68, trimHi[0] * 1.08), Math.min(0.51, trimHi[1] * 1.06), Math.min(0.37, trimHi[2] * 1.04)];
            for (const seg of clampSegs(trimSegments(wall, 0.19, y - 0.032), wA, wB)) {
              const ua = seg[0] + (seg[0] <= wall.uMin + 0.01 ? 0.042 : 0.014);
              const ub = seg[1] - (seg[1] >= wall.uMax - 0.01 ? 0.042 : 0.014);
              const segLen = ub - ua;
              if (segLen < 0.28) continue;
              g2.mat(st.trimLayer, trimHi, 0, trimUV);
              g2.box(ua, yBot, 0, ub, yIn0, 0.019, 0, 16);
              g2.box(ua, yIn1, 0, ub, yTop, 0.019, 0, 16);
              const nBays = Math.max(1, Math.round(segLen / 0.72));
              const bayW = segLen / nBays;
              g2.box(ua, yIn0 + 0.001, 0, ua + stileW, yIn1 - 0.001, 0.019, 0, 4 | 8 | 16);
              g2.box(ub - stileW, yIn0 + 0.001, 0, ub, yIn1 - 0.001, 0.019, 0, 4 | 8 | 16);
              for (let k = 1; k < nBays; k++) {
                const sm = ua + k * bayW;
                g2.box(sm - stileW * 0.5, yIn0 + 0.001, 0, sm + stileW * 0.5, yIn1 - 0.001, 0.019, 0, 4 | 8 | 16);
              }
              g2.mat(st.trimLayer, panelCol, 0, trimUV);
              const py0 = yIn0 + 0.042, py1 = yIn1 - 0.042;
              if (py1 - py0 >= 0.16) {
                for (let k = 0; k < nBays; k++) {
                  const bx0 = (k === 0 ? ua + stileW : ua + k * bayW + stileW * 0.5) + 0.042;
                  const bx1 = (k === nBays - 1 ? ub - stileW : ua + (k + 1) * bayW - stileW * 0.5) - 0.042;
                  if (bx1 - bx0 >= 0.12) g2.box(bx0, py0, 0, bx1, py1, 0.013, 0, 16);
                }
              }
            }
          }
        }
        if (st.cornice) {
          const [cA, cB] = cornerClamp(wall, key, 'cap');
          g2.mat(st.corniceLayer || 15, st.corniceCol || C.plaster, 0, pbrUV(15, 1.20, 1.0));
          for (const s of clampSegs(trimSegments(wall, H - 0.2, H), cA, cB)) g2.moulding([[s[1], H], [s[0], H]], false, CORNICE);
        }
        // casings around openings + sills
        for (const h of wall.holes) {
          const fw = st.casingW || 0.13, cd = st.casingD || 0.045;
          g2.mat(st.casingLayer || st.trimLayer, st.casingCol || trimHi, 0, trimUV);
          if (h.shape === 'circle') g2.moulding(holePath(h, true), true, casingProfile(fw, cd));
          else if (h.door) {
            const hp = holePath(h, false);
            hp[0][1] = 0.21; hp[hp.length - 1][1] = 0.21;
            g2.moulding(hp, false, casingProfile(fw, cd));
          } else g2.moulding(holePath(h, false), false, casingProfile(fw, cd));
          if (!h.door && h.shape !== 'circle') {
            g2.mat(st.sillLayer || 5, st.sillCol || [0.9, 0.88, 0.85], 0, 1.2);
            g2.box(h.u0 - fw - 0.04, h.yb - 0.05, 0, h.u1 + fw + 0.04, h.yb, 0.2, 0, 16);
          }
          if (h.door) {
            // Carved jamb plinth blocks where casing meets skirting/floor
            g2.mat(st.casingLayer || st.trimLayer, st.casingCol || trimHi, 0, trimUV);
            g2.box(h.u0 - fw - 0.006, 0.02, 0.002, h.u0, 0.21, cd + 0.012, 0.004, 4 | 16);
            g2.box(h.u1, 0.02, 0.002, h.u1 + fw + 0.006, 0.21, cd + 0.012, 0.004, 4 | 16);
            // Bevelled Venetian stone & inlaid brushed-brass doorway threshold saddle (strictly non-overlapping, y=0.0265..0.028 < door y0=0.030, zero floor z-fight!)
            const cheek = Math.min(0.14, (h.u1 - h.u0) * 0.12);
            const uL = h.u0 + cheek, uR = h.u1 - cheek;
            g2.mat(st.sillLayer || 5, [0.76, 0.74, 0.70], 0, 1.2);
            g2.box(h.u0, 0.020, 0.002, uL, 0.0265, 0.145, 0.0025, 4);
            g2.box(uR, 0.020, 0.002, h.u1, 0.0265, 0.145, 0.0025, 4);
            g2.box(uL, 0.020, 0.002, uR, 0.0265, 0.030, 0, 4);
            g2.box(uL, 0.020, 0.110, uR, 0.0265, 0.145, 0.0025, 4);
            // Recessed gleaming antique brushed-brass wear plate in center of saddle
            g2.mat(11, C.brass, 0.03, 2.2);
            g2.box(uL + 0.002, 0.020, 0.032, uR - 0.002, 0.0278, 0.108, 0.0025, 4);
          }
        }
      });
    }
  }
  // Round 13: Post-furniture upper-wall architectural articulation across all wainscoted rooms.
  // Adds engaged fluted mid-wall bay pilasters, continuous satin-walnut frieze/architrave rail,
  // and 4-bar Venetian cream-stucco boiserie panel moulding frames inside EVERY clear bay (even narrow corners!).
  function dressUpperWalls(ctx, st) {
    const { room } = ctx;
    const H = room.H;
    const dado = st.dado || room.dado || 0;
    if (dado < 0.25 || H < 2.85) return;
    const yDadoTop = dado + 0.036;
    const yFriezeBot = H - 0.475;
    const yFriezeTop = H - 0.440;
    if (yFriezeBot - yDadoTop < 0.90) return;
    const trimHi = st.trimLayer === 6
      ? [Math.min(0.64, st.trim[0] * 1.30), Math.min(0.47, st.trim[1] * 1.30), Math.min(0.34, st.trim[2] * 1.28)]
      : st.trim;
    const trimUV = st.trimLayer === 6 ? pbrUV(6, 1.55, 1.0) : 1.45;
    const stuccoCol = [0.80, 0.76, 0.68];
    const stuccoUV = pbrUV(15, 1.20, 1.0);
    const py0 = yDadoTop + 0.12, py1 = yFriezeBot - 0.12, bw = 0.026, zd = 0.015;

    for (const key of ['front', 'back', 'left', 'right']) {
      inWallFrame(ctx, key, (g2, wall) => {
        // 1. Engaged fluted mid-wall bay pilasters dividing bare upper spans >= 2.85m into ~2.25m classical Venetian bays
        const baySpans = wallFree(wall, yDadoTop + 0.02, yFriezeBot - 0.02, 0.08);
        const addedPilasters = [];
        for (const iv of baySpans) {
          const len = iv[1] - iv[0];
          if (len < 2.85) continue;
          const nBays = Math.max(2, Math.round(len / 2.25));
          for (let k = 1; k < nBays; k++) {
            const u = iv[0] + len * k / nBays;
            g2.mat(st.trimLayer, trimHi, 0, trimUV);
            // Stepped plinth resting on dado rail
            g2.box(u - 0.062, yDadoTop, 0, u + 0.062, yDadoTop + 0.085, 0.034, 0, 4 | 16);
            // Fluted vertical shaft + proud 13mm center reed
            g2.box(u - 0.050, yDadoTop + 0.085, 0, u + 0.050, yFriezeBot - 0.115, 0.026, 0, 4 | 8 | 16);
            if (yFriezeBot - yDadoTop > 0.65) {
              g2.box(u - 0.017, yDadoTop + 0.13, 0.026, u + 0.017, yFriezeBot - 0.155, 0.039, 0, 16);
            }
            // Antique gilt necking band + stepped walnut capital supporting architrave rail
            g2.mat(11, C.gold, 0.04, 2.5);
            g2.box(u - 0.058, yFriezeBot - 0.115, 0, u + 0.058, yFriezeBot - 0.088, 0.034, 0, 4 | 8 | 16);
            g2.mat(st.trimLayer, trimHi, 0, trimUV);
            g2.box(u - 0.072, yFriezeBot - 0.088, 0, u + 0.072, yFriezeBot, 0.044, 0, 8 | 16);
            addedPilasters.push({ u0: u - 0.082, u1: u + 0.082, y0: yDadoTop, y1: yFriezeBot });
          }
        }
        // 2. Continuous horizontal satin-walnut picture/frieze architrave rail (strictly above bay pilaster capitals -> 0 z-fight!)
        g2.mat(st.trimLayer, trimHi, 0, trimUV);
        for (const fiv of wallFree(wall, yFriezeBot - 0.02, yFriezeTop + 0.02, 0.04)) {
          if (fiv[1] - fiv[0] < 0.24) continue;
          g2.box(fiv[0] + 0.008, yFriezeBot, 0, fiv[1] - 0.008, yFriezeTop, 0.024, 0, 16);
        }
        // Register mid-wall pilasters BEFORE boiserie frames & hangArt so each bay frames and centers its own artwork!
        for (const p of addedPilasters) wall.occ.push(p);
        // 3. 4-bar Venetian cream-stucco boiserie panel moulding frame inside EVERY clear upper wall bay (len >= 0.44m!)
        if (py1 - py0 >= 0.52) {
          g2.mat(15, stuccoCol, 0, stuccoUV);
          for (const iv of wallFree(wall, yDadoTop + 0.04, yFriezeBot - 0.04, 0.05)) {
            const u0 = iv[0] + 0.075, u1 = iv[1] - 0.075;
            if (u1 - u0 < 0.28) continue;
            g2.box(u0, py1 - bw, 0, u1, py1, zd, 0, 16);
            g2.box(u0, py0, 0, u1, py0 + bw, zd, 0, 16);
            g2.box(u0, py0 + bw + 0.001, 0, u0 + bw, py1 - bw - 0.001, zd, 0, 4 | 8 | 16);
            g2.box(u1 - bw, py0 + bw + 0.001, 0, u1, py1 - bw - 0.001, zd, 0, 4 | 8 | 16);
          }
        }
      });
    }
  }
  // curtains for low windows
  function hangCurtains(ctx, rnd, fabric) {
    for (const key of ['front', 'back', 'left', 'right']) {
      const wall = ctx.room.walls[key];
      for (const h of wall.holes) {
        if (h.door || h.shape === 'circle' || h.yb > 1.6) continue;
        h.ceil = ctx.room.H;
        h.hasCurtains = true;
        inWallFrame(ctx, key, (g2) => {
          const occ = fCurtains(g2, rnd, h, wall.uMin, wall.uMax, fabric);
          if (occ) wall.occ.push(occ);
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 6B. Round 7 Alley Atmosphere: Rain-Streaked Exterior Window-Pane Grime
  //     Framing (decalVerts + recessed dark iron sash) & Moody Dim Candlelit
  //     Windowsill Silhouettes + Backlit Sheer Valances (visible from alleys!)
  // --------------------------------------------------------------------------
  function emitDecalQuad(dg, p0, p1, p2, p3, uv0, uv1, uv2, uv3, col, alphaTint) {
    const prevOff = dg.layerOffset, prevAo = dg.aoFloor;
    dg.layerOffset = 0; dg.aoFloor = false;
    dg.mat(0, col, alphaTint === undefined ? 0.85 : alphaTint);
    const A = [p0[0], p0[1], p0[2], 0, 0, -1, uv0[0], uv0[1]];
    const B = [p1[0], p1[1], p1[2], 0, 0, -1, uv1[0], uv1[1]];
    const Cc = [p2[0], p2[1], p2[2], 0, 0, -1, uv2[0], uv2[1]];
    const D = [p3[0], p3[1], p3[2], 0, 0, -1, uv3[0], uv3[1]];
    dg.triV(A, B, Cc); dg.triV(A, Cc, D);
    dg.layerOffset = prevOff; dg.aoFloor = prevAo;
  }

  function fSillFlame(g, x, y, z, s) {
    s = s || 1;
    const prevOff = g.layerOffset;
    g.layerOffset = 0;
    g.mat(15, [1.0, 0.70, 0.28], 3.4);
    g.push(); g.tr(x, y, z);
    g.lathe([[0, 0], [0.008 * s, 0.008 * s], [0.007 * s, 0.022 * s], [0, 0.038 * s]], 6, {});
    g.pop();
    g.layerOffset = prevOff;
  }

  function fSillTaperStand(g, h) {
    h = h || 0.19;
    g.mat(11, [0.36, 0.27, 0.15], 0, 2);
    g.lathe([[0.036, 0], [0.034, 0.014], [0.011, 0.042], [0.008, h - 0.038], [0.022, h - 0.016], [0.024, h], [0.011, h]], 8, { capB: true, capT: true });
    g.mat(15, C.wax, 0.04, 3);
    g.cyl(0, h, 0, 0.0085, 0.13, 6, 'top');
    fSillFlame(g, 0, h + 0.132, 0, 0.92);
  }

  function fSillCandelabrum(g) {
    g.mat(4, [0.04, 0.042, 0.052], 0, 2);
    g.lathe([[0.040, 0], [0.036, 0.018], [0.012, 0.055], [0.009, 0.30], [0.022, 0.32], [0.011, 0.33]], 8, { capB: true, capT: true });
    for (const sgn of [-1, 1]) {
      g.tube([[0, 0.22, 0], [sgn * 0.06, 0.20, 0], [sgn * 0.105, 0.26, 0], [sgn * 0.105, 0.295, 0]], 0.0055, 5, {});
      g.push(); g.tr(sgn * 0.105, 0.285, 0);
      g.lathe([[0.020, 0], [0.022, 0.014], [0.009, 0.014]], 6, { capB: true, capT: true });
      g.mat(15, C.wax, 0.04, 3); g.cyl(0, 0.014, 0, 0.0075, 0.105, 6, 'top');
      fSillFlame(g, 0, 0.121, 0, 0.85);
      g.pop();
      g.mat(4, [0.04, 0.042, 0.052], 0, 2);
    }
    g.mat(15, C.wax, 0.04, 3); g.cyl(0, 0.33, 0, 0.008, 0.12, 6, 'top');
    fSillFlame(g, 0, 0.452, 0, 0.95);
  }

  function fSillRaven(g, side) {
    // Perched carved ebony raven silhouette facing sideways along the sill (iconic profile from dark alleys!)
    g.push();
    g.ry(side * Math.PI * 0.44);
    g.mat(6, [0.032, 0.032, 0.040], 0, 2);
    g.lathe([[0.038, 0], [0.036, 0.018], [0.028, 0.045], [0.034, 0.056], [0, 0.056]], 8, { capB: true });
    g.mat(4, [0.026, 0.028, 0.038], 0, 2);
    // Twin slender perched legs
    for (const sx of [-0.012, 0.012]) g.tube([[sx, 0.054, 0.004], [sx, 0.108, -0.006]], 0.0045, 5, {});
    // Tilted raven torso silhouette
    g.push(); g.tr(0, 0.148, -0.004); g.rx(-0.58);
    g.lathe([[0, -0.078], [0.020, -0.058], [0.035, -0.012], [0.033, 0.042], [0.019, 0.082], [0, 0.095]], 8, {});
    g.pop();
    // Swept folded tail feathers silhouette
    g.push(); g.tr(0, 0.105, -0.048); g.rx(-0.78);
    g.box(-0.018, -0.088, -0.005, 0.018, 0.010, 0.005, 0);
    g.pop();
    // Rounded head + sharp elongated hooked raven beak
    g.sphere(0, 0.244, 0.034, 0.025, 8, 5, 0.92);
    g.push(); g.tr(0, 0.242, 0.052); g.rx(Math.PI * 0.5 + 0.18);
    g.lathe([[0.011, 0], [0.006, 0.028], [0.001, 0.048]], 6, {});
    g.pop();
    g.pop();
  }

  function fSillBottle(g, h) {
    h = h || 0.29;
    g.mat(4, [0.04, 0.065, 0.052], 0, 2);
    g.lathe([[0.034, 0], [0.036, h * 0.52], [0.030, h * 0.64], [0.012, h * 0.74], [0.011, h * 0.94], [0.015, h], [0.007, h]], 8, { capB: true, capT: true });
  }

  function fSillHourglass(g) {
    // Watchmaker / gothic hourglass silhouette (h = 0.29, max r = 0.038)
    g.mat(6, [0.045, 0.036, 0.032], 0, 2);
    g.cyl(0, 0, 0, 0.038, 0.022, 8, true);
    g.cyl(0, 0.268, 0, 0.038, 0.022, 8, true);
    g.mat(11, [0.42, 0.32, 0.18], 0, 2);
    for (let k = 0; k < 3; k++) {
      const a = TAU * k / 3 + 0.3;
      g.cyl(Math.cos(a) * 0.030, 0.022, Math.sin(a) * 0.030, 0.0038, 0.246, 5, false);
    }
    const prevOff = g.layerOffset;
    g.layerOffset = 0;
    g.mat(3, [0.76, 0.56, 0.30], 0.18, 2);
    g.lathe([[0.027, 0.024], [0.028, 0.068], [0.005, 0.145], [0.028, 0.222], [0.027, 0.266]], 8, { capB: true, capT: true });
    g.layerOffset = prevOff;
  }

  function fSillMaskStand(g, side) {
    // Antique Venetian half-mask / shadowy bust silhouette on turned ebony pedestal
    g.push();
    g.ry(side * Math.PI * 0.36);
    g.mat(6, [0.038, 0.034, 0.038], 0, 2);
    g.lathe([[0.036, 0], [0.034, 0.016], [0.011, 0.042], [0.009, 0.145], [0.020, 0.162]], 8, { capB: true });
    g.mat(15, [0.36, 0.34, 0.32], 0.03, 2);
    g.sphere(0, 0.232, 0, 0.044, 8, 5, 1.48);
    // Subtle dark Venetian carnival beak/brow ridge in profile
    g.mat(4, [0.04, 0.04, 0.05], 0, 2);
    g.push(); g.tr(0, 0.230, 0.032); g.rx(Math.PI * 0.5 + 0.22);
    g.lathe([[0.014, 0], [0.007, 0.032], [0.001, 0.050]], 6, {});
    g.pop();
    g.pop();
  }

  function fSillRoseVase(g, rnd) {
    g.mat(4, [0.05, 0.055, 0.065], 0, 2);
    g.lathe([[0.030, 0], [0.034, 0.08], [0.015, 0.17], [0.021, 0.21], [0.014, 0.21]], 8, { capB: true });
    g.mat(6, C.stem, 0, 3);
    g.tube([[0, 0.19, 0], [0.018, 0.26, 0.005], [0.036, 0.315, 0.008]], 0.004, 5, {});
    fRose(g, 0.038, 0.322, 0.008, 0.034, 0.32);
    void rnd;
  }

  function fSillSmallBooks(g, rnd) {
    const pal = [[0.28, 0.07, 0.08], [0.08, 0.18, 0.12], [0.10, 0.13, 0.24]];
    let y = 0;
    for (let i = 0; i < 3; i++) {
      const bw = 0.072 - i * 0.005, bd = 0.038, th = 0.026;
      g.push(); g.tr((rnd() - 0.5) * 0.012, y, 0); g.ry((i - 1) * 0.12);
      g.mat(15, pal[i], 0, 3); g.box(-bw, 0, -bd, bw, th, bd, 0, 4);
      g.pop();
      y += th + 0.001;
    }
    g.mat(11, [0.42, 0.31, 0.16], 0, 2);
    g.cyl(0, y, 0, 0.028, 0.012, 8, true);
    g.mat(15, C.wax, 0.04, 3);
    g.cyl(0, y + 0.012, 0, 0.009, 0.092, 6, 'top');
    fSillFlame(g, 0, y + 0.106, 0, 0.88);
  }

  function buildWindowAtmosphere(ctx, rnd) {
    const { room, b, dg } = ctx;
    const t = room.t;
    const type = b.interiorType;
    const isGlasshouse = type === 'glasshouse';
    const zTopDec = -t * 0.5 - 0.044;
    const zBotDec = -t * 0.5 - 0.050;
    const zCorDec = -t * 0.5 - 0.056;
    const zSash0 = -t * 0.5 + 0.038;
    const zSash1 = -t * 0.5 + 0.068;
    const zVeil = 0.168;
    const zVeilOut = zVeil - 0.011;

    for (const key of ['front', 'back', 'left', 'right']) {
      const wall = room.walls[key];
      let hasClear = false;
      for (const h of wall.holes) {
        if (!h.door && h.shape !== 'circle' && !(h.win && h.win.stained)) { hasClear = true; break; }
      }
      if (!hasClear) continue;

      inWallFrame(ctx, key, (g2) => {
        if (dg) { dg.push(); dg.tr(wall.origin[0], 0, wall.origin[1]); dg.ry(wall.ry); }
        let winIdx = 0;
        for (const h of wall.holes) {
          if (h.door || h.shape === 'circle' || (h.win && h.win.stained)) continue;
          const wSpan = h.u1 - h.u0, hSpan = h.yt - h.yb;
          if (wSpan < 0.35 || hSpan < 0.45) continue;
          winIdx++;

          // 1. Rain-streaked exterior window-pane grime framing decals (decalVerts, strictly inside aperture!)
          if (dg) {
            const pad = 0.015;
            const uA = h.u0 + pad, uB = h.u1 - pad;
            const cols = h.shape === 'rect' ? 2 : 6;
            const flipU = rnd() < 0.5;
            const dropH = hSpan * (isGlasshouse ? 0.24 : 0.46);
            // Layer 1: Vertical rain-runoff streaks from top arch/lintel (water_stain_a: u=0.006..0.244, v=0.506..0.744)
            for (let k = 0; k < cols; k++) {
              const f0 = k / cols, f1 = (k + 1) / cols;
              const x0 = lerp(uA, uB, f0), x1 = lerp(uA, uB, f1);
              const yt0 = holeTop(h, x0) - pad, yt1 = holeTop(h, x1) - pad;
              const yb0 = Math.max(h.yb + pad + 0.05, yt0 - dropH);
              const yb1 = Math.max(h.yb + pad + 0.05, yt1 - dropH);
              if (yt0 <= yb0 + 0.03 || yt1 <= yb1 + 0.03) continue;
              const tu0 = lerp(0.006, 0.244, flipU ? 1 - f0 : f0);
              const tu1 = lerp(0.006, 0.244, flipU ? 1 - f1 : f1);
              emitDecalQuad(
                dg,
                [x0, yb0, zTopDec], [x1, yb1, zTopDec], [x1, yt1, zTopDec], [x0, yt0, zTopDec],
                [tu0, 0.506], [tu1, 0.506], [tu1, 0.744], [tu0, 0.744],
                [0.40, 0.44, 0.50], 0.85
              );
            }
            // Layer 2: Lower sill splash & damp condensation grime (wall_grime_a: u=0.506..0.744, v=0.006..0.244)
            const riseH = hSpan * (isGlasshouse ? 0.16 : 0.28);
            const y0B = h.yb + pad;
            const y1L = Math.min(y0B + riseH, holeTop(h, uA) - pad - 0.04);
            const y1R = Math.min(y0B + riseH, holeTop(h, uB) - pad - 0.04);
            if (y1L > y0B + 0.06 && y1R > y0B + 0.06) {
              const bu0 = flipU ? 0.744 : 0.506, bu1 = flipU ? 0.506 : 0.744;
              emitDecalQuad(
                dg,
                [uA, y0B, zBotDec], [uB, y0B, zBotDec], [uB, y1R, zBotDec], [uA, y1L, zBotDec],
                [bu0, 0.006], [bu1, 0.006], [bu1, 0.244], [bu0, 0.244],
                [0.34, 0.38, 0.36], 0.85
              );
            }
            // Layer 3: Subtle lower-corner soot grime vignettes on non-glasshouse panes (soot_scorch: u=0.506..0.744, v=0.756..0.994)
            if (!isGlasshouse) {
              const cw = Math.min(0.42, (uB - uA) * 0.28);
              const ch = Math.min(0.42, hSpan * 0.22);
              for (const [cx0, cx1] of [[uA, uA + cw], [uB - cw, uB]]) {
                const cyTop = Math.min(y0B + ch, holeTop(h, (cx0 + cx1) * 0.5) - pad - 0.04);
                if (cyTop <= y0B + 0.06) continue;
                emitDecalQuad(
                  dg,
                  [cx0, y0B, zCorDec], [cx1, y0B, zCorDec], [cx1, cyTop, zCorDec], [cx0, cyTop, zCorDec],
                  [0.506, 0.756], [0.744, 0.756], [0.744, 0.994], [0.506, 0.994],
                  [0.24, 0.24, 0.28], 0.85
                );
              }
            }
          }

          // 2. 3D Weathered Dark-Iron Recessed Perimeter Sash Frame & Corner Gussets (strictly inside reveal, clear of glass/muntins!)
          const ins = 0.006;
          const uL = h.u0 + ins, uR = h.u1 - ins, yB = h.yb + ins;
          const sw = isGlasshouse ? 0.046 : 0.038;
          const sashCol = [0.055, 0.060, 0.072];
          const yLTop = holeTop(h, uL) - ins, yRTop = holeTop(h, uR) - ins;
          const yLInTop = holeTop(h, uL + sw) - ins, yRInTop = holeTop(h, uR - sw) - ins;
          if (uR - uL > sw * 3.0 && yLInTop > yB + sw * 2.5 && yRInTop > yB + sw * 2.5) {
            // Left & right vertical sash stiles (disjoint from bottom & top rails)
            g2.layerOffset = 0; g2.mat(4, sashCol, 0, 2);
            g2.quad([uL, yB, zSash0], [uL, yLTop, zSash0], [uL + sw, yLInTop, zSash0], [uL + sw, yB, zSash0], [0, 0, -1]);
            g2.quad([uR - sw, yB, zSash0], [uR - sw, yRInTop, zSash0], [uR, yRTop, zSash0], [uR, yB, zSash0], [0, 0, -1]);
            g2.quad([uL + sw, yB, zSash0], [uL + sw, yB + sw, zSash0], [uR - sw, yB + sw, zSash0], [uR - sw, yB, zSash0], [0, 0, -1]);

            g2.layerOffset = INTERIOR_LAYER_FLAG; g2.mat(4, sashCol, 0, 2);
            g2.quad([uL, yB, zSash1], [uL + sw, yB, zSash1], [uL + sw, yLInTop, zSash1], [uL, yLTop, zSash1], [0, 0, 1]);
            g2.quad([uR - sw, yB, zSash1], [uR, yB, zSash1], [uR, yRTop, zSash1], [uR - sw, yRInTop, zSash1], [0, 0, 1]);
            g2.quad([uL + sw, yB, zSash1], [uR - sw, yB, zSash1], [uR - sw, yB + sw, zSash1], [uL + sw, yB + sw, zSash1], [0, 0, 1]);
            // Inner aperture reveal edges of stiles & bottom rail
            g2.quad([uL + sw, yB + sw, zSash0], [uL + sw, yLInTop - sw, zSash0], [uL + sw, yLInTop - sw, zSash1], [uL + sw, yB + sw, zSash1], [1, 0, 0]);
            g2.quad([uR - sw, yB + sw, zSash1], [uR - sw, yRInTop - sw, zSash1], [uR - sw, yRInTop - sw, zSash0], [uR - sw, yB + sw, zSash0], [-1, 0, 0]);
            g2.quad([uL + sw, yB + sw, zSash0], [uL + sw, yB + sw, zSash1], [uR - sw, yB + sw, zSash1], [uR - sw, yB + sw, zSash0], [0, 1, 0]);

            // Curved / straight upper sash head rail following holeTop(h, u)
            const hCols = h.shape === 'rect' ? 1 : 6;
            for (let k = 0; k < hCols; k++) {
              const ua = lerp(uL + sw, uR - sw, k / hCols);
              const ub = lerp(uL + sw, uR - sw, (k + 1) / hCols);
              const ta = holeTop(h, ua) - ins, tb = holeTop(h, ub) - ins;
              if (ta <= yB + sw * 2 || tb <= yB + sw * 2) continue;
              g2.layerOffset = 0; g2.mat(4, sashCol, 0, 2);
              g2.quad([ua, ta - sw, zSash0], [ua, ta, zSash0], [ub, tb, zSash0], [ub, tb - sw, zSash0], [0, 0, -1]);
              g2.layerOffset = INTERIOR_LAYER_FLAG; g2.mat(4, sashCol, 0, 2);
              g2.quad([ua, ta - sw, zSash1], [ub, tb - sw, zSash1], [ub, tb, zSash1], [ua, ta, zSash1], [0, 0, 1]);
              const dn = g2.faceN([ua, ta - sw, zSash0], [ub, tb - sw, zSash0], [ub, tb - sw, zSash1]);
              g2.quad([ua, ta - sw, zSash0], [ub, tb - sw, zSash0], [ub, tb - sw, zSash1], [ua, ta - sw, zSash1], dn[1] > 0 ? [-dn[0], -dn[1], -dn[2]] : dn);
            }

            // Delicate weathered iron corner gussets (inset 8mm inside zSash0..zSash1 -> zero z-fight!)
            const gSz = Math.min(0.085, (uR - uL) * 0.09);
            const zGOut = zSash0 + 0.008, zGIn = zSash1 - 0.008;
            const emitGusset = (a, b2, c2) => {
              g2.layerOffset = 0; g2.mat(4, [0.04, 0.042, 0.05], 0, 2);
              g2.tri([a[0], a[1], zGOut], [c2[0], c2[1], zGOut], [b2[0], b2[1], zGOut], [0, 0, -1]);
              g2.layerOffset = INTERIOR_LAYER_FLAG; g2.mat(4, [0.04, 0.042, 0.05], 0, 2);
              g2.tri([a[0], a[1], zGIn], [b2[0], b2[1], zGIn], [c2[0], c2[1], zGIn], [0, 0, 1]);
            };
            emitGusset([uL + sw, yB + sw], [uL + sw + gSz, yB + sw], [uL + sw, yB + sw + gSz]);
            emitGusset([uR - sw, yB + sw], [uR - sw, yB + sw + gSz], [uR - sw - gSz, yB + sw]);
            if (h.shape === 'rect') {
              emitGusset([uL + sw, yLInTop - sw], [uL + sw, yLInTop - sw - gSz], [uL + sw + gSz, yLInTop - sw]);
              emitGusset([uR - sw, yRInTop - sw], [uR - sw - gSz, yRInTop - sw], [uR - sw, yRInTop - sw - gSz]);
            }
          }

          if (isGlasshouse) continue;

          // 3. Moody Dim Candlelit Backlit Sheer Valance & Asymmetric Corner Drape (only on curtain-less windows so fCurtains views stay unobstructed!)
          const side = ((winIdx + (hashStr(b.id) & 1)) & 1) ? 1 : -1;
          const alwaysVeil = type === 'apartment' || type === 'asylum_ward' || type === 'lighthouse_room' || b.id === 'campanile';
          const hasVeil = !h.hasCurtains && (alwaysVeil || rnd() < 0.72);
          if (hasVeil) {
            const coldHaunt = (type === 'asylum_ward' && (winIdx & 1) === 1) || (type === 'apartment' && rnd() < 0.24);
            const extCol = coldHaunt ? [0.22, 0.27, 0.36] : [0.54, 0.31, 0.13];
            const extEm = coldHaunt ? (0.14 + rnd() * 0.07) : (0.24 + rnd() * 0.12);
            const inCol = coldHaunt ? [0.64, 0.68, 0.74] : [0.80, 0.74, 0.62];
            const vU0 = h.u0 + 0.025, vU1 = h.u1 - 0.025;
            const valDrop = Math.min(0.46, Math.max(0.24, hSpan * 0.20));
            const yValBase = Math.max(h.yb + 0.36, h.yt - valDrop);
            const vCols = 6;

            // Upper scalloped pleated valance (strictly inside window opening; hem stays >= yValBase so zero overlap with side veil!)
            for (let k = 0; k < vCols; k++) {
              const f0 = k / vCols, f1 = (k + 1) / vCols;
              const x0 = lerp(vU0, vU1, f0), x1 = lerp(vU0, vU1, f1);
              const t0 = holeTop(h, x0) - 0.02, t1 = holeTop(h, x1) - 0.02;
              const b0 = Math.min(t0 - 0.04, yValBase + (1 - Math.abs(Math.sin(f0 * Math.PI * 3))) * 0.032);
              const b1 = Math.min(t1 - 0.04, yValBase + (1 - Math.abs(Math.sin(f1 * Math.PI * 3))) * 0.032);
              if (t0 <= b0 + 0.02 || t1 <= b1 + 0.02) continue;
              const dz0 = Math.sin(f0 * Math.PI * 6) * 0.007;
              const dz1 = Math.sin(f1 * Math.PI * 6) * 0.007;
              g2.layerOffset = INTERIOR_LAYER_FLAG; g2.mat(10, inCol, 0.02, 2.2);
              g2.quad([x0, b0, zVeil + dz0], [x1, b1, zVeil + dz1], [x1, t1, zVeil + dz1], [x0, t0, zVeil + dz0], [0, 0, 1]);
              g2.layerOffset = 0; g2.mat(10, extCol, extEm, 2.2);
              g2.quad([x0, b0, zVeilOut + dz0], [x0, t0, zVeilOut + dz0], [x1, t1, zVeilOut + dz1], [x1, b1, zVeilOut + dz1], [0, 0, -1]);
            }

            // Asymmetric partially-drawn sheer side drape (starts cleanly BELOW yValBase -> zero overlap with valance!)
            const drapeW = Math.min(0.62, (vU1 - vU0) * (0.28 + rnd() * 0.08));
            const dEdge = side < 0 ? vU0 : vU1;
            const dInner = side < 0 ? vU0 + drapeW : vU1 - drapeW;
            const dYBot = h.yb + 0.06;
            const dYTop = Math.min(yValBase - 0.008, holeTop(h, dEdge) - 0.06);
            if (dYTop > dYBot + 0.25) {
              const dRows = 3, dCols = 2;
              const ys = [];
              for (let r = 0; r <= dRows; r++) ys.push(lerp(dYBot, dYTop, r / dRows));
              const P = (ci, ri, zBase) => {
                const fr = ri / dRows, fc = ci / dCols;
                // Gentle cinch waist at 45% height
                const gather = 1.0 - 0.24 * Math.sin(fr * Math.PI);
                const uu = lerp(dEdge, dEdge + (dInner - dEdge) * gather, fc);
                const zz = zBase + Math.sin(fc * Math.PI * 3) * 0.007;
                return [uu, ys[ri], zz];
              };
              for (let ci = 0; ci < dCols; ci++) {
                for (let ri = 0; ri < dRows; ri++) {
                  g2.layerOffset = INTERIOR_LAYER_FLAG; g2.mat(10, inCol, 0.02, 2.2);
                  const a = P(ci, ri, zVeil), b2 = P(ci + 1, ri, zVeil), c2 = P(ci + 1, ri + 1, zVeil), d2 = P(ci, ri + 1, zVeil);
                  g2.quad(a, b2, c2, d2, [0, 0, 1]);
                  g2.layerOffset = 0; g2.mat(10, extCol, extEm, 2.2);
                  const ao = P(ci, ri, zVeilOut), bo = P(ci + 1, ri, zVeilOut), co = P(ci + 1, ri + 1, zVeilOut), do2 = P(ci, ri + 1, zVeilOut);
                  g2.quad(ao, do2, co, bo, [0, 0, -1]);
                }
              }
            }
            g2.layerOffset = INTERIOR_LAYER_FLAG;
          }

          // 4. Haunting Dark Candlelit Windowsill Silhouettes (sitting cleanly at y = h.yb + 0.004, z = 0.088 on the 0.20m interior stone sill!)
          const ySill = h.yb + 0.004;
          const zSill = 0.088;
          const uMargin = Math.min(0.18, wSpan * 0.16);
          const uLo = h.u0 + uMargin, uHi = h.u1 - uMargin;
          if (uHi - uLo < 0.34) continue;
          const uProp = clamp(side < 0 ? uLo + (uHi - uLo) * 0.16 : uHi - (uHi - uLo) * 0.16, uLo, uHi);
          const compShift = Math.min(0.28, (uHi - uLo) * 0.42);
          const uComp = clamp(uProp - side * compShift, uLo, uHi);
          const hasComp = Math.abs(uComp - uProp) >= 0.19;

          // Choose eerie Gothic Venetian windowsill vignette matching room character
          let motif;
          if (type === 'asylum_ward') motif = (winIdx % 3 === 0) ? 'mask' : (winIdx % 3 === 1) ? 'raven' : 'candelabrum';
          else if (type === 'watchmaker' || b.id === 'campanile') motif = (winIdx & 1) ? 'hourglass' : 'raven';
          else if (type === 'library' || type === 'bookshop') motif = (winIdx & 1) ? 'books' : 'candelabrum';
          else if (type === 'flower_shop') motif = (winIdx & 1) ? 'rose' : 'candelabrum';
          else if (type === 'music_salon') motif = (winIdx & 1) ? 'candelabrum' : 'mask';
          else if (type === 'cafe') motif = (winIdx & 1) ? 'bottle_candle' : 'rose';
          else if (type === 'lighthouse_room') motif = (winIdx & 1) ? 'raven' : 'books';
          else if (type === 'waiting_room') motif = (winIdx & 1) ? 'hourglass' : 'bottle_candle';
          else if (type === 'guardhouse') motif = (winIdx & 1) ? 'books' : 'bottle_candle';
          else if (type === 'mask_shop') motif = (winIdx & 1) ? 'mask' : 'candelabrum';
          else if (type === 'apothecary') motif = (winIdx & 1) ? 'hourglass' : 'bottle_candle';
          else if (type === 'bacaro') motif = (winIdx & 1) ? 'bottle_candle' : 'candelabrum';
          else {
            // Apartments: rich eerie silhouette variety along dark alleys!
            const pool = ['raven', 'candelabrum', 'mask', 'books', 'rose'];
            motif = pool[(winIdx + (hashStr(b.id) % pool.length)) % pool.length];
          }

          g2.layerOffset = INTERIOR_LAYER_FLAG;
          if (motif === 'candelabrum') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillCandelabrum(g2); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillBottle(g2, 0.28 + rnd() * 0.05); g2.pop(); }
          } else if (motif === 'raven') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillRaven(g2, -side); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillTaperStand(g2, 0.18 + rnd() * 0.05); g2.pop(); }
          } else if (motif === 'mask') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillMaskStand(g2, -side); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillTaperStand(g2, 0.16 + rnd() * 0.04); g2.pop(); }
          } else if (motif === 'hourglass') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillHourglass(g2); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillTaperStand(g2, 0.17 + rnd() * 0.04); g2.pop(); }
          } else if (motif === 'rose') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillRoseVase(g2, rnd); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillTaperStand(g2, 0.15 + rnd() * 0.04); g2.pop(); }
          } else if (motif === 'books') {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillSmallBooks(g2, rnd); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillBottle(g2, 0.26 + rnd() * 0.04); g2.pop(); }
          } else {
            g2.push(); g2.tr(uProp, ySill, zSill); fSillTaperStand(g2, 0.20 + rnd() * 0.04); g2.pop();
            if (hasComp) { g2.push(); g2.tr(uComp, ySill, zSill); fSillBottle(g2, 0.29 + rnd() * 0.05); g2.pop(); }
          }
        }
        g2.layerOffset = INTERIOR_LAYER_FLAG;
        if (dg) dg.pop();
      });
    }
  }
  function ceilingBeams(ctx, col) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const beamCol = [Math.min(0.56, col[0] * 1.25), Math.min(0.42, col[1] * 1.25), Math.min(0.30, col[2] * 1.25)];
    g.mat(6, beamCol, 0, pbrUV(6, 1.55, 1.0));
    const cp = room.cornerPilasters || {};
    const cExt = (sx, sz) => (cp[sx + ',' + sz] ? cp[sx + ',' + sz] + 0.004 : 0);
    // All 4 perimeter timber wall plates inset cleanly between corner pilaster capitals (0 z-fight!)
    const fX0 = -W + cExt(-1, 1), fX1 = W - cExt(1, 1);
    const bX0 = -W + cExt(-1, -1), bX1 = W - cExt(1, -1);
    const lZ0 = -D + Math.max(0.162, cExt(-1, -1)), lZ1 = D - Math.max(0.162, cExt(-1, 1));
    const rZ0 = -D + Math.max(0.162, cExt(1, -1)), rZ1 = D - Math.max(0.162, cExt(1, 1));
    if (fX1 > fX0 + 0.1) g.box(fX0, H - 0.19, D - 0.16, fX1, H, D, 0, 8 | 32);
    if (bX1 > bX0 + 0.1) g.box(bX0, H - 0.19, -D, bX1, H, -D + 0.16, 0, 8 | 16);
    if (lZ1 > lZ0 + 0.1) g.box(-W, H - 0.19, lZ0, -W + 0.16, H, lZ1, 0, 8 | 1);
    if (rZ1 > rZ0 + 0.1) g.box(W - 0.16, H - 0.19, rZ0, W, H, rZ1, 0, 8 | 2);
    // Transverse dark-oak ceiling beams + sculpted oak wall corbel brackets (strictly above frieze rail H-0.44 & clear of windows!)
    const n = Math.max(3, Math.round((2 * W) / 1.65));
    for (let i = 1; i < n; i++) {
      const x = -W + (2 * W) * i / n;
      if (Math.abs(x) > W - 0.30) continue;
      g.box(x - 0.095, H - 0.27, -D + 0.162, x + 0.095, H, D - 0.162, 0, 8);
      for (const [wk, uC] of [['back', x], ['front', -x]]) {
        const wall = room.walls[wk];
        if (wallSpanFree(wall, uC - 0.13, uC + 0.13, H - 0.43, H - 0.24, 0.03)) {
          inWallFrame(ctx, wk, (g2) => {
            g2.mat(6, beamCol, 0, pbrUV(6, 1.55, 1.0));
            g2.box(uC - 0.095, H - 0.35, 0, uC + 0.095, H - 0.27, 0.24, 0, 8 | 16);
            g2.box(uC - 0.080, H - 0.42, 0, uC + 0.080, H - 0.35, 0.14, 0, 8 | 16);
          });
        }
      }
    }
  }
  // Round 13: Sculpted 3D Venetian coffered stucco ceiling (kills flat glossy blank ceilings in non-beam rooms!)
  // twinLights=true -> 2-bay X rhythm (frames twin pendants at ±0.35..0.45*W); false -> 3-bay X rhythm (frames center chandelier at 0,0)
  function ceilingCoffers(ctx, col, twinLights) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const cCol = col || [0.81, 0.77, 0.69];
    const ribW = 0.15, ribH = 0.085, ins = 0.32;
    const x0 = -W + ins, x1 = W - ins, z0 = -D + ins, z1 = D - ins;
    if (x1 - x0 < 1.8 || z1 - z0 < 1.8) return;
    g.mat(15, cCol, 0, pbrUV(15, 1.20, 1.0));
    // Outer stepped coffer perimeter frame (4 non-overlapping strips, skip top face 8)
    g.box(x0, H - ribH, z0, x1, H, z0 + ribW, 0, 8);
    g.box(x0, H - ribH, z1 - ribW, x1, H, z1, 0, 8);
    g.box(x0, H - ribH, z0 + ribW + 0.001, x0 + ribW, H, z1 - ribW - 0.001, 0, 8 | 16 | 32);
    g.box(x1 - ribW, H - ribH, z0 + ribW + 0.001, x1, H, z1 - ribW - 0.001, 0, 8 | 16 | 32);
    // Transverse X ribs (strictly inside outer perimeter frame)
    const inX0 = x0 + ribW, inX1 = x1 - ribW, inZ0 = z0 + ribW, inZ1 = z1 - ribW;
    const xCuts = twinLights
      ? [0]
      : (inX1 - inX0 > 4.2 ? [lerp(inX0, inX1, 1 / 3), lerp(inX0, inX1, 2 / 3)] : []);
    for (const rx of xCuts) {
      g.box(rx - ribW * 0.45, H - ribH, inZ0 + 0.001, rx + ribW * 0.45, H, inZ1 - 0.001, 0, 8 | 16 | 32);
    }
    // Longitudinal Z ribs (2 ribs at ±1/3 Z when room deep enough, split cleanly between X ribs -> 0 crossing z-fight!)
    const zCuts = (inZ1 - inZ0 > 3.8) ? [lerp(inZ0, inZ1, 1 / 3), lerp(inZ0, inZ1, 2 / 3)] : [];
    const xSegs = [inX0];
    for (const rx of xCuts) { xSegs.push(rx - ribW * 0.45 - 0.001, rx + ribW * 0.45 + 0.001); }
    xSegs.push(inX1);
    for (const rz of zCuts) {
      for (let i = 0; i < xSegs.length; i += 2) {
        const xa = xSegs[i] + 0.001, xb = xSegs[i + 1] - 0.001;
        if (xb - xa > 0.15) g.box(xa, H - ribH, rz - ribW * 0.45, xb, H, rz + ribW * 0.45, 0, 8 | 1 | 2);
      }
    }
    // Central carved Venetian plaster rosette medallion (only when center bay is open, i.e. !twinLights)
    if (!twinLights) {
      g.push(); g.tr(0, H, 0);
      g.lathe([[0.62, 0.0], [0.56, -0.028], [0.42, -0.048], [0.24, -0.056], [0.0, -0.062]], 14, { crease: 65 });
      g.pop();
    }
  }

  // --------------------------------------------------------------------------
  // 7. Palazzo templates
  // --------------------------------------------------------------------------
  function hangCeilingLight(ctx, x, z, kind, rnd, o) {
    const { g, room } = ctx;
    o = o || {};
    g.push(); g.tr(x, room.H, z);
    let ly;
    if (kind === 'chandelier') ly = fChandelier(g, o.drop || Math.min(1.1, room.H - 2.55), o.arms || 6, o.rad || 0.42, {});
    else ly = fPendantLamp(g, o.drop || Math.min(1.0, room.H - 2.4), o);
    const p = g.wpos(0, ly, 0);
    g.pop();
    addLight(ctx, p, o.col || WARM, o.radius || 7.6, o.intensity || 0.72);
  }

  function tplCafe(ctx, rnd) {
    const { room } = ctx;
    const W = room.W, D = room.D;
    // bar counter & back bar along the back wall (left half)
    const L = clamp(W * 0.75, 2.6, 4.2);
    const bx = -W + 0.5 + L / 2 + 0.2;
    const backOk = putWall(ctx, 'back', bx, L + 0.3, 0.42, 2.45, (g) => fBackBar(g, rnd, L + 0.3, 2.45));
    if (backOk) {
      const p = room.walls.back.toB(bx, 0.03 + 0.42 + 0.85 + 0.3);
      put(ctx, p[0], p[1], Math.PI, L / 2 + 0.05, 0.45, 1.1, (g) => fBarCounter(g, rnd, L), { off: [0, -0.07] });
        for (let i = 0; i < 3; i++) {
          const sx = p[0] - L / 2 + 0.5 + i * (L - 1.0) / 2;
          put(ctx, sx, p[1] + 0.85, 0, 0.21, 0.21, 0.8, (g) => { fStool(g, { fabric: C.leather }); addSeat(ctx, g, 'barstool', '吧台高脚凳', 0.68, -1); });
        }
        // Keep generous customer walk apron clear in front of bar stools so bistro tables never wall off the bar
        room.keep.push({ x: p[0], z: p[1] + 1.46, hx: L * 0.5 + 0.45, hz: 0.40, yaw: 0 });
        addPropAnchor(ctx, ctx.g, p[0] - L * 0.2, 0.98, p[1] + 0.15, 'espresso', '热浓缩黑咖啡');
      addPropAnchor(ctx, ctx.g, p[0] + L * 0.2, 0.98, p[1] + 0.15, 'bottle', '诺克维亚葡萄酒瓶');
      addPropAnchor(ctx, ctx.g, p[0] + 0.02, 1.072, p[1] + 0.14, 'medkit', '急救药包');
      for (let i = 0; i < 2; i++) hangCeilingLight(ctx, p[0] - L * 0.28 + i * L * 0.56, p[1], 'pendant', rnd, { radius: 7.4, intensity: 1.08, drop: 1.05, col: [1.0, 0.62, 0.26], glass: [0.97, 0.70, 0.38] });
    }
    // upright piano on the right wall, fireplace on the left wall
    let fireOk = false;
    for (const u of [-0.6, 0.4, -1.4]) {
      if (putWall(ctx, 'left', u * (D / 3.5), 2.0, 0.92, 1.25, (g) => {
        g.tr(0, 0, -0.46 + 0.3);
        const f = fFireplace(g, rnd, room.H);
        addLight(ctx, g.wpos(f[0], f[1], f[2]), FIRE, 8.2, 1.24, { flicker: true });
        addFireEmitter(ctx, g.wpos(0, 0.20, -0.10), { scale: 0.70, radius: 0.25, height: 0.55, kind: 'hearth' });
      }, { holeH: 2.5 })) { fireOk = true; break; }
    }
    for (const u of [-1.6, -0.8, 0.6]) {
      const uu = u * (D / 3.5);
      if (putWall(ctx, 'right', uu, 1.5, 0.62, 1.3, (g) => {
        fUprightPiano(g, rnd);
        addLight(ctx, g.wpos(0, 1.32, 0.35), CANDLE, 6.8, 1.05, { flicker: true });
        if (ctx.pianoSpots) {
          const wp = g.wpos(0, 0, 0);
          const wd = g.wdir(0, 0, 1);
          ctx.pianoSpots.push({
            id: ctx.b.id + '_piano',
            buildingId: ctx.b.id,
            kind: 'upright',
            x: wp[0], y: wp[1], z: wp[2],
            yaw: Math.atan2(wd[0], wd[2])
          });
        }
      })) {
        const p = room.walls.right.toB(uu, 0.03 + 0.62 + 0.3);
        put(ctx, p[0], p[1], -Math.PI / 2 + Math.PI, 0.45, 0.2, 0.5, (g) => { fPianoBench(g, 0.9, {}); addSeat(ctx, g, 'piano_bench', '钢琴琴凳', 0.48, 1); });
        break;
      }
    }
    // Lounge leather armchair, commode & entry racks placed before bistro tables so tables respect >= 0.68m aisles around all furniture
    for (const [ax, az, ayaw] of [[W - 0.95, D - 1.15, -2.4], [-W + 0.95, D - 1.15, 2.4]]) {
      if (put(ctx, ax, az, ayaw, 0.42, 0.40, 1.0, (g) => { fArmchair(g, { leather: true, fabric: C.leather }); addSeat(ctx, g, 'armchair', '咖啡馆皮质扶手椅', 0.46, 1); })) break;
    }
    for (const [key, u] of [['back', W * 0.55], ['right', D * 0.25]]) {
      if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (g) => fCommode(g, rnd, { top: 'bottles' }))) break;
    }
    put(ctx, 1.32, D - 0.45, 0, 0.3, 0.3, 1.9, (g) => fCoatRack(g, rnd)) || put(ctx, W - 0.45, D - 0.72, 0, 0.3, 0.3, 1.9, (g) => fCoatRack(g, rnd));
    put(ctx, -1.22, D - 0.45, 0, 0.16, 0.16, 0.95, (g) => { fUmbrellaStand(g, rnd); addPropAnchor(ctx, g, 0, 0.42, 0.08, 'umbrella', '黑色长柄雨伞'); }) || put(ctx, -W + 0.35, D - 0.72, 0, 0.16, 0.16, 0.95, (g) => { fUmbrellaStand(g, rnd); addPropAnchor(ctx, g, 0, 0.42, 0.08, 'umbrella', '黑色长柄雨伞'); });
    // bistro tables, each with two chairs & guaranteed >= 0.68m walkable clearances
    const cand = [];
    for (let gx = -W + 1.05; gx <= W - 1.05; gx += 0.68) for (let gz = -D + 1.05; gz <= D - 1.00; gz += 0.68) cand.push([gx + (rnd() - 0.5) * 0.12, gz + (rnd() - 0.5) * 0.12]);
    let nt = 0;
    for (const [x, z] of cand) {
      if (nt >= 5) break;
      const baseYaw = (rnd() - 0.5) * 0.45 + (rnd() < 0.5 ? 0 : Math.PI / 2);
      const yaw = bistroEnsembleFits(room, x, z, baseYaw) ? baseYaw : (bistroEnsembleFits(room, x, z, baseYaw + Math.PI * 0.5) ? baseYaw + Math.PI * 0.5 : null);
      if (yaw === null) continue;
      put(ctx, x, z, yaw, 0.36, 0.36, 0.75, (g) => {
        fBistroTable(g, rnd, {});
        if (nt === 0) addPropAnchor(ctx, g, 0.08, 0.75, 0.05, 'espresso', '热浓缩咖啡');
        else if (nt === 1) addPropAnchor(ctx, g, -0.06, 0.75, -0.04, 'bottle', '红酒玻璃瓶');
        else if (nt === 2) addPropAnchor(ctx, g, 0.04, 0.75, -0.05, 'clipping', '泛黄剪报');
      });
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const side of [-1, 1]) {
        const cx = x + side * 0.68 * c, cz = z - side * 0.68 * s;
        put(ctx, cx, cz, yaw - side * Math.PI / 2 + (rnd() - 0.5) * 0.3, 0.24, 0.24, 0.95, (g) => { fBistroChair(g, {}); addSeat(ctx, g, 'cafe_chair', '咖啡馆圆椅', 0.45, 1); });
      }
      nt++;
    }
    hangCeilingLight(ctx, 0, 0, 'chandelier', rnd, { radius: 8.2, intensity: 0.64, col: [1.0, 0.61, 0.27] });
    void fireOk;
  }

  function tplLibrary(ctx, rnd, bookshop) {
    const { room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const bh = bookshop ? Math.min(2.5, H - 0.6) : H - 0.30;
    // bookcases along back + side walls
    const lined = { back: [], left: [], right: [] };
    for (const key of ['back', 'left', 'right']) {
      const wall = room.walls[key];
      for (const iv of wallFree(wall, 0, bh, 0.05)) {
        let iv0 = iv[0], iv1 = iv[1];
        if (key === 'left' && lined.back.length) iv1 = Math.min(iv1, D - 0.45);
        if (key === 'right' && lined.back.length) iv0 = Math.max(iv0, -D + 0.45);
        const len = iv1 - iv0;
        const n = Math.floor(len / 0.95);
        if (n < 1) continue;
        const uw = Math.min(1.25, len / n);
        const start = (iv0 + iv1) / 2 - uw * n / 2;
        for (let i = 0; i < n; i++) {
          const u = start + uw * (i + 0.5);
          if (key !== 'back' && (key === 'left' ? -u : u) > D - 1.0) continue;
          if (putWall(ctx, key, u, uw - 0.015, 0.38, bh, (g) => fBookcase(g, rnd, uw - 0.015, bh, 0.38, { uOff: u }), { gap: 0.035 })) lined[key].push(u);
        }
      }
    }
    // rolling ladder + brass rail on the back wall
    if (lined.back.length >= 2) {
      const us = lined.back;
      const u0 = Math.min(...us) - 0.5, u1 = Math.max(...us) + 0.5;
      const railY = bh - 0.35;
      inWallFrame(ctx, 'back', (g) => {
        g.mat(11, C.brass, 0);
        g.tube([[u0 + 0.05, railY, 0.47], [u1 - 0.05, railY, 0.47]], 0.016, 12, {});
        for (let u = u0 + 0.3; u < u1; u += 1.2) g.tube([[u, railY, 0.405], [u, railY, 0.47]], 0.01, 8, {});
      });
      const lean = 0.24, lh = railY;
      const midUs = us.length >= 3 ? us.slice(1, -1) : us;
      const lu = midUs[(rnd() * midUs.length) | 0];
      const p = room.walls.back.toB(lu, 0.035 + 0.38 + 0.075 + lean * lh);
      put(ctx, p[0], p[1], 0, 0.26, lean * lh / 2 + 0.05, lh, (g) => fLadder(g, lh, lean), { off: [0, -lean * lh / 2] });
    }
    if (bookshop) {
      // display tables & counter + candlelit reading lectern with open parchment scroll + stacked leather folios
      for (const [x, z, yaw] of [[-W * 0.45, -D * 0.1, 0], [W * 0.45, -D * 0.1, 0], [-W * 0.45, D * 0.45, 0.1]]) put(ctx, x, z, yaw, 0.65, 0.42, 0.85, (g) => fDisplayTable(g, rnd, 1.2, 0.75));
      put(ctx, 0, -D + 1.45, Math.PI, 0.9, 0.35, 1.1, (g) => {
        fTable(g, 1.7, 0.6, 0.95, { wood: C.mahogany });
        g.push(); g.tr(0.5, 0.95, 0); g.mat(11, C.brass, 0); g.box(-0.16, 0, -0.12, 0.16, 0.18, 0.12, 0.012); g.pop();
        g.push(); g.tr(-0.55, 0.95, -0.08); fOilLamp(g, true); g.pop();
        g.push(); g.tr(-0.32, 0.95, 0.06); fVaseRoses(g, rnd, {}); g.pop();
        g.push(); g.tr(0.05, 0.95, 0.04); fFolioStack(g, rnd, 4); g.pop();
        addPropAnchor(ctx, g, 0.05, 1.06, 0.06, 'book', '旧书店手稿');
        addPropAnchor(ctx, g, -0.25, 0.96, 0.12, 'candle', '长蜡烛');
        addPropAnchor(ctx, g, 0.28, 0.954, -0.14, 'medkit', '急救药包');
      });
      put(ctx, Math.min(2.55, W * 0.44), Math.min(1.25, D * 0.28), -0.45, 0.38, 0.34, 1.35, (g) => {
        const lp = fReadingLectern(g, rnd, { missal: false, cloth: C.umber });
        addLight(ctx, g.wpos(lp[0], lp[1] + 0.08, lp[2]), CANDLE, 7.2, 1.08, { flicker: true });
      });
      put(ctx, -W + 1.15, -D + 1.25, 0.25, 0.28, 0.32, 0.45, (g) => fFolioStack(g, rnd, 6));
      hangCeilingLight(ctx, -W * 0.45, -D * 0.1, 'pendant', rnd, { radius: 7.4, intensity: 0.72, globe: true, col: [1.0, 0.63, 0.28] });
      hangCeilingLight(ctx, W * 0.45, -D * 0.1, 'pendant', rnd, { radius: 7.4, intensity: 0.72, globe: true, col: [1.0, 0.63, 0.28] });
    } else {
      // reading desks with green banker's lamps & stacked leather folios
      let nd = 0;
      for (const [x, z] of [[-W * 0.42, -D * 0.25], [W * 0.42, -D * 0.25], [-W * 0.42, D * 0.35], [W * 0.42, D * 0.35]]) {
        if (nd >= 2) break;
        if (!room.fits({ x, z: z + 0.26, hx: 0.85, hz: 0.70, yaw: 0 })) continue;
        put(ctx, x, z, 0, 0.75, 0.42, 0.78, (g) => {
          fTable(g, 1.4, 0.8, 0.76, { wood: C.mahogany, inset: [0.09, 0.22, 0.14] });
          fBankerLamp(g, -0.4, 0.763, -0.2, 0);
          addLight(ctx, g.wpos(-0.4, 1.05, -0.12), [1.0, 0.70, 0.34], 6.8, 1.12);
          g.mat(15, C.paper, 0.05, 3);
          g.push(); g.tr(0.1, 0.766, 0.05); g.rz(0.06); g.box(-0.2, 0, -0.14, 0, 0.012, 0.14, 0.003); g.pop();
          g.push(); g.tr(0.1, 0.766, 0.05); g.rz(-0.06); g.box(0, 0, -0.14, 0.2, 0.012, 0.14, 0.003); g.pop();
          g.push(); g.tr(0.50, 0.763, -0.10); fFolioStack(g, rnd, 4); g.pop();
          if (nd === 0) {
            addPropAnchor(ctx, g, 0.10, 0.78, 0.06, 'book', '古籍手稿');
            addPropAnchor(ctx, g, -0.36, 0.764, 0.18, 'medkit', '急救药包');
          }
          else addPropAnchor(ctx, g, 0.12, 0.78, 0.06, 'clipping', '旧城剪报');
        });
        put(ctx, x, z + 0.68, Math.PI, 0.24, 0.24, 0.96, (g) => { fChair(g, { cushion: C.velvetGreen }); addSeat(ctx, g, 'library_chair', '阅览书桌椅', 0.45, 1); });
        nd++;
      }
      // candlelit reading lectern with open parchment scroll + floor folio stack (clear of desks, spots & doorways!)
      put(ctx, -Math.min(2.35, W * 0.36), Math.min(1.15, D * 0.26), 0.38, 0.38, 0.34, 1.35, (g) => {
        const lp = fReadingLectern(g, rnd, { missal: false, cloth: C.velvetGreen });
        addLight(ctx, g.wpos(lp[0], lp[1] + 0.08, lp[2]), CANDLE, 7.0, 1.08, { flicker: true });
      });
      put(ctx, -Math.min(2.95, W * 0.45), Math.min(1.15, D * 0.26), 0.18, 0.28, 0.32, 0.45, (g) => fFolioStack(g, rnd, 6));
      // armchair + globe + wardrobe hiding spot + sculpted marble bust pedestal
      for (const [x, z, yaw] of [[W - 1.4, D - 1.5, -2.4], [-W + 1.4, D - 1.5, 2.4], [W - 1.3, 0.3, -1.57]]) {
        if (put(ctx, x, z, yaw, 0.42, 0.4, 1.0, (g) => { fArmchair(g, { leather: true, fabric: C.leather }); addSeat(ctx, g, 'armchair', '图书馆皮质扶手椅', 0.46, 1); })) break;
      }
      for (const [x, z, yaw] of [[W - 0.72, D - 0.95, -Math.PI * 0.5], [-W + 0.72, D - 0.95, Math.PI * 0.5]]) {
        if (put(ctx, x, z, yaw, 0.68, 0.45, 2.35, (g) => { fWardrobe(g, rnd); addHidingSpot(ctx, g, 'wardrobe', '古籍柜藏身处', 0.92); })) break;
      }
      for (const [x, z] of [[-W + 1.2, 0.4], [W - 1.2, -0.6], [-W + 1.3, D - 1.4]]) if (put(ctx, x, z, rnd() * TAU, 0.27, 0.27, 1.1, (g) => fGlobe(g))) break;
      for (const [bx, bz, byaw] of [[W - 0.88, -D + 0.95, -0.45], [-W + 0.88, -D + 0.95, 0.45], [W - 0.88, D - 1.65, -2.2]]) {
        if (put(ctx, bx, bz, byaw, 0.28, 0.28, 1.55, (g) => fMarbleBustPedestal(g, rnd))) break;
      }
      hangCeilingLight(ctx, 0, -D * 0.2, 'chandelier', rnd, { radius: 8.2, intensity: 0.74, col: [1.0, 0.62, 0.28] });
    }
    ctx.g.push(); ctx.g.tr(0, 0, D * 0.05); fRug(ctx.g, Math.min(4.2, W * 0.9), Math.min(2.8, D * 0.8), [0.23, 0.14, 0.11], [0.22, 0.17, 0.11]); ctx.g.pop();
  }

  function tplMusicSalon(ctx, rnd) {
    const { room, g } = ctx;
    const W = room.W, D = room.D;
    // grand piano diagonally in the back-left; chairs face it
    let placed = false;
    for (const [x, z, yaw] of [[-W * 0.45, -D * 0.05, 0.75], [W * 0.45, -D * 0.05, -0.75], [-W * 0.3, -D * 0.2, 0.5]]) {
      if (put(ctx, x, z, yaw, 0.82, 1.38, 1.6, (gg) => {
        fGrandPiano(gg, rnd);
        if (ctx.pianoSpots) {
          const wp = gg.wpos(0, 0, 0);
          const wd = gg.wdir(0, 0, 1);
          ctx.pianoSpots.push({
            id: ctx.b.id + '_piano',
            buildingId: ctx.b.id,
            kind: 'grand',
            x: wp[0], y: wp[1], z: wp[2],
            yaw: Math.atan2(wd[0], wd[2])
          });
        }
      }, { off: [0, -0.62] })) {
        put(ctx, x + Math.sin(yaw) * 0.98, z + Math.cos(yaw) * 0.98, yaw + Math.PI, 0.47, 0.2, 0.5, (gg) => { fPianoBench(gg, 0.95, {}); addSeat(ctx, gg, 'piano_bench', '三角钢琴凳', 0.48, 1); });
        const tip = [x + 0.58 * Math.cos(yaw) - 0.26 * Math.sin(yaw), 1.35, z - 0.58 * Math.sin(yaw) - 0.26 * Math.cos(yaw)];
        addLight(ctx, g.wpos(tip[0], tip[1], tip[2]), CANDLE, 7.6, 1.18, { flicker: true });
        placed = true;
        ctx.salonFocus = [x, z];
        break;
      }
    }
    const fx = placed ? ctx.salonFocus[0] : 0, fz = placed ? ctx.salonFocus[1] : -D;
    // two curved rows of velvet chairs looking at the piano (clear of central doorway aisle)
    const salonFabric = pick(rnd, [C.ochre, C.olive, C.taupe, C.crimson]);
    for (let row = 0; row < 2; row++) {
      for (let i = -1; i <= 1; i++) {
        const baseX = (placed && fx < 0 ? 1 : -1) * Math.max(1.75, W * 0.34);
        const x = baseX + i * 0.68, z = D * 0.15 + row * 1.05;
        const yaw = Math.atan2(fx - x, fz - z);
        put(ctx, x, z, yaw, 0.24, 0.24, 0.96, (gg) => { fChair(gg, { cushion: salonFabric, wood: C.walnut }); addSeat(ctx, gg, 'salon_chair', '音乐沙龙观演椅', 0.45, 1); });
      }
    }
    for (const [x, z] of [[W - 0.9, -D + 0.9], [-W + 0.9, -D + 0.9]]) put(ctx, x, z, 0, 0.24, 0.24, 1.2, (gg) => fMusicStand(gg));
    // plush velvet listening armchairs facing the grand piano (clear of salon_in, doorway & pianist!)
    for (const [x, z, yaw] of [
      [W - 0.9, D - 1.3, -2.5],
      [-W + 0.9, D - 1.3, 2.5],
      [Math.min(3.15, W * 0.50), -1.85, Math.atan2(fx - Math.min(3.15, W * 0.50), fz + 1.85)],
      [-Math.min(2.55, W * 0.40), 2.35, Math.atan2(fx + Math.min(2.55, W * 0.40), fz - 2.35)]
    ]) put(ctx, x, z, yaw, 0.42, 0.4, 1.0, (gg) => { fArmchair(gg, { fabric: salonFabric }); addSeat(ctx, gg, 'armchair', '天鹅绒听曲椅', 0.46, 1); });
    for (const [x, z, yaw] of [[W - 0.70, -0.8, -Math.PI * 0.5], [-W + 0.70, D - 1.2, Math.PI * 0.5], [W - 0.70, D - 1.2, -Math.PI * 0.5]]) {
      if (hidingExitClear(ctx, x, z, yaw, 0.92, 0.46) && put(ctx, x, z, yaw, 0.68, 0.45, 2.35, (gg) => { fWardrobe(gg, rnd); addHidingSpot(ctx, gg, 'wardrobe', '沙龙琴房衣柜', 0.92); })) {
        reserveHidingExit(ctx, x, z, yaw, 0.92, 0.50);
        break;
      }
    }
    for (const [tx, tz] of [[Math.min(3.55, W * 0.52), -2.25], [W - 1.68, D - 1.35], [-W + 1.68, D - 1.35], [Math.min(3.95, W * 0.62), -1.15]]) {
      if (room.fits({ x: tx, z: tz, hx: 0.72, hz: 0.72, yaw: 0 }, { margin: 0.72 }) && put(ctx, tx, tz, 0, 0.34, 0.34, 1.05, (gg) => {
        fParlorSideTable(gg, rnd);
        addLight(ctx, gg.wpos(-0.07, 0.94, -0.04), [1.0, 0.64, 0.30], 7.0, 1.04);
        addPropAnchor(ctx, gg, 0.08, 0.66, 0.06, 'music_box', '发条八音盒');
      })) break;
    }
    // Composer marble bust pedestal, standing brass candelabra & salon commode
    for (const [bx, bz, byaw] of [[-W + 0.82, -D + 0.88, 0.55], [W - 0.82, -D + 0.88, -0.55]]) {
      if (put(ctx, bx, bz, byaw, 0.28, 0.28, 1.55, (gg) => fMarbleBustPedestal(gg, rnd))) break;
    }
    for (const [cx, cz] of [[W - 0.88, D - 0.75], [-W + 0.88, D - 0.75]]) {
      if (put(ctx, cx, cz, 0, 0.34, 0.34, 1.45, (gg) => {
        const ly = fCandleStand(gg, 1.36);
        addLight(ctx, gg.wpos(0, ly, 0), CANDLE, 7.0, 0.95, { flicker: true });
      })) break;
    }
    for (const [key, u] of [['back', W * 0.45], ['right', -D * 0.35], ['left', -D * 0.35]]) {
      if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (gg) => {
        fCommode(gg, rnd, { top: 'lamp' });
        addPropAnchor(ctx, gg, -0.02, 1.108, 0.05, 'medkit', '急救药包');
      })) break;
    }
    for (const [x, z] of [[W - 0.55, -0.2], [-W + 0.55, -0.4]]) put(ctx, x, z, 0, 0.36, 0.36, 1.1, (gg) => fPottedPlant(gg, rnd, 0.85));
    hangCeilingLight(ctx, 0, 0, 'chandelier', rnd, { arms: 6, rad: 0.52, radius: 8.4, intensity: 0.76, col: [1.0, 0.63, 0.28] });
    g.push(); g.tr(0, 0, 0); fRug(g, Math.min(5.0, W * 1.2), Math.min(3.2, D), [0.25, 0.14, 0.12], [0.28, 0.21, 0.12]); g.pop();
  }

  function tplFlowerShop(ctx, rnd) {
    const { room, g } = ctx;
    const W = room.W, D = room.D;
    for (const key of ['left', 'right']) {
      const wall = room.walls[key];
      let n = 0;
      for (const iv of wallFree(wall, 0, 1.0, 0.05)) {
        for (let u = iv[0] + 0.85; u + 0.85 <= iv[1] && n < 2; u += 1.75) {
          if ((key === 'left' ? -u : u) > D - 1.0) continue;
          if (putWall(ctx, key, u, 1.6, 0.86, 1.0, (gg) => fTieredStand(gg, rnd, 1.6, 4), { gap: 0.03 })) n++;
        }
      }
    }
    // counter with wrapping paper roll
    put(ctx, 0, -D + 1.25, Math.PI, 0.95, 0.4, 1.1, (gg) => {
      fTable(gg, 1.8, 0.7, 0.95, { wood: C.oak, top: [5, [0.85, 0.84, 0.8]] });
      gg.push(); gg.tr(-0.5, 0.95, 0); fVaseRoses(gg, rnd, { n: 9 }); gg.pop();
      gg.mat(15, [0.92, 0.88, 0.8], 0, 2); gg.push(); gg.tr(0.2, 1.05, -0.18); gg.rz(Math.PI / 2); gg.tr(0, -0.4, 0); gg.lathe([[0.06, 0], [0.06, 0.8]], 14, { capB: true, capT: true }); gg.pop();
      gg.mat(4, C.iron, 0); for (const x of [-0.22, 0.62]) gg.box(x - 0.01, 0.95, -0.2, x + 0.01, 1.07, -0.16);
      gg.mat(11, C.brass, 0); gg.push(); gg.tr(0.6, 0.95, 0.12); gg.box(-0.14, 0, -0.1, 0.14, 0.15, 0.1, 0.01); gg.pop();
      addPropAnchor(ctx, gg, -0.14, 0.954, -0.16, 'medkit', '急救药包');
    });
    // twin floral display island tables flanking the central aisle (strictly clear of doorway aisle, counter, & curtains)
    for (const [x, z, yaw] of [[-W * 0.36, 0.12, 0.16], [-W * 0.38, -0.42, 0.08], [-W * 0.32, 0.62, 0.12]]) {
      if (put(ctx, x, z, yaw, 0.92, 0.48, 1.35, (gg) => fFlowerIsland(gg, rnd, 1.72, 0.84))) break;
    }
    for (const [x, z, yaw] of [[W * 0.36, 0.12, -0.16], [W * 0.38, -0.42, -0.08], [W * 0.32, 0.62, -0.12]]) {
      if (put(ctx, x, z, yaw, 0.92, 0.48, 1.35, (gg) => fFlowerIsland(gg, rnd, 1.72, 0.84))) break;
    }
    // buckets of roses on the floor (deterministic midground pairs + organic scattered clusters)
    for (const [x, z] of [[-1.45, -D + 1.55], [1.45, -D + 1.55], [-1.62, 1.45], [1.62, 1.45]]) {
      put(ctx, x, z, 0, 0.19, 0.19, 0.72, (gg) => fBucketRoses(gg, rnd, { r: 0.16, h: 0.34, n: 6 }));
    }
    let nb = 0;
    for (let i = 0; i < 24 && nb < 6; i++) {
      const x = (rnd() - 0.5) * 2 * (W - 1.35), z = -D + 1.85 + rnd() * Math.max(0.5, 2 * D - 2.95);
      if (put(ctx, x, z, 0, 0.18, 0.18, 0.7, (gg) => fBucketRoses(gg, rnd, { r: 0.15, h: 0.32, n: 5 }))) nb++;
    }
    for (const [x, z] of [[1.32, D - 0.48], [-1.32, D - 0.48], [-W + 0.58, -D + 0.58], [W - 0.58, -D + 0.58], [-W + 0.62, D - 0.68], [W - 0.62, D - 0.68]]) {
      put(ctx, x, z, 0, 0.36, 0.36, 1.1, (gg) => fPottedPlant(gg, rnd, 0.85));
    }
    for (const [cx, cz, cyaw] of [[-W + 1.28, -D + 0.65, 0.15], [W - 1.28, -D + 0.65, -0.15]]) {
      put(ctx, cx, cz, cyaw, 0.42, 0.24, 0.46, (gg) => fWoodenCrate(gg, 0.75, 0.88, 0.78));
    }
    put(ctx, W - 0.55, 0.0, 0, 0.32, 0.32, 0.82, (gg) => fBarrel(gg, 0.74, 0.28));
    hangCeilingLight(ctx, -W * 0.35, 0, 'pendant', rnd, { radius: 7.4, intensity: 0.72, globe: true, col: [1.0, 0.64, 0.30] });
    hangCeilingLight(ctx, W * 0.35, 0, 'pendant', rnd, { radius: 7.4, intensity: 0.72, globe: true, col: [1.0, 0.64, 0.30] });
    void g;
  }

  function tplWatchmaker(ctx, rnd) {
    const { room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    let wb = false;
    for (const u of [0, -W * 0.4, W * 0.4]) {
      if (putWall(ctx, 'back', u, 2.2, 0.68, 1.35, (g) => {
        fWorkbench(g, rnd, 2.2);
        addLight(ctx, g.wpos(-0.72, 1.25, 0.05), [1.0, 0.72, 0.36], 6.8, 1.18);
        addPropAnchor(ctx, g, 0.25, 0.92, 0.15, 'watch', '黄铜怀表');
        addPropAnchor(ctx, g, -0.35, 0.92, 0.12, 'bell', '黄铜手摇铃');
        addPropAnchor(ctx, g, -0.05, 0.942, 0.16, 'medkit', '急救药包');
      })) {
        const p = room.walls.back.toB(u, 0.03 + 0.68 + 0.35);
        put(ctx, p[0] - 0.3, p[1], 0, 0.21, 0.21, 0.8, (g) => { fStool(g, { fabric: [0.2, 0.12, 0.08] }); addSeat(ctx, g, 'stool', '钟表匠工作凳', 0.65, -1); });
        wb = true; break;
      }
    }
    if (H > 4.5) {
      for (const u of [W * 0.6, -W * 0.6, 0]) if (putWall(ctx, 'back', u, 1.45, 0.34, 1.4, (g) => { g.tr(0, 1.4, -0.17); fTowerGears(g, rnd); }, { y: 0, holeH: 2.9 })) break;
    } else {
      // Interlocking exposed brass gear wall mechanism above/beside workbench in watchmaker palazzo
      for (const u of [0, -W * 0.55, W * 0.55]) {
        if (putOnWall(ctx, 'back', u, 2.08, 1.45, 1.4, (g) => { g.tr(0, -0.68, 0.01); fTowerGears(g, rnd); }, { margin: 0.04 })) break;
      }
    }
    for (const key of ['left', 'right']) {
      const wall = room.walls[key];
      for (const u of [-D * 0.55, D * 0.1, -D * 0.1]) if (putWall(ctx, key, u, 0.56, 0.32, 2.15, (g) => fGrandfatherClock(g, rnd))) break;
      // hanging pendulum clock array + wall clocks
      let nClocks = 0;
      for (const iv of wallFree(wall, 1.25, 2.95, 0.08)) {
        for (let u = iv[0] + 0.35; u < iv[1] - 0.35 && nClocks < 6; u += 0.78 + rnd() * 0.18) {
          const y = 1.90 + (nClocks % 2) * 0.42 + rnd() * 0.22;
          if (nClocks < 2 || rnd() < 0.50) putOnWall(ctx, key, u, y, 0.48, 1.12, (g) => { g.tr(0, -0.05, 0); fRegulator(g, rnd); }, { margin: 0.02 });
          else { const r = 0.12 + rnd() * 0.10; putOnWall(ctx, key, u, y, r * 2.4, r * 2.4, (g) => fWallClock(g, rnd, r, { caseCol: pick(rnd, [C.walnut, C.mahogany, C.oak]) }), { margin: 0.02 }); }
          nClocks++;
        }
      }
    }
    for (const [x, z] of [[-W * 0.45, D * 0.3], [W * 0.45, D * 0.3], [-W * 0.45, -D * 0.2]]) put(ctx, x, z, 0, 0.72, 0.32, 1.2, (g) => fDisplayCase(g, rnd, 1.4));
    for (const [key, u] of [['back', -W * 0.58], ['back', W * 0.58], ['right', -D * 0.45]]) {
      if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (g) => fCommode(g, rnd, { top: 'lamp' }))) break;
    }
    for (const [ax, az, ayaw] of [[W - 0.92, D - 1.15, -2.3], [-W + 0.92, D - 1.15, 2.3]]) {
      if (put(ctx, ax, az, ayaw, 0.42, 0.40, 1.0, (g) => { fArmchair(g, { leather: true, fabric: C.leather }); addSeat(ctx, g, 'armchair', '钟表坊皮椅', 0.46, 1); })) break;
    }
    hangCeilingLight(ctx, 0, 0, 'pendant', rnd, { radius: 7.6, intensity: 0.62, globe: true, col: [1.0, 0.63, 0.28] });
    void wb;
  }

  function tplApartment(ctx, rnd) {
    const { room, g } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const n = 8, rise = Math.min(0.18, (H - 2.15) / (n + 1)), tread = 0.28, sw = 1.1;
    const run = n * tread, land = 1.15;
    const z0 = -D + land + run;
    // stair along the left wall, climbing toward the back wall
    const stairOk = room.fits({ x: -W + sw / 2 + 0.04, z: (z0 + 0.25 - D) / 2, hx: sw / 2, hz: (z0 + 0.25 + D) / 2 - 0.04, yaw: 0 });
    if (stairOk) {
      room.add({ x: -W + sw / 2 + 0.04, z: (z0 + 0.25 - D) / 2, hx: sw / 2, hz: (z0 + 0.25 + D) / 2 - 0.04, yaw: 0 });
      g.push(); g.tr(-W + 0.0, 0.02, z0); fStair(g, rnd, n, rise, tread, sw); g.pop();
      // landing
      const ly = 0.02 + (n + 1) * rise;
      g.mat(9, [0.86, 0.82, 0.74], 0, 1.0);
      g.box(-W, 0.02, -D, -W + sw, ly - 0.03, -D + land, 0, 4);
      g.mat(6, C.oak, 0, 1.3); g.box(-W, ly - 0.03, -D, -W + sw + 0.03, ly, -D + land + 0.03, 0);
      // landing balustrade (open side, x = -W + sw)
      g.mat(6, C.walnut, 0, 1.4);
      for (let z = -D + 0.18; z < -D + land - 0.08; z += 0.24) { g.push(); g.tr(-W + sw - 0.05, ly, z); g.lathe([[0.018, 0], [0.022, 0.12], [0.016, 0.85]], 12, {}); g.pop(); }
      g.tube([[-W + sw - 0.05, ly + 0.9, -D + 0.02], [-W + sw - 0.05, ly + 0.9, -D + land]], 0.03, 12, {});
      // apartment door at the landing (left wall)
      putOnWall(ctx, 'left', D - land / 2 - 0.0, ly + 1.05, 1.2, 2.3, (gg) => { gg.tr(0, -1.05, 0); fWallDoor(gg, 0.95, 2.05); }, { margin: 0.0 });
      room.solids.push({ x: -W + sw / 2, z: (z0 - D) / 2, hx: sw / 2, hz: (z0 + D) / 2, yaw: 0, y0: 0.02, y1: ly + 0.9 });
    }
    // mailboxes on the right wall, console + mirror on the back wall
    for (const u of [0, -D * 0.4, D * 0.3]) if (putOnWall(ctx, 'right', u, 1.55, 1.1, 0.9, (gg) => { gg.tr(0, -0.43, 0); fMailboxes(gg, 4, 4); })) break;
    for (const u of [W * 0.35, 0.5, W * 0.6]) if (putWall(ctx, 'back', u, 1.05, 0.4, 2.0, (gg) => { fConsoleMirror(gg, rnd); addPropAnchor(ctx, gg, 0.0, 0.832, 0.04, 'medkit', '急救药包'); }, { holeH: 2.0 })) break;
    put(ctx, 1.25, D - 0.45, 0, 0.3, 0.3, 1.9, (gg) => fCoatRack(gg, rnd)) || put(ctx, W - 0.45, D - 0.72, 0, 0.3, 0.3, 1.9, (gg) => fCoatRack(gg, rnd));
    put(ctx, W - 0.4, D - 1.25, 0, 0.16, 0.16, 0.95, (gg) => fUmbrellaStand(gg, rnd));
    for (const u of [D * 0.1, -D * 0.5]) if (putWall(ctx, 'right', u, 1.4, 0.5, 0.95, (gg) => { fBench(gg, 1.4, { wood: C.walnut }); addSeat(ctx, gg, 'bench', '玄关长椅', 0.45, 1); })) break;
    for (const u of [W * 0.32, -W * 0.35]) {
      if (putWall(ctx, 'back', u, 1.35, 0.78, 2.35, (gg) => { fWardrobe(gg, rnd); addHidingSpot(ctx, gg, 'wardrobe', '雕花老衣柜', 0.92); })) break;
    }
    // Carved Gothic canopy/post bed & bedside commode in apartment alcove (clear of stairs, doors, and parlor rug!)
    let bedOk = false;
    for (const [bx, bz, byaw] of [[W - 0.92, -D + 1.12, 0], [-W + 2.02, -D + 1.12, 0], [W - 1.12, -0.35, -Math.PI * 0.5]]) {
      if (put(ctx, bx, bz, byaw, 0.72, 0.98, 1.38, (gg) => fGothicBed(gg, rnd))) { bedOk = true; break; }
    }
    if (!bedOk) {
      for (const [key, u] of [['right', -D * 0.42], ['back', 0.0]]) {
        if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (gg) => fCommode(gg, rnd, { top: 'lamp' }))) break;
      }
    } else {
      for (const [key, u] of [['right', D * 0.35], ['back', 0.0]]) {
        if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (gg) => fCommode(gg, rnd, { top: 'bust' }))) break;
      }
    }
    for (const [x, z] of [[W - 0.55, -D + 0.55], [-W + 1.55, D - 0.72]]) put(ctx, x, z, 0, 0.36, 0.36, 1.1, (gg) => fPottedPlant(gg, rnd, 0.9));
    // inviting parlor seating vignette (velvet armchair + round side table with warm lamp & rose vase) clear of staircase & aisle
    for (const [ax, az, ayaw, tx, tz] of [
      [W * 0.34, -0.92, -0.58, W * 0.34 + 0.84, -0.56],
      [-W * 0.34, -0.78, 0.58, -W * 0.34 - 0.84, -0.42],
      [W * 0.32, 0.14, -0.75, W * 0.32 + 0.82, 0.48]
    ]) {
      const chairFits = room.fits({ x: ax, z: az, hx: 0.42, hz: 0.40, yaw: ayaw });
      const tableFits = room.fits({ x: tx, z: tz, hx: 0.34, hz: 0.34, yaw: 0 });
      if (chairFits && tableFits) {
        const aptChairFab = pick(rnd, [C.velvetGreen, C.slate, C.umber, C.ochre, C.taupe]);
        put(ctx, ax, az, ayaw, 0.42, 0.40, 1.0, (gg) => { fArmchair(gg, { fabric: aptChairFab, wood: C.walnut }); addSeat(ctx, gg, 'armchair', '丝绒扶手椅', 0.46, 1); });
        put(ctx, tx, tz, 0, 0.34, 0.34, 1.05, (gg) => {
          fParlorSideTable(gg, rnd);
          addLight(ctx, gg.wpos(-0.07, 0.94, -0.04), [1.0, 0.62, 0.28], 7.0, 1.06);
          addPropAnchor(ctx, gg, 0.10, 0.65, 0.08, 'stamina_vial', '安神药水瓶');
        });
        g.push(); g.tr((ax + tx) * 0.5, 0.010, (az + tz) * 0.5); g.ry(ayaw * 0.35);
        fRug(g, 2.05, 1.55, [0.22, 0.16, 0.13], [0.24, 0.19, 0.12]);
        g.pop();
        break;
      }
    }
    g.push(); g.tr(0, 0, D * 0.35); fRug(g, 1.3, D * 0.9, [0.20, 0.17, 0.14], [0.18, 0.16, 0.12]); g.pop();
    hangCeilingLight(ctx, 0, 0.0, 'pendant', rnd, { radius: 7.6, intensity: 0.64, col: [1.0, 0.62, 0.28], glass: [0.94, 0.72, 0.42] });
  }

  // Desaturated historic Venetian fresco & embossed silk-damask linear wall tints (Round 10 photoreal)
  const WALLPAPERS = {
    cafe:        [[0.46, 0.48, 0.42], [0.54, 0.46, 0.38], [0.44, 0.45, 0.50]],
    library:     [[0.42, 0.35, 0.31], [0.36, 0.42, 0.36], [0.38, 0.40, 0.46]],
    bookshop:    [[0.58, 0.51, 0.40], [0.50, 0.46, 0.38]],
    music_salon: [[0.58, 0.52, 0.45], [0.56, 0.50, 0.40], [0.48, 0.41, 0.39]],
    flower_shop: [[0.54, 0.58, 0.50], [0.62, 0.59, 0.52]],
    watchmaker:  [[0.40, 0.44, 0.50], [0.40, 0.46, 0.42]],
    apartment:   [[0.62, 0.57, 0.49], [0.54, 0.49, 0.42]],
    guardhouse:  [[0.44, 0.43, 0.40], [0.40, 0.42, 0.44]],
    mask_shop:   [[0.46, 0.36, 0.33], [0.52, 0.44, 0.34]],
    apothecary:  [[0.34, 0.42, 0.38], [0.38, 0.43, 0.38]],
    bacaro:      [[0.54, 0.44, 0.34], [0.48, 0.39, 0.32]]
  };
  // Curated Shopfront Window Displays visible from the street through palazzo ground-floor windows!
  function fViolinDisplay(g) {
    // Tilted mahogany violin + scroll + bridge + bow on crimson velvet cradle
    g.mat(10, C.crimson, 0, 2);
    g.box(-0.22, 0, -0.11, 0.22, 0.04, 0.11, 0.008, 4);
    g.push(); g.tr(-0.08, 0.09, 0.0); g.rz(0.32); g.ry(0.18);
    g.mat(6, C.mahogany, 0, 2.2);
    // Lower & upper bout ovals + waist + neck + scroll
    g.push(); g.tr(-0.08, 0, 0); g.rx(Math.PI * 0.5); g.lathe([[0.095, -0.018], [0.095, 0.018]], 12, { capB: true, capT: true }); g.pop();
    g.push(); g.tr(0.06, 0, 0); g.rx(Math.PI * 0.5); g.lathe([[0.075, -0.018], [0.075, 0.018]], 12, { capB: true, capT: true }); g.pop();
    g.box(-0.08, -0.055, -0.017, 0.06, 0.055, 0.017, 0.004);
    g.mat(4, C.ebony, 0);
    g.box(0.02, -0.012, 0.018, 0.26, 0.012, 0.026, 0);
    g.box(-0.14, -0.014, 0.018, -0.05, 0.014, 0.025, 0);
    g.mat(15, C.linen, 0.02); g.box(-0.02, -0.018, 0.018, -0.01, 0.018, 0.036, 0);
    // Bow resting beside violin
    g.mat(6, C.walnut, 0); g.tube([[-0.18, -0.08, 0.04], [0.24, -0.03, 0.04]], 0.004, 4, {});
    g.pop();
  }

  function buildShopfrontWindowDisplays(ctx, rnd) {
    const { room, b } = ctx;
    const type = b.interiorType;
    if (type === 'apartment') return;
    const frontWall = room.walls.front;
    for (const h of frontWall.holes) {
      if (h.door || h.shape === 'circle' || h.yb > 1.2) continue;
      const uMid = (h.u0 + h.u1) * 0.5;
      const pos = frontWall.toB(uMid, 0.46);
      const dispW = Math.min(1.16, (h.u1 - h.u0) * 0.72);
      const dispH = 0.74;
      put(ctx, pos[0], pos[1], 0, dispW * 0.5, 0.17, 1.35, (g) => {
        // Shallow chamfered mahogany window display bench flush with sill height (~0.75m), clear of 0.20m sill & 0.242m curtain folds
        fTable(g, dispW, 0.34, dispH, { wood: C.mahogany });
        if (type === 'cafe') {
          // 2-tier brass pastry etagere + porcelain espresso cups + glowing glass lantern
          g.push(); g.tr(-dispW * 0.24, dispH, 0.02);
          g.mat(11, C.brass, 0);
          g.lathe([[0.09, 0], [0.016, 0.04], [0.012, 0.30]], 10, { capB: true });
          g.mat(15, C.porcelain, 0.08);
          g.lathe([[0.15, 0.14], [0.16, 0.155], [0, 0.155]], 12, { capB: true });
          g.lathe([[0.11, 0.27], [0.12, 0.285], [0, 0.285]], 12, { capB: true });
          g.mat(15, [0.92, 0.72, 0.36], 0.06, 4);
          for (let p = 0; p < 4; p++) {
            const pa = TAU * p / 4;
            g.sphere(Math.cos(pa) * 0.08, 0.18, Math.sin(pa) * 0.08, 0.032, 6, 4, 0.65);
          }
          g.pop();
          fCupSaucer(g, dispW * 0.08, dispH, 0.06);
          g.push(); g.tr(dispW * 0.30, dispH, 0.0); fHurricaneLantern(g, true); g.pop();
        } else if (type === 'bookshop' || type === 'library') {
          // Stacked antique leather volumes + upright tilted open folio easel
          const pal = [[0.48, 0.13, 0.14], [0.14, 0.29, 0.2], [0.15, 0.2, 0.34], [0.5, 0.29, 0.15]];
          let sy = dispH;
          for (let i = 0; i < 4; i++) {
            g.mat(15, pal[i], 0, 3);
            g.push(); g.tr(-dispW * 0.28, sy, 0); g.ry((i - 1.5) * 0.12); g.box(-0.12, 0, -0.09, 0.12, 0.032, 0.09, 0.004, 4); g.pop();
            sy += 0.032;
          }
          g.push(); g.tr(dispW * 0.12, dispH, 0.02); g.rx(0.42);
          g.mat(6, C.walnut, 0); g.box(-0.18, 0, -0.02, 0.18, 0.24, 0, 0);
          g.mat(15, C.paper, 0.10, 3); g.box(-0.15, 0.02, 0.004, 0.15, 0.22, 0.016, 0.003);
          g.pop();
          fCandle(g, dispW * 0.36, dispH, -0.02, 0.12, 0.015, true);
        } else if (type === 'flower_shop') {
          g.push(); g.tr(-dispW * 0.26, dispH, 0.0); fVaseRoses(g, rnd, { n: 7 }); g.pop();
          g.push(); g.tr(dispW * 0.22, dispH, 0.02); fBucketRoses(g, rnd, { r: 0.12, h: 0.24, n: 6 }); g.pop();
        } else if (type === 'watchmaker') {
          // Upright brass mantle clock + exposed gear wheel + pocket watch
          g.push(); g.tr(-dispW * 0.20, dispH, 0.02); fMantelClock(g, 0, 0, 0); g.pop();
          g.push(); g.tr(dispW * 0.22, dispH + 0.14, 0.04);
          g.mat(11, C.brass, 0.05); g.rx(Math.PI * 0.5); g.lathe([[0.12, -0.01], [0.12, 0.01], [0, 0.01]], 14, { capB: true });
          g.pop();
          fCandle(g, dispW * 0.36, dispH, -0.02, 0.10, 0.014, true);
        } else if (type === 'music_salon') {
          g.push(); g.tr(-dispW * 0.14, dispH, 0.02); fViolinDisplay(g); g.pop();
          g.push(); g.tr(dispW * 0.26, dispH, 0.02); g.rx(0.36);
          g.mat(15, C.paper, 0.08, 3); g.box(-0.14, 0, 0, 0.14, 0.20, 0.012, 0);
          g.pop();
          fCandle(g, dispW * 0.38, dispH, -0.03, 0.12, 0.015, true);
        } else if (type === 'mask_shop') {
          // Pedestal white-and-gold Bauta & Plague-Raven masks on crimson velvet riser
          g.mat(10, C.crimson, 0, 2);
          g.box(-dispW * 0.36, dispH, -0.10, dispW * 0.36, dispH + 0.036, 0.10, 0.008, 4);
          g.push(); g.tr(-dispW * 0.20, dispH + 0.036, 0.0); fVenetianMaskStand(g, 'bauta', 0.22); g.pop();
          g.push(); g.tr(dispW * 0.14, dispH + 0.036, 0.0); fVenetianMaskStand(g, 'plague', -0.25); g.pop();
          fCandle(g, dispW * 0.34, dispH + 0.036, -0.02, 0.12, 0.014, true);
        } else if (type === 'apothecary') {
          // Glowing emerald & amber glass alembic flasks + brass balance vignette
          g.push(); g.tr(-dispW * 0.26, dispH, 0.0); fAlembicFlask(g, [0.16, 0.86, 0.44], 0.62, 0.24); g.pop();
          g.push(); g.tr(0.0, dispH, 0.02); fAlembicFlask(g, [1.0, 0.62, 0.18], 0.56, 0.20); g.pop();
          g.push(); g.tr(dispW * 0.25, dispH, 0.0); fAlembicFlask(g, [0.22, 0.48, 0.96], 0.52, 0.22); g.pop();
          fCandle(g, dispW * 0.38, dispH, -0.03, 0.11, 0.014, true);
        } else if (type === 'bacaro') {
          // Mini oak wine cask + wicker-wrapped Venetian fiaschi bottles + glowing candle
          g.push(); g.tr(-dispW * 0.22, dispH + 0.13, 0.0); g.rx(Math.PI * 0.5); fBarrel(g, 0.26, 0.11); g.pop();
          g.mat(6, C.darkOak, 0); g.box(-dispW * 0.22 - 0.10, dispH, -0.10, -dispW * 0.22 + 0.10, dispH + 0.04, 0.10, 0, 4);
          g.push(); g.tr(dispW * 0.14, dispH, 0.02); fFiascoBottle(g, [0.16, 0.42, 0.18]); g.pop();
          g.push(); g.tr(dispW * 0.28, dispH, -0.02); fFiascoBottle(g, [0.46, 0.14, 0.10]); g.pop();
          fCandle(g, dispW * 0.38, dispH, 0.04, 0.11, 0.014, true);
        } else if (type === 'guardhouse') {
          // Glowing watch-lantern + rolled curfew decree + brass bell
          g.push(); g.tr(-dispW * 0.24, dispH, 0.0); fHurricaneLantern(g, true); g.pop();
          g.mat(15, C.paper, 0.06, 3);
          g.push(); g.tr(dispW * 0.08, dispH + 0.028, 0.02); g.rz(Math.PI * 0.5); g.tr(0, -0.14, 0); g.lathe([[0.026, 0], [0.026, 0.28]], 10, { capB: true, capT: true }); g.pop();
          g.mat(11, C.brass, 0.04); g.push(); g.tr(dispW * 0.30, dispH, 0.0); g.lathe([[0.055, 0], [0.042, 0.06], [0.016, 0.11], [0, 0.12]], 10, { capB: true }); g.pop();
        }
      }, { ignoreKeep: true, ignoreSoft: true, solid: true });
    }
  }

  function buildCampanileBelfryPortal(ctx, rnd) {
    const { room } = ctx;
    const H = room.H;
    const px = -2.35, pz = -2.35;
    const R = 0.62;
    put(ctx, px, pz, 0, 0.68, 0.68, 0.0, (gg) => {
      // Glowing brass clockwork portal medallion flush on chamber floor (disjoint outer bezel & inner disc -> 0 z-fight)
      gg.mat(11, C.brass, 0.12, 2);
      gg.lathe([[0.72, 0.0], [0.74, 0.02], [0.50, 0.025], [0.47, 0.020]], 16, { capB: false, capT: false });
      gg.mat(15, [1.0, 0.80, 0.36], 2.4, 3);
      gg.lathe([[0.47, 0.020], [0.45, 0.026], [0.22, 0.029], [0.0, 0.028]], 16, { capT: true });
      // Ascending iron & brass spiral staircase to the belfry overlook
      fSpiralStair(gg, rnd, H - 0.02, R, Math.PI * 0.25);
      // Dark ceiling oculus hatch & brass trim ring at top of shaft (strictly <= H - 0.005 inside ceiling -> 0 protrusion!)
      gg.mat(4, [0.02, 0.02, 0.02], 0);
      gg.quad([-R, H - 0.038, R], [R, H - 0.038, R], [R, H - 0.038, -R], [-R, H - 0.038, -R], [0, -1, 0]);
      gg.mat(11, C.brass, 0.08, 2);
      gg.push(); gg.tr(0, H - 0.056, 0); gg.lathe([[R + 0.06, 0], [R + 0.06, 0.03], [R, 0.03]], 16, {}); gg.pop();
      addLight(ctx, gg.wpos(0.25, 1.65, 0.25), WARM, 7.2, 1.05, { flicker: true });
    }, { solid: false });
    room.solids.push({ x: px, z: pz, hx: 0.16, hz: 0.16, yaw: 0, y0: 0, y1: H });
  }

  function buildPalazzo(ctx, rnd) {
    const { b, room } = ctx;
    const type = b.interiorType;
    const paper = jit(rnd, pick(rnd, WALLPAPERS[type] || WALLPAPERS.apartment), 0.08);
    const useTerrazzo = (type === 'music_salon' && rnd() < 0.5) || (type === 'apartment' && rnd() < 0.45);
    const floorTiles = type === 'cafe' || type === 'flower_shop' || (type === 'apartment' && rnd() < 0.4);
    const beams = rnd() < 0.45;
    const wallTileM = pbrMeters(9, 1.40, 1.0); // Round 13 1024^2 Venetian marmorino plaster 1:1 physical scale
    const st = {
      floor: useTerrazzo
        ? [27, [0.88, 0.85, 0.80], pbrUV(27, 1.60, 1.0)]
        : floorTiles
          ? [12, type === 'flower_shop' ? [0.86, 0.85, 0.82] : [0.88, 0.87, 0.84], pbrUV(12, 2.00, 0.75)]
          : [8, jit(rnd, [0.84, 0.77, 0.69], 0.08), pbrUV(8, 1.75, 1.0)],
      ceil: [15, [0.78, 0.74, 0.67], pbrUV(15, 1.20, 1.0)],
      wall: [9, paper, 0], wallUV: wallTileM, wallUVW: wallTileM,
      skirting: true, dado: Math.min(1.06, room.H * 0.28), cornice: !beams,
      pilasters: true, skipCorner: type === 'apartment' ? [-1, -1] : null,
      trimLayer: 6, trim: jit(rnd, C.walnut, 0.1), casingW: 0.13, casingD: 0.045
    };
    buildShell(ctx, st);
    if (!beams) ceilingCoffers(ctx, [0.81, 0.77, 0.69], type === 'flower_shop' || type === 'bookshop');
    hangCurtains(ctx, rnd, pick(rnd, [C.taupe, C.olive, C.slate, C.ochre, C.umber, C.crimson]));
    buildShopfrontWindowDisplays(ctx, rnd);
    if (b.id === 'campanile') buildCampanileBelfryPortal(ctx, rnd);
    switch (type) {
      case 'cafe': tplCafe(ctx, rnd); break;
      case 'library': tplLibrary(ctx, rnd, false); break;
      case 'bookshop': tplLibrary(ctx, rnd, true); break;
      case 'music_salon': tplMusicSalon(ctx, rnd); break;
      case 'flower_shop': tplFlowerShop(ctx, rnd); break;
      case 'watchmaker': tplWatchmaker(ctx, rnd); break;
      default: tplApartment(ctx, rnd); break;
    }
    if (beams) ceilingBeams(ctx, jit(rnd, C.darkOak, 0.1));
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'back', 'front'], rnd, { sconces: true, maxArt: 5, theme: type });
  }

  // --------------------------------------------------------------------------
  // 8. Gothic vault kit (groin vault webs, ribs, bosses, piers, stained glass)
  // --------------------------------------------------------------------------
  const SQ3 = 1.7320508;
  function Phat(t) { t = clamp(t, 0, 1); return Math.sqrt(Math.max(0, 4 - (1 + t) * (1 + t))) / SQ3; }
  function PhatD(t) { t = clamp(t, 0, 0.9995); return -(1 + t) / (SQ3 * Math.sqrt(Math.max(1e-6, 4 - (1 + t) * (1 + t)))); }
  // one web of a groin vault bay.  kind: 'side' (near x=sgn*a) or 'end' (near z=zc+sgn*hb)
  function vaultWeb(g, kind, sgn, a, zc, hb, Hs, Rv, N, M, stars, rnd) {
    const P = (t, w) => {
      let x, z, y, nx, ny, nz, u, v;
      if (kind === 'side') {
        x = sgn * t * a; z = zc + w * t * hb;
        const tz = Math.abs(w) * t;
        y = Hs + Rv * Phat(tz);
        const dh = Rv * PhatD(tz) * Math.sign(w) / hb;
        const l = Math.hypot(1, dh); nx = 0; ny = -1 / l; nz = dh / l;
        u = x; v = (z - zc) + Math.sign(w || 1) * (Hs + Rv - y) * 0.45;
      } else {
        z = zc + sgn * t * hb; x = w * t * a;
        const tx = Math.abs(w) * t;
        y = Hs + Rv * Phat(tx);
        const dh = Rv * PhatD(tx) * Math.sign(w) / a;
        const l = Math.hypot(1, dh); nx = dh / l; ny = -1 / l; nz = 0;
        u = z; v = x + Math.sign(w || 1) * (Hs + Rv - y) * 0.45;
      }
      return [x, y, z, nx, ny, nz, u * g.uvs, v * g.uvs];
    };
    const ts = [];
    for (let k = 0; k <= N; k++) ts.push(Math.sin(Math.PI / 2 * k / N));
    for (let k = 0; k < N; k++) {
      for (let j = 0; j < M; j++) {
        const w0 = -1 + 2 * j / M, w1 = -1 + 2 * (j + 1) / M;
        const A = P(ts[k], w0), B = P(ts[k], w1), Cc = P(ts[k + 1], w1), D = P(ts[k + 1], w0);
        g.triV(A, B, Cc); g.triV(A, Cc, D);
      }
    }
    if (stars) {
      const keep = [g.L, g.cr, g.cg, g.cb, g.em];
      g.mat(11, C.gold, 0.8, 4);
      for (let i = 0; i < stars; i++) {
        const t = 0.15 + rnd() * 0.75, w = (rnd() * 2 - 1) * 0.85;
        const p = P(t, w);
        const o = 0.038, s = 0.075;
        const c = [p[0] + p[3] * o, p[1] + p[4] * o, p[2] + p[5] * o];
        // tangent frame on the web
        let tx = 1, ty = 0, tz = 0;
        if (Math.abs(p[3]) > 0.7) { tx = 0; tz = 1; }
        const d = tx * p[3] + ty * p[4] + tz * p[5]; tx -= p[3] * d; ty -= p[4] * d; tz -= p[5] * d;
        const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
        const bx = p[4] * tz - p[5] * ty, by = p[5] * tx - p[3] * tz, bz = p[3] * ty - p[4] * tx;
        const n = [p[3], p[4], p[5]];
        const q = (aa, bb) => [c[0] + tx * aa + bx * bb, c[1] + ty * aa + by * bb, c[2] + tz * aa + bz * bb];
        const rIn = s * 0.32;
        const pts = [q(s, 0), q(rIn, rIn), q(0, s), q(-rIn, rIn), q(-s, 0), q(-rIn, -rIn), q(0, -s), q(rIn, -rIn)];
        for (let k = 0; k < 8; k++) g.tri(c, pts[k], pts[(k + 1) % 8], n);
      }
      g.L = keep[0]; g.cr = keep[1]; g.cg = keep[2]; g.cb = keep[3]; g.em = keep[4];
    }
  }
  const RIB = [[-0.14, 0.0], [0.14, 0.0], [0.06, 0.34], [-0.06, 0.34]];
  function ribPath(fn, n) { const pts = []; for (let k = 0; k <= n; k++) pts.push(fn(k / n)); return pts; }
  function groinVault(ctx, a, bays, Hs, Rv, o) {
    const { g } = ctx;
    o = o || {};
    const rnd = ctx.rnd;
    const zmin = Math.min(...bays.map((b) => Math.min(b[0], b[1])));
    const zmax = Math.max(...bays.map((b) => Math.max(b[0], b[1])));
    for (const bay of bays) {
      const zc = (bay[0] + bay[1]) / 2, hb = Math.abs(bay[1] - bay[0]) / 2;
      g.mat(o.webLayer || 1, o.webCol || [0.86, 0.84, 0.8], 0, o.webUvs || 0.35);
      if (bay[2] === 'barrel') {
        const N = 8, M = 3;
        for (const sgn of [-1, 1]) {
          for (let k = 0; k < N; k++) for (let j = 0; j < M; j++) {
            const t0 = Math.sin(Math.PI / 2 * k / N), t1 = Math.sin(Math.PI / 2 * (k + 1) / N);
            const z0 = bay[0] + (bay[1] - bay[0]) * j / M, z1 = bay[0] + (bay[1] - bay[0]) * (j + 1) / M;
            const V = (t, z) => { const x = sgn * t * a, y = Hs + Rv * Phat(t), dh = Rv * PhatD(t) * sgn / a, l = Math.hypot(1, dh); return [x, y, z, dh / l, -1 / l, 0, z * g.uvs, ((Hs + Rv - y) + Math.abs(x)) * g.uvs]; };
            const A = V(t0, z0), B = V(t0, z1), Cc = V(t1, z1), D = V(t1, z0);
            g.triV(A, B, Cc); g.triV(A, Cc, D);
          }
        }
        continue;
      }
      const stars = o.stars || 0;
      vaultWeb(g, 'side', -1, a, zc, hb, Hs, Rv, 6, 5, stars, rnd);
      vaultWeb(g, 'side', 1, a, zc, hb, Hs, Rv, 6, 5, stars, rnd);
      vaultWeb(g, 'end', -1, a, zc, hb, Hs, Rv, 6, 5, stars, rnd);
      vaultWeb(g, 'end', 1, a, zc, hb, Hs, Rv, 6, 5, stars, rnd);
      // diagonal ribs (inset t <= 0.96 so rib width never pokes behind inner walls ±a / ±D!)
      g.mat(o.ribLayer || 1, o.ribCol || [0.92, 0.9, 0.86], 0, 0.6);
      const tLim = Math.min(0.96, 1 - 0.16 / Math.max(a, hb));
      for (const s of [-1, 1]) {
        const B = [-hb * s, 0, a]; const bl = Math.hypot(B[0], B[2]); B[0] /= bl; B[2] /= bl;
        const path = ribPath((u) => { const t = (-1 + 2 * (0.5 - 0.5 * Math.cos(Math.PI * u))) * tLim; return [t * a, Hs + Rv * Phat(Math.abs(t)), zc + s * t * hb]; }, 12);
        g.sweep(path, RIB, B, { nRef: [0, -1, 0] });
      }
      // wall ribs (formerets) strictly inside x in [-a, a] and z in [zmin, zmax]
      const zLim = 1 - 0.04 / Math.max(0.5, hb);
      for (const sx of [-1, 1]) {
        const path = ribPath((u) => { const t = (-1 + 2 * (0.5 - 0.5 * Math.cos(Math.PI * u))) * zLim; return [sx * a, Hs + Rv * Phat(Math.abs(t)), zc + t * hb]; }, 10);
        const prof = sx < 0 ? [[0, 0.0], [0.14, 0.0], [0.14, 0.14], [0, 0.2]] : [[0, 0.0], [0, 0.2], [-0.14, 0.14], [-0.14, 0.0]];
        g.sweep(path, prof, [1, 0, 0], { nRef: [0, -1, 0] });
      }
      // gilt boss
      g.mat(11, C.gold, 0.15);
      g.push(); g.tr(0, Hs + Rv - 0.28, zc);
      g.lathe([[0.0, -0.16], [0.22, -0.08], [0.28, 0.05], [0.12, 0.15]], 12, { crease: 60 });
      g.pop();
    }
    // transverse ribs at interior bay boundaries (half-rib flush inside end walls ±D so nothing pokes past ±D!)
    g.mat(o.ribLayer || 1, o.ribCol || [0.92, 0.9, 0.86], 0, 0.6);
    const zb = new Set();
    for (const bay of bays) { zb.add(+bay[0].toFixed(3)); zb.add(+bay[1].toFixed(3)); }
    for (const z of zb) {
      if (o.skipZ && o.skipZ.some((q) => Math.abs(q - z) < 0.01)) continue;
      const atMin = Math.abs(z - zmin) < 0.02, atMax = Math.abs(z - zmax) < 0.02;
      const zUse = atMin ? z + 0.15 : atMax ? z - 0.15 : z;
      const xLim = 1 - 0.02 / Math.max(0.5, a);
      const path = ribPath((u) => { const x = -a * xLim * Math.cos(Math.PI * u); return [x, Hs + Rv * Phat(Math.abs(x) / a), zUse]; }, 14);
      g.sweep(path, RIB, [0, 0, 1], { nRef: [0, -1, 0] });
    }
    // longitudinal ridge rib
    g.sweep([[0, Hs + Rv, zmin + 0.05], [0, Hs + Rv, zmax - 0.05]], RIB.map((p) => [p[0] * 0.75, p[1] * 0.65]), [1, 0, 0], { nRef: [0, -1, 0] });
  }
  // engaged clustered Gothic pier on a side wall (sx=-1 left wall at x=-a, +1 right)
  function clusteredPier(g, sx, a, z, Hs) {
    const a0 = sx < 0 ? -Math.PI / 2 : Math.PI / 2, a1 = a0 + Math.PI;
    const cap0 = Hs - 0.75;
    g.push(); g.tr(sx * a, 0.02, z);
    g.mat(1, [0.86, 0.84, 0.8], 0, 0.6);
    g.lathe([[0.76, 0], [0.76, 0.42], [0.68, 0.56], [0.58, 0.74]], 12, { a0, a1, crease: 40 });
    g.lathe([[0.46, 0.74], [0.46, cap0]], 12, { a0, a1 });
    const dirs = [-0.95, 0, 0.95];
    for (const d of dirs) {
      const ang = (sx < 0 ? 0 : Math.PI) + d;
      const cx = Math.cos(ang) * 0.46, cz = Math.sin(ang) * 0.46;
      const r = d === 0 ? 0.17 : 0.13;
      g.push(); g.tr(cx, 0, cz);
      g.lathe([[r, 0.74], [r, cap0]], d === 0 ? 12 : 8, {});
      g.pop();
    }
    g.mat(1, [0.9, 0.88, 0.84], 0, 0.6);
    g.lathe([[0.6, cap0], [0.66, cap0 + 0.35], [0.84, cap0 + 0.64], [0.84, Hs], [0.0, Hs]], 12, { a0, a1, crease: 40 });
    g.mat(11, C.gold, 0.05);
    g.lathe([[0.66, cap0 + 0.2], [0.7, cap0 + 0.28], [0.66, cap0 + 0.34]], 12, { a0, a1, crease: 80 });
    g.pop();
  }
  // stained glass panel filling a hole, in the wall frame at z = zp (flush inside the reveal)
  const GLASS = [
    [0.56, 0.04, 0.08], // Ruby Crimson
    [0.05, 0.14, 0.58], // Chartres Sapphire
    [0.58, 0.28, 0.03], // Burnt Amber
    [0.30, 0.06, 0.42]  // Deep Amethyst
  ];
  function stainedPanel(g, h, rnd, zp, emF, extEmF) {
    emF = emF || 1.25;
    extEmF = extEmF !== undefined ? extEmF : clamp(emF * 0.36, 0.42, 0.48);
    const cells = [];
    if (h.shape === 'circle') {
      const uc = (h.u0 + h.u1) / 2, yc = (h.yb + h.yt) / 2, R = (h.u1 - h.u0) / 2;
      const rings = [0, 0.22, 0.50, 0.78, 1.0], sect = 16;
      for (let r = 0; r < rings.length - 1; r++) {
        for (let s = 0; s < sect; s++) {
          const a0 = TAU * s / sect, a1 = TAU * (s + 1) / sect;
          const r0 = rings[r] * R, r1 = rings[r + 1] * R;
          const col = r === 0 ? GLASS[2] : GLASS[(r + (s % 2) * 2 + (s % 4 === 0 ? 1 : 0)) % GLASS.length];
          const P = (rr, aa) => [uc + Math.cos(aa) * rr, yc + Math.sin(aa) * rr];
          cells.push([P(r0, a0), P(r0, a1), P(r1, a1), P(r1, a0), col]);
        }
      }
      for (const c of cells) emitGlassCell(g, c, zp, emF, extEmF);
      g.mat(4, [0.05, 0.05, 0.06], 0);
      for (let s = 0; s < 16; s++) {
        const a = TAU * s / 16;
        g.push(); g.tr(uc, yc, zp); g.rz(a); g.box(R * 0.2, -0.025, -0.024, R, 0.025, 0.026, 0, 16); g.pop();
      }
      for (const rr of [0.22, 0.50, 0.78, 1.0]) {
        const zRing = rr === 1 ? zp + 0.042 : zp;
        const pts = []; for (let k = 0; k < 24; k++) { const a = TAU * k / 24; pts.push([uc + Math.cos(a) * rr * R, yc + Math.sin(a) * rr * R, zRing]); }
        g.tube(pts, rr === 1 ? 0.04 : 0.024, 4, { loop: true });
      }
      return;
    }
    const w = h.u1 - h.u0;
    const ncol = clamp(Math.round(w / 0.45), 3, 6);
    const rowH = 0.55;
    const nrow = Math.ceil((h.yt - h.yb) / rowH);
    for (let i = 0; i < ncol; i++) {
      const ua = h.u0 + w * i / ncol, ub = h.u0 + w * (i + 1) / ncol;
      const ta = holeTop(h, ua), tb = holeTop(h, ub);
      for (let j = 0; j < nrow; j++) {
        const y0 = h.yb + j * rowH, y1 = y0 + rowH;
        const ya = Math.min(y1, ta), yb2 = Math.min(y1, tb);
        if (ya <= y0 + 0.01 && yb2 <= y0 + 0.01) break;
        const med = (Math.floor(j / 2) % 2 === 0);
        const border = i === 0 || i === ncol - 1;
        let col = border ? GLASS[(j % 2) ? 0 : 1] : med ? GLASS[(2 + i + j) % GLASS.length] : GLASS[(i * 3 + j) % GLASS.length];
        if (rnd() < 0.15) col = GLASS[(rnd() * GLASS.length) | 0];
        if (ya <= y0 + 0.01) {
          // right-side triangle only
          const uMid = lerp(ua, ub, clamp((y0 - ta) / Math.max(1e-4, tb - ta), 0, 1));
          cells.push([[uMid, y0], [ub, y0], [ub, yb2], [uMid, y0], col]);
        } else if (yb2 <= y0 + 0.01) {
          // left-side triangle only
          const uMid = lerp(ua, ub, clamp((ta - y0) / Math.max(1e-4, ta - tb), 0, 1));
          cells.push([[ua, y0], [uMid, y0], [ua, ya], [ua, ya], col]);
        } else {
          cells.push([[ua, y0], [ub, y0], [ub, yb2], [ua, ya], col]);
        }
      }
    }
    for (const c of cells) emitGlassCell(g, c, zp, emF, extEmF);
    g.mat(4, [0.05, 0.05, 0.06], 0);
    for (let i = 1; i < ncol; i++) { const u = h.u0 + w * i / ncol; g.box(u - 0.014, h.yb, zp - 0.024, u + 0.014, holeTop(h, u), zp + 0.026, 0, 16); }
    for (let j = 1; j < nrow; j++) {
      const y = h.yb + j * rowH;
      let ua = h.u0, ub = h.u1;
      if (y > holeTop(h, (h.u0 + h.u1) / 2) - 0.04) break;
      for (let k = 0; k < 20 && holeTop(h, ua) < y + 0.01; k++) ua += w / 40;
      for (let k = 0; k < 20 && holeTop(h, ub) < y + 0.01; k++) ub -= w / 40;
      if (ub > ua + 0.04) g.box(ua, y - 0.012, zp - 0.022, ub, y + 0.012, zp + 0.018, 0, 16);
    }
  }
  function emitGlassCell(g, c, zp, emF, extEmF) {
    const col = [lerp(c[4][0], 1, 0.15), lerp(c[4][1], 1, 0.15), lerp(c[4][2], 1, 0.15)];
    g.mat(3, col, emF, 1.2);
    const p = c.slice(0, 4).map((q) => [q[0], q[1], zp]);
    g.quad(p[0], p[1], p[2], p[3], [0, 0, 1]);
    // Outward-facing jewel-toned stained glass (visible from street/plaza with CULL_FACE ON, clear of exterior pane at -t/2)
    const prevOff = g.layerOffset;
    g.layerOffset = 0;
    g.mat(3, c[4], extEmF !== undefined ? extEmF : clamp(emF * 0.36, 0.42, 0.48), 1.2);
    const po = c.slice(0, 4).map((q) => [q[0], q[1], zp - 0.018]);
    g.quad(po[0], po[3], po[2], po[1], [0, 0, -1]);
    g.layerOffset = prevOff;
  }

  // --------------------------------------------------------------------------
  // 9. Cathedral nave (hero interior)
  // --------------------------------------------------------------------------
  function fPew(g, rnd, L) {
    const end = [[-0.32, 0], [0.26, 0], [0.25, 0.62], [-0.22, 1.05], [-0.32, 1.05], [-0.32, 0.06]];
    g.mat(6, C.darkOak, 0, 1.4);
    for (const sx of [-1, 1]) {
      g.push(); g.tr(sx * (L / 2 - 0.03), 0, 0); g.ry(-Math.PI / 2);
      g.prism(end, -0.032, 0.032, {});
      g.pop();
      g.push(); g.tr(sx * (L / 2 - 0.03), 1.05, -0.27); g.lathe([[0.048, 0], [0.055, 0.05], [0, 0.14]], 8, { crease: 60 }); g.pop();
    }
    const xi = L / 2 - 0.065;
    g.box(-xi, 0.42, -0.2, xi, 0.46, 0.24, 0);                   // seat
    g.box(-xi, 0.32, 0.2, xi, 0.42, 0.235, 0);                   // seat apron
    g.push(); g.tr(0, 0.46, -0.22); g.rx(-0.12); g.box(-xi, 0, -0.03, xi, 0.5, 0.0, 0); g.pop(); // back
    g.box(-xi, 0.92, -0.32, xi, 0.97, -0.2, 0);                  // top rail
    g.box(-xi, 0.74, -0.43, xi, 0.77, -0.3, 0);                  // book ledge
    g.box(-xi, 0.1, -0.31, xi, 0.15, -0.28, 0);                  // stretcher
    // kneeler
    g.mat(10, [0.24, 0.085, 0.09], 0, 2.0);
    g.box(-(xi - 0.054), 0.07, -0.56, xi - 0.054, 0.15, -0.4, 0, 4);
    g.mat(6, C.darkOak, 0, 1.4);
    for (const sx of [-1, 1]) g.box(sx > 0 ? xi - 0.05 : -xi, 0, -0.57, sx > 0 ? xi : -xi + 0.05, 0.15, -0.312, 0, 4);
  }
  function fAltar(g, rnd) {
    g.mat(5, [0.94, 0.93, 0.9], 0, 1.0);
    g.box(-1.9, 0, -0.9, 1.9, 0.15, 1.1, 0.02, 4);
    g.box(-1.5, 0.15, -0.5, 1.5, 1.12, 0.5, 0.02);
    // 4 sculpted marble altar colonnettes with gilded brass bases & capitals dividing the 3 antependium bays
    for (const cx of [-1.45, -0.48, 0.48, 1.45]) {
      g.mat(5, [0.95, 0.94, 0.91], 0, 1.0);
      g.push(); g.tr(cx, 0.15, 0.485); g.lathe([[0.055, 0.08], [0.048, 0.88]], 12, { crease: 50 }); g.pop();
      g.mat(11, C.gold, 0.06, 2);
      g.push(); g.tr(cx, 0.15, 0.485); g.lathe([[0.076, 0], [0.068, 0.08]], 12, { capB: false }); g.pop();
      g.push(); g.tr(cx, 1.03, 0.485); g.lathe([[0.052, 0], [0.078, 0.09]], 12, { capT: false }); g.pop();
    }
    // stepped gilded brass & crimson velvet antependium panels
    for (let i = 0; i < 3; i++) {
      const x = -0.96 + i * 0.96;
      g.mat(11, C.gold, 0.07, 2);
      g.box(x - 0.36, 0.28, 0.502, x + 0.36, 0.96, 0.522, 0.005, 16);
      g.mat(10, [0.28, 0.085, 0.09], 0, 2);
      g.box(x - 0.29, 0.35, 0.523, x + 0.29, 0.89, 0.534, 0, 16);
      g.mat(11, C.gold, 0.10, 2);
      g.push(); g.tr(x, 0.62, 0.536); g.rx(Math.PI / 2); g.lathe([[0.11, 0], [0.09, 0.014], [0, 0.02]], 8, {}); g.pop();
    }
    g.mat(5, [0.90, 0.89, 0.86], 0, 1.0);
    g.box(-1.6, 1.12, -0.58, 1.6, 1.19, 0.58, 0.015);
    g.mat(15, C.linen, 0.04, 2); g.box(-1.62, 1.192, -0.6, 1.62, 1.206, 0.6, 0, 4);
    g.mat(10, [0.30, 0.085, 0.09], 0, 1.8); g.box(-1.0, 0.86, 0.602, 1.0, 1.206, 0.618, 0, 16);
    g.mat(11, C.gold, 0.1); g.box(-1.0, 0.86, 0.62, 1.0, 0.89, 0.626, 0, 16); g.box(-0.04, 0.892, 0.62, 0.04, 1.18, 0.626, 0, 16); g.box(-0.18, 1.04, 0.62, -0.042, 1.08, 0.626, 0, 16); g.box(0.042, 1.04, 0.62, 0.18, 1.08, 0.626, 0, 16);
    // gradine with six candlesticks + domed gilded brass tabernacle shrine + crucifix + golden chalice
    g.mat(5, [0.94, 0.93, 0.9], 0, 1.0); g.box(-1.45, 1.206, -0.58, 1.45, 1.36, -0.3, 0.012);
    for (let i = 0; i < 6; i++) {
      const x = (i < 3 ? -1 : 1) * (0.42 + (i % 3) * 0.36);
      g.mat(11, C.gold, 0.06);
      g.push(); g.tr(x, 1.36, -0.44); g.lathe([[0.07, 0], [0.025, 0.06], [0.02, 0.36], [0.045, 0.42]], 12, { capB: true, crease: 60 }); g.pop();
      fCandle(g, x, 1.78, -0.44, 0.28 - (i % 3) * 0.03, 0.017, true);
    }
    // Gilded brass tabernacle shrine + cupola centered beneath crucifix
    g.mat(11, C.gold, 0.10, 2);
    g.box(-0.22, 1.36, -0.56, 0.22, 1.72, -0.32, 0.012, 4);
    g.push(); g.tr(0, 1.72, -0.44); g.lathe([[0.18, 0], [0.16, 0.08], [0.09, 0.17], [0.03, 0.21]], 12, { capB: false }); g.pop();
    g.box(-0.02, 1.91, -0.46, 0.02, 2.52, -0.42, 0); g.box(-0.18, 2.30, -0.46, -0.021, 2.34, -0.42, 0); g.box(0.021, 2.30, -0.46, 0.18, 2.34, -0.42, 0);
    // Turned gilded altar chalice & paten resting on linen mensa
    g.push(); g.tr(0.45, 1.208, 0.08);
    g.lathe([[0.065, 0], [0.022, 0.04], [0.014, 0.11], [0.032, 0.14], [0.018, 0.16], [0.058, 0.24]], 12, { capB: false, crease: 50 });
    g.pop();
    g.push(); g.tr(-0.42, 1.208, 0.12); g.lathe([[0.085, 0], [0.088, 0.012], [0, 0.008]], 12, { capB: false }); g.pop();
    for (const sx of [-1, 1]) { g.push(); g.tr(sx * 1.38, 1.206, 0.25); fVaseRoses(g, rnd, { n: 7, col: [0.95, 0.95, 0.92] }); g.pop(); }
  }
  function fRetable(g, rnd, w, h) {
    g.mat(11, C.gold, 0.06, 2);
    g.box(-w / 2, 0, 0.002, w / 2, 0.38, 0.32, 0.015, 16);
    const pw = (w - 0.4) / 3;
    for (let i = 0; i < 3; i++) {
      const cx = -w / 2 + 0.2 + pw * (i + 0.5);
      const ph = i === 1 ? h - 0.55 : h - 0.95;
      g.push(); g.tr(cx, 0.38 + ph / 2 + 0.04, 0.04);
      fGiltFrame(g, pw - 0.22, ph - 0.12, 0.11, false, rnd, 'retable');
      g.pop();
      g.mat(11, C.gold, 0.06, 2);
      g.push(); g.tr(cx, 0.38 + ph + 0.04, 0.15); g.lathe([[0.16, 0], [0.05, 0.45], [0.0, 0.62]], 4, { a0: Math.PI / 4, a1: Math.PI / 4 + TAU }); g.pop();
    }
    for (let i = 0; i <= 3; i++) {
      const x = -w / 2 + 0.1 + (w - 0.2) * i / 3;
      g.box(x - 0.08, 0.38, 0.02, x + 0.08, h - 0.4, 0.26, 0);
      g.push(); g.tr(x, h - 0.4, 0.14); g.lathe([[0.1, 0], [0.04, 0.4], [0, 0.55]], 8, {}); g.pop();
    }
  }
  function fPulpit(g, rnd) {
    g.mat(6, C.darkOak, 0, 1.3);
    g.lathe([[0.42, 0], [0.20, 0.22], [0.17, 1.15], [0.66, 1.6]], 8, { capB: true, a0: Math.PI / 8, a1: Math.PI / 8 + TAU, crease: 30 });
    g.lathe([[0.66, 1.6], [0.66, 2.55], [0.72, 2.62], [0.6, 2.66], [0.6, 1.66], [0, 1.66]], 8, { a0: Math.PI / 8, a1: Math.PI / 8 + TAU, crease: 30 });
    g.mat(11, C.gold, 0.05);
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 8 + TAU * (k + 0.5) / 8;
      if (Math.sin(a) < -0.6) continue;
      g.push(); g.ry(Math.PI / 2 - a); g.tr(0, 0, 0.665 * Math.cos(Math.PI / 8) + 0.004); g.box(-0.16, 1.85, 0, 0.16, 2.35, 0.014, 0, 16); g.pop();
    }
    g.mat(10, [0.28, 0.085, 0.09], 0, 2); g.push(); g.tr(0, 2.6, 0.45); g.rx(0.45); g.box(-0.3, 0, -0.18, 0.3, 0.03, 0.18, 0); g.pop();
    g.mat(6, C.darkOak, 0, 1.3);
    for (let i = 0; i < 6; i++) {
      const y = (i + 1) * 0.255;
      const x0 = -1.35 + i * 0.16, x1 = i === 5 ? -0.15 : x0 + 0.16;
      g.box(x0, 0, -0.85, x1, y, -0.35, 0, 4);
    }
    g.tube([[-1.4, 1.0, -0.33], [-0.7, 2.4, -0.33]], 0.03, 12, {});
    g.box(-1.42, 0, -0.36, -1.38, 1.0, -0.3, 0, 4);
    g.box(-0.4, 1.66, -0.72, 0.4, 4.4, -0.64, 0);
    g.push(); g.tr(0, 4.4, -0.05);
    g.lathe([[0.95, 0], [0.95, 0.12], [0.4, 0.6], [0.0, 0.85]], 8, { capB: true, a0: Math.PI / 8, a1: Math.PI / 8 + TAU, crease: 30 });
    g.mat(11, C.gold, 0.08); g.lathe([[0.97, 0.02], [0.97, 0.08]], 8, { a0: Math.PI / 8, a1: Math.PI / 8 + TAU });
    g.pop();
  }
  function fOrgan(g, rnd, L) {
    g.mat(6, C.darkOak, 0, 1.2);
    g.box(-L / 2, 0, -0.6, L / 2, 2.4, 0.5, 0.02, 4);
    for (let i = 0; i < 4; i++) { const x0 = -L / 2 + 0.12 + i * (L - 0.24) / 4; g.box(x0, 0.2, 0.502, x0 + (L - 0.24) / 4 - 0.12, 0.6, 0.52, 0, 16); }
    g.box(-L / 2 - 0.08, 2.4, -0.62, L / 2 + 0.08, 2.62, 0.6, 0.02);
    g.box(-0.8, 0.62, 0.502, 0.8, 1.42, 0.92, 0.01, 16);
    g.mat(4, C.ebony, 0); g.box(-0.72, 0.72, 0.922, 0.72, 0.78, 1.18, 0, 16);
    fKeyboard(g, 0, 0.78, 1.16, 1.24); fKeyboard(g, 0, 0.88, 1.02, 1.24);
    g.mat(4, C.ebony, 0); g.box(-0.5, 0.06, 1.0, 0.5, 0.08, 1.3, 0);
    // Brass organ console bench with velvet cushion & brass pedalboard trim
    g.push(); g.tr(0, 0, 1.55);
    g.mat(6, C.darkOak, 0, 1.3); g.box(-0.7, 0.0, -0.17, -0.64, 0.55, 0.17, 0, 4); g.box(0.64, 0.0, -0.17, 0.7, 0.55, 0.17, 0, 4); g.box(-0.72, 0.55, -0.18, 0.72, 0.6, 0.18, 0.01);
    g.mat(10, C.crimson, 0, 2); g.box(-0.68, 0.60, -0.15, 0.68, 0.64, 0.15, 0.012, 4);
    g.mat(11, C.brass, 0); g.tube([[-0.66, 0.16, 0], [0.66, 0.16, 0]], 0.014, 6, {}); g.box(-0.73, 0.56, -0.19, 0.73, 0.59, 0.19, 0.004);
    g.pop();
    const hwC = L * 0.13, hwS = L * 0.10, xS = L / 2 - hwS - 0.06;
    const towers = [[0, hwC, 5.9], [-xS, hwS, 4.6], [xS, hwS, 4.6]];
    const fl0 = hwC + 0.058, fl1 = xS - hwS - 0.058;
    const flatX = (fl0 + fl1) * 0.5, flatHw = Math.max(0.14, (fl1 - fl0) * 0.5);
    const flats = [[-flatX, flatHw, 4.0], [flatX, flatHw, 4.0]];
    const pipe = (x, y0, h, r, z) => {
      g.mat(11, C.brass, 0.04, 1.5);
      g.push(); g.tr(x, y0, z);
      g.lathe([[0.012, 0], [r, 0.34], [r, h]], 12, { capT: false });
      g.mat(4, [0.03, 0.03, 0.03], 0); g.box(-r * 0.5, 0.38, r * 0.85, r * 0.5, 0.38 + r * 1.1, r * 1.04, 0, 16);
      g.pop();
    };
    for (const [x, hw, top] of towers) {
      const np = 5, hmax = top - 2.62 - 0.55;
      g.mat(6, C.darkOak, 0, 1.2);
      g.box(x - hw - 0.05, 2.62, -0.5, x + hw + 0.05, 2.8, 0.3, 0);
      g.box(x - hw - 0.07, top, -0.5, x + hw + 0.07, top + 0.22, 0.34, 0.015);
      g.box(x - hw - 0.05, 2.8, -0.5, x - hw, top, 0.3, 0); g.box(x + hw, 2.8, -0.5, x + hw + 0.05, top, 0.3, 0);
      g.mat(4, [0.04, 0.035, 0.03], 0); g.box(x - hw + 0.002, 2.8, -0.5, x + hw - 0.002, top, -0.46, 0);
      for (let i = 0; i < np; i++) {
        const t = (i + 0.5) / np, px = x - hw + 0.07 + t * (2 * hw - 0.14);
        const hh = hmax * (0.64 + 0.36 * (1 - Math.abs(t - 0.5) * 2));
        pipe(px, 2.8, hh, Math.min(0.072, (2 * hw - 0.14) / np * 0.42), 0.12);
      }
      g.mat(11, C.gold, 0.08);
      g.push(); g.tr(x, top + 0.22, -0.08); g.lathe([[0.12, 0], [0.05, 0.35], [0, 0.55]], 8, {}); g.pop();
    }
    for (const [x, hw, top] of flats) {
      const np = 4;
      g.mat(6, C.darkOak, 0, 1.2);
      g.box(x - hw, top, -0.5, x + hw, top + 0.16, 0.2, 0);
      g.mat(4, [0.04, 0.035, 0.03], 0); g.box(x - hw, 2.62, -0.5, x + hw, top, -0.46, 0);
      for (let i = 0; i < np; i++) {
        const t = (i + 0.5) / np, px = x - hw + 0.03 + t * (2 * hw - 0.06);
        const hh = (top - 2.62 - 0.5) * (0.58 + 0.42 * Math.abs(t - 0.5) * 2);
        pipe(px, 2.62, hh, Math.min(0.055, (2 * hw - 0.06) / np * 0.42), 0.0);
      }
    }
  }
  function fCorona(g, rnd, R, n, chainTop) {
    g.mat(4, C.iron, 0, 1.2);
    const ring = (r, y) => { const p = []; for (let k = 0; k < 16; k++) { const a = TAU * k / 16; p.push([Math.cos(a) * r, y, Math.sin(a) * r]); } return p; };
    g.tube(ring(R, 0), 0.04, 5, { loop: true });
    const nC = Math.min(n, 8);
    for (let k = 0; k < nC; k++) {
      const a = TAU * k / nC, x = Math.cos(a) * R, z = Math.sin(a) * R;
      fBobeche(g, x, 0.035, z, 0.045);
      fCandle(g, x, 0.04, z, 0.2, 0.02, true);
    }
    g.mat(4, C.iron, 0, 1.2);
    const hubY = 1.5;
    for (let k = 0; k < 4; k++) { const a = TAU * k / 4 + Math.PI / 4; g.tube([[Math.cos(a) * R, 0.02, Math.sin(a) * R], [0, hubY, 0]], 0.012, 4, {}); }
    g.push(); g.tr(0, hubY, 0); g.lathe([[0.0, -0.1], [0.1, 0.02], [0.02, 0.2]], 8, { crease: 60 }); g.pop();
    g.push(); g.tr(0, hubY + 0.2, 0); g.lathe([[0.016, 0], [0.016, chainTop - hubY - 0.2]], 5, {}); g.pop();
  }
  function fVotiveRack(g, rnd, w) {
    g.mat(4, C.iron, 0, 1.2);
    for (const sx of [-1, 1]) for (const z of [-0.22, 0.22]) g.cyl(sx * (w / 2 - 0.03), 0, z, 0.016, 0.9 + (z < 0 ? 0.25 : 0), 12, true);
    const tiers = [[0.76, 0.14], [0.96, -0.14]];
    for (const [y, z] of tiers) {
      g.box(-w / 2, y - 0.025, z - 0.09, w / 2, y, z + 0.09, 0);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (i + 0.5) * w / n;
        g.mat(3, rnd() < 0.55 ? [0.72, 0.24, 0.14] : [0.92, 0.60, 0.20], 1.5, 3);
        g.push(); g.tr(x, y, z); g.lathe([[0.028, 0], [0.032, 0.06]], 6, { capB: true }); g.pop();
        if (rnd() < 0.85) fFlame(g, x, y + 0.035, z, 0.75);
        g.mat(4, C.iron, 0, 1.2);
      }
    }
    g.mat(11, C.brass, 0); g.box(-0.12, 0.3, 0.2, 0.12, 0.5, 0.3, 0);
  }
  function fFont(g) {
    g.mat(5, [0.9, 0.89, 0.86], 0, 1.0);
    g.lathe([[0.36, 0], [0.36, 0.1], [0.13, 0.22], [0.12, 0.7], [0.44, 0.94], [0.38, 1.0], [0.36, 0.92], [0.0, 0.92]], 14, { capB: true, crease: 45 });
    g.mat(3, [0.35, 0.45, 0.5], 0.15, 0.6); g.lathe([[0.37, 0.97], [0, 0.97]], 14, {});
  }
  function fRail(g, L) {
    g.mat(5, [0.92, 0.91, 0.88], 0, 1.0);
    for (const sx of [-1, 1]) {
      const x0 = sx * 0.75, x1 = sx * L / 2;
      g.box(Math.min(x0, x1), 0, -0.12, Math.max(x0, x1), 0.08, 0.12, 0.01, 4);
      g.box(Math.min(x0, x1) - 0.02, 0.82, -0.13, Math.max(x0, x1) + 0.02, 0.9, 0.13, 0.015);
      const n = Math.max(3, Math.floor(Math.abs(x1 - x0) / 0.36));
      for (let i = 0; i <= n; i++) {
        const x = x0 + (x1 - x0) * i / n;
        g.push(); g.tr(x, 0.08, 0); g.lathe([[0.048, 0], [0.032, 0.14], [0.058, 0.36], [0.036, 0.60], [0.05, 0.74]], 12, { crease: 60 }); g.pop();
      }
    }
  }

  function buildCathedral(ctx, rnd) {
    const { g, room, b } = ctx;
    const a = room.W, D = room.D, H = room.H;
    const Rv = Math.min(8.0, (H - 0.3) * 0.42), Hs = H - 0.2 - Rv;
    ctx.vault = { Hs, Rv };
    // shell (stone + carved Istrian stone corner pilasters rising to vault springline Hs)
    const st = {
      floor: [12, [0.88, 0.87, 0.85], pbrUV(12, 2.00, 1.0)],
      ceil: [1, [0.28, 0.28, 0.32], 0.24],
      wall: [1, [0.80, 0.78, 0.74], 0.48], wallTop: H,
      skirting: false, dado: 0, cornice: false,
      pilasters: true, pilasterLayer: 1, pilasterCol: [0.86, 0.84, 0.80], pilasterSize: 0.24, pilasterTop: Hs,
      trimLayer: 1, trim: [0.84, 0.82, 0.78], casingW: 0.2, casingD: 0.12, casingLayer: 1, casingCol: [0.84, 0.82, 0.78], sillLayer: 1, sillCol: [0.82, 0.80, 0.76]
    };
    buildShell(ctx, st);
    // wall arcading (blind arcade) along the side walls below the clerestory, plinth bench inset clear of corner pilasters
    g.mat(1, [0.8, 0.78, 0.74], 0, 0.6);
    for (const key of ['left', 'right']) inWallFrame(ctx, key, (g2, wall) => {
      g2.box(wall.uMin + 0.30, 0.02, 0, wall.uMax - 0.30, 0.48, 0.42, 0.03, 4);
      for (const s of trimSegments(wall, 3.6, 3.8)) {
        const a = Math.max(s[0], wall.uMin + 0.30), b2 = Math.min(s[1], wall.uMax - 0.30);
        if (b2 > a + 0.1) g2.moulding([[a, 3.6], [b2, 3.6]], false, [[0, 0], [0, 0.08], [0.06, 0.12], [0.14, 0.1], [0.2, 0.04], [0.2, 0]]);
      }
    });
    // stained glass in every window (just inside reveal, clear of world_geometry glass at -t/2)
    for (const key of ['front', 'back', 'left', 'right']) {
      inWallFrame(ctx, key, (g2, wall) => {
        for (const h of wall.holes) if (!h.door && h.win && h.win.stained) stainedPanel(g2, h, rnd, -0.025, h.shape === 'circle' ? 1.38 : 1.18, h.shape === 'circle' ? 0.46 : 0.44);
      });
    }
    // vault
    const zs = [];
    const bayLen = 8.0;
    const nb = Math.max(2, Math.round((2 * D - 3) / bayLen));
    const half = nb * bayLen / 2;
    const bays = [];
    if (D - half > 0.3) bays.push([-D, -half, 'barrel']);
    for (let i = 0; i < nb; i++) bays.push([-half + i * bayLen, -half + (i + 1) * bayLen]);
    if (D - half > 0.3) bays.push([half, D, 'barrel']);
    for (let i = 0; i <= nb; i++) zs.push(-half + i * bayLen);
    groinVault(ctx, a, bays, Hs, Rv, { webCol: [0.2, 0.25, 0.48], webLayer: 1, stars: 6, ribCol: [0.93, 0.9, 0.84] });
    for (const z of zs) for (const sx of [-1, 1]) {
      clusteredPier(g, sx, a, z, Hs);
      room.add({ x: sx * (a - 0.4), z, hx: 0.42, hz: 0.82, yaw: 0 });
      room.solids.push({ x: sx * (a - 0.4), z, hx: 0.42, hz: 0.82, yaw: 0, y0: 0, y1: Hs });
    }
    // chancel platform (3 steps, inset inside clusteredPier plinths at |x| >= a - 0.76 and arcade bench at a - 0.42)
    const zc0 = -D, zc1 = -D + Math.min(8.5, D * 0.48);
    const px = a - 0.80;
    g.mat(5, [0.93, 0.92, 0.9], 0, 0.9);
    for (let s = 0; s < 3; s++) g.box(-px, 0.02 + 0.17 * s, zc0, px, 0.02 + 0.17 * (s + 1), zc1 - s * 0.38, 0.015, 4);
    g.mat(12, [0.95, 0.95, 0.95], 0, 0.6);
    g.quad([-px + 0.05, 0.536, zc1 - 0.76 - 0.02], [px - 0.05, 0.536, zc1 - 0.76 - 0.02], [px - 0.05, 0.536, zc0 + 0.05], [-px + 0.05, 0.536, zc0 + 0.05], [0, 1, 0]);
    room.add({ x: 0, z: (zc0 + zc1) / 2, hx: px, hz: (zc1 - zc0) / 2, yaw: 0, soft: true });
    const platY = 0.53;
    // altar + retable
    const altarZ = zc0 + 2.6;
    g.push(); g.tr(0, platY, altarZ); fAltar(g, rnd); addLight(ctx, g.wpos(0, 2.4, 0.35), CANDLE, 11.8, 1.32, { flicker: true });
    addFireEmitter(ctx, g.wpos(-0.73, 2.04, -0.44), { scale: 0.28, radius: 0.14, height: 0.28, kind: 'candelabra' });
    addFireEmitter(ctx, g.wpos(0.73, 2.04, -0.44), { scale: 0.28, radius: 0.14, height: 0.28, kind: 'candelabra' });
    g.pop();
    room.solids.push({ x: 0, z: altarZ, hx: 1.6, hz: 0.6, yaw: 0, y0: platY, y1: platY + 1.4 });
    // Flanking bronze sanctuary altar braziers (glowing ember beds + volumetric fireEmitters)
    for (const sx of [-1, 1]) {
      const bzX = sx * 2.18, bzZ = altarZ + 0.15;
      put(ctx, bzX, bzZ, 0, 0.28, 0.28, 1.15, (gg) => {
        gg.mat(4, C.iron, 0, 1.2);
        for (let k = 0; k < 3; k++) {
          const a = TAU * k / 3 + 0.2;
          gg.tube([[Math.cos(a) * 0.26, 0.01, Math.sin(a) * 0.26], [Math.cos(a) * 0.16, 0.45, Math.sin(a) * 0.16], [Math.cos(a) * 0.24, 0.88, Math.sin(a) * 0.24]], 0.018, 6, {});
        }
        gg.mat(11, C.brass, 0.04, 2);
        gg.push(); gg.tr(0, 0.72, 0);
        gg.lathe([[0.06, 0], [0.24, 0.08], [0.28, 0.20], [0.25, 0.22], [0.05, 0.08]], 14, { capB: true, crease: 50 });
        gg.pop();
        gg.mat(15, C.ember, 3.8, 2);
        gg.push(); gg.tr(0, 0.86, 0);
        gg.lathe([[0.21, 0], [0.16, 0.05], [0.04, 0.08]], 12, { capT: true });
        gg.pop();
        addLight(ctx, gg.wpos(0, 1.18, 0), FIRE, 8.6, 1.24, { flicker: true });
        addFireEmitter(ctx, gg.wpos(0, 0.94, 0), { scale: 0.72, radius: 0.24, height: 0.62, kind: 'brazier' });
      }, { y: platY, ignoreKeep: true, ignoreSoft: true });
    }
    inWallFrame(ctx, 'back', (g2, wall) => {
      const winB = Math.min(...wall.holes.map((h) => h.yb - 0.12), H);
      const rh = Math.min(3.6, winB - platY - 0.15 - 1.25);
      if (rh > 1.2) { g2.push(); g2.tr(0, platY + 1.3, 0); fRetable(g2, rnd, Math.min(6.2, 2 * a - 2.0), rh); g2.pop(); }
    });
    // communion rail on the platform edge
    g.push(); g.tr(0, platY, zc1 - 0.76 - 0.35); fRail(g, 2 * px - 0.3); g.pop();
    // organ against the right side of the chancel platform (strictly clear of blind arcade plinth & pier plinths)
    {
      const L = Math.min(4.2, (zc1 - zc0) - 2.6);
      const zo = zc0 + 0.6 + L / 2 + 1.95;
      const orgX = px - 0.63;
      g.push(); g.tr(orgX, platY, zo); g.ry(-Math.PI / 2); fOrgan(g, rnd, L); g.pop();
      room.solids.push({ x: orgX - 0.5, z: zo, hx: 1.25, hz: L / 2 + 0.1, yaw: 0, y0: platY, y1: platY + 6 });
      addLight(ctx, g.wpos(orgX - 1.5, platY + 1.6, zo), CANDLE, 7.8, 0.96, { flicker: true });
      // bishop's chair opposite (seated squarely on chancel platform)
      g.push(); g.tr(-px + 0.65, platY, zo); g.ry(Math.PI / 2); fArmchair(g, { fabric: [0.34, 0.10, 0.10], wood: C.darkOak }); g.pop();
      room.solids.push({ x: -px + 0.65, z: zo, hx: 0.45, hz: 0.45, yaw: 0, y0: platY, y1: platY + 1.1 });
      // flanking antique brass cathedral candelabras at chancel steps
      for (const sx of [-1, 1]) {
        const cx = sx * 2.95, cz = zc1 - 0.15;
        g.push(); g.tr(cx, platY, cz);
        const cy = fCandleStand(g, 1.52);
        addLight(ctx, g.wpos(0, cy + 0.12, 0), CANDLE, 8.8, 1.02, { flicker: true });
        g.pop();
        room.solids.push({ x: cx, z: cz, hx: 0.34, hz: 0.34, yaw: 0, y0: platY, y1: platY + 1.5 });
      }
      // choir music stands flanking chancel stalls (strictly clear of cathedral_altar, altar & sacristan!)
      for (const sx of [-1, 1]) {
        for (const mz of [-12.1, -13.6]) {
          g.push(); g.tr(sx * 2.65, platY, mz); g.ry(sx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5); fMusicStand(g); g.pop();
          room.solids.push({ x: sx * 2.65, z: mz, hx: 0.24, hz: 0.24, yaw: 0, y0: platY, y1: platY + 1.2 });
        }
      }
      // sacristan lectern with open missal on chancel platform edge
      g.push(); g.tr(-2.15, platY, -11.2);
      const lp = fReadingLectern(g, rnd, { missal: true, cloth: C.crimson });
      addLight(ctx, g.wpos(lp[0], lp[1] + 0.08, lp[2]), CANDLE, 7.2, 1.02, { flicker: true });
      g.pop();
      room.solids.push({ x: -2.15, z: -11.2, hx: 0.36, hz: 0.34, yaw: 0, y0: platY, y1: platY + 1.35 });
    }
    // pulpit at the nave/chancel junction (left, clear of z = -8 pier)
    const pulZ = zc1 + 2.9;
    put(ctx, -a + 1.95, pulZ, Math.PI / 2, 1.25, 0.85, 4.5, (gg) => fPulpit(gg, rnd), { off: [-0.25, 0] });
    // pews: two blocks either side of a central aisle
    const aisle = Math.max(1.3, (b.doors && b.doors[0] ? b.doors[0].width / 2 : 1.2) - 0.4);
    const pewL = (a - 1.55) - aisle;
    const rowStep = 1.18;
    let rows = 0;
    for (let z = pulZ + 1.9; z < D - 5.2; z += rowStep) {
      for (const sx of [-1, 1]) {
        const x = sx * (aisle + pewL / 2);
        put(ctx, x, z, Math.PI, pewL / 2 + 0.04, 0.4, 1.1, (gg) => {
          fPew(gg, rnd, pewL);
          if ((rows & 1) === 0 || rows < 4) addSeat(ctx, gg, 'pew', '教堂长椅', 0.44, 1);
        }, { off: [0, -0.145], ignoreKeep: true });
      }
      rows++;
    }
    ctx.pewRows = rows;
    // aisle runner
    g.mat(10, [0.26, 0.08, 0.085], 0, 0.9);
    g.box(-0.85, 0.02, zc1 + 0.1, 0.85, 0.028, D - 0.35, 0, 4);
    g.mat(11, C.gold, 0, 2);
    for (const sx of [-1, 1]) g.box(sx > 0 ? 0.78 : -0.84, 0.029, zc1 + 0.1, sx > 0 ? 0.84 : -0.78, 0.032, D - 0.35, 0, 4);
    // iron coronas along the nave (calibrated to Round 10 #137 inverse-square falloff: 17.5m radius for 20m nave)
    const crownY = Hs + Rv - 0.45;
    let ci = 0;
    for (const zc of [D - 7.5, D - 15.5, D - 23.5, zc0 + 4.5]) {
      if (zc < -D + 2 || zc > D - 2) continue;
      const ringY = 6.8 + (ci === 3 ? 0.6 : 0);
      g.push(); g.tr(0, ringY, zc); fCorona(g, rnd, 1.15, 8, crownY - ringY); g.pop();
      addLight(ctx, g.wpos(0, ringY + 0.3, zc), [1.0, 0.58, 0.24], 17.5, 1.15);
      ci++;
    }
    // votive racks + font + confessionals + sanctuary props near side aisles
    for (const sx of [-1, 1]) {
      put(ctx, sx * (a - 1.25), D - 3.2, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.62, 0.3, 1.3, (gg) => {
        fVotiveRack(gg, rnd, 1.2);
        if (sx < 0) addPropAnchor(ctx, gg, 0, 0.98, 0.08, 'candle', '教堂祈愿蜡烛');
      });
      // Ornate carved oak confessional booths flanking nave entrance aisle
      put(ctx, sx * (a - 1.15), D - 6.6, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.72, 0.56, 2.6, (gg) => {
        fConfessional(gg, rnd);
        addHidingSpot(ctx, gg, 'confessional', '大教堂忏悔室', 1.05);
      }, { ignoreKeep: true });
    }
    addLight(ctx, g.wpos(-(a - 1.4), 1.5, D - 3.2), [1.0, 0.44, 0.16], 7.4, 1.05, { flicker: true });
    put(ctx, 2.85, D - 2.45, 0, 0.47, 0.47, 1.05, (gg) => {
      fFont(gg);
      addPropAnchor(ctx, gg, -0.25, 0.94, 0.25, 'bell', '圣器室铜铃');
    });
    // Flanking marble bust pedestals & forged-iron wall lantern sconces along side aisles
    for (const sx of [-1, 1]) {
      put(ctx, sx * (a - 1.35), zc1 + 3.4, sx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5, 0.28, 0.28, 1.55, (gg) => fMarbleBustPedestal(gg, rnd));
      for (const sz of [D - 11.0, D - 19.0]) {
        inWallFrame(ctx, sx < 0 ? 'left' : 'right', (g2) => {
          g2.push(); g2.tr(sx < 0 ? -sz : sz, 2.8, 0.0); fWallLanternSconce(g2, 0); g2.pop();
        });
      }
    }
    // coloured spill from the rose window
    addLight(ctx, g.wpos(0, 12.5, D - 4), [0.64, 0.42, 0.80], 18.0, 0.58);
  }

  // --------------------------------------------------------------------------
  // 10. Mausoleum crypt, tram waiting room, lighthouse base, glasshouse
  // --------------------------------------------------------------------------
  function buildCrypt(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const st = {
      floor: [12, [0.72, 0.72, 0.74], pbrUV(12, 2.00, 1.0)], ceil: [1, [0.28, 0.28, 0.30], 0.35],
      wall: [1, [0.62, 0.63, 0.67], 0.52], skirting: false, cornice: false,
      trimLayer: 1, trim: [0.72, 0.72, 0.76], casingW: 0.16, casingD: 0.09, sillLayer: 1, sillCol: [0.66, 0.66, 0.70]
    };
    buildShell(ctx, st);
    for (const key of ['left', 'right', 'front', 'back']) inWallFrame(ctx, key, (g2, wall) => { for (const h of wall.holes) if (h.win && h.win.stained) stainedPanel(g2, h, rnd, -0.025, 1.8, 0.46); });
    // single groin bay + corner shafts
    const Rv = Math.min(2.9, H * 0.5), Hs = H - 0.15 - Rv;
    // scale: x-span W, z-span D (vaultWeb uses a for x and hb for z)
    groinVault(ctx, W, [[-D, D]], Hs, Rv, { webCol: [0.55, 0.56, 0.6], ribCol: [0.75, 0.75, 0.78], skipZ: [] });
    g.mat(1, [0.7, 0.7, 0.74], 0, 0.6);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.push(); g.tr(sx * W, 0.02, sz * D);
      const a0 = sx < 0 ? (sz < 0 ? 0 : -Math.PI / 2) : (sz < 0 ? Math.PI / 2 : Math.PI);
      g.lathe([[0.3, 0], [0.3, 0.3], [0.22, 0.38], [0.2, Hs - 0.45], [0.3, Hs - 0.2], [0.34, Hs]], 10, { a0, a1: a0 + Math.PI / 2, crease: 40 });
      g.pop();
      room.add({ x: sx * (W - 0.15), z: sz * (D - 0.15), hx: 0.2, hz: 0.2, yaw: 0 });
    }
    // sarcophagus placed transversely clear of the central keep-out, flanked by candle stands & clusters, with inscribed altar tomb niche behind
    put(ctx, 0, -D * 0.44, Math.PI / 2, 0.64, 1.27, 1.1, (gg) => fSarcophagus(gg, rnd));
    for (const u of [0]) if (putWall(ctx, 'back', u, Math.min(2 * W - 1.4, 3.6) + 0.2, 0.36, 2.4, (gg) => {
      gg.tr(0, 0, -0.18);
      const ls = fLoculi(gg, rnd, 3, 2, Math.min(2 * W - 1.4, 3.6), 2.3);
      if (ls.length) addLight(ctx, gg.wpos(0, 1.4, 0.4), CANDLE, 6.4, 0.90);
      // Inscribed marble altar tomb architrave & gilded epitaph plaque crowning the back niche
      gg.mat(5, [0.90, 0.90, 0.92], 0, 1.0);
      gg.box(-1.55, 2.42, 0.01, 1.55, 3.25, 0.14, 0.02, 16);
      gg.mat(11, C.gold, 0.08);
      gg.box(-1.12, 2.58, 0.142, 1.12, 3.08, 0.17, 0.008, 16);
      gg.mat(5, [0.96, 0.95, 0.92], 0.05);
      for (const ry of [2.70, 2.83, 2.96]) gg.box(-0.78, ry, 0.172, 0.78, ry + 0.036, 0.185, 0, 16);
    }, { ignoreKeep: true })) break;
    for (const sx of [-1, 1]) {
      put(ctx, sx * 1.65, -D * 0.44 + 0.35, 0, 0.21, 0.21, 1.6, (gg) => {
        const y = fCandleStand(gg, 1.3);
        addLight(ctx, gg.wpos(0, y + 0.1, 0), CANDLE, 7.6, 1.12, { flicker: true });
        addFireEmitter(ctx, gg.wpos(0, y - 0.02, 0), { scale: 0.26, radius: 0.10, height: 0.24, kind: 'candelabra' });
      });
      put(ctx, sx * 2.15, -D + 1.05, 0, 0.24, 0.24, 0.55, (gg) => fCandleCluster(gg, rnd, 5));
    }
    put(ctx, -W + 0.75, D * 0.15, Math.PI / 2, 0.32, 0.3, 0.9, (gg) => fPrieDieu(gg));
    put(ctx, W - 0.85, D * 0.20, -Math.PI * 0.5, 0.28, 0.28, 1.55, (gg) => fMarbleBustPedestal(gg, rnd));
    for (const key of ['left', 'right']) {
      putOnWall(ctx, key, D * 0.35, 2.15, 0.42, 0.75, (gg) => fWallLanternSconce(gg, 0), { margin: 0.04 });
    }
    for (const [x, z] of [[W - 0.62, D - 0.55], [-W + 0.4, -D + 1.1], [W - 0.45, -D + 1.0]]) put(ctx, x, z, 0, 0.17, 0.17, 0.6, (gg) => fVaseRoses(gg, rnd, { n: 7, col: [0.4, 0.42, 0.44] }));
  }

  function buildWaitingRoom(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [27, [0.86, 0.84, 0.80], pbrUV(27, 1.60, 1.0)], ceil: [15, [0.78, 0.74, 0.66], pbrUV(15, 1.20, 1.0)],
      wall: [9, [0.56, 0.49, 0.38], 0], wallUV: wallTileM, wallUVW: wallTileM, skirting: true, dado: Math.min(1.06, H * 0.28), cornice: true,
      pilasters: true,
      trimLayer: 6, trim: C.walnut, casingW: 0.12, casingD: 0.04
    };
    buildShell(ctx, st);
    ceilingCoffers(ctx, [0.81, 0.77, 0.69], true);
    hangCurtains(ctx, rnd, C.slate);
    // ticket booth in a back corner (clear of side window soft keep-out at |x| >= W - 0.32)
    let boothOk = false;
    for (const sx of [1, -1]) {
      const x = sx * (W - 0.38 - 0.8), z = -D + 0.04 + 0.62;
      if (put(ctx, x, z, 0, 0.8, 0.62, 2.5, (gg) => { fTicketBooth(gg, rnd, 1.6, 1.2, 2.35); addLight(ctx, gg.wpos(0, 1.9, 0), [1.0, 0.68, 0.34], 6.4, 0.88); })) { boothOk = true; room.walls.back.occ.push({ u0: x - 0.8, u1: x + 0.8, y0: 0, y1: 2.5 }); break; }
    }
    // benches on the back wall + one on a side wall
    for (const iv of wallFree(room.walls.back, 0, 1.0, 0.08)) {
      const len = iv[1] - iv[0];
      if (len < 1.4) continue;
      const L = Math.min(2.6, len - 0.1);
      putWall(ctx, 'back', (iv[0] + iv[1]) / 2, L, 0.5, 1.0, (gg) => { fBench(gg, L, {}); addSeat(ctx, gg, 'bench', '候车室长椅', 0.45, 1); }, { gap: 0.04 });
    }
    // timetable + clock
    for (const key of ['left', 'right', 'back']) if (putOnWall(ctx, key, key === 'back' ? 0 : -0.2, 1.75, 1.5, 1.0, (gg) => fTimetable(gg, rnd, 1.3, 0.85))) break;
    inWallFrame(ctx, 'front', (g2, wall) => { const dh = wall.holes.find((h) => h.door); const top = dh ? dh.yt : 2.6; if (H - top > 0.9) { g2.push(); g2.tr(dh ? (dh.u0 + dh.u1) / 2 : 0, (top + H) / 2, 0); fWallClock(g2, rnd, Math.min(0.3, (H - top) * 0.34), { caseLayer: 4, caseCol: C.iron }); g2.pop(); } });
    // stove with flue
    put(ctx, boothOk ? -(W - 1.0) : W - 1.0, 0.1, 0, 0.27, 0.27, 2.3, (gg) => { const p = fStove(gg, H); addLight(ctx, gg.wpos(p[0], p[1], p[2]), FIRE, 6.8, 0.96, { flicker: true }); });
    put(ctx, 1.18, D - 0.42, 0, 0.16, 0.16, 0.95, (gg) => { fUmbrellaStand(gg, rnd); addPropAnchor(ctx, gg, 0, 0.42, 0.08, 'umbrella', '候车室黑伞'); });
    for (const [key, u] of [['left', -D * 0.35], ['right', -D * 0.35]]) {
      if (putWall(ctx, key, u, 0.64, 0.42, 2.15, (gg) => fGrandfatherClock(gg, rnd))) break;
    }
    for (const [ax, az, ayaw] of [[-W + 0.95, D - 0.92, 2.3], [W - 0.95, D - 0.92, -2.3]]) {
      if (put(ctx, ax, az, ayaw, 0.42, 0.40, 1.0, (gg) => { fArmchair(gg, { leather: true, fabric: C.leather }); addSeat(ctx, gg, 'armchair', '候车室皮质扶手椅', 0.46, 1); })) break;
    }
    for (const [x, z] of [[-W * 0.4, -D + 1.0]]) put(ctx, x, z, 0.3, 0.32, 0.2, 0.5, (gg) => {
      gg.mat(10, [0.35, 0.18, 0.1], 0, 2); gg.box(-0.3, 0.0, -0.18, 0.3, 0.42, 0.18, 0.03);
      gg.mat(11, C.brass, 0); gg.box(-0.1, 0.42, -0.02, 0.1, 0.46, 0.02, 0.008);
      addPropAnchor(ctx, gg, 0.05, 0.46, 0.02, 'clipping', '失踪案晚报');
      addPropAnchor(ctx, gg, -0.16, 0.424, 0.04, 'medkit', '急救药包');
    });
    hangCeilingLight(ctx, -W * 0.45, 0, 'pendant', rnd, { globe: true, radius: 7.5, intensity: 0.68, col: [1.0, 0.63, 0.28] });
    hangCeilingLight(ctx, W * 0.45, 0, 'pendant', rnd, { globe: true, radius: 7.5, intensity: 0.68, col: [1.0, 0.63, 0.28] });
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'back', 'front'], rnd, { sconces: true, maxArt: 4, theme: 'waiting_room' });
  }

  function buildLighthouseRoom(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const st = {
      floor: [6, [0.56, 0.44, 0.32], pbrUV(6, 1.55, 1.0)], ceil: [6, [0.42, 0.34, 0.26], pbrUV(6, 1.55, 1.0)],
      wall: [1, [0.80, 0.79, 0.75], 0.58], skirting: true, cornice: false,
      pilasters: true, pilasterLayer: 6, pilasterCol: [0.42, 0.31, 0.21], pilasterSize: 0.13,
      trimLayer: 6, trim: [0.38, 0.28, 0.19], casingW: 0.1, casingD: 0.04, sillLayer: 6, sillCol: [0.42, 0.31, 0.21]
    };
    buildShell(ctx, st);
    // ceiling joists (inset clear of corner pilaster capitals)
    g.mat(6, [0.38, 0.28, 0.19], 0, pbrUV(6, 1.55, 1.0));
    for (let i = -1; i <= 1; i++) g.box(-W + 0.16, H - 0.22, i * D * 0.6 - 0.09, W - 0.16, H, i * D * 0.6 + 0.09, 0.012, 8);
    // spiral stair in the back-left corner + ceiling hatch (strictly clear of back window [-0.425, 0.425] & >= 0.70m walkway)
    const R = Math.min(0.72, (Math.min(W, D) - 0.2) * 0.42);
    const sx = -W + R + 0.08, sz = -D + R + 0.08;
    room.add({ x: sx, z: sz, hx: R + 0.04, hz: R + 0.04, yaw: 0 });
    room.solids.push({ x: sx, z: sz, hx: R * 0.8, hz: R * 0.8, yaw: 0, y0: 0, y1: H });
    g.push(); g.tr(sx, 0.02, sz); const nSteps = fSpiralStair(g, rnd, H - 0.02, R, Math.PI * 0.5); g.pop();
    {
      const topA = Math.PI * 0.5 + (nSteps - 0.5) * 28 * DEG;
      const hx = clamp(sx + Math.cos(topA) * R * 0.55, -W + 0.54, W - 0.54);
      const hz = clamp(sz + Math.sin(topA) * R * 0.55, -D + 0.54, D - 0.54);
      g.mat(4, [0.02, 0.02, 0.02], 0); g.quad([hx - 0.45, H - 0.005, hz - 0.45], [hx + 0.45, H - 0.005, hz - 0.45], [hx + 0.45, H - 0.005, hz + 0.45], [hx - 0.45, H - 0.005, hz + 0.45], [0, -1, 0]);
      g.mat(6, [0.3, 0.22, 0.15], 0, 1.3);
      g.box(hx - 0.52, H - 0.06, hz - 0.52, hx + 0.52, H, hz - 0.45, 0.006, 8); g.box(hx - 0.52, H - 0.06, hz + 0.45, hx + 0.52, H, hz + 0.52, 0.006, 8);
      g.box(hx - 0.52, H - 0.06, hz - 0.45, hx - 0.45, H, hz + 0.45, 0.006, 8); g.box(hx + 0.45, H - 0.06, hz - 0.45, hx + 0.52, H, hz + 0.45, 0.006, 8);
    }
    // chart table in back-right corner (clear of back & right windows + >= 1.5m from spiral stair), barrels, ropes, life ring, coat hooks, storm lamp
    put(ctx, 1.52, -1.52, 0, 0.55, 0.38, 1.0, (gg) => {
      const p = fChartTable(gg, rnd);
      addLight(ctx, gg.wpos(p[0], p[1], p[2]), [1.0, 0.62, 0.26], 6.8, 0.98, { flicker: true });
      addPropAnchor(ctx, gg, -0.22, 0.92, 0.12, 'bottle', '船员烈酒瓶');
      addPropAnchor(ctx, gg, 0.22, 0.92, 0.08, 'watch', '航海铜怀表');
      addPropAnchor(ctx, gg, 0.02, 0.870, 0.16, 'medkit', '急救药包');
    });
    for (const [x, z] of [[W - 0.46, D - 0.46], [-W + 0.46, D - 0.46], [-W + 0.46, D - 1.12]]) put(ctx, x, z, 0, 0.3, 0.3, 0.8, (gg) => fBarrel(gg, 0.78, 0.27));
    put(ctx, W - 0.56, -0.15, Math.PI * 0.5, 0.26, 0.44, 0.46, (gg) => fWoodenCrate(gg, 0.76, 0.88, 0.78));
    for (const [x, z] of [[-W + 0.42, 0.45], [-1.12, D - 0.42], [1.12, D - 0.42]]) put(ctx, x, z, 0, 0.28, 0.28, 0.25, (gg) => fRopeCoil(gg, 0.26, 4, 0.022), { solid: false });
    for (const key of ['right', 'left', 'back', 'front']) if (putOnWall(ctx, key, key === 'front' ? (ctx.b.doors[0] ? -ctx.b.doors[0].lx - 1.35 : 1.3) : 1.3, 1.7, 0.72, 0.72, (gg) => fLifeRing(gg))) break;
    for (const key of ['left', 'front', 'right']) if (putOnWall(ctx, key, key === 'front' ? 1.3 : -0.5, 1.65, 0.6, 0.9, (gg) => { gg.mat(6, C.darkOak, 0, 1.4); gg.box(-0.28, 0.25, 0, 0.28, 0.33, 0.03, 0.006); gg.mat(4, C.iron, 0); for (const u of [-0.18, 0.0, 0.18]) gg.tube([[u, 0.29, 0.03], [u, 0.29, 0.12], [u, 0.34, 0.14]], 0.008, 8, {}); gg.mat(7, [0.75, 0.6, 0.12], 0, 2); gg.push(); gg.tr(-0.18, -0.45, 0.155); gg.lathe([[0.13, 0], [0.115, 0.35], [0.09, 0.62], [0.04, 0.72], [0.025, 0.74]], 12, { capB: true }); gg.pop(); })) break;
    g.push(); g.tr(0.15, H, 0.15); g.mat(4, C.iron, 0); g.cyl(0, -0.68, 0, 0.006, 0.68, 6, false); g.push(); g.tr(0, -0.98, 0); fHurricaneLantern(g, true); g.pop(); addLight(ctx, g.wpos(0, -0.8, 0), [1.0, 0.60, 0.25], 7.4, 0.88, { flicker: true }); g.pop();
  }

  function buildGlasshouse(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D;
    const st = {
      floor: [12, [0.84, 0.82, 0.79], pbrUV(12, 2.00, 0.75)], ceil: [4, C.iron, 0.5], noCeiling: true,
      wall: [4, [0.06, 0.06, 0.07], 0.8], skirting: false, cornice: false,
      pilasters: true, pilasterLayer: 4, pilasterCol: [0.07, 0.075, 0.085], pilasterSize: 0.14,
      trimLayer: 4, trim: [0.08, 0.08, 0.09], casingW: 0.07, casingD: 0.05, casingLayer: 4, casingCol: [0.05, 0.05, 0.06], sillLayer: 4, sillCol: [0.06, 0.06, 0.07]
    };
    buildShell(ctx, st);
    // dry conservatory stone mosaic walkway, limestone curbs, fountain apron & planter trims (strictly disjoint, 0.00 m² z-fight, < 0.030m door clearance)
    const fz = -3.0;
    const walkSegs = [[-D + 0.3, fz - 1.84], [fz + 1.84, D - 0.16]];
    for (const [za, zb] of walkSegs) {
      g.mat(1, [0.88, 0.86, 0.82], 0, 0.75);
      g.box(-1.25, 0.02, za, -1.08, 0.027, zb, 0.0025, 4);
      g.box(1.08, 0.02, za, 1.25, 0.027, zb, 0.0025, 4);
      g.mat(5, [0.32, 0.34, 0.36], 0, 0.9);
      g.box(-1.08, 0.02, za, -0.96, 0.0265, zb, 0, 4);
      g.box(0.96, 0.02, za, 1.08, 0.0265, zb, 0, 4);
      g.mat(5, [0.92, 0.90, 0.86], 0, 0.8);
      g.box(-0.96, 0.02, za, 0.96, 0.0265, zb, 0, 4);
    }
    // Central black-marble fountain basin filled with glowing white roses at exact world [-34.0, 0.38, -161.0] (local [0, -3.0])!
    g.mat(1, [0.86, 0.84, 0.80], 0, 0.8);
    g.push(); g.tr(0, 0.02, fz);
    g.lathe([[1.48, 0.0], [1.82, 0.0], [1.82, 0.007], [1.48, 0.007]], 24, { capB: false, capT: true });
    g.pop();
    put(ctx, 0, fz, 0, 1.52, 1.52, 2.4, (gg) => {
      fFountain(gg, rnd);
      addLight(ctx, gg.wpos(0, 1.45, 0), [0.80, 0.88, 0.98], 9.0, 0.84);
    });
    // 4 carved stone rose-mechanism plinths surrounding fountain with >= 1.88m clear walk ring!
    const plinthCoords = [
      [-2.62, fz - 2.62, 0],
      [ 2.62, fz - 2.62, 1],
      [-2.62, fz + 2.62, 2],
      [ 2.62, fz + 2.62, 3]
    ];
    for (const [px, pz, sIdx] of plinthCoords) {
      put(ctx, px, pz, 0, 0.34, 0.34, 1.25, (gg) => fRoseMechanismPlinth(gg, rnd, sIdx));
    }
    // rose beds along both sides with strictly non-overlapping limestone border aprons
    for (const sx of [-1, 1]) {
      for (const zz of [-D * 0.55, 0.0, D * 0.5]) {
        const bx = sx * (W - 1.6);
        if (put(ctx, bx, zz, 0, 1.0, 1.3, 0.9, (gg) => fRoseBed(gg, rnd, 2.0, 2.6))) {
          g.mat(1, [0.82, 0.80, 0.76], 0, 0.75);
          g.box(bx - 1.1, 0.02, zz - 1.4, bx + 1.1, 0.027, zz - 1.302, 0, 4);
          g.box(bx - 1.1, 0.02, zz + 1.302, bx + 1.1, 0.027, zz + 1.4, 0, 4);
          g.box(bx - 1.1, 0.02, zz - 1.302, bx - 1.002, 0.027, zz + 1.302, 0, 4);
          g.box(bx + 1.002, 0.02, zz - 1.302, bx + 1.1, 0.027, zz + 1.302, 0, 4);
        }
      }
    }
    for (const sx of [-1, 1]) put(ctx, sx * 2.2, D * 0.2, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.78, 0.3, 0.95, (gg) => {
      fIronBench(gg, 1.5);
      addSeat(ctx, gg, 'iron_bench', '花房铸铁长椅', 0.44, 1);
      if (sx > 0) addPropAnchor(ctx, gg, 0.3, 0.47, 0.0, 'stamina_vial', '白玫瑰露安神剂');
    });
    for (const [x, z] of [[W - 0.72, D - 0.75], [-W + 0.72, D - 0.75], [W - 0.72, -D + 0.75], [-W + 0.72, -D + 0.75]]) put(ctx, x, z, 0, 0.36, 0.36, 1.2, (gg) => fPottedPlant(gg, rnd, 1.0));
    // Sculpted console tables with oil lamps & marble bust + potting crate near conservatory entrance
    for (const sx of [-1, 1]) {
      put(ctx, sx * 3.45, D - 1.05, Math.PI, 0.56, 0.26, 0.92, (gg) => {
        emitCC0(gg, 'console_table', { layer: 6, color: [0.46, 0.36, 0.28], sx: 0.78, sy: 0.90, sz: 0.78, x: -0.028 });
        gg.push(); gg.tr(-0.26, 0.83, 0.0); fOilLamp(gg, true); gg.pop();
        if (sx > 0) { gg.push(); gg.tr(0.24, 0.83, 0.0); emitCC0(gg, 'marble_bust', { layer: 5, color: [0.88, 0.86, 0.82], s: 0.90 }); gg.pop(); }
        else { addPropAnchor(ctx, gg, 0.18, 0.834, 0.04, 'medkit', '急救药包'); }
      });
    }
    put(ctx, -W + 1.05, -D + 0.82, 0.18, 0.42, 0.24, 0.46, (gg) => fWoodenCrate(gg, 0.76, 0.88, 0.78));
    // lantern posts with candles (clear of fountain walk ring & 4 plinths)
    for (const [x, z] of [[2.0, D * 0.55], [-2.0, D * 0.55], [4.1, fz], [-4.1, fz]]) {
      put(ctx, x, z, 0, 0.14, 0.14, 1.9, (gg) => {
        gg.mat(4, C.iron, 0); gg.lathe([[0.12, 0], [0.12, 0.05], [0.04, 0.1], [0.03, 1.5], [0.05, 1.55]], 12, { capB: true });
        gg.push(); gg.tr(0, 1.55, 0); fHurricaneLantern(gg, true); gg.pop();
        addLight(ctx, gg.wpos(0, 1.75, 0), [1.0, 0.60, 0.25], 8.2, 0.88, { flicker: true });
      });
    }
  }

  function buildAbbeyChapel(ctx, rnd) {
    const { g, room } = ctx;
    const a = room.W, D = room.D, H = room.H;
    const Rv = Math.min(4.6, (H - 0.3) * 0.40), Hs = H - 0.2 - Rv;
    const bayLen = 6.2;
    const nb = Math.max(2, Math.round((2 * D - 1.5) / bayLen));
    const half = nb * bayLen / 2;
    const st = {
      floor: [12, [0.72, 0.72, 0.74], pbrUV(12, 2.00, 1.0)], ceil: [1, [0.26, 0.26, 0.30], 0.24],
      wall: [1, [0.74, 0.72, 0.68], 0.48], wallTop: H,
      skirting: false, dado: 0, cornice: false,
      pilasters: (D - half > 0.95), pilasterLayer: 1, pilasterCol: [0.80, 0.78, 0.74], pilasterSize: 0.22, pilasterTop: Hs,
      trimLayer: 1, trim: [0.78, 0.76, 0.72], casingW: 0.16, casingD: 0.10, casingLayer: 1, casingCol: [0.80, 0.78, 0.74], sillLayer: 1, sillCol: [0.76, 0.74, 0.70]
    };
    buildShell(ctx, st);
    for (const key of ['front', 'back', 'left', 'right']) {
      inWallFrame(ctx, key, (g2, wall) => {
        for (const h of wall.holes) if (!h.door && h.win && h.win.stained) stainedPanel(g2, h, rnd, -0.025, 1.15, 0.44);
      });
    }
    const bays = [];
    if (D - half > 0.3) bays.push([-D, -half, 'barrel']);
    for (let i = 0; i < nb; i++) bays.push([-half + i * bayLen, -half + (i + 1) * bayLen]);
    if (D - half > 0.3) bays.push([half, D, 'barrel']);
    groinVault(ctx, a, bays, Hs, Rv, { webCol: [0.26, 0.28, 0.38], webLayer: 1, stars: 3, ribCol: [0.85, 0.82, 0.76] });
    for (let i = 0; i <= nb; i++) {
      const z = -half + i * bayLen;
      for (const sx of [-1, 1]) {
        clusteredPier(g, sx, a, z, Hs);
        room.add({ x: sx * (a - 0.4), z, hx: 0.42, hz: 0.82, yaw: 0 });
        room.solids.push({ x: sx * (a - 0.4), z, hx: 0.42, hz: 0.82, yaw: 0, y0: 0, y1: Hs });
      }
    }
    const platZ = -D + 2.4;
    put(ctx, 0, platZ, 0, 1.65, 0.65, 1.4, (gg) => {
      fAltar(gg, rnd);
      addLight(ctx, gg.wpos(0, 2.2, 0.35), CANDLE, 11.2, 1.24, { flicker: true });
      addFireEmitter(ctx, gg.wpos(-0.7, 2.0, -0.4), { scale: 0.26, radius: 0.14, height: 0.26, kind: 'candelabra' });
      addFireEmitter(ctx, gg.wpos(0.7, 2.0, -0.4), { scale: 0.26, radius: 0.14, height: 0.26, kind: 'candelabra' });
      addPropAnchor(ctx, gg, 0.0, 1.24, 0.28, 'candle', '修道院祭坛蜡烛');
      addPropAnchor(ctx, gg, -0.65, 1.24, 0.22, 'bell', '古修道院铜铃');
    });
    // Flanking antique brass candelabras & marble bust pedestal in abbey sanctuary
    for (const sx of [-1, 1]) {
      put(ctx, sx * 2.35, platZ + 0.55, 0, 0.34, 0.34, 1.50, (gg) => {
        const cy = fCandleStand(gg, 1.46);
        addLight(ctx, gg.wpos(0, cy + 0.12, 0), CANDLE, 8.2, 0.98, { flicker: true });
      });
    }
    put(ctx, a - 1.35, -D + 4.8, -Math.PI * 0.4, 0.28, 0.28, 1.55, (gg) => fMarbleBustPedestal(gg, rnd));
    for (const key of ['left', 'right']) {
      putOnWall(ctx, key, -D * 0.25, 2.45, 0.42, 0.75, (gg) => fWallLanternSconce(gg, 0), { margin: 0.04 });
    }
    put(ctx, -a + 1.8, -D + 5.2, Math.PI * 0.35, 0.38, 0.34, 1.35, (gg) => {
      const lp = fReadingLectern(gg, rnd, { missal: true, cloth: C.crimson });
      addLight(ctx, gg.wpos(lp[0], lp[1] + 0.08, lp[2]), CANDLE, 7.2, 1.02, { flicker: true });
      addPropAnchor(ctx, gg, 0.18, 1.08, 0.12, 'book', '修道院手抄录');
    });
    const aisle = 1.45, pewL = Math.max(1.8, (a - 1.45) - aisle);
    for (let z = -D + 6.4; z < D - 4.4; z += 1.35) {
      for (const sx of [-1, 1]) {
        const x = sx * (aisle + pewL / 2);
        put(ctx, x, z, Math.PI, pewL / 2 + 0.04, 0.4, 1.1, (gg) => {
          fPew(gg, rnd, pewL);
          addSeat(ctx, gg, 'pew', '修道院祷告长椅', 0.44, 1);
        }, { off: [0, -0.145], ignoreKeep: true });
      }
    }
    for (const sx of [-1, 1]) {
      put(ctx, sx * (a - 1.15), D - 3.6, sx > 0 ? -Math.PI / 2 : Math.PI / 2, 0.72, 0.56, 2.6, (gg) => {
        fConfessional(gg, rnd);
        addHidingSpot(ctx, gg, 'confessional', '修道院忏悔室', 1.05);
      }, { ignoreKeep: true });
    }
    hangCeilingLight(ctx, 0, -2.0, 'chandelier', rnd, { arms: 6, rad: 0.65, drop: 2.2, radius: 13.5, intensity: 0.96, col: [1.0, 0.58, 0.24] });
    hangCeilingLight(ctx, 0, D * 0.45, 'chandelier', rnd, { arms: 6, rad: 0.65, drop: 2.2, radius: 13.5, intensity: 0.92, col: [1.0, 0.58, 0.24] });
  }

  function buildAsylumWing(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [12, [0.74, 0.76, 0.74], pbrUV(12, 2.00, 0.75)], ceil: [15, [0.74, 0.74, 0.70], pbrUV(15, 1.20, 1.0)],
      wall: [9, [0.42, 0.47, 0.43], 0], wallUV: wallTileM, wallUVW: wallTileM, skirting: true, dado: Math.min(1.06, H * 0.28), cornice: false,
      pilasters: true,
      trimLayer: 6, trim: C.darkOak, casingW: 0.12, casingD: 0.045
    };
    buildShell(ctx, st);
    // Clockwork & archive workbenches along back wall
    for (const u of [-W * 0.45, W * 0.45]) {
      if (putWall(ctx, 'back', u, 2.2, 0.68, 1.35, (gg) => {
        fWorkbench(gg, rnd, 2.2);
        addLight(ctx, gg.wpos(0.0, 1.35, 0.15), [1.0, 0.68, 0.34], 7.0, 1.04);
        if (u < 0) addPropAnchor(ctx, gg, 0.25, 0.94, 0.14, 'stamina_vial', '疗养院镇静药剂');
        else {
          addPropAnchor(ctx, gg, -0.25, 0.94, 0.12, 'watch', '发条怀表残件');
          addPropAnchor(ctx, gg, 0.22, 0.942, 0.16, 'medkit', '急救药包');
        }
      })) {
        const p = room.walls.back.toB(u, 0.03 + 0.68 + 0.35);
        put(ctx, p[0], p[1], 0, 0.21, 0.21, 0.8, (gg) => { fStool(gg, { fabric: [0.18, 0.20, 0.22] }); addSeat(ctx, gg, 'stool', '诊疗台圆凳', 0.65, -1); });
      }
    }
    // Display cases + ward benches + carved hiding wardrobes
    for (const [x, z] of [[-W * 0.52, D * 0.25], [W * 0.52, D * 0.25]]) {
      put(ctx, x, z, 0, 0.72, 0.34, 1.2, (gg) => {
        fDisplayCase(gg, rnd, 1.4);
        addPropAnchor(ctx, gg, 0.35, 0.98, 0.0, 'bottle', '药剂玻璃瓶');
        addPropAnchor(ctx, gg, -0.35, 0.98, 0.06, 'medkit', '急救药包');
      });
    }
    for (const [bx, bz, yaw] of [[-2.6, -0.4, 0], [2.6, -0.4, 0]]) {
      put(ctx, bx, bz, yaw, 0.85, 0.30, 0.96, (gg) => {
        fBench(gg, 1.6, { wood: C.darkOak });
        addSeat(ctx, gg, 'bench', '疗养院候诊长椅', 0.45, 1);
      });
    }
    for (const key of ['left', 'right']) {
      putWall(ctx, key, 0.0, 1.35, 0.78, 2.35, (gg) => {
        fWardrobe(gg, rnd);
        addHidingSpot(ctx, gg, 'wardrobe', '疗养院档案衣柜', 0.94);
      });
    }
    // Sculpted Gothic sanatorium ward beds along outer bays (placed clear of side wardrobes & workbenches)
    for (const sx of [-1, 1]) {
      const bx = sx < 0 ? (-W + 1.08) : (W - 1.08);
      const byaw = sx < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      for (const bz of [D * 0.46, -D * 0.46]) {
        if (put(ctx, bx, bz, byaw, 0.98, 0.72, 1.38, (gg) => fGothicBed(gg, rnd))) break;
      }
    }
    put(ctx, 0, -0.2, 0, 0.82, 0.44, 0.78, (gg) => {
      fTable(gg, 1.5, 0.78, 0.76, { wood: C.darkOak });
      gg.push(); gg.tr(-0.42, 0.762, -0.14); fOilLamp(gg, true); gg.pop();
      addPropAnchor(ctx, gg, 0.0, 0.78, 0.05, 'clipping', '疗养院病历剪报');
      addPropAnchor(ctx, gg, 0.42, 0.764, 0.12, 'medkit', '急救药包');
    });
    hangCeilingLight(ctx, -W * 0.35, 0, 'pendant', rnd, { globe: true, radius: 7.8, intensity: 0.68, col: [0.96, 0.64, 0.32] });
    hangCeilingLight(ctx, W * 0.35, 0, 'pendant', rnd, { globe: true, radius: 7.8, intensity: 0.68, col: [0.96, 0.64, 0.32] });
    ceilingBeams(ctx, C.darkOak);
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'back', 'front'], rnd, { sconces: true, maxArt: 4, theme: 'asylum_ward' });
    void g;
  }

  // --------------------------------------------------------------------------
  // 10B. Round 9 Bespoke Venetian Interiors:
  //      guardhouse, mask_shop, apothecary, bacaro
  // --------------------------------------------------------------------------
  function fMokaPot(g) {
    // Classic octagonal Italian stove-top moka espresso pot (h ~ 0.18m)
    g.mat(11, [0.78, 0.80, 0.84], 0.03, 2);
    g.lathe([[0.048, 0], [0.042, 0.068], [0.030, 0.078], [0.044, 0.148], [0.022, 0.165], [0, 0.172]], 8, { capB: true, crease: 35 });
    g.mat(4, C.ebony, 0);
    g.cyl(0, 0.172, 0, 0.010, 0.018, 8, 'top');
    g.tube([[0.042, 0.135, 0], [0.072, 0.128, 0], [0.072, 0.088, 0], [0.038, 0.086, 0]], 0.006, 6, {});
  }

  function fGuardDesk(g, rnd) {
    // Heavy dark-oak night-watch duty desk (1.80 x 0.78 x 0.78m) + open Curfew Pass Ledger + inkwell/quill + oil lamp
    fTable(g, 1.80, 0.78, 0.78, { wood: C.darkOak });
    // Solid front modesty panel & recessed side drawer banks (strictly clear of fTable apron y=0.68..0.74, z=0.30 -> 0 z-fight!)
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-0.74, 0.18, 0.21, 0.74, 0.66, 0.26, 0.006, 4);
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-0.74, 0.48, -0.28, -0.34, 0.66, 0.20, 0, 4);
    g.box(0.34, 0.48, -0.28, 0.74, 0.66, 0.20, 0, 4);
    // Open Curfew Pass Ledger (aged oxblood leather cover 0.78..0.794 + fanned ivory pages 0.794..0.812 -> 14-18mm steps!)
    g.mat(10, [0.26, 0.10, 0.09], 0, 2);
    g.box(-0.29, 0.780, -0.17, 0.29, 0.794, 0.17, 0.003, 4);
    g.mat(15, C.paper, 0.08, 3);
    g.push(); g.tr(-0.135, 0.795, 0); g.rz(0.05); g.box(-0.13, 0, -0.15, 0.13, 0.015, 0.15, 0.002, 4); g.pop();
    g.push(); g.tr(0.135, 0.795, 0); g.rz(-0.05); g.box(-0.13, 0, -0.15, 0.13, 0.015, 0.15, 0.002, 4); g.pop();
    g.mat(10, C.crimson, 0.04); g.cyl(0.14, 0.812, 0.06, 0.020, 0.012, 8, 'top');
    // Brass inkwell & angled white feather quill
    g.mat(11, C.brass, 0.04); g.cyl(0.42, 0.780, 0.08, 0.028, 0.042, 10, 'top');
    g.mat(15, C.linen, 0.04);
    g.push(); g.tr(0.42, 0.822, 0.08); g.rz(-0.32); g.rx(0.18);
    g.tube([[0, 0, 0], [0, 0.11, 0], [0.025, 0.22, -0.01]], [0.004, 0.007, 0.002], 6, {});
    g.pop();
    // Rolled curfew pass scrolls tied with crimson cord
    g.mat(15, C.paper, 0.05, 3);
    for (const [sx, sz, syaw] of [[-0.56, 0.12, 0.22], [-0.48, 0.19, -0.18]]) {
      g.push(); g.tr(sx, 0.802, sz); g.ry(syaw); g.rz(Math.PI * 0.5); g.tr(0, -0.14, 0);
      g.lathe([[0.020, 0], [0.020, 0.28]], 10, { capB: true, capT: true });
      g.pop();
    }
    // Glowing brass oil desk-lamp + vintage wine/spirit bottle
    g.push(); g.tr(-0.54, 0.780, -0.16);
    fBankerLamp(g, 0, 0, 0, 0.35);
    g.pop();
    g.push(); g.tr(0.62, 0.782, -0.16);
    fOilLamp(g, true);
    g.pop();
    void rnd;
  }

  function fVeniceWallMap(g) {
    // Framed relief wall map of Venice Lagoon & Grand Canal (wall z=0, +z into room; >=12mm separations)
    const w = 1.56, h = 1.02, fw = 0.065;
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-w / 2 - fw, -h / 2 - fw, 0.004, -w / 2, h / 2 + fw, 0.054, 0.006, 16);
    g.box(w / 2, -h / 2 - fw, 0.004, w / 2 + fw, h / 2 + fw, 0.054, 0.006, 16);
    g.box(-w / 2, h / 2, 0.004, w / 2, h / 2 + fw, 0.054, 0.006, 1 | 2 | 16);
    g.box(-w / 2, -h / 2 - fw, 0.004, w / 2, -h / 2, 0.054, 0.006, 1 | 2 | 16);
    // Aged parchment backing at z = 0.026
    g.mat(15, [0.84, 0.76, 0.60], 0.04, 2);
    g.box(-w / 2, -h / 2, 0.006, w / 2, h / 2, 0.026, 0, 16);
    // Raised lagoon & Grand Canal blue-slate S-curve relief strips at z = 0.026..0.039 (13mm proud -> 0 z-fight!)
    g.mat(9, [0.16, 0.24, 0.36], 0.02, 2);
    g.tube([[-0.55, 0.22, 0.036], [-0.18, 0.14, 0.036], [0.12, -0.06, 0.036], [0.45, -0.22, 0.036]], 0.024, 6, {});
    g.tube([[-0.18, 0.14, 0.036], [-0.04, 0.36, 0.036]], 0.014, 6, {});
    g.tube([[0.12, -0.06, 0.036], [0.22, 0.26, 0.036]], 0.012, 6, {});
    // Crimson curfew-checkpoint pins & brass compass medallion (proud at z = 0.040..0.052)
    g.mat(10, C.crimson, 0.05);
    for (const [px, py] of [[0.0, 0.34], [-0.26, 0.10], [0.18, -0.10], [0.42, 0.16], [-0.42, -0.18]]) {
      g.push(); g.tr(px, py, 0.042); g.rx(Math.PI * 0.5); g.cyl(0, 0, 0, 0.020, 0.014, 8, 'top'); g.pop();
    }
    g.mat(11, C.brass, 0.06);
    g.push(); g.tr(0.54, 0.30, 0.038); g.rx(Math.PI * 0.5); g.lathe([[0.085, 0], [0.090, 0.014], [0, 0.016]], 12, { capB: false }); g.pop();
  }

  function fHalberdRack(g) {
    // Oak & iron wall rack holding 4 sculpted Venetian halberds + hanging wet rain-cloaks (w=1.40, dp=0.36)
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-0.68, 0, -0.16, 0.68, 0.10, 0.16, 0.01, 4);
    for (const sx of [-0.62, 0.62]) g.box(sx - 0.04, 0.10, -0.14, sx + 0.04, 1.62, -0.04, 0.006, 4);
    g.box(-0.62, 1.48, -0.12, 0.62, 1.58, 0.08, 0.006, 1 | 2);
    g.mat(4, C.iron, 0, 2);
    g.box(-0.60, 0.82, -0.10, 0.60, 0.88, 0.06, 0, 1 | 2);
    // 4 upright Venetian halberds with ash shafts, brass ferrules, crescent axe blades & spear spikes
    for (let i = 0; i < 4; i++) {
      const hx = -0.42 + i * 0.28;
      g.mat(6, C.oak, 0, 2);
      g.cyl(hx, 0.10, 0.02, 0.016, 1.88, 8, false);
      g.mat(11, C.brass, 0.03);
      g.cyl(hx, 1.84, 0.02, 0.020, 0.06, 8, true);
      g.mat(4, [0.24, 0.25, 0.28], 0, 2);
      // Top spear point
      g.push(); g.tr(hx, 1.98, 0.02); g.lathe([[0.016, 0], [0.020, 0.06], [0.001, 0.26]], 6, {}); g.pop();
      // Crescent axe blade (+x) & rear beak hook (-x)
      g.box(hx + 0.015, 1.88, 0.012, hx + 0.125, 2.04, 0.028, 0.004);
      g.box(hx - 0.085, 1.93, 0.014, hx - 0.015, 1.99, 0.026, 0.003);
    }
    // Draped dark oilskin watch cloak on end peg
    g.mat(10, [0.10, 0.12, 0.15], 0, 2);
    g.push(); g.tr(0.62, 1.38, 0.04);
    g.lathe([[0.095, -0.78], [0.082, -0.35], [0.055, 0.0], [0.022, 0.12], [0, 0.14]], 8, { capB: true });
    g.pop();
  }

  function fHoldingCellAlcove(g, h) {
    // Wrought-iron barred holding-cell corner partition + oak detainee bench (w=1.46, dp=0.52)
    h = h || 2.38;
    g.mat(4, C.iron, 0, 1.6);
    // Top & bottom iron transoms + vertical bars along front edge (z = +0.22)
    g.box(-0.72, 0, 0.19, 0.72, 0.06, 0.25, 0, 4);
    g.box(-0.72, h - 0.07, 0.19, 0.72, h, 0.25, 0);
    g.box(-0.72, h * 0.52, 0.20, 0.72, h * 0.52 + 0.04, 0.24, 0);
    for (let i = 0; i < 8; i++) {
      const bx = -0.66 + i * (1.32 / 7);
      g.cyl(bx, 0.06, 0.22, 0.013, h - 0.13, 8, false);
    }
    // Side iron end-posts connecting back toward wall
    for (const sx of [-0.70, 0.70]) {
      g.box(sx - 0.025, 0, -0.24, sx + 0.025, h, -0.18, 0, 4);
      g.box(sx - 0.02, h - 0.07, -0.18, sx + 0.02, h, 0.19, 0);
    }
    // Heavy antique brass lockplate & padlock
    g.mat(11, C.brass, 0.04);
    g.box(-0.07, 1.04, 0.255, 0.07, 1.20, 0.285, 0.006, 16);
    // Wooden bench seated cleanly inside/in front of alcove
    g.push(); g.tr(0, 0, -0.02); fBench(g, 1.18, { wood: C.darkOak }); g.pop();
  }

  function buildGuardhouse(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [12, [0.68, 0.68, 0.71], pbrUV(12, 2.00, 0.75)], ceil: [15, [0.74, 0.72, 0.67], pbrUV(15, 1.20, 1.0)],
      wall: [9, [0.44, 0.43, 0.40], 0], wallUV: wallTileM, wallUVW: wallTileM, skirting: true, dado: Math.min(1.06, H * 0.28), cornice: false,
      pilasters: true,
      trimLayer: 6, trim: C.darkOak, casingW: 0.13, casingD: 0.048
    };
    buildShell(ctx, st);
    hangCurtains(ctx, rnd, C.slate);
    buildShopfrontWindowDisplays(ctx, rnd);

    // 1. Hero Heavy Oak Night-Watch Duty Desk with Open Curfew Pass Ledger + Oil Lamp + Guard Chairs
    const deskZ = Math.max(-D + 1.48, Math.min(-0.85, -D * 0.44));
    if (put(ctx, 0, deskZ, 0, 0.94, 0.42, 0.82, (gg) => {
      fGuardDesk(gg, rnd);
      addLight(ctx, gg.wpos(-0.54, 1.16, -0.10), [1.0, 0.64, 0.28], 7.4, 1.16, { flicker: true });
      addPropAnchor(ctx, gg, -0.52, 0.84, 0.14, 'clipping', '北境城门宵禁查岗登记册');
      addPropAnchor(ctx, gg, 0.56, 0.82, 0.16, 'candle', '城门哨卡牛油蜡烛');
      addPropAnchor(ctx, gg, -0.34, 0.784, 0.22, 'medkit', '急救药包');
    })) {
      put(ctx, 0, deskZ - 0.68, 0, 0.24, 0.24, 0.96, (gg) => {
        fChair(gg, { wood: C.darkOak, cushion: [0.18, 0.22, 0.30] });
        addSeat(ctx, gg, 'guard_chair', '卫队长值班木椅', 0.46, 1);
      });
      put(ctx, -Math.min(1.38, W * 0.36), deskZ + 0.74, Math.PI - 0.42, 0.24, 0.24, 0.96, (gg) => {
        fChair(gg, { wood: C.oak, cushion: C.leather });
        addSeat(ctx, gg, 'guard_chair', '雨夜查岗问询椅', 0.46, 1);
      });
    }

    // 2. Wall Map of Venice mounted cleanly on back wall behind duty desk + iron wall lanterns
    putOnWall(ctx, 'back', 0, Math.min(2.08, H * 0.54), 1.72, 1.18, (gg) => fVeniceWallMap(gg), { margin: 0.04 });
    for (const sx of [-1, 1]) {
      putOnWall(ctx, 'back', sx * 1.15, 2.05, 0.36, 0.70, (gg) => fWallLanternSconce(gg, 0), { margin: 0.04 });
    }

    // 3. Iron Rack of Venetian Halberds & Rain-Cloaks along left wall
    for (const u of [-D * 0.26, 0.0, D * 0.26]) {
      if (putWall(ctx, 'left', u, 1.44, 0.40, 2.30, (gg) => fHalberdRack(gg))) break;
    }

    // 4. Cast-Iron Stove + Steaming Moka Espresso Pot along right wall
    for (const u of [-D * 0.34, -D * 0.10, D * 0.22]) {
      if (putWall(ctx, 'right', u, 0.80, 0.80, H - 0.05, (gg) => {
        const sp = fStove(gg, H);
        // Front iron warming bracket + aluminum/brass Moka Espresso Pot
        gg.mat(4, C.iron, 0); gg.box(-0.11, 0.915, 0.11, 0.11, 0.935, 0.26, 0.003);
        gg.push(); gg.tr(0, 0.936, 0.185); fMokaPot(gg); gg.pop();
        addLight(ctx, gg.wpos(sp[0], sp[1] + 0.12, sp[2] + 0.10), FIRE, 7.2, 1.12, { flicker: true });
        addFireEmitter(ctx, gg.wpos(0, 0.50, 0.24), { scale: 0.32, radius: 0.12, height: 0.26, kind: 'hearth' });
        addPropAnchor(ctx, gg, 0.0, 1.02, 0.20, 'espresso', '值班室热摩卡浓缩咖啡');
      }, { gap: 0.06 })) break;
    }

    // 5. Hiding Guard Wardrobe + Barred Holding-Cell Corner Bench
    for (const [key, u] of [['right', D * 0.32], ['back', W * 0.52], ['left', D * 0.34]]) {
      if (putWall(ctx, key, u, 1.35, 0.78, 2.35, (gg) => {
        fWardrobe(gg, rnd);
        addHidingSpot(ctx, gg, 'wardrobe', '守夜值班铁木衣柜', 0.92);
      })) break;
    }
    for (const [key, u] of [['left', D * 0.36], ['back', -W * 0.52]]) {
      if (putWall(ctx, key, u, 1.48, 0.54, Math.min(2.42, H - 0.42), (gg) => {
        fHoldingCellAlcove(gg, Math.min(2.40, H - 0.44));
        addSeat(ctx, gg, 'bench', '哨卡留置木长椅', 0.45, 1);
        addPropAnchor(ctx, gg, 0.36, 0.48, 0.0, 'stamina_vial', '守夜安神提神合剂');
      })) break;
    }

    put(ctx, W - 0.52, D - 0.62, 0, 0.30, 0.30, 1.9, (gg) => fCoatRack(gg, rnd));
    put(ctx, -W + 0.46, D - 0.62, 0, 0.16, 0.16, 0.95, (gg) => { fUmbrellaStand(gg, rnd); addPropAnchor(ctx, gg, 0, 0.42, 0.08, 'umbrella', '黑色长柄雨伞'); });
    put(ctx, W - 0.62, -D + 0.65, 0, 0.42, 0.24, 0.46, (gg) => fWoodenCrate(gg, 0.76, 0.88, 0.78));
    put(ctx, -W + 0.62, -D + 0.65, 0, 0.30, 0.30, 0.82, (gg) => fBarrel(gg, 0.76, 0.27));
    hangCeilingLight(ctx, 0, 0.35, 'pendant', rnd, { radius: 8.0, intensity: 0.68, col: [1.0, 0.63, 0.28], glass: [0.95, 0.72, 0.40] });
    ceilingBeams(ctx, C.darkOak);
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'front', 'back'], rnd, { sconces: true, maxArt: 4, theme: 'guardhouse' });
    void g;
  }

  // ---- Mask Shop (威尼斯假面雕刻工坊) ----
  // Sculpted contoured 3D Venetian mask faceplate helper (shallow anatomical half-shell facing +z, smooth quadS normals)
  function fMaskShell(g, nu, nv, evalPt) {
    const P = new Array(nu + 1), N = new Array(nu + 1);
    for (let i = 0; i <= nu; i++) {
      P[i] = new Array(nv + 1); N[i] = new Array(nv + 1);
      const u = -1 + 2 * i / nu;
      for (let j = 0; j <= nv; j++) P[i][j] = evalPt(u, -1 + 2 * j / nv);
    }
    for (let i = 0; i <= nu; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(nu, i + 1);
      for (let j = 0; j <= nv; j++) {
        const j0 = Math.max(0, j - 1), j1 = Math.min(nv, j + 1);
        const a = P[i0][j], b = P[i1][j], d = P[i][j0], e = P[i][j1];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = e[0] - d[0], vy = e[1] - d[1], vz = e[2] - d[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        N[i][j] = [nx, ny, nz];
      }
    }
    g.uvFn = (p) => [p[0] * 4.0 + 0.5, p[1] * 4.0 + 0.5];
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
      g.quadS(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1], N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1], [0, 0, 1]);
    }
    g.uvFn = null;
  }

  function fMaskAlmondEye(g, cx, cy, cz, rx, ry, tilt, goldRim) {
    // Deep recessed dark hollow eye cavity + optional proud gilded Venetian filigree rim
    const segs = 10, ca = Math.cos(tilt), sa = Math.sin(tilt);
    const pt = (k, sx, sy, dz) => {
      const a = TAU * k / segs;
      const ex = Math.cos(a) * sx, ey = Math.sin(a) * sy * (1.0 - 0.18 * Math.abs(Math.cos(a)));
      return [cx + ex * ca - ey * sa, cy + ex * sa + ey * ca, cz + dz - (ex * ex) * 1.4];
    };
    g.mat(4, [0.015, 0.014, 0.018], 0);
    const cPt = [cx, cy, cz + 0.002];
    for (let k = 0; k < segs; k++) g.tri(cPt, pt(k, rx, ry, 0.001), pt(k + 1, rx, ry, 0.001), [0, 0, 1]);
    if (goldRim) {
      g.mat(11, C.gold, 0.08);
      const ring = [];
      for (let k = 0; k < segs; k++) ring.push(pt(k, rx + 0.003, ry + 0.003, 0.004));
      g.tube(ring, 0.0042, 5, { loop: true });
    }
  }

  function fSculptedMask(g, kind) {
    // Museum-grade sculpted 3D Venetian carnival masks centered at origin, facing +z (zero z-fight!)
    if (kind === 'bauta') {
      // Iconic Venetian Bauta: contoured white-gesso faceplate, prominent aquiline nose, dramatic jutting angular triangular jaw, hollow gilt-rimmed almond eyes & baroque forehead diadem
      g.mat(15, [0.89, 0.85, 0.77], 0.03, 2);
      fMaskShell(g, 10, 8, (u, v) => {
        const au = Math.abs(u);
        // Taper gracefully at forehead crown & narrow dramatically into iconic angular Bauta chin
        const wScale = v > 0 ? Math.sqrt(Math.max(0.06, 1.0 - 0.82 * v * v)) : (1.0 - 0.42 * (-v) - 0.20 * v * v);
        const x = u * 0.098 * wScale;
        const y = v * 0.128;
        let z = Math.sqrt(Math.max(0.0, 1.0 - au * au * 0.88 - v * v * 0.58)) * 0.052;
        // High sculpted Venetian brow & cheekbone contours
        const brow = Math.exp(-Math.pow((v - 0.48) / 0.24, 2)) * (1.0 - au * 0.65) * 0.012;
        const cheek = Math.exp(-Math.pow((au - 0.48) / 0.28, 2) - Math.pow((v - 0.02) / 0.26, 2)) * 0.014;
        // Sharp prominent aquiline nose bridge
        const nose = Math.exp(-Math.pow(au / 0.19, 2)) * smooth(-0.22, 0.06, v) * (1.0 - smooth(0.28, 0.54, v)) * 0.034;
        // Signature Bauta jutting angular beak-like lower jaw/upper-lip wedge (projects forward & downward!)
        const jaw = smooth(0.0, -0.82, v) * (1.0 - au * 0.75) * 0.044;
        // Recessed eye socket hollows
        const eyeH = Math.exp(-Math.pow((au - 0.38) / 0.22, 2) - Math.pow((v - 0.28) / 0.16, 2)) * 0.011;
        z = Math.max(0.002, z + brow + cheek + nose + jaw - eyeH);
        return [x, y, z];
      });
      // Dark concave underside shadow under jutting Bauta chin
      g.mat(4, [0.025, 0.022, 0.026], 0);
      g.tri([-0.042, -0.125, 0.008], [0.042, -0.125, 0.008], [0, -0.128, 0.072], [0, -1, 0]);
      // Deep dark hollow almond eye cutouts framed in antique gold filigree (proud & unmistakable!)
      fMaskAlmondEye(g, -0.036, 0.036, 0.050, 0.023, 0.0125, 0.16, true);
      fMaskAlmondEye(g,  0.036, 0.036, 0.050, 0.023, 0.0125, -0.16, true);
      // Ornate gilded Venetian baroque forehead diadem, central crest & cheekbone scrolls
      g.mat(11, C.gold, 0.08);
      g.tube([[-0.078, 0.066, 0.042], [-0.036, 0.092, 0.058], [0, 0.104, 0.063], [0.036, 0.092, 0.058], [0.078, 0.066, 0.042]], 0.0055, 6, {});
      g.tube([[-0.062, 0.096, 0.042], [0, 0.124, 0.048], [0.062, 0.096, 0.042]], 0.0048, 5, {});
      g.push(); g.tr(0, 0.100, 0.064); g.rx(Math.PI * 0.5); g.lathe([[0.014, 0], [0.011, 0.008], [0, 0.011]], 6, { capB: false }); g.pop();
      for (const sx of [-1, 1]) {
        g.tube([[sx * 0.072, 0.010, 0.044], [sx * 0.056, -0.024, 0.058], [sx * 0.030, -0.042, 0.066]], 0.0040, 5, {});
      }
    } else if (kind === 'moretta') {
      // Iconic Venetian Colombina/Moretta: midnight-black velvet winged cat-eye half-mask with gilt lace border, dramatic gold-rimmed almond eyes & asymmetric 3-feather carnival plume
      g.mat(10, [0.048, 0.044, 0.058], 0, 2);
      fMaskShell(g, 10, 6, (u, v) => {
        const au = Math.abs(u);
        // Winged butterfly cat-eye silhouette sweeping up & out at temples
        const wingLift = Math.pow(au, 1.8) * 0.038 * smooth(-0.3, 0.8, v);
        const wSpan = 0.106 + 0.020 * smooth(-0.2, 0.9, v);
        const hSpan = 0.074 * (1.0 - 0.25 * au * au) + (v < 0 ? 0.016 * (1.0 - au) : 0);
        const x = u * wSpan;
        const y = v * hSpan + wingLift + 0.012;
        let z = Math.sqrt(Math.max(0.0, 1.0 - au * au * 0.85 - v * v * 0.72)) * 0.044;
        const nose = Math.exp(-Math.pow(au / 0.20, 2)) * smooth(-0.85, -0.1, v) * (1.0 - smooth(0.35, 0.85, v)) * 0.028;
        z = Math.max(0.002, z + nose);
        return [x, y, z];
      });
      // Dramatic gilt-outlined almond eye holes (bright antique gold frames so eyes pop crisply on dark velvet!)
      fMaskAlmondEye(g, -0.042, 0.026, 0.044, 0.025, 0.014, 0.22, true);
      fMaskAlmondEye(g,  0.042, 0.026, 0.044, 0.025, 0.014, -0.22, true);
      // Full gilded baroque perimeter lace trim following the winged cat-eye silhouette
      g.mat(11, C.gold, 0.09);
      const rim = [
        [0, 0.086, 0.044], [0.056, 0.082, 0.038], [0.118, 0.094, 0.024], [0.122, 0.042, 0.018],
        [0.088, -0.026, 0.032], [0.042, -0.048, 0.046], [0, -0.068, 0.056],
        [-0.042, -0.048, 0.046], [-0.088, -0.026, 0.032], [-0.122, 0.042, 0.018], [-0.118, 0.094, 0.024], [-0.056, 0.082, 0.038]
      ];
      g.tube(rim, 0.0055, 6, { loop: true });
      // Forehead antique-oxblood & gilt cabochon rosette
      g.mat(10, C.crimson, 0.06);
      g.push(); g.tr(0, 0.068, 0.050); g.rx(Math.PI * 0.5); g.cyl(0, 0, 0, 0.014, 0.010, 8, 'top'); g.pop();
      // Swept asymmetric 3-feather Venetian masquerade plume rising from right temple
      const plumes = [
        [[0.096, 0.072, 0.026], [0.132, 0.122, 0.034], [0.156, 0.172, 0.042], [0.88, 0.84, 0.74]],
        [[0.092, 0.070, 0.028], [0.116, 0.126, 0.038], [0.128, 0.184, 0.046], C.crimson],
        [[0.098, 0.066, 0.024], [0.144, 0.104, 0.030], [0.174, 0.142, 0.036], [0.14, 0.16, 0.24]]
      ];
      for (const [p0, p1, p2, fCol] of plumes) {
        g.mat(11, C.gold, 0.06);
        g.tube([p0, p1, p2], 0.0032, 4, {});
        g.mat(15, fCol, 0.04, 2);
        const dx = p2[0] - p0[0], dy = p2[1] - p0[1], l = Math.hypot(dx, dy) || 1;
        const px = -dy / l * 0.016, py = dx / l * 0.016;
        g.sheet(p0, [p1[0] + px, p1[1] + py, p1[2] + 0.004], p2, [p1[0] - px, p1[1] - py, p1[2] + 0.004]);
      }
    } else {
      // Iconic Medico della Peste (Venetian Plague-Doctor Raven Mask): antique cracked-ivory shell, dramatic 21cm curved hooked beak, gilt spine/collars & protruding stepped brass goggles
      g.mat(15, [0.86, 0.80, 0.68], 0.03, 2);
      fMaskShell(g, 10, 6, (u, v) => {
        const au = Math.abs(u);
        const wScale = Math.sqrt(Math.max(0.08, 1.0 - 0.78 * v * v));
        const x = u * 0.096 * wScale;
        const y = v * 0.116 + 0.012;
        let z = Math.sqrt(Math.max(0.0, 1.0 - au * au * 0.86 - v * v * 0.65)) * 0.050;
        const brow = Math.exp(-Math.pow((v - 0.50) / 0.22, 2)) * (1.0 - au * 0.6) * 0.014;
        return [x, y, Math.max(0.002, z + brow)];
      });
      // Dramatic long curved hooked raven beak (projects ~22cm forward & curves gracefully down!)
      const beakPts = [
        [0,  0.022, 0.044],
        [0,  0.018, 0.088],
        [0,  0.004, 0.136],
        [0, -0.020, 0.178],
        [0, -0.052, 0.212],
        [0, -0.078, 0.228]
      ];
      g.mat(15, [0.84, 0.78, 0.65], 0.03, 2);
      g.tube(beakPts, [0.038, 0.032, 0.025, 0.017, 0.010, 0.0025], 8, { capS: false, capE: true });
      // Gilded dorsal beak crest seam, ornate brow arch & twin decorative brass beak collars
      g.mat(11, C.gold, 0.08);
      g.tube(beakPts.map((q, idx) => [q[0], q[1] + [0.036, 0.030, 0.023, 0.016, 0.009, 0.002][idx], q[2] + 0.003]), 0.0042, 5, {});
      g.tube([[-0.078, 0.068, 0.040], [0, 0.104, 0.058], [0.078, 0.068, 0.040]], 0.0055, 6, {});
      // Twin brass collar rings around beak + nose bridge bar
      for (const [cy, cz, cr] of [[0.014, 0.102, 0.031], [-0.006, 0.152, 0.022]]) {
        g.push(); g.tr(0, cy, cz); g.rx(Math.PI * 0.5 + 0.30);
        g.lathe([[cr, -0.005], [cr + 0.004, 0], [cr, 0.005]], 10, { capB: false, capT: false });
        g.pop();
      }
      g.tube([[-0.024, 0.048, 0.068], [0, 0.054, 0.074], [0.024, 0.048, 0.068]], 0.0045, 5, {});
      // Prominent protruding stepped antique-brass goggle barrels + deep obsidian glass lenses
      for (const sx of [-0.039, 0.039]) {
        g.mat(11, C.brass, 0.07);
        g.push(); g.tr(sx, 0.048, 0.046); g.rx(Math.PI * 0.5);
        g.lathe([[0.029, 0], [0.029, 0.026], [0.034, 0.030], [0.034, 0.037], [0.024, 0.037], [0.024, 0.028]], 12, { capB: false, capT: false });
        g.pop();
        g.mat(4, [0.02, 0.026, 0.038], 0);
        g.push(); g.tr(sx, 0.048, 0.075); g.rx(Math.PI * 0.5); g.cyl(0, 0, 0, 0.023, 0.005, 12, 'top'); g.pop();
      }
    }
  }

  function fVenetianMaskStand(g, kind, yaw) {
    g.push(); if (yaw) g.ry(yaw);
    g.mat(6, C.ebony, 0, 2);
    g.lathe([[0.058, 0], [0.054, 0.018], [0.014, 0.042], [0.011, 0.145], [0.022, 0.162]], 10, { capB: true });
    g.push(); g.tr(0, 0.215, 0.01); fSculptedMask(g, kind); g.pop();
    g.pop();
  }

  function fMaskDisplayBoard(g, rnd) {
    // Wall velvet board in gilt frame displaying 3 museum-angled sculpted Venetian masks (wall z=0, +z into room)
    const w = 1.38, h = 0.76, fw = 0.055;
    g.mat(11, C.gold, 0.05, 2);
    g.box(-w / 2 - fw, -h / 2 - fw, 0.004, -w / 2, h / 2 + fw, 0.044, 0.006, 16);
    g.box(w / 2, -h / 2 - fw, 0.004, w / 2 + fw, h / 2 + fw, 0.044, 0.006, 16);
    g.box(-w / 2, h / 2, 0.004, w / 2, h / 2 + fw, 0.044, 0.006, 1 | 2 | 16);
    g.box(-w / 2, -h / 2 - fw, 0.004, w / 2, -h / 2, 0.044, 0.006, 1 | 2 | 16);
    g.mat(10, rnd() < 0.5 ? [0.22, 0.06, 0.068] : [0.06, 0.075, 0.12], 0, 2);
    g.box(-w / 2, -h / 2, 0.006, w / 2, h / 2, 0.024, 0, 16);
    // Display all 3 iconic Venetian mask forms at sculpted 3/4 gallery angles so beak, Bauta jaw & feathered cat-eye silhouette pop!
    const slots = rnd() < 0.5
      ? [['bauta', 0.28], ['plague', -0.46], ['moretta', -0.24]]
      : [['moretta', 0.24], ['bauta', 0.22], ['plague', -0.48]];
    for (let i = 0; i < 3; i++) {
      const mx = (i - 1) * 0.43;
      g.mat(11, C.brass, 0.04);
      g.push(); g.tr(mx, -0.02, 0.024); g.rx(Math.PI * 0.5); g.cyl(0, 0, 0, 0.010, 0.046, 6, false); g.pop();
      g.push(); g.tr(mx, -0.02, 0.070); g.ry(slots[i][1]);
      fSculptedMask(g, slots[i][0]);
      g.pop();
    }
  }

  function fMaskSculptBench(g, rnd, w) {
    // Artisan sculptor's workbench with plaster Plague-Raven mask mold, mallets, chisels & pigment jars
    w = w || 2.2;
    fTable(g, w, 0.70, 0.90, { wood: C.walnut });
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-w / 2 + 0.08, 0.16, -0.26, w / 2 - 0.08, 0.21, 0.26, 0);
    // Wooden head-form & unfinished cracked plaster Plague-Raven mask mold center
    g.push(); g.tr(0.0, 0.90, 0.0); g.ry(0.18);
    g.mat(6, C.oak, 0, 1.8);
    g.lathe([[0.095, 0], [0.092, 0.025], [0.042, 0.06], [0.036, 0.14], [0.065, 0.18]], 12, { capB: true });
    g.push(); g.tr(0, 0.25, 0.02); g.rx(-0.22); fSculptedMask(g, 'plague'); g.pop();
    g.pop();
    // Second finished gilded Bauta mask resting beside it
    g.push(); g.tr(-0.56, 0.90, -0.06); fVenetianMaskStand(g, 'bauta', 0.35); g.pop();
    // Sculptor's wooden mallet & 3 steel gouge chisels
    g.mat(6, C.oak, 0, 2);
    g.push(); g.tr(0.32, 0.922, 0.12); g.ry(0.55); g.rz(Math.PI * 0.5); g.cyl(0, -0.10, 0, 0.011, 0.22, 8, true); g.cyl(0, 0.10, 0, 0.032, 0.08, 10, true); g.pop();
    for (let i = 0; i < 3; i++) {
      g.mat(6, C.mahogany, 0); g.box(0.46 + i * 0.045, 0.902, 0.02, 0.482 + i * 0.045, 0.920, 0.14, 0, 4);
      g.mat(4, [0.55, 0.58, 0.62], 0); g.box(0.465 + i * 0.045, 0.905, 0.14, 0.478 + i * 0.045, 0.916, 0.24, 0, 4);
    }
    // 5 colorful Venetian pigment jars along rear edge
    const pigCols = [C.gold, [0.76, 0.12, 0.10], [0.12, 0.24, 0.64], [0.94, 0.92, 0.85], [0.12, 0.36, 0.24]];
    for (let i = 0; i < 5; i++) {
      const px = 0.22 + i * 0.145;
      if (px > w / 2 - 0.14) break;
      g.mat(15, pigCols[i], 0.04, 2);
      g.cyl(px, 0.902, -0.20, 0.034, 0.088, 10, 'top');
      g.mat(6, C.darkOak, 0); g.cyl(px, 0.990, -0.20, 0.026, 0.018, 10, 'top');
    }
    // Warm brass task lamp on left end & oil lamp on right end
    fBankerLamp(g, -w / 2 + 0.26, 0.902, -0.16, 0.45);
    g.push(); g.tr(w / 2 - 0.18, 0.902, 0.14); fOilLamp(g, true); g.pop();
    void rnd;
  }

  function fMaskVitrine(g, rnd, w) {
    // Low walnut & velvet mask showcase vitrine (w=1.35, dp=0.46)
    w = w || 1.35;
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-w / 2, 0, -0.22, w / 2, 0.78, 0.22, 0.012, 4);
    g.mat(10, C.crimson, 0, 2);
    g.box(-w / 2 + 0.05, 0.78, -0.18, w / 2 - 0.05, 0.82, 0.18, 0.005, 4);
    g.mat(11, C.brass, 0.04);
    for (const sx of [-w / 2 + 0.04, w / 2 - 0.04]) for (const sz of [-0.18, 0.18]) g.cyl(sx, 0.82, sz, 0.010, 0.44, 6, false);
    g.box(-w / 2 + 0.03, 1.24, -0.19, w / 2 - 0.03, 1.27, 0.19, 0.004);
    g.push(); g.tr(-w * 0.27, 0.82, -0.02); fVenetianMaskStand(g, 'plague', 0.48); g.pop();
    g.push(); g.tr(w * 0.27, 0.82, 0.0); fVenetianMaskStand(g, rnd() < 0.5 ? 'bauta' : 'moretta', -0.28); g.pop();
  }

  function buildMaskShop(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    // Reserve generous central salon clearance so mask_artisan NPC (r=0.46m) + player (r=0.32m) have >=1.0m walkable space!
    room.keep.push({ x: 0, z: 0.20, hx: Math.min(1.90, W * 0.44), hz: Math.min(1.95, D * 0.46), yaw: 0 });
    const paper = jit(rnd, pick(rnd, WALLPAPERS.mask_shop), 0.06);
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [8, jit(rnd, [0.84, 0.75, 0.66], 0.08), pbrUV(8, 1.75, 1.0)],
      ceil: [15, [0.78, 0.74, 0.67], pbrUV(15, 1.20, 1.0)],
      wall: [9, paper, 0], wallUV: wallTileM, wallUVW: wallTileM,
      skirting: true, dado: Math.min(1.06, H * 0.28), cornice: true,
      pilasters: true,
      trimLayer: 6, trim: C.walnut, casingW: 0.13, casingD: 0.045
    };
    buildShell(ctx, st);
    ceilingCoffers(ctx, [0.81, 0.77, 0.69], false);
    hangCurtains(ctx, rnd, [0.24, 0.11, 0.11]);
    buildShopfrontWindowDisplays(ctx, rnd);

    // 1. Sculptor's Mask Workbench along back wall
    const bw = Math.min(2.30, W * 0.72);
    if (putWall(ctx, 'back', 0, bw, 0.72, 1.38, (gg) => {
      fMaskSculptBench(gg, rnd, bw);
      addLight(ctx, gg.wpos(-bw * 0.38, 1.24, -0.10), [1.0, 0.66, 0.28], 7.8, 1.24, { flicker: true });
      addPropAnchor(ctx, gg, 0.0, 0.96, 0.16, 'clipping', '假面石膏模与订制手稿');
      addPropAnchor(ctx, gg, -0.58, 0.96, 0.12, 'bottle', '诺克维亚清漆玻璃瓶');
      addPropAnchor(ctx, gg, 0.58, 0.96, 0.12, 'candle', '雕刻台细长蜡烛');
      addPropAnchor(ctx, gg, -0.28, 0.904, 0.18, 'medkit', '急救药包');
    })) {
      const sp = room.walls.back.toB(bw * 0.30, 0.04 + 0.72 + 0.28);
      put(ctx, sp[0], sp[1], 0, 0.21, 0.21, 0.8, (gg) => { fStool(gg, { fabric: C.umber }); addSeat(ctx, gg, 'stool', '雕刻师高脚圆凳', 0.65, -1); }, { ignoreKeep: true });
    }

    // 2. Side-wall Mask Showcase Vitrines + Velvet Hiding Armoire + Customer Chairs (strictly hugging perimeter!)
    for (const key of ['left', 'right']) {
      for (const u of [-D * 0.36, 0.0, D * 0.26]) {
        if (putWall(ctx, key, u, 1.38, 0.48, 1.32, (gg) => {
          fMaskVitrine(gg, rnd, 1.35);
          addLight(ctx, gg.wpos(0, 1.50, 0.10), CANDLE, 6.6, 0.94, { flicker: true });
        })) break;
      }
    }
    for (const [key, u] of [['right', D * 0.34], ['left', D * 0.34], ['back', -W * 0.58]]) {
      if (putWall(ctx, key, u, 1.35, 0.78, 2.35, (gg) => {
        fWardrobe(gg, rnd);
        addHidingSpot(ctx, gg, 'wardrobe', '假面工坊丝绒衣橱', 0.92);
      })) break;
    }
    for (const [key, u] of [['left', -D * 0.05], ['right', -D * 0.05]]) {
      putWall(ctx, key, u, 0.86, 0.96, 1.0, (gg) => {
        fArmchair(gg, { fabric: C.umber, wood: C.walnut });
        addSeat(ctx, gg, 'armchair', '假面坊天鹅绒客椅', 0.46, 1);
      }, { gap: 0.06 });
    }
    for (const [key, u] of [['back', -W * 0.56], ['back', W * 0.56]]) {
      if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (gg) => fCommode(gg, rnd, { top: 'bust' }))) break;
    }

    // 3. Wall-mounted Velvet Venetian Mask Display Boards (Bauta, Moretta & Plague-Raven!)
    for (const [key, u] of [['left', -D * 0.30], ['right', -D * 0.30], ['back', -W * 0.48], ['back', W * 0.48]]) {
      putOnWall(ctx, key, u, Math.min(1.96, H * 0.52), 1.46, 0.86, (gg) => fMaskDisplayBoard(gg, rnd), { margin: 0.04 });
    }

    // 4. Sumptuous center carpet (non-solid) + gilded chandelier
    g.push(); g.tr(0, 0, 0.15); fRug(g, Math.min(3.8, W * 0.85), Math.min(2.6, D * 0.72), [0.24, 0.12, 0.11], [0.26, 0.20, 0.11]); g.pop();
    hangCeilingLight(ctx, 0, 0.1, 'chandelier', rnd, { arms: 6, rad: 0.46, radius: 8.2, intensity: 0.76, col: [1.0, 0.62, 0.28] });
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'front', 'back'], rnd, { sconces: true, maxArt: 4, theme: 'mask_shop' });
  }

  // ---- Apothecary (黑河炼金药剂铺) ----
  function fAlembicFlask(g, col, em, h, segs) {
    h = h || 0.22; segs = segs || 8;
    const prevOff = g.layerOffset;
    g.mat(3, col, em || 0.55, 2);
    g.lathe([[0.036, 0], [0.052, h * 0.32], [0.042, h * 0.56], [0.015, h * 0.72], [0.014, h * 0.94], [0.020, h]], segs, { capB: false });
    g.mat(6, C.darkOak, 0);
    g.cyl(0, h, 0, 0.013, 0.022, 6, 'top');
    g.layerOffset = prevOff;
  }

  function fApothecaryCabinet(g, rnd, w, h, dp) {
    // Floor-to-ceiling herb-drawer bank + upper glowing alembic shelves (flush X -> zero neighbor z-fight!)
    const splitY = Math.min(1.28, h * 0.46);
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-w / 2, 0, -dp / 2, w / 2, 0.08, dp / 2 + 0.01, 0, 4);
    g.box(-w / 2, 0.08, -dp / 2, w / 2, splitY, dp / 2, 0, 4);
    // Lower herb drawer fronts (proud 15mm -> 0 z-fight) + brass label pulls (proud +12mm)
    const dCols = Math.max(2, Math.min(3, Math.round(w / 0.36))), dRows = 4;
    const cw = (w - 0.08) / dCols, rh = (splitY - 0.14) / dRows;
    for (let c = 0; c < dCols; c++) {
      for (let r = 0; r < dRows; r++) {
        const x0 = -w / 2 + 0.04 + c * cw + 0.014, x1 = x0 + cw - 0.028;
        const y0 = 0.11 + r * rh + 0.014, y1 = y0 + rh - 0.028;
        g.mat(6, C.mahogany, 0, 1.5);
        g.box(x0, y0, dp / 2, x1, y1, dp / 2 + 0.015, 0, 16 | 4);
        g.mat(11, C.brass, 0.04);
        const mx = (x0 + x1) * 0.5, my = (y0 + y1) * 0.5;
        g.box(mx - 0.036, my - 0.014, dp / 2 + 0.016, mx + 0.036, my + 0.014, dp / 2 + 0.028, 0, 16 | 4);
      }
    }
    // Upper open cabinet carcass & shelves
    g.mat(6, C.walnut, 0, 1.4);
    g.box(-w / 2, splitY, -dp / 2, -w / 2 + 0.035, h - 0.06, dp / 2, 0);
    g.box(w / 2 - 0.035, splitY, -dp / 2, w / 2, h - 0.06, dp / 2, 0);
    g.box(-w / 2, h - 0.06, -dp / 2, w / 2, h, dp / 2 + 0.04, 0.008);
    g.box(-w / 2 + 0.035, splitY, -dp / 2, w / 2 - 0.035, h - 0.06, -dp / 2 + 0.024, 0, 1 | 2 | 16);
    const flasks = [[0.14, 0.85, 0.44], [1.0, 0.60, 0.18], [0.22, 0.46, 0.96], [0.78, 0.16, 0.24]];
    const tiers = 3;
    const tierH = (h - 0.08 - splitY) / tiers;
    for (let k = 0; k < tiers; k++) {
      const sy = splitY + k * tierH;
      if (k > 0) {
        g.mat(6, C.walnut, 0, 1.4);
        g.box(-w / 2 + 0.036, sy, -dp / 2 + 0.026, w / 2 - 0.036, sy + 0.032, dp / 2, 0, 1 | 2 | 16);
      }
      const baseY = k === 0 ? sy + 0.004 : sy + 0.034;
      const nf = Math.max(2, Math.min(3, Math.floor((w - 0.16) / 0.30)));
      for (let i = 0; i < nf; i++) {
        const fx = -w / 2 + 0.16 + (i + 0.5) * ((w - 0.32) / nf);
        g.push(); g.tr(fx, baseY, 0.01);
        fAlembicFlask(g, flasks[(i + k * 2 + (rnd() < 0.5 ? 1 : 0)) % flasks.length], 0.48 + rnd() * 0.20, 0.16 + rnd() * 0.08, 6);
        g.pop();
      }
    }
  }

  function fApothecaryCounter(g, rnd, L) {
    // Marble-topped apothecary counter with brass balance scale, mortar & pestle, and bubbling alembic burner
    L = L || 2.3;
    fTable(g, L, 0.68, 0.94, { wood: C.walnut, top: [5, [0.90, 0.90, 0.88]] });
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-L / 2 + 0.06, 0.08, -0.26, L / 2 - 0.06, 0.88, 0.26, 0.008, 4);
    // Brass balance scale (center-left)
    g.push(); g.tr(-L * 0.22, 0.94, 0.0);
    g.mat(11, C.brass, 0.05);
    g.lathe([[0.08, 0], [0.075, 0.02], [0.016, 0.06], [0.012, 0.34], [0.022, 0.36]], 10, { capB: true });
    g.box(-0.18, 0.325, -0.008, 0.18, 0.345, 0.008, 0.003);
    for (const sx of [-0.16, 0.16]) {
      g.tube([[sx, 0.33, 0], [sx, 0.18, 0]], 0.0035, 5, {});
      g.push(); g.tr(sx, 0.17, 0); g.lathe([[0.065, 0.015], [0.045, 0], [0, 0]], 10, { capB: true }); g.pop();
    }
    g.pop();
    // Carved stone mortar & tilted pestle (center)
    g.push(); g.tr(0.08, 0.94, 0.06);
    g.mat(5, [0.76, 0.76, 0.74], 0, 1.6);
    g.lathe([[0.058, 0], [0.078, 0.075], [0.084, 0.11], [0.066, 0.11], [0.048, 0.035], [0, 0.035]], 12, { capB: true });
    g.push(); g.tr(0.018, 0.04, 0); g.rz(-0.42); g.lathe([[0.018, 0], [0.014, 0.14], [0.022, 0.17], [0, 0.175]], 8, {}); g.pop();
    g.pop();
    // Glass alembic retort on wrought-iron tripod over tiny glowing burner (right)
    g.push(); g.tr(L * 0.26, 0.94, -0.02);
    g.mat(4, C.iron, 0);
    for (let k = 0; k < 3; k++) { const a = TAU * k / 3; g.tube([[Math.cos(a) * 0.07, 0, Math.sin(a) * 0.07], [Math.cos(a) * 0.045, 0.14, Math.sin(a) * 0.045]], 0.006, 5, {}); }
    fCandle(g, 0, 0, 0, 0.065, 0.016, true);
    g.push(); g.tr(0, 0.135, 0); fAlembicFlask(g, [0.18, 0.88, 0.46], 0.72, 0.22); g.pop();
    g.mat(11, C.brass, 0.05); g.tube([[0, 0.34, 0], [0.08, 0.36, 0], [0.14, 0.22, 0], [0.14, 0.12, 0]], 0.008, 6, {});
    g.push(); g.tr(0.14, 0.0, 0); fAlembicFlask(g, [1.0, 0.62, 0.18], 0.58, 0.15); g.pop();
    g.pop();
    void rnd;
  }

  function buildApothecary(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const paper = jit(rnd, pick(rnd, WALLPAPERS.apothecary), 0.06);
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [12, [0.76, 0.78, 0.76], pbrUV(12, 2.00, 0.75)], ceil: [15, [0.76, 0.76, 0.72], pbrUV(15, 1.20, 1.0)],
      wall: [9, paper, 0], wallUV: wallTileM, wallUVW: wallTileM,
      skirting: true, dado: Math.min(1.06, H * 0.28), cornice: false,
      pilasters: true,
      trimLayer: 6, trim: C.darkOak, casingW: 0.13, casingD: 0.045
    };
    buildShell(ctx, st);
    hangCurtains(ctx, rnd, C.velvetGreen);
    buildShopfrontWindowDisplays(ctx, rnd);

    // 1. Place hiding herb armoire FIRST so every apothecary guarantees a hiding cabinet, then fill walls with herb-drawer cabinets!
    for (const [key, u] of [['right', D * 0.28], ['left', D * 0.28], ['right', 0.0]]) {
      if (putWall(ctx, key, u, 1.35, 0.78, 2.35, (gg) => {
        fWardrobe(gg, rnd);
        addHidingSpot(ctx, gg, 'wardrobe', '炼金草药高柜', 0.92);
      })) break;
    }

    const ch = Math.min(2.75, H - 0.34);
    for (const key of ['back', 'left', 'right']) {
      const wall = room.walls[key];
      let placedWall = 0;
      for (const iv of wallFree(wall, 0, ch, 0.06)) {
        const len = iv[1] - iv[0];
        const n = Math.min(key === 'back' ? 5 : 2, Math.floor(len / 1.05));
        if (n < 1) continue;
        const uw = Math.min(1.30, len / n);
        const start = (iv[0] + iv[1]) * 0.5 - uw * n * 0.5;
        for (let i = 0; i < n; i++) {
          const u = start + uw * (i + 0.5);
          if (key !== 'back' && (key === 'left' ? -u : u) > D - 1.1) continue;
          if (key !== 'back' && placedWall >= 2) break;
          if (putWall(ctx, key, u, uw - 0.02, 0.40, ch, (gg) => fApothecaryCabinet(gg, rnd, uw - 0.02, ch, 0.40), { gap: 0.04 })) placedWall++;
        }
      }
    }

    // 2. Hero Marble-Topped Apothecary Mixing Counter + Balance Scale + Mortar & Alembic Burner
    const cntL = Math.min(2.45, W * 0.68);
    const cntZ = Math.max(-D + 1.55, Math.min(-0.85, -D * 0.42));
    if (put(ctx, 0, cntZ, Math.PI, cntL * 0.5 + 0.04, 0.36, 1.32, (gg) => {
      fApothecaryCounter(gg, rnd, cntL);
      addLight(ctx, gg.wpos(cntL * 0.24, 1.24, 0.0), [0.50, 0.86, 0.50], 6.6, 0.94, { flicker: true });
      addLight(ctx, gg.wpos(-cntL * 0.22, 1.22, 0.0), CANDLE, 7.2, 1.12, { flicker: true });
      addPropAnchor(ctx, gg, -cntL * 0.24, 0.96, 0.16, 'stamina_vial', '炼金翡翠镇定合剂');
      addPropAnchor(ctx, gg, cntL * 0.22, 0.96, 0.16, 'bottle', '黑河蒸馏药瓶');
      addPropAnchor(ctx, gg, 0.02, 0.96, 0.18, 'clipping', '黑河炼金药方手札');
      addPropAnchor(ctx, gg, -cntL * 0.38, 0.944, -0.14, 'medkit', '急救药包');
    })) {
      for (const sx of [-0.55, 0.55]) {
        put(ctx, sx, cntZ + 0.78, 0, 0.21, 0.21, 0.8, (gg) => { fStool(gg, { fabric: C.velvetGreen }); addSeat(ctx, gg, 'stool', '药剂铺雕花圆凳', 0.65, -1); });
      }
    }

    // 3. Side botanical display table + gothic herb commode with apothecary bottles
    for (const [tx, tz] of [[-W * 0.46, D * 0.18], [W * 0.46, D * 0.18]]) {
      if (put(ctx, tx, tz, 0, 0.56, 0.36, 0.95, (gg) => {
        fTable(gg, 1.05, 0.64, 0.78, { wood: C.walnut });
        gg.push(); gg.tr(-0.26, 0.78, 0); fAlembicFlask(gg, [0.16, 0.86, 0.44], 0.58, 0.22); gg.pop();
        gg.push(); gg.tr(0.06, 0.78, 0.04); fWineBottles(gg, [0.18, 0.54, 0.28], 0.86); gg.pop();
        gg.push(); gg.tr(0.34, 0.782, -0.08); fOilLamp(gg, true); gg.pop();
        addPropAnchor(ctx, gg, -0.08, 0.80, 0.14, 'stamina_vial', '浓缩薄荷安神露');
        addPropAnchor(ctx, gg, 0.22, 0.784, 0.14, 'medkit', '急救药包');
      })) break;
    }
    for (const [key, u] of [['left', -D * 0.32], ['right', -D * 0.32]]) {
      if (putWall(ctx, key, u, 1.12, 0.54, 1.25, (gg) => fCommode(gg, rnd, { top: 'bottles' }))) break;
    }

    hangCeilingLight(ctx, -W * 0.28, 0.1, 'pendant', rnd, { radius: 7.4, intensity: 0.68, globe: true, col: [1.0, 0.65, 0.30], glass: [0.58, 0.82, 0.62] });
    hangCeilingLight(ctx, W * 0.28, 0.1, 'pendant', rnd, { radius: 7.4, intensity: 0.68, globe: true, col: [1.0, 0.65, 0.30], glass: [0.58, 0.82, 0.62] });
    ceilingBeams(ctx, C.darkOak);
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'front', 'back'], rnd, { sconces: true, maxArt: 4, theme: 'apothecary' });
    void g;
  }

  // ---- Bacaro (威尼斯水巷小酒馆) ----
  function fFiascoBottle(g, col) {
    // Classic woven-straw-base Venetian chianti fiasco bottle (h=0.28m)
    g.mat(15, [0.76, 0.64, 0.40], 0, 3);
    g.lathe([[0.046, 0], [0.056, 0.055], [0.052, 0.105]], 10, { capB: true });
    g.mat(4, col || [0.16, 0.38, 0.16], 0, 2);
    g.lathe([[0.050, 0.105], [0.038, 0.155], [0.014, 0.195], [0.013, 0.270], [0.018, 0.282]], 10, { capT: true });
  }

  function fWineCaskRack(g, L) {
    // Stacked horizontal oak wine casks in timber cradle with gleaming brass spigots (dp=0.62)
    L = L || 2.1;
    const nCasks = Math.max(2, Math.min(4, Math.floor(L / 0.64)));
    const span = (nCasks - 1) * 0.64;
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-L / 2, 0, -0.26, L / 2, 0.12, 0.26, 0.008, 4);
    g.box(-L / 2 + 0.095, 0.88, -0.22, L / 2 - 0.095, 0.96, 0.22, 0.006, 1 | 2);
    for (const sx of [-L / 2 + 0.05, L / 2 - 0.05]) {
      g.box(sx - 0.04, 0.12, -0.24, sx + 0.04, 1.65, -0.16, 0, 4);
      g.box(sx - 0.04, 0.12, 0.16, sx + 0.04, 1.65, 0.24, 0, 4);
    }
    for (let row = 0; row < 2; row++) {
      const cy = row === 0 ? 0.42 : 1.24;
      for (let i = 0; i < nCasks; i++) {
        const cx = -span * 0.5 + i * 0.64;
        g.push(); g.tr(cx, cy, -0.25); g.rx(Math.PI * 0.5);
        fBarrel(g, 0.50, 0.24);
        g.pop();
        // Protruding brass wine spigot on front cask head
        g.mat(11, C.brass, 0.05);
        g.push(); g.tr(cx, cy - 0.06, 0.25); g.rx(Math.PI * 0.5); g.cyl(0, 0, 0, 0.014, 0.075, 8, 'top'); g.pop();
        g.cyl(cx, cy - 0.06, 0.30, 0.008, 0.045, 6, 'top');
      }
    }
  }

  function fBacaroCounter(g, rnd, L) {
    // Authentic Venetian Bacaro counter with sloped glass cicchetti vitrine & ombra glasses
    L = L || 3.0;
    fTable(g, L, 0.72, 0.96, { wood: C.oak, top: [5, [0.86, 0.82, 0.76]] });
    g.mat(6, C.darkOak, 0, 1.4);
    g.box(-L / 2 + 0.04, 0.06, -0.28, L / 2 - 0.04, 0.90, 0.28, 0.010, 4);
    // Brass foot-rail on guest side (+z)
    g.mat(11, C.brass, 0.04);
    g.tube([[-L / 2 + 0.08, 0.16, 0.36], [L / 2 - 0.08, 0.16, 0.36]], 0.016, 10, {});
    // Sloped glass-fronted cicchetti tapas vitrine (center-left)
    const vw = Math.min(1.35, L * 0.46);
    g.push(); g.tr(-L * 0.14, 0.96, 0.02);
    g.mat(11, C.brass, 0.04);
    for (const sx of [-vw / 2, vw / 2]) {
      g.cyl(sx, 0, -0.20, 0.010, 0.32, 6, false);
      g.cyl(sx, 0, 0.20, 0.010, 0.18, 6, false);
      g.tube([[sx, 0.32, -0.20], [sx, 0.18, 0.20]], 0.010, 6, {});
    }
    g.tube([[-vw / 2, 0.32, -0.20], [vw / 2, 0.32, -0.20]], 0.010, 6, {});
    g.tube([[-vw / 2, 0.18, 0.20], [vw / 2, 0.18, 0.20]], 0.010, 6, {});
    // 3 porcelain cicchetti platters with golden crostini & baccala bites inside vitrine
    for (let p = -1; p <= 1; p++) {
      g.mat(15, C.porcelain, 0.06);
      g.box(p * vw * 0.30 - 0.14, 0.012, -0.14, p * vw * 0.30 + 0.14, 0.032, 0.14, 0.004, 4);
      g.mat(15, [0.88, 0.66, 0.32], 0.04, 4);
      for (let m = -1; m <= 1; m++) g.sphere(p * vw * 0.30 + m * 0.075, 0.052, (m % 2) * 0.04, 0.026, 6, 4, 0.65);
    }
    g.pop();
    // Fiaschi & CC0 glass wine bottles on right half of bar
    g.push(); g.tr(L * 0.28, 0.962, -0.08); fWineBottles(g, [0.18, 0.44, 0.20], 0.95); g.pop();
    g.push(); g.tr(L * 0.38, 0.96, 0.08); fFiascoBottle(g, [0.46, 0.14, 0.10]); g.pop();
    fCandle(g, L * 0.14, 0.96, 0.08, 0.13, 0.015, true);
    void rnd;
  }

  function fHangingPotsBar(g, L, drop) {
    // Suspended wrought-iron ceiling rack with gleaming copper pots & hanging wicker fiaschi (origin at ceiling y=H)
    L = L || 2.2; drop = drop || 0.72;
    g.mat(4, C.iron, 0, 1.5);
    for (const sx of [-L * 0.38, L * 0.38]) g.tube([[sx, 0, 0], [sx, -drop, 0]], 0.010, 6, {});
    g.tube([[-L / 2, -drop, 0], [L / 2, -drop, 0]], 0.014, 8, {});
    const n = 4;
    for (let i = 0; i < n; i++) {
      const px = -L * 0.38 + i * (L * 0.76 / (n - 1));
      g.mat(4, C.iron, 0); g.tube([[px, -drop, 0], [px, -drop - 0.14, 0]], 0.005, 5, {});
      if (i % 2 === 0) {
        // Hammered gleaming Venetian copper pot
        g.mat(11, [0.88, 0.48, 0.28], 0.04, 2);
        g.push(); g.tr(px, -drop - 0.24, 0);
        g.lathe([[0.09, 0], [0.105, 0.04], [0.10, 0.11], [0.112, 0.12]], 10, { capB: true, capT: true });
        g.pop();
      } else {
        // Hanging wicker wine fiasco
        g.push(); g.tr(px, -drop - 0.40, 0); fFiascoBottle(g, [0.22, 0.40, 0.18]); g.pop();
      }
    }
  }

  function buildBacaro(ctx, rnd) {
    const { g, room } = ctx;
    const W = room.W, D = room.D, H = room.H;
    const paper = jit(rnd, pick(rnd, WALLPAPERS.bacaro), 0.06);
    const wallTileM = pbrMeters(9, 1.40, 1.0);
    const st = {
      floor: [12, [0.80, 0.75, 0.68], pbrUV(12, 2.00, 0.75)], ceil: [15, [0.76, 0.72, 0.66], pbrUV(15, 1.20, 1.0)],
      wall: [9, paper, 0], wallUV: wallTileM, wallUVW: wallTileM,
      skirting: true, dado: Math.min(1.06, H * 0.28), cornice: false,
      pilasters: true,
      trimLayer: 6, trim: C.darkOak, casingW: 0.13, casingD: 0.045
    };
    buildShell(ctx, st);
    hangCurtains(ctx, rnd, C.umber);
    buildShopfrontWindowDisplays(ctx, rnd);

    // 1. Stacked Horizontal Oak Wine Casks along back-left + Bacaro Cicchetti Counter in front
    const L = clamp(W * 0.72, 2.4, 3.6);
    const bx = -W + 0.55 + L * 0.5;
    const caskOk = putWall(ctx, 'back', bx, Math.min(L, 2.5), 0.62, 1.72, (gg) => fWineCaskRack(gg, Math.min(L, 2.5)));
    if (caskOk) {
      const p = room.walls.back.toB(bx, 0.04 + 0.62 + 0.82 + 0.36);
      if (put(ctx, p[0], p[1], Math.PI, L * 0.5 + 0.04, 0.40, 1.30, (gg) => {
        fBacaroCounter(gg, rnd, L);
        addPropAnchor(ctx, gg, -L * 0.20, 0.98, 0.18, 'espresso', '水巷酒馆热浓缩咖啡');
        addPropAnchor(ctx, gg, L * 0.24, 0.98, 0.16, 'bottle', '黯潮陈年红酒瓶');
        addPropAnchor(ctx, gg, L * 0.05, 0.964, -0.18, 'medkit', '急救药包');
      })) {
        for (let i = 0; i < 3; i++) {
          const sx = p[0] - L * 0.34 + i * (L * 0.34);
          put(ctx, sx, p[1] + 0.82, 0, 0.21, 0.21, 0.8, (gg) => { fStool(gg, { fabric: C.leather }); addSeat(ctx, gg, 'barstool', '小酒馆吧台圆凳', 0.68, -1); });
        }
        room.keep.push({ x: p[0], z: p[1] + 1.43, hx: L * 0.5 + 0.45, hz: 0.40, yaw: 0 });
        // Hanging copper pots & wicker fiaschi rack overhead (strictly >= 2.55m floor clearance!)
        const drop = clamp(H - 3.05, 0.42, 0.78);
        if (H - drop - 0.42 >= 2.35) {
          g.push(); g.tr(p[0], H, p[1]); fHangingPotsBar(g, Math.min(2.3, L * 0.78), drop); g.pop();
        }
        hangCeilingLight(ctx, p[0] - L * 0.24, p[1], 'pendant', rnd, { radius: 7.4, intensity: 1.10, drop: Math.min(1.05, H - 2.45), col: [1.0, 0.60, 0.25], glass: [0.97, 0.69, 0.36] });
        hangCeilingLight(ctx, p[0] + L * 0.24, p[1], 'pendant', rnd, { radius: 7.4, intensity: 1.10, drop: Math.min(1.05, H - 2.45), col: [1.0, 0.60, 0.25], glass: [0.97, 0.69, 0.36] });
      }
    }

    // 2. Additional wine cask rack or hearth on side walls + back-room hiding cupboard
    for (const u of [-D * 0.25, D * 0.15]) {
      if (putWall(ctx, 'left', u, 1.90, 0.62, 1.72, (gg) => fWineCaskRack(gg, 1.90))) break;
    }
    for (const [key, u] of [['right', -D * 0.30], ['back', W * 0.55], ['right', D * 0.28]]) {
      if (putWall(ctx, key, u, 1.35, 0.78, 2.35, (gg) => {
        fWardrobe(gg, rnd);
        addHidingSpot(ctx, gg, 'wardrobe', '酒窖橡木储藏柜', 0.92);
      })) {
        const w = room.walls[key];
        const wp = w.toB(u, 0.04 + 0.78 * 0.5);
        reserveHidingExit(ctx, wp[0], wp[1], w.ry, 0.92, 0.48);
        break;
      }
    }
    put(ctx, W - 0.62, D - 0.68, 0, 0.32, 0.32, 0.86, (gg) => fBarrel(gg, 0.80, 0.29));
    put(ctx, -W + 0.68, D - 0.68, 0.12, 0.42, 0.24, 0.46, (gg) => fWoodenCrate(gg, 0.76, 0.88, 0.78));
    putOnWall(ctx, 'back', W * 0.48, 2.10, 0.38, 0.72, (gg) => fWallLanternSconce(gg, 0), { margin: 0.04 });

    // 3. Intimate candlelit bistro tables & chairs with guaranteed >= 0.68m walkable clearances
    const cand = [];
    for (let gx = -W + 1.05; gx <= W - 1.05; gx += 0.68) for (let gz = -D + 1.05; gz <= D - 1.00; gz += 0.68) cand.push([gx + (rnd() - 0.5) * 0.12, gz + (rnd() - 0.5) * 0.12]);
    let nt = 0;
    for (const [x, z] of cand) {
      if (nt >= 4) break;
      const baseYaw = (rnd() - 0.5) * 0.45 + (rnd() < 0.5 ? 0 : Math.PI * 0.5);
      const yaw = bistroEnsembleFits(room, x, z, baseYaw) ? baseYaw : (bistroEnsembleFits(room, x, z, baseYaw + Math.PI * 0.5) ? baseYaw + Math.PI * 0.5 : null);
      if (yaw === null) continue;
      put(ctx, x, z, yaw, 0.36, 0.36, 0.75, (gg) => {
        fBistroTable(gg, rnd, {});
        if (nt === 0) addPropAnchor(ctx, gg, 0.08, 0.76, 0.04, 'bottle', '诺克维亚红酒空瓶');
        else if (nt === 1) addPropAnchor(ctx, gg, -0.06, 0.76, -0.04, 'candle', '酒桌滴泪蜡烛');
      });
      const c = Math.cos(yaw), s = Math.sin(yaw);
      for (const side of [-1, 1]) {
        put(ctx, x + side * 0.68 * c, z - side * 0.68 * s, yaw - side * Math.PI * 0.5, 0.24, 0.24, 0.95, (gg) => {
          fBistroChair(gg, {});
          addSeat(ctx, gg, 'cafe_chair', '小酒馆木圆椅', 0.45, 1);
        });
      }
      nt++;
    }

    hangCeilingLight(ctx, 0.4, 0.2, 'chandelier', rnd, { radius: 8.0, intensity: 0.66, col: [1.0, 0.60, 0.25] });
    ceilingBeams(ctx, C.darkOak);
    dressUpperWalls(ctx, st);
    hangArt(ctx, ['left', 'right', 'back', 'front'], rnd, { sconces: true, maxArt: 4, theme: 'bacaro' });
  }

  // --------------------------------------------------------------------------
  // 11. Door leaves (built once in leaf space, transformed per frame)
  //     leaf space: x = s (hinge -> free edge), y = up, z = t (thickness, toward the street)
  // --------------------------------------------------------------------------
  const GLASS_DOOR_TYPES = { cafe: 1, flower_shop: 1, bookshop: 1, glasshouse: 1, waiting_room: 1, mask_shop: 1, apothecary: 1, bacaro: 1 };
  function buildLeafMesh(hole, leafIdx, leaves, style, T, tint) {
    const vb = new VBuf(256);
    const g = new Geo(vb);
    g.aoFloor = true; g.floorY = 0;
    const clr = 0.01;
    const span = (hole.u1 - hole.u0) / leaves;
    const Wl = span - clr * 2 + (leaves === 2 ? clr * 0.5 : 0);
    const uOf = (s) => (leafIdx === 0 ? hole.u0 + clr + s : hole.u1 - clr - s);
    const y0 = 0.03;
    const topAt = (s) => Math.max(y0 + 0.2, holeTop(hole, uOf(clamp(s, 0, Wl))) - 0.012);
    let Hl = 0; for (let k = 0; k <= 12; k++) Hl = Math.max(Hl, topAt(Wl * k / 12));
    const curved = hole.shape !== 'rect';
    const ns = curved ? (Wl > 1.3 ? 4 : 3) : 1;
    const ss = [];
    for (let k = 0; k <= ns; k++) ss.push(Wl * k / ns);
    const face = (z, sgn, layerOff) => {
      g.layerOffset = layerOff;
      for (let k = 0; k < ns; k++) {
        const a = ss[k], b = ss[k + 1];
        g.quad([a, y0, z], [b, y0, z], [b, topAt(b), z], [a, topAt(a), z], [0, 0, sgn]);
      }
    };
    const edges = (layerOff) => {
      g.layerOffset = layerOff;
      // Only emit the visible free latch edge (hinge edge x=0 is seated flush in the jamb; top >2.2m is above eye level)
      g.quad([Wl, y0, T], [Wl, y0, 0], [Wl, topAt(Wl), 0], [Wl, topAt(Wl), T], [1, 0, 0]);
    };
    g.uvFn = (p) => [p[0] / Wl, p[1] / Hl];
    if (style === 'oak') {
      // Studded oak door leaf (Layer 14 provides POM planks, iron straps & studs + 3D iron hardware!)
      g.mat(14, tint || [1, 1, 1], 0);
      face(T, 1, 0); face(0, -1, INTERIOR_LAYER_FLAG);
      g.uvFn = null;
      g.mat(14, tint || [1, 1, 1], 0, 2); edges(INTERIOR_LAYER_FLAG);
      // Forged 3D iron strap hinges with spearhead tips on street face
      const strapYs = Wl > 1.0 ? [0.22, 0.78] : [0.22, 0.74];
      for (const fy of strapYs) {
        const y = y0 + (Hl - y0) * fy;
        let sEnd = Wl * 0.76;
        while (sEnd > 0.2 && topAt(sEnd) < y + 0.06) sEnd -= 0.05;
        if (sEnd < 0.22) continue;
        g.layerOffset = 0; g.mat(4, C.iron, 0, 2);
        g.quad([0, y - 0.032, T + 0.011], [sEnd, y - 0.032, T + 0.011], [sEnd, y + 0.032, T + 0.011], [0, y + 0.032, T + 0.011], [0, 0, 1]);
        g.tri([sEnd, y - 0.048, T + 0.011], [sEnd + 0.11, y, T + 0.011], [sEnd, y + 0.048, T + 0.011], [0, 0, 1]);
      }
      // Sculpted iron ring pull on street face + interior brass handle
      const hs = Wl - 0.16, hy = Math.min(1.05, Hl * 0.45);
      g.layerOffset = 0; g.mat(4, C.iron, 0, 2);
      g.quad([hs - 0.04, hy - 0.05, T + 0.014], [hs + 0.04, hy - 0.05, T + 0.014], [hs + 0.04, hy + 0.05, T + 0.014], [hs - 0.04, hy + 0.05, T + 0.014], [0, 0, 1]);
      // 4-sided forged iron diamond ring pull
      const rO = 0.072, rI = 0.05, rZ1 = T + 0.03;
      for (let k = 0; k < 4; k++) {
        const a0 = TAU * k / 4, a1 = TAU * (k + 1) / 4;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        g.quad([hs + c0 * rI, hy - 0.07 + s0 * rI, rZ1], [hs + c0 * rO, hy - 0.07 + s0 * rO, rZ1], [hs + c1 * rO, hy - 0.07 + s1 * rO, rZ1], [hs + c1 * rI, hy - 0.07 + s1 * rI, rZ1], [0, 0, 1]);
      }
      g.layerOffset = INTERIOR_LAYER_FLAG; g.mat(11, C.brass, 0, 2);
      g.box(hs - 0.12, hy - 0.014, -0.042, hs + 0.02, hy + 0.014, -0.002, 0, 32 | 1 | 2 | 4);
    } else {
      // Round 10.1: Authentic Venetian open-glazed shop/café/conservatory French door (clear panes + 3D lacquered timber muntins, ZERO stained glass!)
      const fw = 0.11, lr = Math.min(0.98, Hl * 0.38);
      const col = tint || [0.08, 0.15, 0.11];
      g.uvFn = null;
      g.layerOffset = INTERIOR_LAYER_FLAG; g.mat(6, col, 0, 1.6);
      // Outer stiles with exposed inner glazing reveals (+x on left stile, -x on right stile) + lower wainscot timber panel
      g.box(0, y0, 0, fw, topAt(0), T, 0, 1 | 4 | 8);
      g.box(Wl - fw, y0, 0, Wl, topAt(Wl), T, 0, 4 | 8);
      g.box(fw, y0, 0, Wl - fw, lr, T, 0, 1 | 2 | 4);
      // Arched / straight head rail (front + back faces; soffit >2.2m above eye level)
      for (let k = 0; k < ns; k++) {
        const a = Math.max(fw, ss[k]), b = Math.min(Wl - fw, ss[k + 1]);
        if (b <= a + 0.005) continue;
        const ta = topAt(a), tb = topAt(b);
        g.quad([a, ta - fw, T], [b, tb - fw, T], [b, tb, T], [a, ta, T], [0, 0, 1]);
        g.quad([a, ta - fw, 0], [a, ta, 0], [b, tb, 0], [b, tb - fw, 0], [0, 0, -1]);
      }
      // 3D divided-light Venetian timber muntin bars (zero Layer 3 church stained glass; stepped mortise depth -> 0 z-fight!)
      const glassW = Wl - fw * 2;
      const yGlassTop = Math.min(topAt(fw + 0.015), topAt(Wl - fw - 0.015)) - fw;
      if (glassW > 0.24 && yGlassTop > lr + 0.35) {
        const mh = 0.013;
        // 2 horizontal glazing transoms across clear opening (3 stacked Venetian shop panes; skip hidden underside/topside to stay <=230k door budget)
        const yM1 = lerp(lr, yGlassTop, 0.35), yM2 = lerp(lr, yGlassTop, 0.68);
        g.box(fw, yM1 - mh, T * 0.28, Wl - fw, yM1 + mh, T * 0.72, 0, 1 | 2 | 4);
        g.box(fw, yM2 - mh, T * 0.28, Wl - fw, yM2 + mh, T * 0.72, 0, 1 | 2 | 8);
        // Central vertical timber mullion on wider single-leaf shop doors (6-light French pane grid)
        if (glassW >= 0.62) {
          const mx = Wl * 0.5;
          const yMidTop = topAt(mx) - fw;
          if (yMidTop > lr + 0.25) g.box(mx - 0.014, lr, T * 0.20, mx + 0.014, yMidTop, T * 0.80, 0, 4 | 8);
        }
      }
      // Brass pull bars & protective brushed-brass bottom kickplates on street & interior faces
      const hy = Math.min(1.05, Hl * 0.42);
      g.layerOffset = 0; g.mat(11, C.brass, 0.03, 2);
      g.box(Wl - 0.095, hy - 0.16, T + 0.002, Wl - 0.065, hy + 0.16, T + 0.04, 0, 16 | 1 | 4 | 8);
      g.quad([0.02, y0 + 0.01, T + 0.005], [Wl - 0.02, y0 + 0.01, T + 0.005], [Wl - 0.02, y0 + 0.16, T + 0.005], [0.02, y0 + 0.16, T + 0.005], [0, 0, 1]);
      g.layerOffset = INTERIOR_LAYER_FLAG; g.mat(11, C.brass, 0.03, 2);
      g.box(Wl - 0.095, hy - 0.16, -0.04, Wl - 0.065, hy + 0.16, -0.002, 0, 32 | 1 | 4 | 8);
      g.quad([0.02, y0 + 0.01, -0.005], [0.02, y0 + 0.16, -0.005], [Wl - 0.02, y0 + 0.16, -0.005], [Wl - 0.02, y0 + 0.01, -0.005], [0, 0, -1]);
    }
    return { f: vb.f.slice(0, vb.n), Wl, Hl, uHinge: leafIdx === 0 ? hole.u0 + clr : hole.u1 - clr };
  }

  // runtime door table for writeDoorVerts
  let DOOR_RT = [];
  let DOOR_FLOATS = 0;
  function transformLeaf(lf, th, out, p) {
    const src = lf.local, n = src.length;
    const c = Math.cos(th), s = Math.sin(th);
    const ax = lf.a0[0] * c - lf.a0[1] * s, az = lf.a0[0] * s + lf.a0[1] * c;
    const nx = lf.n0[0] * c - lf.n0[1] * s, nz = lf.n0[0] * s + lf.n0[1] * c;
    const hx = lf.hinge[0], hy = lf.hinge[1], hz = lf.hinge[2];
    for (let i = 0; i < n; i += STRIDE) {
      const ls = src[i], ly = src[i + 1], lt = src[i + 2];
      out[p + i] = hx + ls * ax + lt * nx;
      out[p + i + 1] = hy + ly;
      out[p + i + 2] = hz + ls * az + lt * nz;
      const ns = src[i + 3], ny = src[i + 4], nt = src[i + 5];
      out[p + i + 3] = ns * ax + nt * nx; out[p + i + 4] = ny; out[p + i + 5] = ns * az + nt * nz;
      const ts = src[i + 6], ty = src[i + 7], tt = src[i + 8];
      out[p + i + 6] = ts * ax + tt * nx; out[p + i + 7] = ty; out[p + i + 8] = ts * az + tt * nz;
      for (let k = 9; k < STRIDE; k++) out[p + i + k] = src[i + k];
    }
    return n;
  }
  NS.writeDoorVerts = function writeDoorVerts(doorStates, outF32, offsetFloats) {
    const off = offsetFloats | 0;
    let p = off;
    if (!outF32) return 0;
    for (const d of DOOR_RT) {
      let open = doorStates ? +doorStates[d.id] : 0;
      if (!(open > 0)) open = 0; else if (open > 1) open = 1;
      for (const lf of d.leafRT) {
        const n = lf.local.length;
        if (p + n > outF32.length) return p - off;
        if (open <= 1e-4) outF32.set(lf.closed, p);
        else transformLeaf(lf, lf.swing * open * DOOR_OPEN_MAX, outF32, p);
        p += n;
      }
    }
    return p - off;
  };

  // --------------------------------------------------------------------------
  // 12. buildInteriors
  // --------------------------------------------------------------------------
  const LABELS = {
    nave: ['圣诺克大教堂'], cafe: ['夜曲咖啡馆', '月光咖啡馆', '黯潮咖啡馆', '白玫瑰咖啡馆'], library: ['旧城图书馆', '萧邦手稿图书馆', '雨夜图书室', '钟楼藏书阁'],
    bookshop: ['萧邦旧书店', '十一月旧书店', '青苔书屋', '夜航书店'], music_salon: ['月光音乐沙龙', '夜曲音乐厅', '肖邦沙龙', '黑键沙龙'],
    flower_shop: ['白玫瑰花店', '十一月花坊', '雨中花店', '玫瑰与荆棘'], watchmaker: ['钟表匠工坊', '时光修表铺', '午夜钟表行', '齿轮与发条'],
    apartment: ['公寓门厅', '运河公寓', '老城公寓', '青苔公寓'], crypt: ['墓园陵寝地窖'], waiting_room: ['电车站候车室'], lighthouse_room: ['灯塔底层'], glasshouse: ['黑玻璃花房'],
    abbey_chapel: ['荒废古修道院礼拜堂'], asylum_ward: ['发条疗养院东翼'],
    guardhouse: ['北境城门雨夜查岗值班室', '北境守夜哨所'],
    mask_shop: ['诺克维亚假面雕刻工坊', '月影假面艺坊', '黑羽假面铺'],
    apothecary: ['黯潮炼金药剂铺', '月影草药房', '午夜炼金药房'],
    bacaro: ['诺克维亚水巷小酒馆', '黯潮微醺酒馆', '低语石桥小酒馆', '月影老酒坊']
  };
  const SPOT_NAMES = {
    nave: 'cathedral_in', cafe: 'cafe_in', library: 'library_in', bookshop: 'bookshop_in', music_salon: 'salon_in',
    flower_shop: 'flower_in', watchmaker: 'watch_in', apartment: 'apartment_in', crypt: 'crypt_in', waiting_room: 'station_in',
    lighthouse_room: 'lighthouse_in', glasshouse: 'glasshouse_in', abbey_chapel: 'abbey_in', asylum_ward: 'asylum_in',
    guardhouse: 'guardhouse_in', mask_shop: 'mask_in', apothecary: 'apothecary_in', bacaro: 'bacaro_in'
  };

  const MOCK_BUILDINGS = [
    { id: 'cathedral', kind: 'cathedral', interiorType: 'nave', cx: 0, cz: -36.8, yaw: Math.PI, width: 17.6, depth: 36.8, floorY: 1.04, interiorHeight: 20.6, wallThickness: 0.9, enterable: true,
      doors: [{ id: 'door_cathedral_main', lx: 0, width: 3.6, height: 5.8, leaves: 2, archTop: true }],
      windows: [{ lx: 0, ly: 16, lz: 18.4, w: 6.8, h: 6.8, nx: 0, nz: 1, stained: true, arch: 'circle' }, { lx: -8.8, ly: 15.4, lz: 4, w: 2.1, h: 5.2, nx: -1, nz: 0, stained: true }, { lx: 8.8, ly: 15.4, lz: 4, w: 2.1, h: 5.2, nx: 1, nz: 0, stained: true }] },
    { id: 'palazzo_0', kind: 'palazzo', interiorType: 'cafe', cx: -34, cz: 28, yaw: Math.PI / 2, width: 15, depth: 10.5, floorY: 0.08, interiorHeight: 3.85, wallThickness: 0.55, enterable: true,
      doors: [{ id: 'door_palazzo_0', lx: 0, width: 1.56, height: 2.7, leaves: 2, archTop: true }],
      windows: [{ lx: -4.5, ly: 1.82, lz: 5.25, w: 1.75, h: 2.1, nx: 0, nz: 1, stained: false }, { lx: 4.5, ly: 1.82, lz: 5.25, w: 1.75, h: 2.1, nx: 0, nz: 1, stained: false }] },
    { id: 'mausoleum', kind: 'mausoleum', interiorType: 'crypt', cx: 216, cz: -206, yaw: -2.3562, width: 7.8, depth: 8.8, floorY: 24.04, interiorHeight: 5.4, wallThickness: 0.65, enterable: true,
      doors: [{ id: 'door_mausoleum_main', lx: 0, width: 1.8, height: 3.1, leaves: 2, archTop: true }],
      windows: [{ lx: -3.9, ly: 3.2, lz: 0, w: 0.9, h: 2.5, nx: -1, nz: 0, stained: true }, { lx: 3.9, ly: 3.2, lz: 0, w: 0.9, h: 2.5, nx: 1, nz: 0, stained: true }] }
  ];
  function fallbackL2W(b, lx, ly, lz) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    return [b.cx + lx * c + lz * s, b.floorY + ly, b.cz + lx * s - lz * c];
  }
  const nowMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

  NS.buildInteriors = function buildInteriors(staticWorld) {
    const t0 = nowMs();
    const list = (NS.BUILDINGS && NS.BUILDINGS.length) ? NS.BUILDINGS : MOCK_BUILDINGS;
    const L2W = typeof NS.buildingLocalToWorld === 'function' ? NS.buildingLocalToWorld : fallbackL2W;
    const vb = new VBuf(5600000);
    const g = new Geo(vb);
    const decalVb = new VBuf(12288);
    const dg = new Geo(decalVb);
    dg.aoFloor = false; dg.layerOffset = 0;
    const interiorChunks = [], wallColliders = [], obbColliders = [], doors = [], lights = [], spots = [], fireEmitters = [], pianoSpots = [], seats = [], hidingSpots = [], propAnchors = [];
    const bSpec = NS.BELFRY_SPEC || { cx: -28.0, cz: -60.0, floorY: 41.34 };
    let belfryPortal = { x: bSpec.cx + 2.35, y: 0.14, z: bSpec.cz - 2.35, label: '登临月影钟楼观景台' };
    const belfryReturnPortal = { x: bSpec.cx - 2.2, y: bSpec.floorY, z: bSpec.cz - 2.2, label: '返回钟楼底层工坊' };
    const debug = [];
    const typeCount = {};
    DOOR_RT = []; DOOR_FLOATS = 0;
    for (const b of list) {
      if (!b || b.enterable === false) continue;
      const rnd = mulberry32(hashStr(b.id) ^ 0x5bd1e995);
      const O = L2W(b, 0, 0, 0), X = L2W(b, 1, 0, 0), Z = L2W(b, 0, 0, 1);
      const ex = [X[0] - O[0], X[2] - O[2]], ez = [Z[0] - O[0], Z[2] - O[2]];
      g.setFrame(O, ex, ez); g.floorY = O[1]; g.layerOffset = INTERIOR_LAYER_FLAG; g.uvFn = null;
      dg.setFrame(O, ex, ez); dg.floorY = O[1]; dg.layerOffset = 0; dg.aoFloor = false; dg.uvFn = null;
      const room = new Room(b);
      g.setRoomAO(O, ex, ez, room.W, room.D, room.H, b.interiorType === 'glasshouse');
      collectHoles(room, b);
      keepOuts(room, b);
      const ctx = { g, dg, room, b, rnd, lights: [], fireEmitters: [], pianoSpots, seats, hidingSpots, propAnchors };
      const startV = vb.verts;
      const type = b.interiorType;
      const idx = (typeCount[type] = (typeCount[type] || 0) + 1) - 1;
      try {
        switch (type) {
          case 'nave': buildCathedral(ctx, rnd); break;
          case 'crypt': buildCrypt(ctx, rnd); break;
          case 'waiting_room': buildWaitingRoom(ctx, rnd); break;
          case 'lighthouse_room': buildLighthouseRoom(ctx, rnd); break;
          case 'glasshouse': buildGlasshouse(ctx, rnd); break;
          case 'abbey_chapel': buildAbbeyChapel(ctx, rnd); break;
          case 'asylum_ward': buildAsylumWing(ctx, rnd); break;
          case 'guardhouse': buildGuardhouse(ctx, rnd); break;
          case 'mask_shop': buildMaskShop(ctx, rnd); break;
          case 'apothecary': buildApothecary(ctx, rnd); break;
          case 'bacaro': buildBacaro(ctx, rnd); break;
          default: buildPalazzo(ctx, rnd); break;
        }
        g.setFrame(O, ex, ez); g.layerOffset = INTERIOR_LAYER_FLAG; g.uvFn = null;
        dg.setFrame(O, ex, ez); dg.layerOffset = 0; dg.aoFloor = false; dg.uvFn = null;
        buildWindowAtmosphere(ctx, rnd);
      } catch (err) {
        if (root.console) root.console.warn('[interiors] ' + b.id + ' failed: ' + (err && err.stack || err));
      }
      g.setFrame(O, ex, ez);
      const endV = vb.verts;
      // chunk AABB
      if (endV > startV) {
        const f = vb.f, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = startV * STRIDE; i < endV * STRIDE; i += STRIDE) {
          for (let k = 0; k < 3; k++) { const v = f[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
        }
        interiorChunks.push({ id: b.id, buildingId: b.id, start: startV, count: endV - startV, min: mn, max: mx });
      }
      const label = (LABELS[type] || ['室内'])[idx % (LABELS[type] || ['室内']).length];
      const toW = (x, z, y) => L2W(b, x, y || 0, z);
      // wall colliders: wall mid-planes with door gaps
      const t = room.t;
      for (const key of ['front', 'back', 'left', 'right']) {
        const wall = room.walls[key];
        const gaps = wall.holes.filter((h) => h.door).map((h) => [h.u0, h.u1]).sort((p, q) => p[0] - q[0]);
        let cur = wall.uMin - t;
        const segs = [];
        for (const gp of gaps) { if (gp[0] > cur + 0.01) segs.push([cur, gp[0]]); cur = Math.max(cur, gp[1]); }
        if (wall.uMax + t > cur + 0.01) segs.push([cur, wall.uMax + t]);
        for (const sg of segs) {
          const pa = wall.toB(sg[0], -t / 2), pb = wall.toB(sg[1], -t / 2);
          const A = toW(pa[0], pa[1]), B2 = toW(pb[0], pb[1]);
          wallColliders.push({ ax: A[0], az: A[2], bx: B2[0], bz: B2[2], thick: t, y0: O[1], y1: O[1] + room.H, buildingId: b.id, interior: true });
        }
      }
      // furniture OBBs
      for (const s of room.solids) {
        const c = toW(s.x, s.z);
        const ca = Math.cos(s.yaw), sa = Math.sin(s.yaw);
        const wx = ex[0] * ca - ez[0] * sa, wz = ex[1] * ca - ez[1] * sa;
        obbColliders.push({ cx: c[0], cz: c[2], hx: s.hx, hz: s.hz, yaw: Math.atan2(wz, wx), y0: O[1] + s.y0, y1: O[1] + s.y1, buildingId: b.id });
      }
      // lights (cap per building: warm chiaroscuro focal candle/lamp pools + overhead anchors)
      const cap = type === 'nave' ? 10 : 5;
      ctx.lights.sort((p, q) => (q.flicker ? 1.35 : 1.0) * q.radius * q.intensity - (p.flicker ? 1.35 : 1.0) * p.radius * p.intensity);
      for (const L of ctx.lights.slice(0, cap)) lights.push(L);
      for (const fe of ctx.fireEmitters) fireEmitters.push(fe);
      if (b.id === 'campanile') {
        const bp = toW(-2.35, -2.35, 0.02);
        belfryPortal = { x: bp[0], y: bp[1], z: bp[2], label: '登临月影钟楼观景台' };
      }
      // doors
      const inward = [-ez[0], -ez[1]];
      for (const h of room.walls.front.holes) {
        if (!h.door) continue;
        const d = h.door;
        const leaves = d.leaves === 2 ? 2 : 1;
        const style = GLASS_DOOR_TYPES[type] ? 'glass' : 'oak';
        const T = type === 'nave' ? 0.12 : 0.075;
        const tint = style === 'glass' ? (type === 'glasshouse' ? [0.05, 0.05, 0.06] : pick(rnd, [[0.08, 0.14, 0.10], [0.20, 0.08, 0.08], [0.16, 0.11, 0.07], [0.06, 0.07, 0.09]])) : [1, 1, 1];
        const leafRT = [], hinges = [];
        for (let li = 0; li < leaves; li++) {
          const lm = buildLeafMesh(h, li, leaves, style, T, tint);
          const hb = room.walls.front.toB(lm.uHinge, 0);
          const hw = toW(hb[0], hb[1]);
          // leaf direction (toward the opening centre) and thickness direction (toward the street)
          const dirB = li === 0 ? [-1, 0] : [1, 0];   // +u on the front wall is -x
          const a0 = [ex[0] * dirB[0] + ez[0] * dirB[1], ex[1] * dirB[0] + ez[1] * dirB[1]];
          const al = Math.hypot(a0[0], a0[1]) || 1; a0[0] /= al; a0[1] /= al;
          const n0 = [ez[0], ez[1]]; const nl = Math.hypot(n0[0], n0[1]) || 1; n0[0] /= nl; n0[1] /= nl;
          const r90 = [-a0[1], a0[0]];
          const swing = (r90[0] * inward[0] + r90[1] * inward[1]) > 0 ? 1 : -1;
          // mirrored basis -> pre-swap winding so world triangles stay CCW
          const det = a0[0] * n0[1] - a0[1] * n0[0];   // det[a, up, n] = a . (up x n)
          const local = lm.f;
          if (det < 0) {
            for (let i = 0; i < local.length; i += STRIDE * 3) {
              for (let k = 0; k < STRIDE; k++) { const tmp = local[i + STRIDE + k]; local[i + STRIDE + k] = local[i + 2 * STRIDE + k]; local[i + 2 * STRIDE + k] = tmp; }
            }
          }
          const lf = { local, hinge: [hw[0], O[1], hw[2]], a0, n0, swing, closed: null, width: lm.Wl, height: lm.Hl };
          lf.closed = new Float32Array(local.length);
          transformLeaf(lf, 0, lf.closed, 0);
          leafRT.push(lf);
          DOOR_FLOATS += local.length;
          hinges.push({ x: hw[0], z: hw[2], closedYaw: Math.atan2(a0[1], a0[0]), swing, width: lm.Wl });
        }
        DOOR_RT.push({ id: d.id, leafRT });
        const cB = room.walls.front.toB(-d.lx, 0), cW = toW(cB[0], cB[1]);
        const inP = toW(d.lx, room.D - 1.3), outP = toW(d.lx, b.depth / 2 + 1.3);
        doors.push({
          id: d.id, buildingId: b.id, interiorType: type, label,
          hingeX: hinges[0].x, hingeZ: hinges[0].z, y0: O[1], width: d.width, height: d.height,
          closedYaw: hinges[0].closedYaw, swing: hinges[0].swing, leaves, hinges,
          leafWidth: hinges[0].width, thickness: T, cx: cW[0], cz: cW[2], nx: inward[0], nz: inward[1],
          inX: inP[0], inZ: inP[2], outX: outP[0], outZ: outP[2],
          bashedCooldown: 0.0
        });
      }
      // hero spots (y = floorY + 0.02 so game_app third-person spawn stands cleanly on the floor, with camera boom clear!)
      const d0 = (b.doors && b.doors[0]) || { lx: 0 };
      const mk = (id, lx, lz, tx, tz, pitch, yOff) => {
        const p = toW(lx, lz, yOff === undefined ? 0.02 : yOff), q = toW(tx, tz, 0.02);
        const dx = q[0] - p[0], dz = q[2] - p[2];
        spots.push({ id, buildingId: b.id, x: p[0], y: p[1], z: p[2], yaw: Math.atan2(dx, -dz), pitch: pitch || 0, floorY: O[1] });
      };
      const sid = SPOT_NAMES[type];
      if (type === 'nave') {
        mk('cathedral_in', 0, room.D - 5.2, 0, -room.D, 0.08);
        mk('cathedral_altar', 0.4, -room.D + 11.2, 0, -room.D + 1.0, 0.06);
        mk('cathedral_vault', 0, 2.5, 0, -10.0, 0.42);
      } else {
        const lz = clamp(room.D - 2.6, -0.2, room.D * 0.48);
        if (sid && idx === 0) mk(sid, d0.lx * 0.4, lz, 0, -room.D, 0.03);
        mk('in_' + b.id, d0.lx * 0.4, lz, 0, -room.D, 0.03);
      }
      debug.push({ id: b.id, type, W: room.W, D: room.D, H: room.H, items: room.items, keep: room.keep, solids: room.solids, verts: endV - startV, doors: (b.doors || []).map((d) => ({ lx: d.lx, width: d.width })) });
    }
    const interiorVerts = vb.f.slice(0, vb.n);
    const decalVerts = decalVb.f.slice(0, decalVb.n);
    NS.doorVertFloatsMax = DOOR_FLOATS;
    NS._interiorDebug = debug;
    if (!NS._EXTERIOR_SEAT_ANCHORS) NS._EXTERIOR_SEAT_ANCHORS = Array.isArray(NS.SEAT_ANCHORS) ? NS.SEAT_ANCHORS.slice() : [];
    if (!NS._EXTERIOR_HIDING_ANCHORS) NS._EXTERIOR_HIDING_ANCHORS = Array.isArray(NS.HIDING_SPOT_ANCHORS) ? NS.HIDING_SPOT_ANCHORS.slice() : [];
    if (!NS._EXTERIOR_PROP_ANCHORS) NS._EXTERIOR_PROP_ANCHORS = Array.isArray(NS.PROP_ANCHORS) ? NS.PROP_ANCHORS.slice() : [];
    NS.SEAT_ANCHORS = NS._EXTERIOR_SEAT_ANCHORS.concat(seats);
    NS.HIDING_SPOT_ANCHORS = NS._EXTERIOR_HIDING_ANCHORS.concat(hidingSpots);
    NS.PROP_ANCHORS = NS._EXTERIOR_PROP_ANCHORS.concat(propAnchors);
    const ms = nowMs() - t0;
    return {
      interiorVerts, interiorChunks, decalVerts, wallColliders, obbColliders, doors, lights, spots,
      fireEmitters, pianoSpots, belfryPortal, belfryReturnPortal,
      seats, hidingSpots, propAnchors,
      doorVertFloatsMax: DOOR_FLOATS,
      stats: { verts: interiorVerts.length / STRIDE, decalVerts: decalVerts.length / STRIDE, buildings: interiorChunks.length, doors: doors.length, doorVerts: DOOR_FLOATS / STRIDE, lights: lights.length, fireEmitters: fireEmitters.length, pianoSpots: pianoSpots.length, seats: seats.length, hidingSpots: hidingSpots.length, propAnchors: propAnchors.length, buildMs: ms }
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);


