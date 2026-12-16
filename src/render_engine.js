// ===== MODULE: render_engine.js =====
(function (global) {
  'use strict';

  const NOCTURNE = (global.NOCTURNE = global.NOCTURNE || {});

  // ---------------------------------------------------------------------------
  // Math, Frustum Culling & Deterministic PRNG Utilities
  // ---------------------------------------------------------------------------
  function makeRng(seed) {
    let s = seed >>> 0;
    return function next() {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function clamp(v, lo, hi) {
    if (!Number.isFinite(v)) return lo;
    return v < lo ? lo : v > hi ? hi : v;
  }

  function finiteOr(v, fallback) {
    return (typeof v === 'number' && Number.isFinite(v)) ? v : fallback;
  }

  function v3Norm(out, x, y, z) {
    const len = Math.hypot(x, y, z);
    if (!(len > 1e-6) || !Number.isFinite(len)) {
      out[0] = 0;
      out[1] = 1;
      out[2] = 0;
      return out;
    }
    out[0] = x / len;
    out[1] = y / len;
    out[2] = z / len;
    return out;
  }

  function mat4Mul(out, a, b) {
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4];
      const b1 = b[c * 4 + 1];
      const b2 = b[c * 4 + 2];
      const b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  }

  function mat4Perspective(out, fovyRad, aspect, near, far) {
    const safeFov = clamp(finiteOr(fovyRad, 0.95), 0.10, 2.45);
    const safeAspect = clamp(finiteOr(aspect, 1.777), 0.05, 20.0);
    const safeNear = clamp(finiteOr(near, 0.15), 0.02, 10.0);
    const safeFar = Math.max(safeNear + 10.0, finiteOr(far, 4800.0));
    const f = 1.0 / Math.tan(safeFov * 0.5);
    const invRange = 1.0 / (safeNear - safeFar);
    out.fill(0);
    out[0] = f / safeAspect;
    out[5] = f;
    out[10] = (safeFar + safeNear) * invRange;
    out[11] = -1.0;
    out[14] = 2.0 * safeFar * safeNear * invRange;
    return out;
  }

  function mat4Ortho(out, l, r, b, t, n, f) {
    out.fill(0);
    const dx = finiteOr(r - l, 2.0);
    const dy = finiteOr(t - b, 2.0);
    const dz = finiteOr(f - n, 2.0);
    const safeDx = Math.abs(dx) > 1e-5 ? dx : 2.0;
    const safeDy = Math.abs(dy) > 1e-5 ? dy : 2.0;
    const safeDz = Math.abs(dz) > 1e-5 ? dz : 2.0;
    const sl = finiteOr(l, -1.0), sr = finiteOr(r, 1.0);
    const sb = finiteOr(b, -1.0), st = finiteOr(t, 1.0);
    const sn = finiteOr(n, -1.0), sf = finiteOr(f, 1.0);
    out[0] = 2.0 / safeDx;
    out[5] = 2.0 / safeDy;
    out[10] = -2.0 / safeDz;
    out[12] = -(sr + sl) / safeDx;
    out[13] = -(st + sb) / safeDy;
    out[14] = -(sf + sn) / safeDz;
    out[15] = 1.0;
    return out;
  }

  function mat4LookAt(out, eye, target, up, basisOut) {
    const ex = finiteOr(eye && eye[0], 0.0);
    const ey = finiteOr(eye && eye[1], 1.7);
    const ez = finiteOr(eye && eye[2], 0.0);
    const tx = finiteOr(target && target[0], ex);
    const ty = finiteOr(target && target[1], ey);
    const tz = finiteOr(target && target[2], ez - 1.0);
    const upX = finiteOr(up && up[0], 0.0);
    const upY = finiteOr(up && up[1], 1.0);
    const upZ = finiteOr(up && up[2], 0.0);

    let fx = tx - ex;
    let fy = ty - ey;
    let fz = tz - ez;
    const fLen = Math.hypot(fx, fy, fz);
    if (!(fLen > 1e-6) || !Number.isFinite(fLen)) {
      fx = 0.0; fy = 0.0; fz = -1.0;
    } else {
      fx /= fLen; fy /= fLen; fz /= fLen;
    }

    let rx = fy * upZ - fz * upY;
    let ry = fz * upX - fx * upZ;
    let rz = fx * upY - fy * upX;
    let rLen = Math.hypot(rx, ry, rz);
    if (!(rLen > 1e-5) || !Number.isFinite(rLen)) {
      // Forward is collinear with up vector: pick perpendicular horizontal axis and Gram-Schmidt orthogonalize
      if (Math.abs(fx) < 0.9) { rx = 1.0; ry = 0.0; rz = 0.0; }
      else { rx = 0.0; ry = 0.0; rz = 1.0; }
      const d = rx * fx + ry * fy + rz * fz;
      rx -= fx * d; ry -= fy * d; rz -= fz * d;
      rLen = Math.hypot(rx, ry, rz) || 1.0;
    }
    rx /= rLen; ry /= rLen; rz /= rLen;

    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    out[0] = rx;  out[4] = ry;  out[8]  = rz;  out[12] = -(rx * ex + ry * ey + rz * ez);
    out[1] = ux;  out[5] = uy;  out[9]  = uz;  out[13] = -(ux * ex + uy * ey + uz * ez);
    out[2] = -fx; out[6] = -fy; out[10] = -fz; out[14] =  (fx * ex + fy * ey + fz * ez);
    out[3] = 0;   out[7] = 0;   out[11] = 0;   out[15] = 1;

    if (basisOut) {
      basisOut.right[0] = rx; basisOut.right[1] = ry; basisOut.right[2] = rz;
      basisOut.up[0]    = ux; basisOut.up[1]    = uy; basisOut.up[2]    = uz;
      basisOut.fwd[0]   = fx; basisOut.fwd[1]   = fy; basisOut.fwd[2]   = fz;
    }
    return out;
  }

  function mat4Invert(out, m) {
    const a00 = m[0],  a01 = m[1],  a02 = m[2],  a03 = m[3];
    const a10 = m[4],  a11 = m[5],  a12 = m[6],  a13 = m[7];
    const a20 = m[8],  a21 = m[9],  a22 = m[10], a23 = m[11];
    const a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];

    const b00 = a00 * a11 - a01 * a10;
    const b01 = a00 * a12 - a02 * a10;
    const b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11;
    const b04 = a01 * a13 - a03 * a11;
    const b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30;
    const b07 = a20 * a32 - a22 * a30;
    const b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31;
    const b10 = a21 * a33 - a23 * a31;
    const b11 = a22 * a33 - a23 * a32;

    let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!(Math.abs(det) >= 1e-10) || !Number.isFinite(det)) {
      out.fill(0); out[0] = out[5] = out[10] = out[15] = 1;
      return out;
    }
    det = 1.0 / det;

    out[0]  = (a11 * b11 - a12 * b10 + a13 * b09) * det;
    out[1]  = (a02 * b10 - a01 * b11 - a03 * b09) * det;
    out[2]  = (a31 * b05 - a32 * b04 + a33 * b03) * det;
    out[3]  = (a22 * b04 - a21 * b05 - a23 * b03) * det;
    out[4]  = (a12 * b08 - a10 * b11 - a13 * b07) * det;
    out[5]  = (a00 * b11 - a02 * b08 + a03 * b07) * det;
    out[6]  = (a32 * b02 - a30 * b05 - a33 * b01) * det;
    out[7]  = (a20 * b05 - a22 * b02 + a23 * b01) * det;
    out[8]  = (a10 * b10 - a11 * b08 + a13 * b06) * det;
    out[9]  = (a01 * b08 - a00 * b10 - a03 * b06) * det;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
    out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
    out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
    out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
    return out;
  }

  // Gribb-Hartmann 6-plane frustum extraction (column-major VP matrix -> 24 floats, zero GC)
  function extractFrustumPlanes(out, m) {
    const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    const m4 = m[4], m5 = m[5], m6 = m[6], m7 = m[7];
    const m8 = m[8], m9 = m[9], m10 = m[10], m11 = m[11];
    const m12 = m[12], m13 = m[13], m14 = m[14], m15 = m[15];
    const normPlane = (idx, px, py, pz, pw) => {
      const len = Math.hypot(px, py, pz);
      if (len > 1e-6 && Number.isFinite(len) && Number.isFinite(pw)) {
        const inv = 1.0 / len;
        out[idx] = px * inv; out[idx + 1] = py * inv; out[idx + 2] = pz * inv; out[idx + 3] = pw * inv;
      } else {
        out[idx] = 0.0; out[idx + 1] = 0.0; out[idx + 2] = 0.0; out[idx + 3] = 1e6;
      }
    };
    normPlane(0,  m3 + m0, m7 + m4, m11 + m8,  m15 + m12);
    normPlane(4,  m3 - m0, m7 - m4, m11 - m8,  m15 - m12);
    normPlane(8,  m3 + m1, m7 + m5, m11 + m9,  m15 + m13);
    normPlane(12, m3 - m1, m7 - m5, m11 - m9,  m15 - m13);
    normPlane(16, m3 + m2, m7 + m6, m11 + m10, m15 + m14);
    normPlane(20, m3 - m2, m7 - m6, m11 - m10, m15 - m14);
    return out;
  }

  function aabbInFrustum(planes, min, max) {
    const x0 = min[0], y0 = min[1], z0 = min[2];
    const x1 = max[0], y1 = max[1], z1 = max[2];
    for (let i = 0; i < 24; i += 4) {
      const nx = planes[i], ny = planes[i + 1], nz = planes[i + 2], d = planes[i + 3];
      const px = nx >= 0 ? x1 : x0;
      const py = ny >= 0 ? y1 : y0;
      const pz = nz >= 0 ? z1 : z0;
      if (nx * px + ny * py + nz * pz + d < -0.05) return false;
    }
    return true;
  }

  function sphereInFrustum(planes, x, y, z, r) {
    for (let i = 0; i < 24; i += 4) {
      if (planes[i] * x + planes[i + 1] * y + planes[i + 2] * z + planes[i + 3] < -r) {
        return false;
      }
    }
    return true;
  }

  function aabbDistSq(camPos, min, max) {
    const cx = clamp(camPos[0], min[0], max[0]);
    const cy = clamp(camPos[1], min[1], max[1]);
    const cz = clamp(camPos[2], min[2], max[2]);
    const dx = camPos[0] - cx, dy = camPos[1] - cy, dz = camPos[2] - cz;
    return dx * dx + dy * dy + dz * dz;
  }

  function halton(idx, base) {
    let f = 1.0, r = 0.0, i = idx;
    while (i > 0) {
      f /= base;
      r += f * (i % base);
      i = Math.floor(i / base);
    }
    return r;
  }

  const HALTON_16 = [];
  for (let i = 1; i <= 16; i++) {
    HALTON_16.push([halton(i, 2) - 0.5, halton(i, 3) - 0.5]);
  }

  // ---------------------------------------------------------------------------
  // Quality Presets (Medium / High / Ultra Extreme 3A)
  // ---------------------------------------------------------------------------
  const QUALITY_PRESETS = {
    medium: {
      dprCap: 1.0,
      shadowRes: 1024,
      shadowFarRes: 1024,
      reflScale: 0.30,
      rainCount: 8500,
      rainCurtainCount: 28,
      splashCount: 1600,
      petalCount: 2400,
      emberCount: 1200,
      mistCount: 104,
      bloomMips: 3,
      pcfMode: 0,
      pomSteps: 0,
      ssaoTaps: 6,
      ssrSteps: 10,
      godRaySteps: 8,
      useTaa: false,
      taaLen: 8,
      contactSteps: 0,
      maxLights: 16
    },
    high: {
      dprCap: 1.10,
      shadowRes: 2048,
      shadowFarRes: 1536,
      reflScale: 0.30,
      rainCount: 13500,
      rainCurtainCount: 40,
      splashCount: 2400,
      petalCount: 4600,
      emberCount: 2200,
      mistCount: 144,
      bloomMips: 3,
      pcfMode: 0,
      pomSteps: 4,
      ssaoTaps: 6,
      ssrSteps: 12,
      godRaySteps: 8,
      useTaa: true,
      taaLen: 8,
      contactSteps: 4,
      maxLights: 16
    },
    ultra: {
      dprCap: 1.12,
      shadowRes: 2048,
      shadowFarRes: 1536,
      reflScale: 0.30,
      rainCount: 13500,
      rainCurtainCount: 40,
      splashCount: 2400,
      petalCount: 4600,
      emberCount: 2200,
      mistCount: 144,
      bloomMips: 3,
      pcfMode: 1,
      pomSteps: 4,
      ssaoTaps: 6,
      ssrSteps: 12,
      godRaySteps: 8,
      useTaa: true,
      taaLen: 10,
      contactSteps: 4,
      maxLights: 16
    }
  };

  const MAX_LIGHTS = 32;
  const MAX_CONES = 192;
  const MAX_FIRES = 64;
  const VERTEX_FLOATS = 18;
  const VERTEX_STRIDE = VERTEX_FLOATS * 4;
  const MOON_DIR = v3Norm(new Float32Array(3), 0.42, 0.52, -0.74);

  // Dynamic full-world Sky-Occlusion Map defaults: covers >= [-860, +860] in XZ (1,680m+ map), [-30, +119] in Y
  const DEFAULT_SKY_OCC_HALF = 860.0;
  const SKY_OCC_TOP_Y = 119.0;
  const SKY_OCC_RANGE_Y = 149.0;

  // ---------------------------------------------------------------------------
  // Shader Compiler & Uniform Location Cache (zero per-frame lookup)
  // ---------------------------------------------------------------------------
  function compileShader(gl, type, source, label) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'unknown compile error';
      const numbered = source
        .split('\n')
        .map((ln, idx) => String(idx + 1).padStart(3, ' ') + ': ' + ln)
        .join('\n');
      gl.deleteShader(sh);
      throw new Error('[NocturneRender] Shader compile failed (' + label + '):\n' + log + '\n' + numbered);
    }
    return sh;
  }

  function createProgram(gl, label, vertSrc, fragSrc, uniformNames) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, label + '.vs');
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, label + '.fs');
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog) || 'unknown link error';
      gl.deleteProgram(prog);
      throw new Error('[NocturneRender] Program link failed (' + label + '):\n' + log);
    }
    const u = Object.create(null);
    for (let i = 0; i < uniformNames.length; i++) {
      const name = uniformNames[i];
      let loc = gl.getUniformLocation(prog, name);
      if (loc === null) loc = gl.getUniformLocation(prog, name + '[0]');
      u[name] = loc;
    }
    return { prog, u };
  }

  // ---------------------------------------------------------------------------
  // Shared GLSL Safe-Math & NaN/Inf/FP16-Overflow Armor (Safari WebKit Metal safe)
  // ---------------------------------------------------------------------------
  const SAFE_MATH_GLSL = `
float safeSq(float x) {
  return x * x;
}
float safePow(float x, float y) {
  return (!(x > 0.0)) ? 0.0 : pow(x, y);
}
vec3 safePow3(vec3 v, vec3 e) {
  return vec3(safePow(v.r, e.r), safePow(v.g, e.g), safePow(v.b, e.b));
}
float safeAtan2(float y, float x) {
  return (abs(x) + abs(y) > 1e-6) ? atan(y, x) : 0.0;
}
vec3 safeNorm3(vec3 v, vec3 fb) {
  float l2 = dot(v, v);
  return (l2 > 1e-8) ? (v * inversesqrt(l2)) : fb;
}
vec2 safeNorm2(vec2 v, vec2 fb) {
  float l2 = dot(v, v);
  return (l2 > 1e-8) ? (v * inversesqrt(l2)) : fb;
}
float sanitizeFloat(float x, float fb, float lo, float hi) {
  if (!(x == x) || isnan(x) || isinf(x)) return fb;
  return clamp(x, lo, hi);
}
vec3 sanitizeHdr3(vec3 c, float maxVal) {
  float r = (!(c.r == c.r) || isnan(c.r) || isinf(c.r)) ? 0.0 : c.r;
  float g = (!(c.g == c.g) || isnan(c.g) || isinf(c.g)) ? 0.0 : c.g;
  float b = (!(c.b == c.b) || isnan(c.b) || isinf(c.b)) ? 0.0 : c.b;
  return clamp(vec3(r, g, b), vec3(0.0), vec3(maxVal));
}
`;

  // ---------------------------------------------------------------------------
  // Shared GLSL Sky-Occlusion Helper Snippet (camera-centered origin & dynamic Conservatory bounds)
  // ---------------------------------------------------------------------------
  const SKY_OCC_GLSL = `
uniform vec2 uSkyOccOriginXZ;
uniform float uSkyOccSpan;
uniform vec4 uConservatoryBounds;
float sampleRoofY(sampler2D skyOccTex, vec2 xz) {
  vec2 suv = (xz - uSkyOccOriginXZ) / vec2(uSkyOccSpan, -uSkyOccSpan) + 0.5;
  if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) return -999.0;
  float d = texture(skyOccTex, suv).r;
  if (d >= 0.9995) return -999.0;
  return ${SKY_OCC_TOP_Y.toFixed(1)} - d * ${SKY_OCC_RANGE_Y.toFixed(1)};
}
bool inConservatoryVolume(vec3 wp) {
  return abs(wp.x - uConservatoryBounds.x) < uConservatoryBounds.z
      && abs(wp.z - uConservatoryBounds.y) < uConservatoryBounds.w
      && wp.y < 19.0;
}
`;

  // ---------------------------------------------------------------------------
  // GLSL ES 3.00 Shaders
  // ---------------------------------------------------------------------------
  const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

  // Pass 1 & Init Sky-Occlusion: Depth-only Vertex/Fragment Shader (with zero-overhead optional char-atlas alpha-test on dynVerts!)
  const SHADOW_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 3) in vec2 aUv;
layout(location = 4) in vec2 aMatAo;
uniform mat4 uLightVP;
uniform float uHasCharAlpha;
out vec2 vUv;
out float vAlphaMask;
void main() {
  vUv = aUv;
  float alphaMask = 0.0;
  if (uHasCharAlpha > 0.5) {
    float rawL = floor(aMatAo.x + 0.5);
    if (rawL > 63.5) {
      float rem = rawL - 64.0;
      float sub = rem - step(31.5, rem) * 32.0;
      alphaMask = step(2.5, sub) * step(sub, 4.5);
    }
  }
  vAlphaMask = alphaMask;
  gl_Position = uLightVP * vec4(aPos, 1.0);
}
`;

  const SHADOW_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in float vAlphaMask;
uniform sampler2D uCharAtlasAlbedo;
void main() {
  if (vAlphaMask > 0.5) {
    if (texture(uCharAtlasAlbedo, vUv).a < 0.36) discard;
  }
}
`;

  // Atmospheric Night Sky Dome (MRT compatible: alpha=0 static, normalRough.a=1.0 sky)
  const SKY_VS = `#version 300 es
precision highp float;
out vec2 vNdc;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
  vNdc = p;
  gl_Position = vec4(p, 1.0, 1.0);
}
`;

  const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragNormalRough;

uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform vec3 uCamPos;
uniform float uTanHalfFov;
uniform float uAspect;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uSkyZenith;
uniform vec3 uSkyMid;
uniform vec3 uSkyHorizon;
uniform vec3 uFogTint;
uniform float uTime;
uniform float uWeather;
uniform float uBass;
uniform float uCloudCover;
uniform float uCloudParting;
uniform float uMoonGlow;
uniform vec2 uWindVec;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform float uLightningSeed;
uniform float uLightningAge;
uniform float uFogBoost;
uniform float uStoryDark;

${SAFE_MATH_GLSL}

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float cloudFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.07 + vec2(13.1, 7.7);
    amp *= 0.48;
  }
  return v;
}

float hgMoonPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / max(4.0 * 3.14159265 * safePow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.04), 1.5), 1e-4);
}

float sdSegment2D(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

// Evaluates 5-segment jagged fractal main lightning channel + 3 downward forks on strike tangent plane.
// Returns vec2(minMainDist, minForkDist).
vec2 evalFractalLightning(vec2 bCoord, float elevBot, float elevTop, float seed, float age) {
  float span = max(elevTop - elevBot, 0.25);
  float jagAmp = 0.052;

  // Deterministic 6 vertices of the 5-segment piecewise main channel
  vec2 pts[6];
  pts[0] = vec2((hash11(seed * 1.13 + 0.7) - 0.5) * 0.14, elevTop);
  pts[1] = vec2((hash11(seed * 2.37 + 1.9) - 0.5) * jagAmp * 2.1, mix(elevTop, elevBot, 0.20));
  pts[2] = vec2((hash11(seed * 3.71 + 3.1) - 0.5) * jagAmp * 2.3, mix(elevTop, elevBot, 0.40));
  pts[3] = vec2((hash11(seed * 5.09 + 4.3) - 0.5) * jagAmp * 2.0, mix(elevTop, elevBot, 0.60));
  pts[4] = vec2((hash11(seed * 6.47 + 5.7) - 0.5) * jagAmp * 1.4, mix(elevTop, elevBot, 0.80));
  pts[5] = vec2(0.0, elevBot);

  // Micro fractal jitter perpendicular to channel along elevation
  float microJag = (vnoise(vec2(bCoord.y * 44.0 + age * 2.0, seed * 7.3)) - 0.5) * 0.011
                 + (vnoise(vec2(bCoord.y * 118.0, seed * 13.7)) - 0.5) * 0.0045;
  vec2 q = vec2(bCoord.x + microJag, bCoord.y);

  float minMain = 1e4;
  for (int i = 0; i < 5; i++) {
    minMain = min(minMain, sdSegment2D(q, pts[i], pts[i + 1]));
  }

  // Downward fork 1 from pts[1] (3 segments)
  float dir1 = hash11(seed * 8.11) > 0.5 ? 1.0 : -1.0;
  vec2 f1a = pts[1] + vec2(dir1 * (0.045 + hash11(seed * 9.3) * 0.04), -span * 0.12);
  vec2 f1b = f1a + vec2(dir1 * (0.040 + hash11(seed * 10.7) * 0.035), -span * 0.13);
  vec2 f1c = f1b + vec2(dir1 * (0.025 + hash11(seed * 11.9) * 0.035), -span * 0.11);
  float minFork = sdSegment2D(q, pts[1], f1a);
  minFork = min(minFork, sdSegment2D(q, f1a, f1b));
  minFork = min(minFork, sdSegment2D(q, f1b, f1c));

  // Sub-twig off fork 1
  vec2 f1t = f1a + vec2(-dir1 * 0.038, -span * 0.09);
  minFork = min(minFork, sdSegment2D(q, f1a, f1t));

  // Downward fork 2 from pts[2] (2 segments, opposite side)
  float dir2 = -dir1;
  vec2 f2a = pts[2] + vec2(dir2 * (0.048 + hash11(seed * 14.1) * 0.042), -span * 0.13);
  vec2 f2b = f2a + vec2(dir2 * (0.038 + hash11(seed * 15.7) * 0.035), -span * 0.12);
  minFork = min(minFork, sdSegment2D(q, pts[2], f2a));
  minFork = min(minFork, sdSegment2D(q, f2a, f2b));

  // Downward fork 3 from pts[3] (2 segments)
  float dir3 = hash11(seed * 17.3) > 0.5 ? 1.0 : -1.0;
  vec2 f3a = pts[3] + vec2(dir3 * (0.034 + hash11(seed * 18.9) * 0.032), -span * 0.10);
  vec2 f3b = f3a + vec2(dir3 * (0.024 + hash11(seed * 20.1) * 0.028), -span * 0.09);
  minFork = min(minFork, sdSegment2D(q, pts[3], f3a));
  minFork = min(minFork, sdSegment2D(q, f3a, f3b));

  return vec2(minMain, minFork);
}

void main() {
  vec3 dir = safeNorm3(
    uCamFwd +
    uCamRight * (vNdc.x * uAspect * uTanHalfFov) +
    uCamUp * (vNdc.y * uTanHalfFov),
    vec3(0.0, 0.15, -0.988)
  );

  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  float sunVis = clamp(dayF + duskF, 0.0, 1.0);
  float nightF = clamp(1.0 - sunVis, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));

  float upT = clamp(dir.y, 0.0, 1.0);
  float storyDark = clamp(uStoryDark, 0.0, 1.0) * nightF;
  float storySkyMul = mix(1.0, 0.07, storyDark);
  float storyMoonVis = 1.0 - smoothstep(0.12, 0.70, storyDark);
  float moonGlowScale = clamp(uMoonGlow, 0.15, 2.5) * storyMoonVis;
  float clearNight = clamp((1.0 - clamp(uCloudCover, 0.0, 1.0)) * clamp(uCloudParting, 0.0, 1.0), 0.0, 1.0) * storyMoonVis;
  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);

  // Smooth multi-stop sky gradient (Deep obsidian-Prussian midnight at Night; directional Rayleigh + Golden-Hour sunset in Day/Dusk!)
  vec3 nightZenith = mix(vec3(0.0016, 0.0038, 0.0125), vec3(0.0018, 0.0052, 0.0205), clearNight) * storySkyMul;
  vec3 nightMid = mix(vec3(0.0055, 0.0118, 0.0300), vec3(0.0058, 0.0155, 0.0440), clearNight) * storySkyMul;
  vec3 nightHorizon = mix(vec3(0.0125, 0.0200, 0.0390), vec3(0.0115, 0.0220, 0.0480), clearNight) * storySkyMul;
  vec2 dirXZ = safeNorm2(dir.xz, vec2(0.0, -1.0));
  vec2 celXZ = safeNorm2(celDir.xz, vec2(0.0, -1.0));
  float sunAzim = clamp(dot(dirXZ, celXZ) * 0.5 + 0.5, 0.0, 1.0);
  vec3 duskHorizDir = mix(vec3(0.24, 0.23, 0.38), vec3(1.12, 0.46, 0.19), safePow(sunAzim, 1.45));
  vec3 effectiveHorizon = mix(uSkyHorizon, duskHorizDir, duskF);
  vec3 zenithCol = mix(nightZenith, uSkyZenith, sunVis);
  vec3 midSkyCol = mix(nightMid, uSkyMid, sunVis);
  vec3 horizonCol = mix(nightHorizon, effectiveHorizon, sunVis);
  vec3 sky = mix(horizonCol, midSkyCol, smoothstep(0.0, mix(0.44, 0.34, duskF), upT));
  sky = mix(sky, zenithCol, smoothstep(mix(0.24, 0.20, duskF), mix(0.94, 0.86, duskF), upT));

  // Faint warm city horizon glow silhouettes rooftops dimly even during Story Mode storm darkness (attenuated in Day)
  float cityBand = exp(-abs(dir.y - 0.014) * 8.2);
  sky += vec3(0.026, 0.015, 0.007) * cityBand * (0.65 + 0.35 * sin(dir.x * 2.4 + 0.5)) * (1.0 - fogSurge * 0.65) * mix(1.0, 0.32, storyDark) * mix(1.0, 0.12, dayF) * mix(1.0, 0.55, duskF);

  float moonCos = clamp(dot(dir, celDir), -1.0, 1.0);
  float moonDot = max(moonCos, 0.0);
  float hgScatter = hgMoonPhase(moonCos, 0.58);

  // Dusk golden-hour azimuthal sunset fan + Belt-of-Venus anti-solar rose-violet + Day Mediterranean Rayleigh horizon
  float duskHorizon = exp(-max(dir.y, -0.04) * 4.6);
  float duskCloudClear = 1.0 - clamp(uCloudCover, 0.0, 1.0) * 0.36;
  sky += vec3(1.52, 0.60, 0.16) * safePow(moonDot, 2.4) * duskHorizon * duskF * duskCloudClear;
  sky += vec3(0.46, 0.20, 0.32) * safePow(sunAzim, 1.8) * exp(-abs(dir.y - 0.11) * 6.5) * duskF * duskCloudClear;
  sky += vec3(0.22, 0.16, 0.32) * safePow(1.0 - sunAzim, 1.8) * exp(-abs(dir.y - 0.06) * 8.5) * duskF;
  sky += vec3(0.22, 0.32, 0.44) * exp(-max(dir.y, 0.0) * 4.4) * dayF;

  // Astronomical full-moon atmospheric corona (Night) + Solar Mie glow (Day/Dusk)
  sky += vec3(0.024, 0.048, 0.105) * safePow(moonDot, 7.0) * moonGlowScale * nightF;
  sky += vec3(0.11, 0.17, 0.30) * safePow(moonDot, 30.0) * moonGlowScale * nightF;
  sky += vec3(0.38, 0.46, 0.66) * safePow(moonDot, 128.0) * (0.72 + 0.36 * moonGlowScale) * storyMoonVis * nightF;

  float haloAngle = acos(clamp(moonCos, -0.999999, 0.999999));
  float haloRing = exp(-safeSq((haloAngle - 0.23) * 14.5));
  sky += mix(vec3(0.022, 0.036, 0.068), vec3(0.040, 0.048, 0.072), clearNight) * haloRing * (0.35 + 0.65 * moonGlowScale) * storyMoonVis * nightF;

  if (sunVis > 0.005) {
    float sunCloudAtten = 1.0 - clamp(uCloudCover, 0.0, 1.0) * 0.45;
    vec3 sunGlow = uCelestialColor * (0.045 * safePow(moonDot, 4.0) + 0.16 * safePow(moonDot, 28.0) + 0.45 * safePow(moonDot, 160.0));
    sky += sunGlow * sunVis * sunCloudAtten;
  }

  // Crisp zenith starfield revealed through parted storm clouds (Night only, hidden in Day/Dusk & Story Mode storm cover)
  float starField = 0.0;
  vec3 starCol = vec3(0.0);
  if (dir.y > 0.04 && storyMoonVis > 0.02 && nightF > 0.02) {
    vec2 starCoord = dir.xz / (dir.y + 0.18) * 98.0;
    vec2 cell = floor(starCoord);
    vec2 f = fract(starCoord) - 0.5;
    float rnd = hash21(cell);
    if (rnd > mix(0.968, 0.954, clearNight)) {
      vec2 jitter = vec2(hash21(cell + 17.3), hash21(cell + 43.1)) - 0.5;
      float d = length(f - jitter * 0.62);
      float twinkle = 0.65 + 0.35 * sin(uTime * (2.2 + rnd * 4.0) + rnd * 62.0);
      float star = smoothstep(0.105, 0.01, d) * twinkle * smoothstep(0.04, 0.24, dir.y);
      star *= smoothstep(0.988, 0.92, moonDot) * storyMoonVis * nightF;
      starField = star;
      starCol = mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.92, 0.80), fract(rnd * 37.0)) * star * (0.85 + 0.50 * clearNight);
    }
  }

  // Crisp Astronomical Full Moon Disc (Night) or Luminous Solar Disc (Day/Dusk)
  const float moonRad = 0.056;
  if (haloAngle < moonRad * 1.15 && storyMoonVis > 0.02 && nightF > 0.02) {
    vec3 mRef = abs(celDir.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
    vec3 mRight = safeNorm3(cross(mRef, celDir), vec3(1.0, 0.0, 0.0));
    vec3 mUp = cross(celDir, mRight);
    vec2 mUv = vec2(dot(dir, mRight), dot(dir, mUp)) / moonRad;
    float r2 = dot(mUv, mUv);
    if (r2 < 1.0) {
      float edgeMask = smoothstep(1.0, 0.952, r2) * storyMoonVis * nightF;
      float limb = mix(0.68, 1.0, sqrt(max(1.0 - r2, 0.0)));
      float maria = cloudFbm(mUv * 2.6 + vec2(1.4, -0.8));
      float detail = cloudFbm(mUv * 8.4 + vec2(-3.2, 2.1));
      float craters = smoothstep(0.40, 0.76, detail);
      float tychoRay = exp(-length(mUv - vec2(0.18, -0.44)) * 5.5) * 0.16;
      float albedo = mix(0.56, 1.10, smoothstep(0.30, 0.68, maria)) * mix(0.88, 1.06, craters) + tychoRay;
      vec3 moonTint = mix(vec3(2.65, 2.88, 3.35), vec3(3.15, 3.22, 3.38), clearNight);
      vec3 moonCol = moonTint * albedo * limb * mix(0.85, 1.24, clamp((moonGlowScale - 0.5) * 0.8, 0.0, 1.0));
      sky = mix(sky, moonCol, edgeMask);
    }
  }
  float sunRad = mix(0.036, 0.048, duskF);
  if (haloAngle < sunRad * 1.35 && sunVis > 0.02) {
    float sr = haloAngle / sunRad;
    float sunDisc = smoothstep(1.04, 0.90, sr);
    float sunLimb = mix(0.74, 1.0, sqrt(max(1.0 - min(sr * sr, 1.0), 0.0)));
    vec3 sunCore = uCelestialColor * mix(2.2, 2.7, dayF) * sunLimb;
    sky = mix(sky, max(sky, sunCore), sunDisc * sunVis * (1.0 - clamp(uCloudCover, 0.0, 1.0) * 0.65));
  }

  vec3 lVec = uLightningPos - uCamPos;
  vec3 lDir = lVec / max(length(lVec), 0.1);
  float lDot = max(dot(dir, lDir), 0.0);

  // Pre-evaluate fractal lightning geometry on strike vertical plane when active
  bool hasLightning = (uLightningFlash > 0.005);
  vec2 boltDist = vec2(1e4);
  float elev = asin(clamp(dir.y, -0.999999, 0.999999));
  float elevBot = 0.25;
  float elevTop = 1.25;
  float boltInFront = 0.0;
  if (hasLightning && dir.y > -0.02) {
    float lHorizLen = length(lDir.xz);
    vec3 planeFwd = (lHorizLen > 0.02) ? vec3(lDir.x / lHorizLen, 0.0, lDir.z / lHorizLen) : vec3(0.0, 0.0, -1.0);
    vec3 planeRight = vec3(-planeFwd.z, 0.0, planeFwd.x);
    float fwdDot = dot(dir, planeFwd);
    if (fwdDot > 0.04) {
      float rightDot = dot(dir, planeRight);
      float lElev = asin(clamp(lDir.y, -0.999999, 0.999999));
      elevBot = clamp(lElev - 0.06, 0.04, 0.85);
      elevTop = clamp(max(lElev + 0.44, 1.12), elevBot + 0.34, 1.42);
      float azim = safeAtan2(rightDot, max(fwdDot, 1e-4));
      vec2 bCoord = vec2(azim * max(cos(elev), 0.24), elev);
      boltDist = evalFractalLightning(bCoord, elevBot, elevTop, uLightningSeed, uLightningAge);
      boltInFront = smoothstep(0.04, 0.22, fwdDot);
    }
  }

  if (dir.y > -0.02) {
    // 2 parallax 4-octave FBM storm-cloud strata driven by uWindVec, uCloudCover & uCloudParting
    float invY1 = 1.0 / (max(dir.y, 0.02) + 0.14);
    float invY2 = 1.0 / (max(dir.y, 0.02) + 0.22);
    vec2 windDrift = uWindVec * (uTime * 0.0042);
    vec2 uv1 = dir.xz * invY1 * 0.58 + windDrift;
    vec2 uv2 = dir.xz * invY2 * 1.16 + windDrift * 0.56 + vec2(3.7, -2.1);

    float n1 = cloudFbm(uv1);
    float n2 = cloudFbm(uv2 + (n1 - 0.5) * 0.36);

    float moonBreak = safePow(moonDot, 4.0) * clamp(uCloudParting, 0.0, 1.0) * (1.0 - sunVis * 0.55);
    float coverThresh = mix(0.78, 0.22, clamp(uCloudCover, 0.0, 1.0)) + moonBreak * 0.38;
    float lowScud = smoothstep(coverThresh - 0.14, coverThresh + 0.30, n1 * 0.72 + n2 * 0.28);
    float cirrusShift = mix(0.02, 0.16, sunVis);
    float highCirrus = smoothstep(coverThresh - cirrusShift, coverThresh + 0.32 - sunVis * 0.08, n2 * 0.78 + n1 * 0.22);
    float horizonFade = smoothstep(-0.02, 0.20, dir.y);
    lowScud *= horizonFade;
    highCirrus *= horizonFade;
    float cloudDensity = clamp(lowScud * 0.82 + highCirrus * mix(0.44, 0.62, sunVis) * (1.0 - lowScud * 0.48), 0.0, 1.0);

    // Analytical single-tap celestial self-shadowing + Henyey-Greenstein rim
    vec2 moonStep = celDir.xz * 0.12;
    float nTowardMoon = cloudFbm(uv1 + moonStep);
    float silverRim = clamp((n1 - nTowardMoon) * 3.8 + 0.30, 0.0, 1.0) * (1.0 - lowScud * 0.42);
    silverRim *= (0.24 + 0.85 * safePow(moonDot, 3.0) + 0.28 * hgScatter) * mix(moonGlowScale, 1.0, sunVis);

    vec3 nightBelly = vec3(0.004, 0.008, 0.019) * mix(1.0, 0.18, storyDark) + vec3(0.006, 0.0035, 0.0018) * cityBand * storyDark;
    vec3 nightRim = vec3(0.24, 0.36, 0.62) * (0.30 + 0.84 * safePow(moonDot, 6.0) + 0.22 * hgScatter) * moonGlowScale;
    vec3 duskBelly = mix(vec3(0.055, 0.075, 0.165), vec3(0.14, 0.095, 0.18), safePow(sunAzim, 1.8));
    vec3 duskRim = mix(vec3(0.92, 0.44, 0.36), vec3(1.92, 0.82, 0.28), safePow(sunAzim, 0.9)) * (0.36 + 0.84 * safePow(moonDot, 3.2) + 0.28 * hgScatter);
    vec3 dayBelly = vec3(0.32, 0.44, 0.62);
    vec3 dayRim = vec3(1.68, 1.62, 1.50) * (0.58 + 0.36 * safePow(moonDot, 3.5) + 0.16 * hgScatter);

    vec3 darkBelly = mix(mix(nightBelly, duskBelly, duskF), dayBelly, dayF);
    vec3 rimCol = mix(mix(nightRim, duskRim, duskF), dayRim, dayF);
    vec3 cloudCol = mix(darkBelly, rimCol, clamp(silverRim, 0.0, 1.25));
    cloudCol = mix(cloudCol, rimCol * 0.72, highCirrus * (1.0 - lowScud) * 0.55);

    // Electric blue-violet cloud internal scattering + volumetric Mie corona during lightning strikes
    if (hasLightning) {
      float boltMie = clamp(hgMoonPhase(dot(dir, lDir), 0.70) * 0.42, 0.0, 2.4);
      float boltLobe = safePow(lDot, 3.5) * 0.72 + safePow(lDot, 16.0) * 1.75 + boltMie;
      float channelScatter = exp(-min(boltDist.x, boltDist.y) * 6.8) * boltInFront;
      float flashMask = (0.18 + 0.82 * boltLobe) * (0.28 + 0.72 * cloudDensity) * smoothstep(-0.02, 0.24, dir.y);
      cloudCol += vec3(0.58, 0.76, 1.56) * uLightningFlash * (flashMask * 1.32 + channelScatter * (0.45 + 0.55 * cloudDensity) * 1.52);
      sky += vec3(0.24, 0.36, 0.82) * uLightningFlash * (0.18 + 0.82 * safePow(lDot, 5.0) + boltMie * 0.35) * (1.0 - cloudDensity * 0.50);
    }

    if (starField > 0.0) {
      sky += starCol * (1.0 - smoothstep(0.16, 0.70, cloudDensity));
    }

    float cover = clamp(cloudDensity * (0.48 + 0.46 * clamp(uCloudCover, 0.0, 1.0)), 0.0, 0.96);
    sky = mix(sky, cloudCol, cover);
    vec3 fwdCloudCol = mix(vec3(0.20, 0.31, 0.50) * moonGlowScale, uCelestialColor * 0.26, sunVis);
    sky += fwdCloudCol * (safePow(moonDot, 16.0) + 0.16 * hgScatter) * cloudDensity * 0.28;

    // Composite razor-sharp HDR fractal lightning bolt + plasma corona AFTER cloud compositing
    // so cover = 0.96 storm clouds never hide the bolt!
    if (hasLightning && boltInFront > 0.01) {
      float returnFlicker = 0.78 + 0.22 * sin(uLightningAge * 72.0 + uLightningSeed);
      float forkFlicker = 0.65 + 0.35 * cos(uLightningAge * 95.0 + uLightningSeed * 1.7);
      float topCloudExit = smoothstep(elevTop + 0.03, elevTop - 0.07, elev);
      float horMask = smoothstep(-0.01, 0.06, dir.y);
      float spanMask = topCloudExit * horMask * boltInFront;

      float mainCore = exp(-safeSq(boltDist.x / 0.0029));
      float mainGlow = exp(-boltDist.x * 78.0);
      float mainCorona = exp(-boltDist.x * 16.0);

      float forkCore = exp(-safeSq(boltDist.y / 0.0020)) * 0.76 * forkFlicker;
      float forkGlow = exp(-boltDist.y * 92.0) * 0.68 * forkFlicker;

      vec3 boltHdr = vec3(2.9, 3.2, 4.8) * (mainCore * 2.25 + forkCore * 1.65)
                   + vec3(0.75, 0.94, 1.92) * (mainGlow * 1.25 + forkGlow * 0.85)
                   + vec3(0.34, 0.44, 1.25) * mainCorona * 0.52;
      float flashAmp = clamp(uLightningFlash, 0.0, 1.8) * returnFlicker * spanMask;
      sky += boltHdr * flashAmp;
    }
  } else {
    vec3 belowCol = mix(vec3(0.006, 0.011, 0.022), uSkyHorizon * 0.36, sunVis);
    sky = mix(horizonCol * 0.5, belowCol, smoothstep(0.0, -0.35, dir.y));
    if (hasLightning) {
      sky += vec3(0.16, 0.24, 0.46) * uLightningFlash * 0.20 * (0.25 + 0.75 * lDot);
    }
  }

  // Deep nocturnal obsidian-slate fog horizon blend when uFogBoost surges (or daylight fog tint)
  if (fogSurge > 0.005) {
    vec3 nightFogHoriz = (vec3(0.032, 0.058, 0.078) + vec3(0.038, 0.064, 0.088) * safePow(moonDot, 4.0) * storyMoonVis) * storySkyMul;
    vec3 dayFogHoriz = uFogTint * (0.78 + 0.22 * safePow(moonDot, 4.0));
    vec3 fogHorizonCol = mix(nightFogHoriz, dayFogHoriz, sunVis);
    float fogSkyH = 1.0 - smoothstep(-0.02, 0.50, dir.y);
    sky = mix(sky, fogHorizonCol, fogSurge * fogSkyH * 0.88);
  }

  // Post-gamma sRGB dithering is applied cleanly in COMPOSITE_FS (avoid amplifying linear HDR dither via auto-exposure & gamma)
  fragColor = vec4(sanitizeHdr3(sky, 64.0), 0.0);
  fragNormalRough = vec4(0.5, 0.5, 1.0, 1.0);
}
`;

  // Pass 2 & Pass 3: 24-Layer AAA PBR + Steep POM + Sky-Occlusion + Indoor Lighting + Macro Variation + MRT
  const PBR_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aTangent;
layout(location = 3) in vec2 aUv;
layout(location = 4) in vec2 aMatAo;
layout(location = 5) in vec4 aTint;

uniform mat4 uViewProj;
uniform mat4 uLightVP;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec4 vWorldTan;
out vec2 vUv;
out vec2 vMatAo;
out vec4 vTint;
out vec4 vShadowCoord;

void main() {
  vWorldPos = aPos;
  vWorldNorm = aNorm;
  vWorldTan = aTangent;
  vUv = aUv;
  vMatAo = aMatAo;
  vTint = aTint;
  vShadowCoord = uLightVP * vec4(aPos, 1.0);
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  const PBR_FS = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
precision highp sampler2DShadow;

in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec4 vWorldTan;
in vec2 vUv;
in vec2 vMatAo;
in vec4 vTint;
in vec4 vShadowCoord;

layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragNormalRough;

uniform sampler2DArray uAlbedoArray;
uniform sampler2DArray uNormalArray;
uniform sampler2DArray uOrmArray;
uniform sampler2D uRainNormalTex;
uniform sampler2DShadow uShadowMap;
uniform sampler2DShadow uShadowMapFar;
uniform sampler2D uReflectTex;
uniform sampler2D uSkyOccTex;
uniform sampler2D uMacroTex;
uniform sampler2D uDecalAtlas;
uniform sampler2D uCharAtlasAlbedo;
uniform sampler2D uCharAtlasNormal;
uniform sampler2D uCharAtlasOrm;

uniform mat4 uViewMat;
uniform vec3 uCamPos;
uniform vec3 uReflCamPos;
uniform mat4 uReflVP;
uniform mat4 uLightVP;
uniform mat4 uLightVPFar;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uAmbientSky;
uniform vec3 uAmbientGround;
uniform vec3 uFogTint;
uniform vec3 uPianoPos;
uniform float uTime;
uniform float uWaterY;
uniform float uWeather;
uniform float uRainDensity;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uPuddleWetness;
uniform float uPuddleCoverage;
uniform float uRunnelStrength;
uniform float uPuddleRippleAmp;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform float uPiano;
uniform float uBass;
uniform float uIsReflect;
uniform float uIsDynamic;
uniform float uInCathedral;
uniform float uMaxLayer;
uniform vec4 uCathedralBounds;
uniform float uShadowTexelSize;
uniform float uShadowFarTexelSize;
uniform float uTaaMipScale;
uniform int uPcfMode;
uniform int uPomSteps;
uniform int uLightCount;
uniform int uPlayerLightMask;
uniform int uDoorPortalCount;
uniform vec4 uDoorPortals[4];
uniform vec4 uDoorPortalAxes[4];
uniform vec4 uLightPosRad[${MAX_LIGHTS}]; // w > 0: outdoor light radius; w < 0: indoor light (-radius)!
uniform vec4 uLightColor[${MAX_LIGHTS}];
uniform float uLayerWorldScale[31];

const float PI = 3.14159265359;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

float sampleSkyCoveredSoft(vec3 wp, float centerRoofY, float dist) {
  float c0 = smoothstep(0.35, 0.95, centerRoofY - wp.y);
  if (dist >= 32.0) return c0;
  float c1 = smoothstep(0.35, 0.95, sampleRoofY(uSkyOccTex, wp.xz + vec2( 0.45, 0.0)) - wp.y);
  float c2 = smoothstep(0.35, 0.95, sampleRoofY(uSkyOccTex, wp.xz + vec2(-0.45, 0.0)) - wp.y);
  float c3 = smoothstep(0.35, 0.95, sampleRoofY(uSkyOccTex, wp.xz + vec2( 0.0,  0.45)) - wp.y);
  float c4 = smoothstep(0.35, 0.95, sampleRoofY(uSkyOccTex, wp.xz + vec2( 0.0, -0.45)) - wp.y);
  return c0 * 0.40 + (c1 + c2 + c3 + c4) * 0.15;
}

// 4-tap rotated horizon-angle canyon enclosure from uSkyOccTex: narrow 3.5m alleys flanked by tall walls drop to 0.22x sky ambient!
float sampleCanyonEnclosure(vec3 wp) {
  float h0 = sampleRoofY(uSkyOccTex, wp.xz + vec2( 3.0,  1.2)) - wp.y;
  float h1 = sampleRoofY(uSkyOccTex, wp.xz + vec2(-3.0, -1.2)) - wp.y;
  float h2 = sampleRoofY(uSkyOccTex, wp.xz + vec2(-1.2,  3.0)) - wp.y;
  float h3 = sampleRoofY(uSkyOccTex, wp.xz + vec2( 1.2, -3.0)) - wp.y;
  float occ = clamp(h0 * 0.24, 0.0, 1.0)
            + clamp(h1 * 0.24, 0.0, 1.0)
            + clamp(h2 * 0.24, 0.0, 1.0)
            + clamp(h3 * 0.24, 0.0, 1.0);
  return smoothstep(0.18, 0.76, occ * 0.25);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float smoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

vec2 proceduralRainRipples(vec2 wp, float t, float distFade) {
  vec2 grad = vec2(0.0);
  if (distFade <= 0.005) return grad;
  for (int layer = 0; layer < 3; layer++) {
    if (layer == 2 && distFade < 0.35) break;
    float scale = layer == 0 ? 0.92 : (layer == 1 ? 1.82 : 3.15);
    float amp = layer == 0 ? 1.0 : (layer == 1 ? 0.68 : 0.42 * smoothstep(0.35, 0.85, distFade));
    float speed = layer == 0 ? 0.86 : (layer == 1 ? 1.24 : 1.68);
    vec2 p = wp * scale + vec2(float(layer) * 19.3, float(layer) * 7.1);
    vec2 cell = floor(p);
    vec2 f = fract(p);
    float rnd = hash21(cell);
    float cycle = fract(t * (speed + 0.42 * rnd) + rnd * 6.2831853);
    vec2 center = vec2(hash21(cell + 11.7), hash21(cell + 29.3)) * 0.56 + 0.22;
    vec2 diff = f - center;
    float d = length(diff);
    float radius = cycle * 0.46;
    float env = exp(-abs(d - radius) * 23.0);
    float env2 = exp(-abs(d - radius * 0.72) * 28.0) * 0.45;
    float fade = (1.0 - cycle) * (1.0 - cycle) * smoothstep(0.015, 0.075, cycle);
    float freq = layer == 2 ? 76.0 : 62.0;
    float wave = (sin((d - radius) * freq) * env + sin((d - radius * 0.72) * (freq * 1.18)) * env2) * fade * amp;
    grad += (diff / max(d, 0.001)) * wave;
  }
  return grad * distFade;
}

// Animated vertical wet-wall rain runnels on exterior masonry (returns xy = tangent normal perturb, z = damp trail mask)
vec3 computeWallRainRunnels(vec2 wallUV, float t, float rainAmt) {
  vec2 grad = vec2(0.0);
  float trail = 0.0;
  for (int layer = 0; layer < 2; layer++) {
    float freqX = layer == 0 ? 3.4 : 6.2;
    float freqY = layer == 0 ? 0.55 : 0.92;
    float colX = wallUV.x * freqX + float(layer) * 11.7;
    float colId = floor(colX);
    float colSeed = hash21(vec2(colId, float(layer) * 31.3 + 5.1));
    if (colSeed < 0.36) continue;
    float meander = sin(wallUV.y * (1.85 + colSeed * 1.4) + colSeed * 18.0) * 0.16;
    float fx = fract(colX) - 0.5 + meander;
    float dropSpd = (0.38 + 0.44 * colSeed) * (0.55 + 0.65 * rainAmt);
    float sy = wallUV.y * freqY + t * dropSpd + colSeed * 23.0;
    float rowId = floor(sy);
    float rowSeed = hash21(vec2(colId + 3.7, rowId * 1.7 + float(layer) * 9.0));
    if (rowSeed < 0.30) continue;
    float fy = fract(sy);
    // Bead sits near fy ~ 0.16..0.32 (bottom of cell, sliding downward since wallUV.y increases upward)
    float beadY = 0.18 + 0.14 * sin(t * 2.2 + rowSeed * 12.0);
    vec2 dBead = vec2(fx * 2.4, (fy - beadY) * 1.5);
    float rBead = length(dBead);
    float beadMask = smoothstep(0.24, 0.03, rBead);
    // Thin vertical wet rivulet track trailing above the falling droplet bead
    float trackY = smoothstep(beadY - 0.02, beadY + 0.08, fy) * smoothstep(0.96, beadY + 0.15, fy);
    float trackX = exp(-fx * fx * (layer == 0 ? 68.0 : 92.0));
    float rivulet = max(beadMask, trackX * trackY * 0.72);
    float w = (layer == 0 ? 1.0 : 0.65) * rainAmt;
    grad += (dBead * (beadMask * 1.35) + vec2(fx * 3.2, 0.0) * (trackX * trackY * 0.45)) * w;
    trail = max(trail, rivulet * w);
  }
  return vec3(grad, clamp(trail, 0.0, 1.0));
}

float distGGX(float NdotH, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-5);
}

// Overflow-safe anisotropic GGX NDF for stretched wet-cobblestone streetlamp & window reflections
float distGGXAniso(float NdotH, float TdotH, float BdotH, float ax, float ay) {
  float a2 = ax * ay;
  vec3 v = vec3(ay * TdotH, ax * BdotH, a2 * NdotH);
  float v2 = dot(v, v);
  float w2 = a2 / max(v2, 1e-5);
  return a2 * w2 * w2 * (1.0 / PI);
}

float geomSmith(float NdotV, float NdotL, float rough) {
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float gv = NdotV / (NdotV * (1.0 - k) + k);
  float gl = NdotL / (NdotL * (1.0 - k) + k);
  return gv * gl;
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * safePow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

float sampleShadowCascade(sampler2DShadow smap, vec3 proj, float texelSize, float depthBias, int mode, bool cheap) {
  float edgeFade = smoothstep(0.01, 0.10, min(min(proj.x, 1.0 - proj.x), min(proj.y, 1.0 - proj.y)));
  float zRef = proj.z - depthBias;
  if (cheap) {
    float s1 = texture(smap, vec3(proj.xy, zRef));
    return mix(1.0, s1, edgeFade);
  }
  // 8-tap (High) / 12-tap (Ultra) IGN-rotated Vogel-Poisson soft shadow filtering (silky penumbra, zero banding!)
  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float spread = texelSize * (mode == 1 ? 2.85 : 2.35);
  float sum = 0.0;
  if (mode == 1) {
    for (int i = 0; i < 12; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 12.0) * spread;
      float ang = fi * 2.39996323 + rot;
      sum += texture(smap, vec3(proj.xy + vec2(cos(ang), sin(ang)) * r, zRef));
    }
    sum *= (1.0 / 12.0);
  } else {
    for (int i = 0; i < 8; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 8.0) * spread;
      float ang = fi * 2.39996323 + rot;
      sum += texture(smap, vec3(proj.xy + vec2(cos(ang), sin(ang)) * r, zRef));
    }
    sum *= 0.125;
  }
  return mix(1.0, sum, edgeFade);
}

float sampleMoonShadow(vec3 worldPos, vec3 geomN, float NdotL) {
  bool cheap = uIsReflect > 0.5;
  float slopeTerm = clamp(1.0 - NdotL, 0.0, 1.0);
  // Tightened receiver-plane normal + slope bias eliminates peter-panning at building/prop bases while preventing acne!
  vec3 biasedNear = worldPos + geomN * (0.011 + 0.036 * slopeTerm) + uMoonDir * 0.008;
  vec4 scNear = uLightVP * vec4(biasedNear, 1.0);
  vec3 projNear = scNear.xyz / max(scNear.w, 1e-5) * 0.5 + 0.5;

  bool inNear = projNear.x > 0.01 && projNear.x < 0.99 && projNear.y > 0.01 && projNear.y < 0.99 && projNear.z > 0.002 && projNear.z < 0.998;
  float nearBlend = 0.0;
  float nearShadow = 1.0;
  if (inNear && !cheap) {
    nearBlend = smoothstep(0.01, 0.14, min(min(projNear.x, 1.0 - projNear.x), min(projNear.y, 1.0 - projNear.y)));
    nearShadow = sampleShadowCascade(uShadowMap, projNear, uShadowTexelSize, 0.00007 + 0.00004 * slopeTerm, uPcfMode, false);
    if (nearBlend > 0.995) return nearShadow;
  }

  vec3 biasedFar = worldPos + geomN * (0.032 + 0.078 * slopeTerm) + uMoonDir * 0.018;
  vec4 scFar = uLightVPFar * vec4(biasedFar, 1.0);
  vec3 projFar = scFar.xyz / max(scFar.w, 1e-5) * 0.5 + 0.5;
  if (projFar.x <= 0.01 || projFar.x >= 0.99 || projFar.y <= 0.01 || projFar.y >= 0.99 || projFar.z >= 0.998 || projFar.z <= 0.002) {
    return inNear && !cheap ? mix(1.0, nearShadow, nearBlend) : 1.0;
  }
  bool farCheap = cheap || (nearBlend > 0.35);
  float farShadow = sampleShadowCascade(uShadowMapFar, projFar, uShadowFarTexelSize, 0.00011 + 0.00005 * slopeTerm, uPcfMode, farCheap);
  return mix(farShadow, nearShadow, nearBlend);
}

// Animated dual-layer Voronoi/sine underwater caustics for shallow canal walls & piers
float computeWaterCaustics(vec2 p, float t) {
  vec2 uv1 = p * 0.85 + vec2(t * 0.19, -t * 0.14);
  vec2 uv2 = p * 1.32 + vec2(-t * 0.16, t * 0.23);
  float w1 = sin(uv1.x * 2.7 + sin(uv1.y * 2.1 + t)) * cos(uv1.y * 2.5 + cos(uv1.x * 1.9 - t));
  float w2 = sin(uv2.x * 3.1 - cos(uv2.y * 2.6 - t * 1.2)) * cos(uv2.y * 2.9 + sin(uv2.x * 2.3 + t * 0.9));
  float ridge1 = 1.0 - abs(w1);
  float ridge2 = 1.0 - abs(w2);
  return safePow(clamp(ridge1 * 0.55 + ridge2 * 0.55, 0.0, 1.0), 4.2);
}

// True Steep Parallax Occlusion Mapping (reads height in normalArray.a) + 3-step micro self-shadowing
vec3 computeSteepPOM(vec2 baseUv, vec2 ddxUv, vec2 ddyUv, float layer, vec3 Vtan, vec3 Ltan, float hScale, int steps) {
  float fSteps = float(steps);
  float stepDepth = 1.0 / fSteps;
  vec2 pOffset = (Vtan.xy / max(abs(Vtan.z), 0.56)) * hScale;
  vec2 deltaUv = pOffset / fSteps;

  vec2 curUv = baseUv;
  float curDepth = 0.0;
  float curH = textureGrad(uNormalArray, vec3(curUv, layer), ddxUv, ddyUv).a;
  float prevH = curH;
  float prevDepth = 0.0;

  for (int i = 0; i < 10; i++) {
    if (i >= steps) break;
    if (curDepth >= (1.0 - curH)) break;
    prevH = curH;
    prevDepth = curDepth;
    curUv -= deltaUv;
    curDepth += stepDepth;
    curH = textureGrad(uNormalArray, vec3(curUv, layer), ddxUv, ddyUv).a;
  }

  float afterD = (1.0 - curH) - curDepth;
  float beforeD = (1.0 - prevH) - prevDepth;
  float w = clamp(afterD / min(afterD - beforeD, -1e-4), 0.0, 1.0);
  vec2 finalUv = curUv + deltaUv * w;
  float surfH = clamp(mix(curH, prevH, w), 0.0, 1.0);

  float microShadow = 1.0;
  if (Ltan.z > 0.05 && surfH < 0.96) {
    vec2 lOff = (Ltan.xy / max(Ltan.z, 0.26)) * hScale;
    float occ = 0.0;
    for (int k = 1; k <= 3; k++) {
      float fk = float(k) / 3.0;
      float rayH = surfH + (1.0 - surfH) * fk;
      float sH = textureGrad(uNormalArray, vec3(finalUv + lOff * fk, layer), ddxUv, ddyUv).a;
      occ = max(occ, (sH - rayH) * (1.15 - fk * 0.30));
    }
    microShadow = clamp(1.0 - occ * 2.65, 0.30, 1.0);
  }
  return vec3(finalUv, microShadow);
}

// Pre-integrated dual-lobe skin wrap SSS (sculpted shadow relief + warm crimson terminator scatter!)
vec3 skinDiffuseSSS(float rawNdotL, vec3 skinAlbedo, float sssWeight) {
  float sw = clamp(sssWeight, 0.25, 1.20);
  vec3 wrap = vec3(0.18, 0.075, 0.032) * mix(0.65, 1.15, clamp(sw, 0.0, 1.0));
  vec3 ndlRGB = clamp((vec3(rawNdotL) + wrap) / (1.0 + wrap), 0.0, 1.0);
  float termBand = exp(-safeSq((rawNdotL - 0.04) * 3.8));
  vec3 bloodGlow = vec3(0.15, 0.034, 0.015) * termBand * sw;
  return (ndlRGB + bloodGlow) * (skinAlbedo / PI);
}

// Physically-calibrated Kajiya-Kay dual-lobe shifted-tangent anisotropic hair specular (L22)
vec3 kajiyaKaySpec(vec3 Tflow, vec3 N, vec3 V, vec3 L, vec3 hairAlb, float shiftNoise) {
  vec3 H = safeNorm3(V + L, N);
  float Fh = 0.028 + 0.062 * safePow(1.0 - clamp(dot(H, V), 0.0, 1.0), 4.0);
  float nShift = (shiftNoise - 0.5) * 0.14;
  vec3 T1 = safeNorm3(Tflow + N * (-0.08 + nShift), Tflow);
  vec3 T2 = safeNorm3(Tflow + N * ( 0.10 + nShift), Tflow);
  float dotTH1 = dot(T1, H);
  float sinTH1 = sqrt(max(1.0 - dotTH1 * dotTH1, 0.0));
  float dirAtten1 = smoothstep(-0.6, 0.25, dotTH1);
  float spec1 = dirAtten1 * safePow(sinTH1, 82.0) * (Fh * 1.10);

  float dotTH2 = dot(T2, H);
  float sinTH2 = sqrt(max(1.0 - dotTH2 * dotTH2, 0.0));
  float dirAtten2 = smoothstep(-0.6, 0.25, dotTH2);
  float spec2 = dirAtten2 * safePow(sinTH2, 24.0) * (Fh * 0.85);
  return vec3(spec1) + (hairAlb * 1.65) * spec2;
}

// Photoreal Interior-Mapped Venetian Window Shader (L3 residential: parallax room + dark curtain depth + crown-glass mullions!)
// Outputs: return vec4(roomRadianceRGB, glassPaneMask); outCurtain = faint pleated curtain albedo for exterior spill;
// outPaneMeta = vec4(subPaneU, subPaneV, paneEdgeDist, subPaneSeed) for per-pane crown-glass tilt & corner grime.
vec4 computePhotorealWindow(vec2 winUv, vec3 Vtan, float litLevel, vec3 tintRgb, out vec3 outCurtain, out vec4 outPaneMeta) {
  vec2 cellId = floor(winUv);
  vec2 paneUv = clamp(fract(winUv), 0.0, 1.0);
  float s1 = hash21(cellId + vec2(3.7, 11.3));
  float s2 = hash21(cellId + vec2(19.1, 5.9));
  float s3 = hash21(cellId + vec2(37.4, 23.8));

  // Crisp Venetian wooden sash frame & muntin bars (2x3 or 2x2 mullions randomized per window)
  bool threeRows = (s2 > 0.45);
  float outerFrame = min(min(paneUv.x, 1.0 - paneUv.x), min(paneUv.y, 1.0 - paneUv.y));
  float vBar = abs(paneUv.x - 0.5);
  float hBars = threeRows
    ? min(abs(paneUv.y - 0.34), abs(paneUv.y - 0.67))
    : abs(paneUv.y - 0.50);
  float paneEdgeDist = min(outerFrame - 0.044, min(vBar - 0.020, hBars - 0.019));
  float glassMask = smoothstep(0.036, 0.052, outerFrame)
                  * smoothstep(0.015, 0.026, vBar)
                  * smoothstep(0.014, 0.025, hBars);

  // Per-sub-pane coordinates & deterministic seed so every crown-glass pane tilts/catches reflections independently!
  float colIdx = step(0.5, paneUv.x);
  float rowIdx = threeRows ? (step(0.34, paneUv.y) + step(0.67, paneUv.y)) : step(0.50, paneUv.y);
  vec2 subUv = vec2(fract(paneUv.x * 2.0), threeRows ? fract(paneUv.y * 3.0) : fract(paneUv.y * 2.0));
  float subSeed = hash21(cellId * 7.13 + vec2(colIdx * 13.7, rowIdx * 29.3));
  outPaneMeta = vec4(subUv, clamp(paneEdgeDist * 3.2, 0.0, 1.0), subSeed);
  outCurtain = vec3(0.0);

  if (glassMask < 0.02) {
    return vec4(0.0, 0.0, 0.0, 0.0);
  }

  // 3D Ray-Box Parallax Room behind the window glass
  vec3 rd = safeNorm3(vec3(-Vtan.x, -Vtan.y, -max(abs(Vtan.z), 0.20)), vec3(0.0, 0.0, -1.0));
  float roomDepth = mix(0.65, 1.20, s1);
  vec3 ro = vec3(paneUv, 0.0);
  float tx = rd.x > 0.001 ? (1.0 - ro.x) / rd.x : (rd.x < -0.001 ? -ro.x / rd.x : 1e4);
  float ty = rd.y > 0.001 ? (1.0 - ro.y) / rd.y : (rd.y < -0.001 ? -ro.y / rd.y : 1e4);
  float tz = -roomDepth / min(rd.z, -0.05);
  float tHit = min(tz, min(tx, ty));
  vec3 hit = ro + rd * tHit;

  // Muted realistic Venetian interior plaster palette (warm parchment, faded ochre, taupe, dusty sage)
  vec3 wallA = mix(vec3(0.56, 0.46, 0.34), vec3(0.48, 0.45, 0.40), s2);
  vec3 wallB = mix(vec3(0.58, 0.40, 0.28), vec3(0.38, 0.43, 0.40), s3);
  vec3 wallCol = mix(wallA, wallB, fract(s1 * 3.7));
  // 2550-2750K warm tungsten/oil-lamp vs dim candle tint (desaturated realistic indoor glow!)
  vec3 lampTint = mix(vec3(1.0, 0.66, 0.32), vec3(1.0, 0.78, 0.48), s2) * mix(vec3(1.0), max(tintRgb, vec3(0.45)), 0.35);

  vec3 lampPos = vec3(mix(0.32, 0.68, s3), mix(0.62, 0.84, s2), -roomDepth * mix(0.35, 0.68, s1));
  float lampD2 = dot(hit - lampPos, hit - lampPos);
  float lampPool = 1.0 / (0.18 + lampD2 * 4.8);

  vec3 roomSurf;
  float cornerAO = smoothstep(0.0, 0.18, min(hit.x, 1.0 - hit.x)) * smoothstep(0.0, 0.16, min(hit.y, 1.0 - hit.y));
  if (tHit >= tz - 0.002) {
    // Back wall: dark oak wainscot + subtle framed painting or tall bookcase silhouette
    float wainscot = smoothstep(0.24, 0.28, hit.y);
    vec3 bwCol = mix(wallCol * 0.32, wallCol, wainscot);
    if (s1 > 0.48) {
      vec2 fp = abs(hit.xy - vec2(0.5, 0.58));
      float frame = step(fp.x, 0.19) * step(fp.y, 0.16);
      float inner = step(fp.x, 0.16) * step(fp.y, 0.13);
      bwCol = mix(bwCol, bwCol * 0.26, frame);
      bwCol = mix(bwCol, bwCol * 0.68 + vec3(0.08, 0.06, 0.04), inner);
    } else {
      float shelves = 0.68 + 0.32 * smoothstep(0.15, 0.35, abs(sin(hit.y * 28.0)));
      float books = 0.72 + 0.28 * hash21(floor(vec2(hit.x * 24.0, hit.y * 9.0)) + cellId);
      float caseMask = step(0.18, hit.x) * step(hit.x, 0.82) * step(hit.y, 0.78);
      bwCol = mix(bwCol, bwCol * 0.45 * shelves * books, caseMask * 0.80);
    }
    roomSurf = bwCol * (0.20 + 0.88 * lampPool) * mix(0.45, 1.0, cornerAO);
  } else if (tHit >= ty - 0.002) {
    if (rd.y > 0.0) {
      float beam = smoothstep(0.28, 0.65, abs(sin((hit.x + hit.z * 0.4) * 18.8)));
      float pendGlow = exp(-dot(hit.xz - lampPos.xz, hit.xz - lampPos.xz) * 16.0);
      roomSurf = wallCol * mix(0.36, 0.72, beam) * (0.18 + 0.65 * lampPool) + vec3(1.15, 0.82, 0.44) * pendGlow * 0.85;
    } else {
      float depthShade = smoothstep(-roomDepth * 1.1, 0.0, hit.z);
      roomSurf = wallCol * 0.38 * (0.18 + 0.52 * lampPool) * (0.55 + 0.45 * depthShade);
    }
  } else {
    float depthShade = smoothstep(-roomDepth * 1.15, 0.0, hit.z);
    roomSurf = wallCol * 0.72 * (0.16 + 0.72 * lampPool) * (0.48 + 0.52 * depthShade) * mix(0.55, 1.0, smoothstep(0.0, 0.22, hit.y));
  }

  // Pleated linen / sheer lace curtain plane just behind the glass (z = -0.055)
  float tCurt = -0.055 / min(rd.z, -0.05);
  vec2 curtUv = ro.xy + rd.xy * tCurt;
  float curtDraw = mix(0.18, 0.44, s3);
  float tieWaist = 1.0 - 0.22 * exp(-safeSq((curtUv.y - 0.36) * 4.5));
  float foldWave = 0.5 + 0.5 * sin(curtUv.x * 52.0 + s1 * 12.0 + sin(curtUv.y * 5.2) * 0.8);
  float sideCurt = smoothstep(curtDraw * tieWaist + 0.055, curtDraw * tieWaist - 0.025, min(curtUv.x, 1.0 - curtUv.x) + (foldWave - 0.5) * 0.032);
  float sheerCurt = (s2 > 0.52) ? (0.34 + 0.22 * foldWave) : (0.10 + 0.08 * foldWave);
  float curtMask = clamp(max(sideCurt * 0.90, sheerCurt), 0.0, 1.0);
  vec3 curtFilter = mix(vec3(0.36, 0.30, 0.24), vec3(0.74, 0.68, 0.60), foldWave * 0.68 + sheerCurt * 0.32);
  vec3 litRoom = mix(roomSurf, roomSurf * curtFilter * 0.62 + wallCol * 0.14 * lampPool * curtFilter, curtMask);

  // Dark unlit rooms (~82%): deep nocturnal cavity framed by a subtle dark pleated curtain silhouette (never bright/frosted!)
  float foldCrest = 0.35 + 0.65 * safePow(foldWave, 1.8);
  vec3 curtShade = mix(vec3(0.04, 0.038, 0.036), vec3(0.11, 0.105, 0.100), sideCurt * foldCrest + sheerCurt * 0.38);
  float edgeVig = smoothstep(0.0, 0.18, min(curtUv.x, 1.0 - curtUv.x)) * smoothstep(0.0, 0.14, min(curtUv.y, 1.0 - curtUv.y));
  outCurtain = curtShade * curtMask * mix(0.50, 1.0, edgeVig) * (1.0 - smoothstep(0.02, 0.12, litLevel));
  // Deep dark interior glass cavity + faint dark curtain silhouette (never flat navy, never milky white!)
  vec3 cavityDepth = wallCol * vec3(0.0025, 0.0032, 0.0052) * (0.25 + 0.75 * cornerAO) * (1.0 - sideCurt * 0.88);
  vec3 darkRoom = cavityDepth + outCurtain * vec3(0.042, 0.056, 0.084);
  float litWeight = smoothstep(0.01, 0.08, litLevel);
  vec3 finalRoom = mix(darkRoom, litRoom * lampTint * (litLevel * 1.18), litWeight);
  return vec4(finalRoom, glassMask);
}

// Rich Venetian street & sky-slit reflection environment for residential window glass (SSR fallback!)
vec3 evaluateWindowEnv(vec3 Rdir, vec3 moonDir, vec3 worldPos, float timeSec, float enclosure, float sunVis, float dayF, vec3 celCol, vec3 skyZen, vec3 skyHor) {
  float azim = safeAtan2(Rdir.z, Rdir.x);
  // Stepped opposite Venetian palazzo roofline & chimney silhouette reflected across the glass!
  float roofCell = floor(azim * 7.5 + floor((worldPos.x + worldPos.z) * 0.06));
  float roofH = -0.02 + 0.08 * enclosure + (hash21(vec2(roofCell, 4.1)) - 0.38) * 0.14;
  float skyMask = smoothstep(roofH - 0.022, roofH + 0.028, Rdir.y);

  // Sky slit + drifting cloud wisps reflected cleanly in upper glass
  vec2 cloudUv = Rdir.xz / max(Rdir.y + 0.22, 0.14) * 1.05 + vec2(timeSec * 0.006, -timeSec * 0.003);
  float cloudWisp = smoothNoise(cloudUv * 2.2) * 0.65 + smoothNoise(cloudUv * 4.8 + vec2(3.1, 1.7)) * 0.35;
  vec3 nightSkySlit = mix(vec3(0.036, 0.062, 0.124), vec3(0.011, 0.022, 0.052), smoothstep(0.02, 0.58, Rdir.y));
  vec3 daySkySlit = mix(skyHor * 0.48, skyZen * 0.82, smoothstep(0.02, 0.58, Rdir.y));
  vec3 skySlit = mix(nightSkySlit, daySkySlit, sunVis);
  skySlit += mix(vec3(0.038, 0.058, 0.102), skyHor * 0.38, sunVis) * smoothstep(0.46, 0.84, cloudWisp) * smoothstep(0.0, 0.35, Rdir.y);
  float moonSpec = safePow(max(dot(Rdir, moonDir), 0.0), 56.0);
  skySlit += mix(vec3(0.52, 0.68, 1.04), celCol * 0.60, sunVis) * moonSpec * 0.78;

  // Opposite dark stone alley facade + crisp reflected distant warm window/streetlamp bokeh glints
  vec3 oppWall = mix(vec3(0.004, 0.005, 0.007), vec3(0.012, 0.014, 0.019), smoothstep(-0.45, roofH, Rdir.y));
  oppWall += skyHor * 0.045 * sunVis;
  vec2 bokehGrid = vec2(azim * 5.6, Rdir.y * 9.0);
  vec2 bCell = floor(bokehGrid);
  vec2 bLoc = fract(bokehGrid) - 0.5;
  float bSeed = hash21(bCell + vec2(17.3, 9.1));
  if (bSeed > 0.72 && Rdir.y > -0.24 && Rdir.y < roofH - 0.005) {
    vec2 bOff = (vec2(hash21(bCell + 2.3), hash21(bCell + 8.9)) - 0.5) * 0.42;
    float bGlow = exp(-dot(bLoc - bOff, bLoc - bOff) * mix(28.0, 54.0, fract(bSeed * 9.3)));
    vec3 lampCol = mix(vec3(0.28, 0.15, 0.048), vec3(0.36, 0.22, 0.090), fract(bSeed * 5.1));
    oppWall += lampCol * bGlow * (0.45 + 0.55 * fract(bSeed * 13.7)) * mix(1.0, 0.12, dayF);
  }
  // Subtle wet cobble reflection glint near bottom of reflected horizon
  float cobbleSheen = smoothstep(-0.14, -0.46, Rdir.y) * (0.40 + 0.60 * smoothNoise(vec2(azim * 6.5, Rdir.y * 13.0)));
  oppWall += mix(vec3(0.012, 0.019, 0.034), skyHor * 0.08, sunVis) * cobbleSheen;

  return mix(oppWall, skySlit, skyMask);
}

void main() {
  // Hoist screen-space derivatives into uniform control flow before any discard/branch!
  float mipScale = uIsReflect > 0.5 ? 1.0 : clamp(uTaaMipScale, 0.5, 1.0);
  vec2 ddxUv = dFdx(vUv) * mipScale;
  vec2 ddyUv = dFdy(vUv) * mipScale;
  vec3 ddxWp = dFdx(vWorldPos);
  vec3 ddyWp = dFdy(vWorldPos);
  float geomCurv = length(dFdx(vWorldNorm)) + length(dFdy(vWorldNorm));

  if (uIsReflect > 0.5 && vWorldPos.y < uWaterY - 0.05) {
    discard;
  }

  // Decode Character Atlas flag (CHAR_ATLAS_FLAG = 64) + Interior flag (INTERIOR_LAYER_FLAG = 32) + material ID
  float rawLayer = floor(vMatAo.x + 0.5);
  float isCharAtlas = step(63.5, rawLayer);
  float remLayer = rawLayer - isCharAtlas * 64.0;
  float isInterior = step(31.5, remLayer);
  float layer = clamp(remLayer - isInterior * 32.0, 0.0, uMaxLayer);
  int layerIdx = int(layer);
  int charSubMat = int(remLayer - isInterior * 32.0 + 0.5);
  bool isCharSkin  = (isCharAtlas > 0.5 && charSubMat == 0);
  bool isCharEye   = (isCharAtlas > 0.5 && charSubMat == 1);
  bool isCharMouth = (isCharAtlas > 0.5 && charSubMat == 2);
  bool isCharLash  = (isCharAtlas > 0.5 && charSubMat == 3);
  bool isCharHair  = (isCharAtlas > 0.5 && charSubMat == 4);

  bool isEyeWet = isCharEye || (isCharAtlas < 0.5 && uIsDynamic > 0.5 && vTint.a < 0.05 && (layerIdx == 21 || layerIdx == 5) && vTint.r > 0.55 && abs(vTint.r - vTint.b) < 0.09);
  bool isHumanSkin = isCharSkin || (isCharAtlas < 0.5 && !isEyeWet && (layerIdx == 21 || (layerIdx == 5 && uIsDynamic > 0.5 && vTint.r > vTint.b * 1.04 && vTint.a < 0.05)));
  bool isResWindow = (isCharAtlas < 0.5 && layerIdx == 3 && isInterior < 0.5 && vTint.a <= 0.45);
  // Metric world-space UVs for exterior masonry/ground/roofs (exclude L20 lathe copper spires/domes; curved arches/columns keep authored vUv!)
  bool isWorldMetricLayer = (isCharAtlas < 0.5 && uIsDynamic < 0.5 && isInterior < 0.5 && (
    layerIdx == 0 || layerIdx == 1 || layerIdx == 2 ||
    layerIdx == 16 || layerIdx == 17 || layerIdx == 19 ||
    layerIdx == 28 || layerIdx == 29 || layerIdx == 30
  ));

  // Robust TBN basis (double-sided safe) + shear-free metric world-space UVs for exterior architectural layers
  vec3 Ngeom = safeNorm3(vWorldNorm, vec3(0.0, 1.0, 0.0));
  if (!gl_FrontFacing) Ngeom = -Ngeom;
  bool isWorldGround = abs(Ngeom.y) > 0.72;
  bool useWorldMetricUv = isWorldMetricLayer && (isWorldGround || geomCurv < 0.004);

  vec3 T;
  vec3 B;
  vec2 baseUv = vUv;
  if (useWorldMetricUv) {
    float wScale = max(uLayerWorldScale[layerIdx], 0.25);
    float invScale = 1.0 / wScale;
    bool isPitchedRoof = (layerIdx == 2) && abs(Ngeom.y) > 0.30 && abs(Ngeom.y) <= 0.97;
    if (isPitchedRoof) {
      // Slope-aligned eave/pitch projection so clay coppi roof tiles run cleanly down every flat roof plane!
      T = safeNorm3(cross(vec3(0.0, 1.0, 0.0), Ngeom), vec3(1.0, 0.0, 0.0));
      B = safeNorm3(cross(Ngeom, T), vec3(0.0, 0.0, 1.0));
      baseUv = vec2(dot(vWorldPos, T), dot(vWorldPos, B)) * invScale;
      ddxUv = vec2(dot(ddxWp, T), dot(ddxWp, B)) * (mipScale * invScale);
      ddyUv = vec2(dot(ddyWp, T), dot(ddyWp, B)) * (mipScale * invScale);
    } else if (isWorldGround) {
      // Fixed-axis horizontal ground/terrain: +U = +X, +V = -Z (zero curvature shear on rolling hills!)
      T = safeNorm3(vec3(1.0, 0.0, 0.0) - Ngeom * Ngeom.x, vec3(1.0, 0.0, 0.0));
      B = safeNorm3(cross(Ngeom, T), vec3(0.0, 0.0, 1.0));
      baseUv = vec2(vWorldPos.x, -vWorldPos.z) * invScale;
      ddxUv = vec2(ddxWp.x, -ddxWp.z) * (mipScale * invScale);
      ddyUv = vec2(ddyWp.x, -ddyWp.z) * (mipScale * invScale);
    } else {
      // Flat vertical walls at ANY yaw angle (geomCurv < 0.004 -> zero shear!): exact 1:1 metric brick / ashlar / plaster!
      T = safeNorm3(cross(vec3(0.0, 1.0, 0.0), Ngeom), vec3(1.0, 0.0, 0.0));
      B = safeNorm3(cross(Ngeom, T), vec3(0.0, 1.0, 0.0));
      baseUv = vec2(dot(vWorldPos, T), vWorldPos.y) * invScale;
      ddxUv = vec2(dot(ddxWp, T), ddxWp.y) * (mipScale * invScale);
      ddyUv = vec2(dot(ddyWp, T), ddyWp.y) * (mipScale * invScale);
    }
  } else {
    T = vWorldTan.xyz - Ngeom * dot(vWorldTan.xyz, Ngeom);
    float tLen = length(T);
    if (tLen < 1e-4) {
      vec3 refUp = abs(Ngeom.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
      T = safeNorm3(cross(refUp, Ngeom), vec3(1.0, 0.0, 0.0));
    } else {
      T /= tLen;
    }
    B = safeNorm3(cross(Ngeom, T), vec3(0.0, 0.0, 1.0)) * (vWorldTan.w >= 0.0 ? 1.0 : -1.0);
  }
  mat3 TBN = mat3(T, B, Ngeom);

  vec3 viewVec = uCamPos - vWorldPos;
  float dist = length(viewVec);
  vec3 V = (dist > 1e-4) ? (viewVec / dist) : vec3(0.0, 0.0, 1.0);

  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));

  // Slimmed Pass-2 Planar Reflection Shader (skips uSkyOccTex canyon checks, uMacroTex, POM, decals, rain runnels, parallax rooms & GGX clearcoat)
  if (uIsReflect > 0.5) {
    if (isCharHair || isCharLash) {
      float ca = texture(uCharAtlasAlbedo, baseUv).a;
      if (ca < 0.35) discard;
    }
    vec3 rAlb = isCharAtlas > 0.5
      ? (texture(uCharAtlasAlbedo, baseUv).rgb * vTint.rgb * 0.72)
      : (isResWindow ? vec3(0.012, 0.016, 0.024) : (texture(uAlbedoArray, vec3(baseUv, layer)).rgb * vTint.rgb));
    float rDayF = clamp(uDaylight, 0.0, 1.0);
    float rDuskF = clamp(uDusk, 0.0, 1.0);
    float rSunVis = clamp(rDayF + rDuskF, 0.0, 1.0);
    float rStoryOut = mix(1.0, 0.07, clamp(uStoryDark, 0.0, 1.0) * (1.0 - rSunVis));
    float rNdotL = max(dot(Ngeom, celDir), 0.0);
    float rShad = (rNdotL > 0.001 && isInterior < 0.5) ? sampleMoonShadow(vWorldPos, Ngeom, max(rNdotL, 0.05)) : 0.0;
    vec3 rCelRad = mix(vec3(0.56, 0.72, 1.08) * 1.48, uCelestialColor, rSunVis) * (1.0 - isInterior * 0.92) * rStoryOut;
    vec3 rCol = (rAlb / PI) * rNdotL * rCelRad * rShad;

    int rMaxL = min(uLightCount, 4);
    for (int i = 0; i < 4; i++) {
      if (i >= rMaxL) break;
      vec4 lpr = uLightPosRad[i];
      if (lpr.w < 0.0 && isInterior < 0.5) continue;
      float rad = max(abs(lpr.w), 1.0);
      vec3 Lv = lpr.xyz - vWorldPos;
      float d2 = dot(Lv, Lv);
      if (d2 >= rad * rad) continue;
      float d = sqrt(d2);
      float ndl = max(dot(Ngeom, Lv / max(d, 0.001)), 0.0);
      if (ndl <= 0.0) continue;
      float ratio = d / rad;
      float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
      bool rIsPlayerL = ((uPlayerLightMask & (1 << i)) != 0);
      float att = rIsPlayerL
        ? ((win * win) / (1.18 + 0.12 * d + 0.036 * d2))
        : ((win * win) / (0.34 + 0.24 * d2));
      rCol += (rAlb / PI) * ndl * uLightColor[i].rgb * uLightColor[i].a * att;
    }

    vec3 rAmbSky = mix(vec3(0.034, 0.054, 0.096), uAmbientSky, rSunVis) * rStoryOut;
    vec3 rAmbGnd = mix(vec3(0.018, 0.017, 0.020), uAmbientGround, rSunVis) * rStoryOut;
    rCol += mix(rAmbGnd, rAmbSky, Ngeom.y * 0.5 + 0.5) * rAlb * clamp(vMatAo.y, 0.25, 1.0) * (1.0 - isInterior * 0.85);

    if (vTint.a > 0.005 && isCharAtlas < 0.5) {
      vec3 rEm = isResWindow
        ? (vec3(0.88, 0.56, 0.24) * vTint.a * mix(0.95, 0.05, rDayF))
        : (max(rAlb, vTint.rgb * 0.55) * vTint.a * (layerIdx == 3 ? mix(1.05, 0.12, rDayF) : 1.15));
      rCol += rEm;
    }

    float rFogDist = max(dist - 18.0, 0.0);
    float rFogAmt = clamp(1.0 - exp(-rFogDist * (0.0018 + 0.0032 * uFogDensity) * clamp(uFogBoost, 0.30, 3.0) * mix(1.0, 0.52, rDayF)), 0.0, 0.86);
    vec3 rFogCol = mix(vec3(0.008, 0.014, 0.028) * rStoryOut, uFogTint * 0.72, rSunVis);
    rCol = mix(rCol, rFogCol, rFogAmt);
    fragColor = vec4(sanitizeHdr3(rCol, 64.0), 0.0);
    fragNormalRough = vec4(0.5, 0.5, 1.0, 0.90);
    return;
  }

  vec3 Vtan = vec3(dot(V, T), dot(V, B), dot(V, Ngeom));
  vec3 LtanMoon = vec3(dot(celDir, T), dot(celDir, B), dot(celDir, Ngeom));

  // Strict 2048^2 Sky-Occlusion blocking + Conservatory glasshouse isolation (zero rain/puddles/wetness indoors or under roofs!)
  float exactRoofY = sampleRoofY(uSkyOccTex, vWorldPos.xz);
  float roofExposed = (exactRoofY < -900.0) ? 1.0 : smoothstep(-0.24, -0.02, vWorldPos.y - exactRoofY);
  if (exactRoofY > -900.0 && (exactRoofY - vWorldPos.y) > 0.24) roofExposed = 0.0;
  float skyExposed = (inConservatoryVolume(vWorldPos) || isInterior > 0.5) ? 0.0 : roofExposed;
  float skyCovered = max(sampleSkyCoveredSoft(vWorldPos, exactRoofY, dist), 1.0 - skyExposed);
  float glassSheltered = inConservatoryVolume(vWorldPos) ? 1.0 : 0.0;
  float doorPortalOpen = 0.0;
  for (int dp = 0; dp < 4; dp++) {
    if (dp >= uDoorPortalCount) break;
    vec4 dpt = uDoorPortals[dp];
    if (dpt.w > 0.05) {
      vec4 dpa = uDoorPortalAxes[dp];
      vec3 rel = vWorldPos - dpt.xyz;
      float hasAxis = step(0.1, dot(dpa.xy, dpa.xy));
      float lat = abs(rel.x * (-dpa.y) + rel.z * dpa.x);
      float fwd = rel.x * dpa.x + rel.z * dpa.y;
      float latExcess = max(lat - max(dpa.z, 0.5) * 0.85, 0.0);
      float axisDist = length(vec3(latExcess, rel.y * 0.55, fwd));
      float dDist = mix(length(rel), axisDist, hasAxis);
      float coneMask = mix(1.0, smoothstep(-1.8, 0.35, fwd), hasAxis);
      doorPortalOpen = max(doorPortalOpen, dpt.w * smoothstep(5.4, 0.45, dDist) * coneMask);
    }
  }
  float sheltered = clamp(max(max(skyCovered, isInterior), glassSheltered), 0.0, 1.0);

  float wetness = (isCharAtlas > 0.5 || isHumanSkin) ? 0.0 : clamp(uPuddleWetness, 0.0, 1.0) * skyExposed;
  float canyonEnclosure = (isInterior < 0.5 && dist < 42.0 && vWorldPos.y < 14.0)
    ? sampleCanyonEnclosure(vWorldPos) * (1.0 - smoothstep(28.0, 42.0, dist))
    : 0.0;
  float upMask = smoothstep(0.70, 0.88, Ngeom.y);
  float puddleUpMask = smoothstep(0.90, 0.96, Ngeom.y);

  float layerPuddleWeight = 0.0;
  if (isCharAtlas < 0.5 && isInterior < 0.5 && !isHumanSkin) {
    if (layerIdx == 0) layerPuddleWeight = 1.00;
    else if (layerIdx == 28) layerPuddleWeight = 0.92;
    else if (layerIdx == 16) layerPuddleWeight = 0.38;
    else if (layerIdx == 1 || layerIdx == 5 || layerIdx == 19 || layerIdx == 29) layerPuddleWeight = 0.34;
    else if (layerIdx == 27) layerPuddleWeight = 0.28;
    else if (layerIdx == 30) layerPuddleWeight = 0.24;
    // L17 (autumn earth/leaves/hillside grass), L2 (pitched clay roof tiles), L24/25/26 stay non-puddling
  }

  // Hoist uMacroTex sample for both puddle field (alpha) & macro color/roughness variation
  float macroPuddle = 0.50;
  vec4 m1 = vec4(0.5);
  vec4 m2 = vec4(0.5);
  {
    vec2 mUv1 = vWorldPos.xz * 0.032 + vec2(vWorldPos.y * 0.024, -vWorldPos.y * 0.019);
    vec2 mUv2 = vWorldPos.xz * 0.011 + vec2(0.37, 0.71);
    m1 = texture(uMacroTex, mUv1);
    m2 = texture(uMacroTex, mUv2);
    // Preserve pbr_textures.js sharp bimodal puddle basins (~41% pools vs ~44% ridges) without cross-scale washout!
    macroPuddle = smoothstep(0.16, 0.84, m1.a * 0.78 + m2.a * 0.22);
  }

  // -------------------------------------------------------------------------
  // 0. Distance-Tapered Steep POM (strictly < 18.0m; 0 on L5/L7/L21/L22/skin/residential glass)
  // -------------------------------------------------------------------------
  vec2 uv = baseUv;
  float pomShadow = 1.0;
  float pomDepthScale = 0.0;
  if (isCharAtlas < 0.5 && !isHumanSkin && !isEyeWet && !isResWindow && layerIdx != 5 && layerIdx != 7 && layerIdx != 21 && layerIdx != 22) {
    if (layerIdx == 0 || layerIdx == 28) pomDepthScale = 0.020;
    else if (layerIdx == 16) pomDepthScale = 0.018;
    else if (layerIdx == 2) pomDepthScale = 0.018;
    else if (layerIdx == 1 || layerIdx == 29) pomDepthScale = 0.017;
    else if (layerIdx == 13 || layerIdx == 14) pomDepthScale = 0.016;
    else if (layerIdx == 17 || layerIdx == 18) pomDepthScale = 0.015;
    else if (layerIdx == 8 || layerIdx == 19 || layerIdx == 30) pomDepthScale = 0.014;
    else if (layerIdx == 9 || layerIdx == 27) pomDepthScale = 0.011;
    else if (layerIdx == 12 || layerIdx == 20) pomDepthScale = 0.010;
    else if (layerIdx == 6) pomDepthScale = 0.010;
    else if (layerIdx == 15 || layerIdx == 23 || layerIdx == 24) pomDepthScale = 0.008;
    else if (layerIdx == 25 || layerIdx == 26) pomDepthScale = 0.006;
  }

  if (uPomSteps > 0 && pomDepthScale > 0.0 && dist < 14.0 && (uIsDynamic < 0.5 || dist < 8.0)) {
    float pomFarFade = 1.0 - smoothstep(8.0, 14.0, dist);
    // Keep crisp sculpted stone/plaster/cobble relief at close inspection (0.5..8.5m) while preventing extreme grazing artifacts
    float pomNearFade = mix(0.56, 1.0, smoothstep(0.45, 2.2, dist));
    float pomFade = pomFarFade * pomNearFade;
    float pomGraze = smoothstep(0.36, 0.72, abs(Vtan.z));
    if (pomFade > 0.02 && pomGraze > 0.01) {
      int localPomSteps = (dist < 8.5) ? uPomSteps : min(uPomSteps, 2);
      // Only evaluate expensive multi-tap steep POM on foreground cobblestone, brick, stone & carved plaster!
      bool isPomSurface = (isCharAtlas < 0.5 && isInterior < 0.5 && (layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 16 || layerIdx == 19 || layerIdx == 28 || layerIdx == 29 || layerIdx == 30))
                       || (isCharAtlas < 0.5 && isInterior > 0.5 && (layerIdx == 8 || layerIdx == 10 || layerIdx == 19));
      if (isPomSurface) {
        float prelimPuddle = puddleUpMask * layerPuddleWeight * smoothstep(0.42, 0.72, macroPuddle) * wetness;
        float hScale = pomDepthScale * pomFade * pomGraze * mix(1.0, 0.40, prelimPuddle * 0.75);
        vec3 pomRes = computeSteepPOM(baseUv, ddxUv, ddyUv, layer, Vtan, LtanMoon, hScale, localPomSteps);
        uv = pomRes.xy;
        pomShadow = mix(1.0, pomRes.z, pomFade * pomGraze * (1.0 - isInterior * 0.55));
      }
    }
  }

  // Sample either 2048^2 Character Atlas (CHAR_ATLAS_FLAG = 64) or 24-layer PBR 2D Texture Arrays
  vec4 albedoSample;
  vec4 normalHeightSample;
  vec4 orm;
  vec3 albedo;
  vec3 rawNtan;
  float nLen;
  float surfaceHeight;
  vec3 N;
  float ao;
  float roughness;
  float metallic;
  float texPuddle = 0.0;
  float skinSSSWeight = 0.85;
  float charIrisMask = 0.0;
  float charMouthCav = 1.0;
  float charSkinCc = 0.14;
  float charSkinCcRough = 0.28;
  float specMicroOcc = 1.0;

  if (isCharAtlas > 0.5) {
    // Temporally-jittered Interleaved Gradient Noise for TAA-stable feathered alpha cutout on lashes/brows/hair cards
    vec2 ignPx = gl_FragCoord.xy + vec2(fract(uTime * 11.73) * 5.588238, fract(uTime * 7.31) * 5.588238);
    float charIgn = fract(52.9829189 * fract(dot(ignPx, vec2(0.06711056, 0.00583715))));

    vec2 charUv = uv;
    albedoSample = textureGrad(uCharAtlasAlbedo, charUv, ddxUv, ddyUv);
    if (isCharLash) {
      if (albedoSample.a < 0.06 || albedoSample.a < mix(0.22, 0.72, charIgn)) discard;
    } else if (isCharHair) {
      if (albedoSample.a < 0.05 || albedoSample.a < mix(0.14, 0.78, charIgn)) discard;
    }

    normalHeightSample = textureGrad(uCharAtlasNormal, charUv, ddxUv, ddyUv);
    orm = textureGrad(uCharAtlasOrm, charUv, ddxUv, ddyUv);

    if (isCharEye) {
      // Wet cornea + Snell-refracted concave iris parallax (clamped strictly inside [0.752..0.998, 0.002..0.248]!)
      charIrisMask = smoothstep(0.22, 0.78, orm.b);
      if (charIrisMask > 0.01) {
        float irisDepth = charIrisMask * mix(0.0055, 0.0115, normalHeightSample.a);
        vec2 refrUv = clamp(charUv - (Vtan.xy / max(abs(Vtan.z), 0.38)) * irisDepth, vec2(0.752, 0.002), vec2(0.998, 0.248));
        albedoSample = textureGrad(uCharAtlasAlbedo, refrUv, ddxUv, ddyUv);
        normalHeightSample = textureGrad(uCharAtlasNormal, refrUv, ddxUv, ddyUv);
        orm = textureGrad(uCharAtlasOrm, refrUv, ddxUv, ddyUv);
        charIrisMask = max(charIrisMask, smoothstep(0.22, 0.78, orm.b));
      }
    }

    rawNtan = normalHeightSample.xyz * 2.0 - 1.0;
    nLen = clamp(length(rawNtan), 0.05, 1.0);
    surfaceHeight = normalHeightSample.a;
    vec3 nTan = rawNtan;
    float charNormBoost = isCharSkin ? 0.74 : (isCharEye ? 0.65 : (isCharHair ? 0.86 : 0.72));
    nTan.xy *= charNormBoost;
    nTan = safeNorm3(nTan, vec3(0.0, 0.0, 1.0));
    N = safeNorm3(TBN * nTan, Ngeom);
    metallic = 0.0;
    ao = clamp(orm.r * clamp(vMatAo.y, 0.08, 1.0), 0.06, 1.0);

    if (isCharSkin) {
      // Sculpted velvety nocturnal skin reflectance (calibrated ~0.80x under close 1P lanterns; rich nostril/eyelid/cheekbone cavity AO!)
      albedo = min(albedoSample.rgb * vTint.rgb * 0.61, vec3(0.34));
      ao = clamp(safePow(orm.r, 1.28) * safePow(clamp(vMatAo.y, 0.08, 1.0), 1.18), 0.06, 1.0);
      skinSSSWeight = clamp(mix(0.50, 1.10, orm.b), 0.40, 1.15);
      roughness = clamp(mix(0.46, 0.80, clamp((orm.g - 0.18) / 0.50, 0.0, 1.0)), 0.38, 0.80);
      float moistZone = smoothstep(0.32, 0.18, orm.g); // ONLY moist lips / nose-tip edge catch gentle clearcoat luster
      charSkinCc = mix(0.040, 0.16, moistZone);
      charSkinCcRough = mix(0.38, 0.22, moistZone);
      specMicroOcc = smoothstep(0.08, 0.54, ao); // suppresses glossy leaks in deep nostrils, eyelid creases & neck folds!
    } else if (isCharEye) {
      // Iris-only tinting preserves natural shadowed veined white sclera!
      vec3 eyeTint = mix(vec3(0.80, 0.77, 0.74), vTint.rgb, charIrisMask);
      albedo = min(albedoSample.rgb * eyeTint * 0.74, vec3(0.38));
      // Subtle concave iris normal tilt gives authentic far-rim caustic illumination under convex cornea
      if (charIrisMask > 0.02) {
        vec3 irisN = safeNorm3(TBN * vec3(-nTan.xy * 0.75, max(nTan.z, 0.35)), Ngeom);
        N = safeNorm3(mix(N, irisN, charIrisMask * 0.65), Ngeom);
      }
      roughness = mix(0.10, 0.24, charIrisMask);
      ao = clamp(orm.r * clamp(vMatAo.y, 0.14, 1.0), 0.12, 1.0);
      specMicroOcc = smoothstep(0.10, 0.42, ao);
    } else if (isCharMouth) {
      // Deep oral-cavity darkening & moist enamel teeth (open jawOpen shows recessed dark mouth, never bright white teeth!)
      float mouthAO = clamp(orm.r * clamp(vMatAo.y, 0.04, 1.0), 0.04, 1.0);
      charMouthCav = safePow(mouthAO, 1.80);
      ao = mouthAO;
      albedo = min(albedoSample.rgb * vTint.rgb * mix(0.22, 0.78, charMouthCav), vec3(0.34));
      roughness = clamp(orm.g, 0.14, 0.44);
      specMicroOcc = charMouthCav;
    } else if (isCharLash) {
      albedo = min(albedoSample.rgb * vTint.rgb * 0.85, vec3(0.32));
      roughness = clamp(orm.g, 0.44, 0.72);
      ao = clamp(orm.r * clamp(vMatAo.y, 0.18, 1.0), 0.16, 1.0);
    } else {
      // Alpha-tested hair cards (v=1.0 root -> v=0.75 wispy tip): deep root AO + Kajiya-Kay strand flow!
      float tipT = clamp((1.0 - charUv.y) / 0.25, 0.0, 1.0);
      float rootAO = mix(0.44, 1.0, smoothstep(0.0, 0.36, tipT));
      ao = clamp(orm.r * clamp(vMatAo.y, 0.16, 1.0) * rootAO, 0.12, 1.0);
      albedo = min(albedoSample.rgb * vTint.rgb * mix(0.70, 1.08, tipT), vec3(0.44));
      roughness = clamp(orm.g, 0.24, 0.54);
    }
  } else {
    albedoSample = textureGrad(uAlbedoArray, vec3(uv, layer), ddxUv, ddyUv);
    normalHeightSample = textureGrad(uNormalArray, vec3(uv, layer), ddxUv, ddyUv);
    orm = textureGrad(uOrmArray, vec3(uv, layer), ddxUv, ddyUv);

    // Stochastic / Dual-Scale Anti-Tiling (kills repeating Piazza cobble grids & facade wallpaper seams cleanly!)
    bool isAntiTileSurf = (!isHumanSkin && !isEyeWet && !isResWindow && dist < 68.0 && (
      layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 4 ||
      layerIdx == 8 || layerIdx == 9 || layerIdx == 16 || layerIdx == 17 ||
      layerIdx == 19 || layerIdx == 28 || layerIdx == 29 || layerIdx == 30
    ));
    if (isAntiTileSurf) {
      float antiDistFade = 1.0 - smoothstep(50.0, 68.0, dist);
      // 37-degree rotated 0.37x coarse mineral tap breaks all macro tile grid repetition
      vec2 rot37Uv = vec2(uv.x * 0.7986 - uv.y * 0.6018, uv.x * 0.6018 + uv.y * 0.7986) * 0.37 + vec2(0.31, 0.57);
      vec4 altCoarse = textureGrad(uAlbedoArray, vec3(rot37Uv, layer), ddxUv * 0.37, ddyUv * 0.37);
      if (layerIdx == 0 || layerIdx == 28) {
        // Horizontal cobbles: narrow transition between 0-deg and 90-deg offset patches keeps stones sharp + kills grid lines!
        float patchField = smoothstep(0.41, 0.59, m1.a * 0.52 + m2.r * 0.48);
        vec2 uv90 = vec2(-uv.y, uv.x) * 0.93 + vec2(0.37, 0.61);
        vec4 alb90 = textureGrad(uAlbedoArray, vec3(uv90, layer), vec2(-ddxUv.y, ddxUv.x) * 0.93, vec2(-ddyUv.y, ddyUv.x) * 0.93);
        vec4 nrm90 = textureGrad(uNormalArray, vec3(uv90, layer), vec2(-ddxUv.y, ddxUv.x) * 0.93, vec2(-ddyUv.y, ddyUv.x) * 0.93);
        albedoSample.rgb = mix(albedoSample.rgb, alb90.rgb, patchField * antiDistFade);
        normalHeightSample = mix(normalHeightSample, nrm90, patchField * antiDistFade);
        float cLum = dot(altCoarse.rgb, vec3(0.299, 0.587, 0.114));
        albedoSample.rgb *= mix(0.88, 1.14, clamp(cLum * 4.5, 0.0, 1.0));
      } else if (layerIdx == 1 || layerIdx == 2 || layerIdx == 8 || layerIdx == 16 || layerIdx == 29) {
        // Coursed masonry & coppi roofs: horizontal course-aligned shift preserves stone/tile flow while breaking repeats!
        float courseField = smoothstep(0.34, 0.66, m1.r * 0.56 + m2.g * 0.44) * antiDistFade;
        vec2 uvShift = vec2(uv.x * -0.87 + 0.41, uv.y + floor(uv.x * 0.33) * 0.50);
        vec4 albShift = textureGrad(uAlbedoArray, vec3(uvShift, layer), ddxUv * vec2(-0.87, 1.0), ddyUv * vec2(-0.87, 1.0));
        albedoSample.rgb = mix(albedoSample.rgb, albShift.rgb, courseField * 0.62);
        float cLum = dot(altCoarse.rgb, vec3(0.299, 0.587, 0.114));
        albedoSample.rgb *= mix(0.90, 1.12, clamp(cLum * 3.2, 0.0, 1.0));
      } else {
        // Organic intonaco plaster, earth & iron: smooth dual-scale 37-deg blend completely erases repeats
        float orgField = smoothstep(0.22, 0.78, m1.r * 0.58 + m2.g * 0.42) * antiDistFade;
        vec4 nrmCoarse = textureGrad(uNormalArray, vec3(rot37Uv, layer), ddxUv * 0.37, ddyUv * 0.37);
        albedoSample.rgb = mix(albedoSample.rgb, altCoarse.rgb, orgField * 0.52);
        normalHeightSample = mix(normalHeightSample, nrmCoarse, orgField * 0.42);
      }
    }

    albedo = albedoSample.rgb * vTint.rgb;
    rawNtan = normalHeightSample.xyz * 2.0 - 1.0;
    nLen = clamp(length(rawNtan), 0.05, 1.0);
    vec3 nTan = rawNtan;
    surfaceHeight = normalHeightSample.a;
    float normalBoost = (layerIdx == 21) ? 0.68
                      : (isHumanSkin ? 0.36
                      : ((layerIdx == 7) ? 0.54
                      : ((layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 13 || layerIdx == 14 || layerIdx == 16 || layerIdx == 28 || layerIdx == 29) ? 1.34
                      : ((layerIdx == 9 || layerIdx == 15) ? 1.24
                      : ((layerIdx == 17 || layerIdx == 18 || layerIdx == 19 || layerIdx == 20 || layerIdx == 23 || layerIdx == 24 || layerIdx == 27 || layerIdx == 30) ? 1.18
                      : ((layerIdx == 25 || layerIdx == 26) ? 1.06
                      : ((layerIdx == 8) ? 1.08
                      : ((layerIdx == 6) ? 0.96
                      : ((layerIdx == 22) ? 0.86 : 0.96)))))))));
    if (layerIdx == 6 || layerIdx == 18) {
      float graze = smoothstep(0.30, 0.85, 1.0 - max(dot(Ngeom, V), 0.0));
      normalBoost *= mix(1.0, 0.45, graze);
    }
    nTan.xy *= normalBoost;
    nTan = safeNorm3(nTan, vec3(0.0, 0.0, 1.0));
    N = safeNorm3(TBN * nTan, Ngeom);

    ao = clamp(orm.r * clamp(vMatAo.y, 0.15, 1.0), 0.12, 1.0);
    roughness = clamp(orm.g, 0.04, 0.96);
    // Toksvig normal-variance roughness widening eliminates plastic distant sheen on mipped bumps
    if (!isHumanSkin) {
      roughness = sqrt(clamp(roughness * roughness + (1.0 - nLen) * 0.85, 0.002, 0.92));
    }
    metallic = clamp(orm.b, 0.0, 1.0);
    texPuddle = orm.a;

    // Distance-attenuated (0.3..10.5m) world-space procedural micro-normal & micro-roughness grain (3-tap fast ALU, zero distant aliasing!)
    if (!isHumanSkin && !isEyeWet && !isResWindow && layerIdx != 3 && layerIdx != 5 && layerIdx != 21 && layerIdx != 22 && dist < 10.5) {
      float microDistFade = (1.0 - smoothstep(3.2, 10.2, dist)) * smoothstep(0.06, 0.28, dist);
      if (microDistFade > 0.01) {
        vec2 mCoord = vec2(dot(vWorldPos, T), dot(vWorldPos, B));
        float pxFoot = max(length(vec2(dot(ddxWp, T), dot(ddxWp, B))), length(vec2(dot(ddyWp, T), dot(ddyWp, B))));
        vec2 mFreq = vec2(20.0, 20.0);
        float mNormAmp = 0.14;
        float mRoughAmp = 0.075;
        float mAlbAmp = 0.045;
        if (layerIdx == 9 || layerIdx == 15 || layerIdx == 19 || layerIdx == 30) {
          mFreq = vec2(24.0, 24.0); mNormAmp = 0.19; mRoughAmp = 0.085; mAlbAmp = 0.055;
        } else if (layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 16 || layerIdx == 28 || layerIdx == 29) {
          mFreq = vec2(18.0, 18.0); mNormAmp = 0.23; mRoughAmp = 0.100; mAlbAmp = 0.060;
        } else if (layerIdx == 27) {
          mFreq = vec2(22.0, 22.0); mNormAmp = 0.16; mRoughAmp = 0.080; mAlbAmp = 0.045;
        } else if (layerIdx == 6 || layerIdx == 8 || layerIdx == 14) {
          mFreq = vec2(14.0, 62.0); mNormAmp = 0.16; mRoughAmp = 0.085; mAlbAmp = 0.050;
        } else if (layerIdx == 7 || layerIdx == 10) {
          mFreq = vec2(52.0, 52.0); mNormAmp = 0.15; mRoughAmp = 0.060; mAlbAmp = 0.040;
        } else if (layerIdx == 24) {
          mFreq = vec2(36.0, 36.0); mNormAmp = 0.14; mRoughAmp = 0.065; mAlbAmp = 0.035;
        } else if (layerIdx == 4 || layerIdx == 11 || layerIdx == 12 || layerIdx == 20 || layerIdx == 25 || layerIdx == 26) {
          mFreq = vec2(30.0, 30.0); mNormAmp = 0.065; mRoughAmp = 0.045; mAlbAmp = 0.025;
        }
        float aliasDamp = 1.0 - smoothstep(0.016, 0.056, pxFoot * max(mFreq.x, mFreq.y));
        float mWeight = microDistFade * aliasDamp;
        if (mWeight > 0.01) {
          vec2 p1 = mCoord * mFreq;
          float n0 = smoothNoise(p1);
          float nx = smoothNoise(p1 + vec2(0.18, 0.0));
          float ny = smoothNoise(p1 + vec2(0.0, 0.18));
          vec2 mGrad = vec2(nx - n0, ny - n0) * 5.6;
          N = safeNorm3(N + (T * mGrad.x + B * mGrad.y) * (mNormAmp * mWeight), Ngeom);
          float mVal = (n0 * 0.65 + (nx + ny) * 0.175) - 0.5;
          roughness = clamp(roughness + mVal * (mRoughAmp * mWeight), 0.04, 0.96);
          albedo *= (1.0 + mVal * (mAlbAmp * mWeight));
        }
      }
    }

    // Legacy Human Skin fallback (for any non-atlas dynamic actor parts)
    if (isHumanSkin) {
      if (layerIdx == 21) {
        albedo = min(albedoSample.rgb * vTint.rgb * 0.68, vec3(0.36));
      } else {
        albedo = min(mix(vTint.rgb * 0.56, albedoSample.rgb * vTint.rgb * 0.62, 0.24), vec3(0.34));
      }
      float tZone = smoothstep(0.45, 0.18, orm.g) * 0.10;
      roughness = clamp(mix(0.48, 0.68, orm.g) - tZone, 0.42, 0.70);
      metallic = 0.0;
      ao = clamp(ao, 0.16, 1.0);
    } else if (isEyeWet) {
      albedo = min(vTint.rgb * 0.54, vec3(0.38));
      roughness = 0.06;
      metallic = 0.0;
      ao = clamp(vMatAo.y, 0.25, 1.0);
    }
  }

  // Photoreal Residential Interior-Mapped Windows (L3 exterior with vTint.a <= 0.45): crown glass, grime, rain streaks & dark drapes!
  vec4 resWinData = vec4(0.0);
  vec3 resWinCurtain = vec3(0.0);
  float resWinGrime = 0.0;
  vec3 resWinGlassN = Ngeom;
  if (isResWindow) {
    vec4 paneMeta;
    resWinData = computePhotorealWindow(vUv, Vtan, vTint.a, vTint.rgb, resWinCurtain, paneMeta);
    float gMask = resWinData.a;
    vec2 subUv = paneMeta.xy;
    float edgeClear = paneMeta.z;
    float subSeed = paneMeta.w;

    // Independent per-sub-pane antique crown-glass tilt + gentle hand-blown wave + raindrop streaks on glass
    vec2 subTilt = vec2(fract(subSeed * 17.3) - 0.5, fract(subSeed * 31.7) - 0.5) * 0.105;
    vec2 crownWave = vec2(
      sin(subUv.x * 5.8 + subSeed * 9.0 + vWorldPos.y * 2.4),
      cos(subUv.y * 5.2 - subSeed * 7.0 + (vWorldPos.x + vWorldPos.z) * 2.1)
    ) * 0.034;
    vec2 glassRunN = vec2(0.0);
    float glassWetStreak = 0.0;
    if (uIsReflect < 0.5 && uRainDensity > 0.05 && dist < 34.0) {
      float gwCoord = (abs(Ngeom.z) > abs(Ngeom.x)) ? vWorldPos.x : vWorldPos.z;
      vec3 gRun = computeWallRainRunnels(vec2(gwCoord * 1.65, vWorldPos.y * 1.45), uTime * 0.85, clamp(uRainDensity, 0.0, 1.0));
      float gFade = 1.0 - smoothstep(20.0, 34.0, dist);
      glassRunN = gRun.xy * (0.14 * gFade);
      glassWetStreak = gRun.z * gFade;
    }
    vec2 gTilt = subTilt + crownWave + glassRunN;
    resWinGlassN = safeNorm3(Ngeom + T * gTilt.x + B * gTilt.y, Ngeom);

    // Subtle 3D timber bevel normal on wooden mullions so sash bars catch warm lantern rims
    vec2 barBevel = (subUv - 0.5) * (1.0 - gMask) * 0.22;
    vec3 Nframe = safeNorm3(Ngeom + T * barBevel.x + B * barBevel.y, Ngeom);
    N = safeNorm3(mix(Nframe, resWinGlassN, gMask), Ngeom);

    // Authentic glass grime / condensation around muntin corners & lower sill + mottled night mist variation
    float cornerDust = 1.0 - smoothstep(0.0, 0.42, edgeClear);
    float sillMist = (1.0 - smoothstep(0.0, 0.34, subUv.y)) * 0.55;
    float mistMottle = smoothNoise(vWorldPos.xy * 3.8 + vec2(vWorldPos.z * 3.4, subSeed * 11.0));
    resWinGrime = clamp((cornerDust * 0.68 + sillMist + mistMottle * 0.26) * (1.0 - glassWetStreak * 0.65), 0.0, 1.0) * gMask;

    // Clean center is obsidian transparent (0.001..0.002), dusty putty corners have subtle dark grime (zero frosted diffuse wash!)
    vec3 glassDustAlb = mix(vec3(0.001, 0.0015, 0.002), vec3(0.008, 0.0075, 0.0068), resWinGrime * 0.65);
    albedo = mix(vec3(0.028, 0.022, 0.017), glassDustAlb, gMask);
    float glassRough = clamp(mix(0.024, 0.115, resWinGrime * 0.76 + mistMottle * 0.18) - glassWetStreak * 0.025, 0.020, 0.135);
    roughness = mix(0.58, glassRough, gMask);
    metallic = 0.0;
    ao = mix(clamp(vMatAo.y, 0.25, 1.0), mix(1.0, 0.72, cornerDust * 0.55), gMask);
  }

  // Multi-scale world-space macro variation + mineral hue breakup (breaks tiling across large brick/plaster/cobble surfaces!)
  float macroMossMask = 0.0;
  if (isCharAtlas < 0.5 && !isHumanSkin && !isEyeWet && layerIdx != 3 && layerIdx != 7 && layerIdx != 11 && layerIdx != 21 && layerIdx != 22 && layerIdx != 23 && layerIdx != 24 && layerIdx != 25 && layerIdx != 26) {
    vec4 m3 = texture(uMacroTex, vWorldPos.xz * 0.0052 + vec2(vWorldPos.y * 0.009, 0.61));
    float mTint = m1.r * 0.52 + m2.r * 0.30 + m3.r * 0.18;
    float mLuma = m1.g * 0.52 + m2.g * 0.30 + m3.g * 0.18;
    float mRgh  = m1.b * 0.56 + m2.b * 0.28 + m3.b * 0.16;
    macroMossMask = macroPuddle;

    // Gentle mineral warmth/coolness & subtle luminance modulation (zero muddy grey blotches in Day!)
    float lumaAmp = isInterior > 0.5 ? 0.10 : mix(0.11, 0.17, wetness);
    vec3 tempShift = mix(vec3(0.92, 0.96, 1.05), vec3(1.07, 1.01, 0.92), mTint);
    albedo *= mix(vec3(1.0), tempShift, isInterior > 0.5 ? 0.45 : 0.85);
    albedo *= mix(1.0 - lumaAmp, 1.0 + lumaAmp * 0.85, mLuma);
    roughness = clamp(roughness + (mRgh - 0.5) * (isInterior > 0.5 ? 0.12 : 0.22), 0.04, 0.96);
  }

  // Height-blended mortar-crevice dampness + stone crown micro-sheen + exterior intonaco plaster-peel brick exposure & eave rain streaks
  if (isCharAtlas < 0.5 && isInterior < 0.5 && !isHumanSkin && !isEyeWet) {
    if (layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 16 || layerIdx == 19 || layerIdx == 27 || layerIdx == 28 || layerIdx == 29 || layerIdx == 30) {
      float creviceMask = smoothstep(0.42, 0.10, surfaceHeight);
      float crownPolish = smoothstep(0.54, 0.88, surfaceHeight);
      ao *= mix(1.0, 0.66, creviceMask);
      albedo *= mix(1.0, 0.78, creviceMask);
      roughness = mix(roughness, 0.86, creviceMask * (1.0 - wetness * 0.65) * 0.32);
      roughness = mix(roughness, 0.22, creviceMask * (0.24 + 0.54 * wetness));
      // Traffic-worn & rain-kissed cobblestone/masonry crowns catch crisper grazing micro-contrast
      roughness *= mix(1.0, mix(0.88, 0.76, wetness), crownPolish);
    }
    if ((layerIdx == 19 || layerIdx == 30 || layerIdx == 4) && abs(Ngeom.y) < 0.45) {
      float lowWall = 1.0 - smoothstep(uWaterY + 0.8, uWaterY + 3.6, vWorldPos.y);
      float cornerZone = smoothstep(0.84, 0.36, vMatAo.y);
      float peelZone = clamp(max(lowWall * 0.85, cornerZone * 0.75), 0.0, 1.0);
      if (peelZone > 0.08) {
        float peelNoise = m1.g * 0.48 + m2.a * 0.32 + (1.0 - surfaceHeight) * 0.35;
        float peelMask = smoothstep(0.68, 0.82, peelNoise * (0.55 + 0.55 * peelZone));
        if (peelMask > 0.02) {
          float mortarCheck = smoothstep(0.32, 0.48, fract(vWorldPos.y * 11.5)) * smoothstep(0.18, 0.32, fract((abs(Ngeom.z) > abs(Ngeom.x) ? vWorldPos.x : vWorldPos.z) * 4.5));
          vec3 exposedBrick = mix(vec3(0.40, 0.35, 0.28), vec3(0.34, 0.14, 0.09) * (0.85 + 0.30 * m1.r), mortarCheck);
          albedo = mix(albedo, exposedBrick, peelMask * 0.78);
          roughness = mix(roughness, 0.82, peelMask * 0.65);
          ao *= mix(1.0, 0.78, peelMask * (1.0 - peelMask * 0.4));
        }
      }
      // Subtle vertical rain-streak grime descending under architectural eaves & cornices
      if (skyCovered > 0.22 || vMatAo.y < 0.78) {
        float wCoord = (abs(Ngeom.z) > abs(Ngeom.x)) ? vWorldPos.x : vWorldPos.z;
        float streakN = smoothNoise(vec2(wCoord * 3.8, vWorldPos.y * 0.42));
        float streakMask = smoothstep(0.54, 0.84, streakN) * clamp(max(skyCovered * 0.7, (0.82 - vMatAo.y) * 1.4), 0.0, 1.0);
        albedo *= mix(1.0, 0.66, streakMask * 0.72);
        roughness = mix(roughness, 0.44, streakMask * 0.45);
      }
    }
  }

  // Multi-scale rotated/jittered procedural world-space weathering decals (works at ALL terrain heights!)
  if (isCharAtlas < 0.5 && isInterior < 0.5 && dist < 40.0 && !isHumanSkin) {
    float decalFade = 1.0 - smoothstep(24.0, 40.0, dist);
    if ((layerIdx == 1 || layerIdx == 29) && abs(Ngeom.y) < 0.45) {
      float wCoord = (abs(Ngeom.z) > abs(Ngeom.x)) ? vWorldPos.x : vWorldPos.z;
      // Ground-contact via baked wallAO (works on Hilltop Cemetery y=24m!) + canal waterline band
      float baseContact = smoothstep(0.86, 0.28, vMatAo.y);
      float canalBand = 1.0 - smoothstep(0.0, 2.4, abs(vWorldPos.y - (uWaterY + 0.95)));
      float lowerZone = max(baseContact, canalBand);

      float cellW = 3.4;
      float panelIdx = floor(wCoord / cellW);
      float bandIdx = floor(vWorldPos.y / 3.8);
      float panelSeed = hash21(vec2(panelIdx, bandIdx * 7.13 + floor((vWorldPos.x + vWorldPos.z) * 0.09)));
      if (panelSeed > 0.34 && (lowerZone > 0.05 || panelSeed > 0.62)) {
        float jitterU = (hash21(vec2(panelIdx, bandIdx) + 3.1) - 0.5) * 0.18;
        float uLoc = clamp(fract(wCoord / cellW + jitterU), 0.04, 0.96);
        float vLoc = lowerZone > 0.15
          ? clamp(1.0 - baseContact * 0.85 + (fract(vWorldPos.y * 0.35) - 0.5) * 0.16, 0.04, 0.96)
          : clamp(fract(vWorldPos.y / 3.8), 0.04, 0.96);
        vec2 loc = vec2(uLoc, vLoc);
        vec2 tile = (lowerZone > 0.25 && panelSeed < 0.64)
          ? vec2(panelSeed > 0.48 ? 1.0 : 0.0, 1.0) // moss_creep
          : ((panelSeed > 0.78) ? vec2(panelSeed > 0.89 ? 3.0 : 2.0, 0.0) : vec2(panelSeed > 0.56 ? 1.0 : 0.0, 2.0)); // grime / water_stain
        vec2 decUv = (tile + loc) * 0.25;
        vec2 ddxDec = vec2((abs(Ngeom.z) > abs(Ngeom.x) ? ddxWp.x : ddxWp.z) * (0.25 / cellW), ddxWp.y * 0.065);
        vec2 ddyDec = vec2((abs(Ngeom.z) > abs(Ngeom.x) ? ddyWp.x : ddyWp.z) * (0.25 / cellW), ddyWp.y * 0.065);
        vec4 dec = textureGrad(uDecalAtlas, decUv, ddxDec, ddyDec);
        float zWeight = lowerZone > 0.05 ? mix(0.48, 1.0, lowerZone) : 0.45;
        float nearDecalSoft = mix(0.44, 1.0, smoothstep(0.65, 3.4, dist));
        float wDec = dec.a * decalFade * zWeight * nearDecalSoft * (0.44 + 0.28 * macroMossMask);
        albedo = mix(albedo, max(dec.rgb, albedo * 0.44), wDec * 0.68);
        ao *= mix(1.0, 0.80, wDec);
        roughness = mix(roughness, 0.38, wDec * wetness * 0.48);
        // Subtle normal perturbation from decal alpha/luma edge
        float dLuma = dot(dec.rgb, vec3(0.3, 0.6, 0.1));
        N = safeNorm3(N + (T * (dLuma - 0.4) + B * (dec.a - 0.5)) * (wDec * 0.18), Ngeom);
      }
    } else if ((layerIdx == 0 || layerIdx == 28) && upMask > 0.75) {
      // Realistic ~0.85m cast-iron street drain grates & sparse organic seam moss/cracks (eliminates 4m grey disks/blotches!)
      float drainCell = 11.5;
      vec2 dCell = floor(vWorldPos.xz / drainCell);
      vec2 dRaw = fract(vWorldPos.xz / drainCell) - 0.5;
      float dSeed = hash21(dCell + vec2(17.3, 31.7));
      bool flatRoad = (Ngeom.y > 0.96 && vMatAo.y > 0.70 && vWorldPos.y > uWaterY + 0.6 && abs(vWorldPos.x) > 4.5);
      if (dSeed > 0.955 && flatRoad) {
        vec2 dLoc = dRaw * 11.5 + 0.5;
        if (dLoc.x > 0.06 && dLoc.x < 0.94 && dLoc.y > 0.06 && dLoc.y < 0.94) {
          vec2 tile = vec2(dSeed > 0.978 ? 3.0 : 2.0, 2.0);
          vec2 decUv = (tile + dLoc) * 0.25;
          vec4 dec = textureGrad(uDecalAtlas, decUv, ddxWp.xz * (0.25 * 11.5 / drainCell), ddyWp.xz * (0.25 * 11.5 / drainCell));
          float wDec = dec.a * decalFade * 0.86;
          albedo = mix(albedo, dec.rgb, wDec);
          ao *= mix(1.0, 0.58, wDec);
          metallic = mix(metallic, 0.76, wDec);
          roughness = mix(roughness, 0.26, wDec);
          N = safeNorm3(N + (T * (dec.r - 0.5) + B * (dec.g - 0.5)) * (wDec * 0.35), Ngeom);
        }
      } else {
        float cellSize = 6.2;
        vec2 gCell = floor(vWorldPos.xz / cellSize);
        vec2 gRaw = fract(vWorldPos.xz / cellSize) - 0.5;
        float gSeed = hash21(gCell + vec2(7.3, 19.1));
        vec2 jOff = (vec2(hash21(gCell + 1.9), hash21(gCell + 13.7)) - 0.5) * 0.22;
        float ang = hash21(gCell + 41.3) * 6.2831853;
        float ca = cos(ang), sa = sin(ang);
        vec2 gRot = mat2(ca, -sa, sa, ca) * (gRaw - jOff);
        vec2 gLoc = gRot * mix(1.05, 1.45, hash21(gCell + 29.7)) + 0.5;
        if (gSeed > 0.78 && gLoc.x > 0.08 && gLoc.x < 0.92 && gLoc.y > 0.08 && gLoc.y < 0.92) {
          vec2 tile = (gSeed > 0.89) ? vec2(gSeed > 0.94 ? 3.0 : 2.0, 1.0) : vec2(gSeed > 0.83 ? 1.0 : 0.0, 1.0);
          vec2 decUv = (tile + gLoc) * 0.25;
          vec4 dec = textureGrad(uDecalAtlas, decUv, ddxWp.xz * (0.25 / cellSize), ddyWp.xz * (0.25 / cellSize));
          float radialSoft = smoothstep(0.45, 0.14, length(gLoc - 0.5));
          float wDec = dec.a * decalFade * radialSoft * mix(0.20, 0.44, wetness);
          albedo = mix(albedo, max(dec.rgb, albedo * 0.55), wDec);
          ao *= mix(1.0, 0.82, wDec);
          N = safeNorm3(N + (T * (dec.r - 0.5) + B * (dec.g - 0.5)) * (wDec * 0.14), Ngeom);
        }
      }
    }
  }

  // Dual-layer physically-based obsidian cobblestone puddles:
  // Layer 1 (puddleBrim): outer capillary seepage & pooled mortar joints;
  // Layer 2 (puddle / puddleMirror): standing mirror water sheet (roughness 0.042..0.076, Fresnel F0 = 0.02..0.04) with 3-octave raindrop ripple rings!
  // Strictly 0 indoors, under uSkyOccTex roofs/sottoporteghi, inside Conservatory, or on human skin!
  float basinHeight = 1.0 - surfaceHeight;
  float jointPool = clamp(1.0 - smoothstep(0.16, 0.64, surfaceHeight), 0.0, 1.0);
  float cov = clamp(uPuddleCoverage, 0.05, 0.85);
  float waterLevel = macroPuddle + (layerIdx == 0 || layerIdx == 28 ? (basinHeight * 0.24 + texPuddle * 0.15 - 0.11) : (texPuddle * 0.16));
  float lowThresh = clamp(0.68 - cov * 0.48, 0.24, 0.64);
  float hiThresh  = clamp(lowThresh + 0.11, 0.35, 0.82);
  float rawPuddle = smoothstep(lowThresh, hiThresh, waterLevel);
  float rawBrim   = smoothstep(lowThresh - 0.14, hiThresh - 0.01, waterLevel + jointPool * 0.06);
  float puddle = isHumanSkin ? 0.0 : (puddleUpMask * layerPuddleWeight * rawPuddle * wetness);
  float puddleBrim = isHumanSkin ? 0.0 : clamp(puddleUpMask * layerPuddleWeight * rawBrim * wetness - puddle, 0.0, 1.0);
  float puddleMirror = smoothstep(0.22, 0.56, puddle);
  float meniscus = isHumanSkin ? 0.0 : (puddleUpMask * layerPuddleWeight * wetness
    * smoothstep(lowThresh - 0.11, lowThresh + 0.02, waterLevel) * (1.0 - smoothstep(lowThresh + 0.02, hiThresh + 0.03, waterLevel)));

  // Stronger animated vertical wet-wall rain runnels on exterior vertical masonry/cliff/stucco/stone (L1, L16, L19, L20)
  float wallRunnelMask = 0.0;
  vec3 Ncoat = isCharEye ? Ngeom : (isResWindow || isCharAtlas > 0.5 ? N : safeNorm3(mix(N, Ngeom, clamp(wetness * (0.30 + 0.36 * upMask), 0.0, 0.66)), Ngeom));
  float runnelAmt = clamp(uRainDensity * uRunnelStrength, 0.0, 1.35);
  if (isCharAtlas < 0.5 && isInterior < 0.5 && (layerIdx == 1 || layerIdx == 16 || layerIdx == 19 || layerIdx == 20 || layerIdx == 29 || layerIdx == 30) && abs(Ngeom.y) < 0.45 && skyExposed > 0.08 && runnelAmt > 0.05 && dist < 32.0) {
    float wCoord = (abs(Ngeom.z) > abs(Ngeom.x)) ? vWorldPos.x : vWorldPos.z;
    float runDistFade = 1.0 - smoothstep(20.0, 32.0, dist);
    vec3 runnel = computeWallRainRunnels(vec2(wCoord, vWorldPos.y), uTime, clamp(runnelAmt * 1.25, 0.0, 1.0) * skyExposed);
    wallRunnelMask = clamp(runnel.z * runDistFade * 1.38, 0.0, 1.0);
    if (wallRunnelMask > 0.01) {
      vec3 horizAxis = safeNorm3(cross(vec3(0.0, 1.0, 0.0), Ngeom), vec3(1.0, 0.0, 0.0));
      Ncoat = safeNorm3(Ncoat + (horizAxis * runnel.x + vec3(0.0, 1.0, 0.0) * runnel.y) * (0.56 * runDistFade), Ngeom);
    }
  }

  // Deep physical wet-porosity darkening (porous mortar joints & limestone darken to 0.29..0.38x, standing puddles 0.31x, capillary brim 0.42x)
  float dampDarken = wetness * (1.0 - puddle) * (1.0 - metallic);
  if (isCharAtlas < 0.5 && isInterior < 0.5 && layerIdx != 5 && layerIdx != 3 && layerIdx != 22 && !isHumanSkin && !isEyeWet) {
    float porosity = (layerIdx == 0 || layerIdx == 1 || layerIdx == 2 || layerIdx == 16 || layerIdx == 17 || layerIdx == 19 || layerIdx == 20 || layerIdx == 27 || layerIdx == 28 || layerIdx == 29 || layerIdx == 30) ? 1.0
                   : ((layerIdx == 25 || layerIdx == 26) ? 0.12 : ((layerIdx == 7 || layerIdx == 23 || layerIdx == 24) ? 0.38 : 0.65));
    float wetStoneTint = mix(0.52, mix(0.43, 0.33, jointPool * 0.72), upMask);
    albedo *= mix(1.0, wetStoneTint, dampDarken * porosity);
    albedo *= mix(1.0, 0.31, puddle);
    albedo *= mix(1.0, 0.42, max(meniscus, puddleBrim * 0.78));
    albedo *= mix(1.0, 0.50, wallRunnelMask);
    // Lagoon tide-line dark algae/moss (-0.6m..+0.88m) & rising capillary dampness (to +1.35m) on quays, piers & canal facades
    if (abs(Ngeom.y) < 0.65 && vWorldPos.y >= uWaterY - 0.60 && vWorldPos.y <= uWaterY + 1.35) {
      float relH = vWorldPos.y - uWaterY;
      float capNoise = 0.62 + 0.38 * smoothNoise(vWorldPos.xz * 1.45 + vec2(vWorldPos.y * 1.8));
      float risingDamp = (1.0 - smoothstep(0.15, 1.35, relH)) * capNoise;
      float algaeZone = (1.0 - smoothstep(0.05, 0.88, relH)) * smoothstep(-0.62, -0.08, relH + 0.15) * capNoise;
      albedo *= mix(1.0, 0.48, risingDamp * 0.75);
      albedo = mix(albedo, vec3(0.07, 0.10, 0.055) * (0.65 + 0.35 * capNoise), algaeZone * 0.70);
      roughness = mix(roughness, mix(0.12, 0.26, clamp(relH / 1.1, 0.0, 1.0)), risingDamp * 0.80);
    }
  }

  // Crisp 3-octave concentric raindrop ripple rings strictly inside standing puddle basins (never etched into dry cobbles!)
  float rippleDrive = clamp(uRainDensity * uPuddleRippleAmp, 0.0, 1.35);
  float rippleCrest = 0.0;
  float ripplePoolMask = smoothstep(0.12, 0.50, puddle);
  if (ripplePoolMask > 0.01 && dist < 34.0) {
    vec3 flatPuddleN = vec3(0.0, 1.0, 0.0);
    if (rippleDrive > 0.02) {
      float ripDistFade = 1.0 - smoothstep(19.0, 34.0, dist);
      float cyc1 = fract(uTime * 0.95);
      float cyc2 = fract(uTime * 0.95 + 0.5);
      float w1 = sin(cyc1 * PI);
      float w2 = sin(cyc2 * PI);
      vec2 rTile1 = vWorldPos.xz * 0.54 + floor(uTime * 0.95) * vec2(0.37, 0.61);
      vec2 rTile2 = vWorldPos.xz * 0.88 + floor(uTime * 0.95 + 0.5) * vec2(0.53, 0.29);
      vec2 texRip = (texture(uRainNormalTex, rTile1).xy * 2.0 - 1.0) * w1 +
                    (texture(uRainNormalTex, rTile2).xy * 2.0 - 1.0) * w2;
      vec2 procRip = proceduralRainRipples(vWorldPos.xz, uTime, ripDistFade);
      vec2 ripGrad = (texRip * 0.52 * ripDistFade + procRip * 0.64) * wetness * rippleDrive * ripplePoolMask;
      rippleCrest = clamp(length(ripGrad) * 1.55, 0.0, 1.0) * puddleMirror * ripDistFade;
      flatPuddleN = safeNorm3(vec3(ripGrad.x, 1.0, ripGrad.y), vec3(0.0, 1.0, 0.0));
    }
    Ncoat = safeNorm3(mix(Ncoat, flatPuddleN, clamp(puddle * 1.22, 0.0, 1.0)), vec3(0.0, 1.0, 0.0));
    N = safeNorm3(mix(N, flatPuddleN, clamp(puddleMirror * 0.96 + puddle * 0.16, 0.0, 0.98)), vec3(0.0, 1.0, 0.0));
  }

  // Per-layer roughness & metallic tuning: damp cobble crowns + capillary brim (0.14..0.22) contrast against mirror puddles (0.042..0.076)
  float duskCobbleSheen = (isCharAtlas < 0.5 && (layerIdx == 0 || layerIdx == 28) && isInterior < 0.5) ? clamp(uDusk, 0.0, 1.0) * 0.24 * skyExposed : 0.0;
  if (isCharAtlas < 0.5) {
    float effWet = max(wetness, duskCobbleSheen);
    bool isCobbleLayer = (layerIdx == 0 || layerIdx == 28);
    float wetRough = roughness * mix(1.0, isCobbleLayer ? 0.70 : ((layerIdx == 17) ? 0.92 : 0.64), effWet * (0.42 + 0.58 * upMask));
    wetRough = max(wetRough, isCobbleLayer ? mix(0.22, 0.14, jointPool * effWet) : ((layerIdx == 17) ? 0.62 : ((layerIdx == 2) ? 0.34 : 0.13)));
    wetRough = mix(wetRough, 0.13, puddleBrim * 0.76);
    float puddleRough = mix(0.076, 0.044, puddleMirror);
    roughness = mix(wetRough, puddleRough, smoothstep(0.14, 0.52, puddle));
    roughness = mix(roughness, 0.16, meniscus * 0.68);
    roughness = mix(roughness, 0.09, wallRunnelMask * 0.76);
  }

  bool isWroughtIron = false;
  bool isSmokedLanternGlass = false;
  bool isGondolaLacquer26 = false;
  if (isCharAtlas < 0.5) {
    if (layerIdx == 4) {
      isSmokedLanternGlass = (uIsDynamic > 0.5 && vTint.b > vTint.r * 1.10 && vTint.b < 0.24);
      bool isWarmOrLeather = (vTint.r >= vTint.b * 1.02);
      bool isPianoZone = (length(vWorldPos.xz - uPianoPos.xz) < 3.6 && vWorldPos.y < uPianoPos.y + 1.5);
      bool isDarkEbony = (max(vTint.r, max(vTint.g, vTint.b)) < 0.07);
      bool isGondolaHull = (vWorldPos.y < uWaterY + 1.65 && max(vTint.r, max(vTint.g, vTint.b)) <= 0.19 && vTint.b < 0.195 && uIsDynamic < 0.5);
      isWroughtIron = (!isSmokedLanternGlass && !isWarmOrLeather && !isPianoZone && !isDarkEbony && !isGondolaHull);
      if (isSmokedLanternGlass) {
        // 1P/3P handheld lantern smoked-glass glazing bevels & rebates: crisp glassy specular rim!
        metallic = 0.0;
        roughness = 0.042;
      } else if (isWroughtIron) {
        metallic = 0.88;
        float ironEdge = smoothstep(0.48, 0.86, surfaceHeight);
        roughness = clamp(mix(roughness * 2.1 + 0.16, 0.22, ironEdge * 0.45), 0.22, 0.50);
      } else if (vTint.r > 0.7 && vTint.b > 0.45) {
        metallic = 0.0;
        roughness = clamp(roughness * 1.5 + 0.07, 0.16, 0.32);
      } else {
        metallic = 0.0;
        roughness = clamp(roughness, 0.050, 0.12);
      }
    } else if (layerIdx == 5 && !isHumanSkin) {
      if (uIsDynamic > 0.5) {
        roughness = min(roughness, 0.08);
      } else if (upMask > 0.5) {
        roughness = min(roughness, mix(0.22, 0.09, wetness));
      }
    } else if (layerIdx == 6 || layerIdx == 14) {
      // Dark walnut, aged European timber & carved oak doors: satin hand-rubbed wood grain ridges vs matte pores
      float woodGrainRidge = smoothstep(0.44, 0.82, surfaceHeight);
      roughness = clamp(mix(0.84, layerIdx == 14 ? 0.34 : 0.44, woodGrainRidge) * mix(1.0, 0.72, wetness), 0.24, 0.88);
    } else if (layerIdx == 18) {
      roughness = clamp(roughness, 0.74, 0.96);
    } else if (layerIdx == 7 || layerIdx == 10) {
      // Charcoal wool overcoat & interior crimson velvet/carpet: plush matte cloth
      roughness = clamp(roughness, 0.62, 0.90);
    } else if (layerIdx == 8) {
      // Herringbone oak/walnut parquet: preserve crisp dark-groove vs waxed satin-plank contrast (R 0.17..0.74)
      float plankPolish = smoothstep(0.42, 0.84, surfaceHeight);
      roughness = clamp(roughness * mix(0.96, 0.78, plankPolish), 0.17, 0.74);
    } else if (layerIdx == 11) {
      // Polished & aged Venetian brass / bronze (1P handheld lantern frame, organ pipes, candelabras, chandeliers)
      metallic = max(metallic, 0.88);
      float brassPolish = smoothstep(0.40, 0.84, surfaceHeight);
      roughness = clamp(mix(roughness * 0.92, 0.11, brassPolish * 0.46), 0.10, 0.28);
    } else if (layerIdx == 12) {
      // Polished black/white interior marble floor tiles: crisp dry SSR reflections!
      roughness = clamp(roughness, 0.08, 0.22);
    } else if (layerIdx == 15) {
      // Hand-troweled matte Venetian ceiling & cornice plaster (zero shiny plastic ceiling hotspots!)
      roughness = clamp(roughness, 0.76, 0.96);
    } else if (layerIdx == 9 && isInterior > 0.5) {
      // Interior marmorino lime plaster walls: soft satin-matte eggshell finish
      roughness = clamp(roughness, 0.56, 0.90);
    } else if (layerIdx == 22) {
      // Hair strands & iridescent midnight-blue/violet raven plumage
      roughness = clamp(roughness, 0.22, 0.50);
    } else if (layerIdx == 24) {
      // Weathered oiled leather (Killer cloak, mask, harness, boots & upholstery)
      metallic = 0.0;
      roughness = clamp(roughness * 0.88, 0.22, 0.55);
    } else if (layerIdx == 25) {
      // Tarnished antique brass (lantern hardware, goggles, rivets, blade crossguard & candlesticks)
      metallic = clamp(max(metallic, 0.82), 0.76, 0.96);
      float tarnishEdge = smoothstep(0.44, 0.86, surfaceHeight);
      roughness = clamp(mix(roughness * 0.92, 0.15, tarnishEdge * 0.42), 0.14, 0.48);
    } else if (layerIdx == 26) {
      // Forged dark iron / glossy Venetian gondola lacquer
      isGondolaLacquer26 = (max(vTint.r, max(vTint.g, vTint.b)) < 0.14) || (vWorldPos.y < uWaterY + 1.65 && max(vTint.r, max(vTint.g, vTint.b)) <= 0.19 && vTint.b < 0.195);
      if (isGondolaLacquer26) {
        metallic = 0.0;
        roughness = clamp(roughness * 0.55, 0.06, 0.16);
      } else {
        metallic = clamp(max(metallic, 0.84), 0.74, 0.95);
        roughness = clamp(roughness * 1.02, 0.22, 0.50);
      }
    } else if (layerIdx == 27) {
      // Venetian seminato terrazzo & carved Istrian stone
      metallic = 0.0;
      roughness = clamp(roughness * 0.94, isInterior > 0.5 ? 0.14 : 0.22, 0.66);
    } else if (layerIdx == 28) {
      // Mossy wet alley cobblestones
      metallic = 0.0;
      roughness = clamp(roughness * 0.94, 0.20, 0.84);
    } else if (layerIdx == 29) {
      // Carved weathered Istrian ashlar stone
      metallic = 0.0;
      roughness = clamp(roughness * 0.94, 0.32, 0.88);
    } else if (layerIdx == 30) {
      // Weathered teal-blue Venetian intonaco plaster
      metallic = 0.0;
      roughness = clamp(roughness, 0.40, 0.90);
    }
  }

  float NdotV = clamp(dot(N, V), 0.001, 1.0);
  float NcoatDotV = clamp(dot(Ncoat, V), 0.001, 1.0);
  vec3 dielF0 = vec3(0.042);
  if (isCharAtlas < 0.5 && !isHumanSkin && !isEyeWet && !isResWindow) {
    if (isSmokedLanternGlass) dielF0 = vec3(0.058);
    else if (layerIdx == 0 || layerIdx == 1 || layerIdx == 27 || layerIdx == 28 || layerIdx == 29) {
      // Mineral calcite/quartz grazing sheen on worn Istrian stone & wet Venetian basalt/porphyry cobblestones
      dielF0 = vec3(mix(0.043, 0.054, smoothstep(0.50, 0.88, surfaceHeight) * (0.45 + 0.55 * wetness)));
    } else if (layerIdx == 6 || layerIdx == 8 || layerIdx == 14) {
      dielF0 = vec3(0.046);
    }
  }
  vec3 metalSpecCol = albedo;
  if (isCharAtlas < 0.5 && (layerIdx == 11 || layerIdx == 25)) {
    // Physical warm golden-brass F0 reflectance (prevents dark patinated bronze vertex tints from turning metallic specular matte!)
    vec3 physBrass = (layerIdx == 11) ? vec3(0.88, 0.67, 0.34) : vec3(0.76, 0.56, 0.27);
    metalSpecCol = max(albedo * 1.65, physBrass * mix(0.55, 1.0, clamp(ao, 0.2, 1.0)));
  } else if (isCharAtlas < 0.5 && ((layerIdx == 4 && isWroughtIron) || (layerIdx == 26 && !isGondolaLacquer26))) {
    metalSpecCol = max(albedo * 1.45, vec3(0.38, 0.40, 0.44) * mix(0.50, 1.0, clamp(ao, 0.2, 1.0)));
  }
  vec3 F0 = isHumanSkin ? vec3(0.028) : (isEyeWet ? vec3(0.038) : (isCharMouth ? vec3(0.042) : (isResWindow ? mix(vec3(0.035), vec3(0.046), resWinData.a) : mix(dielF0, metalSpecCol, metallic))));
  // Physical standing-water index of refraction (n=1.333 -> F0=0.0204) & wet dielectric film (F0=0.024..0.038) for crisp grazing reflections
  F0 = mix(F0, mix(vec3(0.038), vec3(0.022), puddleMirror), clamp((puddle + puddleBrim * 0.55) * (1.0 - metallic), 0.0, 0.94));
  bool isHair = isCharHair || (isCharAtlas < 0.5 && layerIdx == 22);
  vec3 hairFlowT = isHair ? safeNorm3(B - N * dot(B, N), T) : B;

  // Dual-lobe water / cornea / smoked-glass / waxed-walnut / burnished-brass clearcoat weight & roughness
  float ccStrength = 0.0;
  float ccRough = 0.24;
  if (isCharAtlas > 0.5) {
    if (isCharEye) {
      ccStrength = mix(0.68, 0.96, charIrisMask) * specMicroOcc;
      ccRough = mix(0.048, 0.022, charIrisMask);
    } else if (isCharSkin) {
      ccStrength = charSkinCc * specMicroOcc;
      ccRough = charSkinCcRough;
    } else if (isCharMouth) {
      ccStrength = 0.56 * charMouthCav;
      ccRough = 0.075;
    } else {
      ccStrength = 0.0;
      ccRough = 0.36;
    }
  } else {
    float roughRockDamp = (layerIdx == 1 || layerIdx == 16 || layerIdx == 19 || layerIdx == 29) ? 0.30 : 0.50;
    ccStrength = clamp(
      max(wetness, duskCobbleSheen) * mix(0.24, roughRockDamp, upMask) + puddle * 0.96 + wallRunnelMask * 0.90
      + (layerIdx == 4 ? (isSmokedLanternGlass ? 0.95 : (isWroughtIron ? 0.18 : 0.88)) : 0.0)
      + (layerIdx == 5 && uIsDynamic > 0.5 ? 0.88 : 0.0)
      + (layerIdx == 6 || layerIdx == 14 ? (0.16 + 0.14 * smoothstep(0.45, 0.85, surfaceHeight)) : 0.0)
      + (layerIdx == 8 ? (0.20 + 0.14 * smoothstep(0.45, 0.85, surfaceHeight)) : 0.0)
      + (layerIdx == 11 ? 0.28 : 0.0)
      + (layerIdx == 25 ? 0.20 : 0.0)
      + (layerIdx == 26 ? (isGondolaLacquer26 ? 0.88 : 0.16) : 0.0)
      + (layerIdx == 23 || layerIdx == 24 ? (0.24 + wetness * 0.54) : 0.0)
      + (layerIdx == 27 && isInterior > 0.5 ? 0.24 : 0.0)
      + (isResWindow ? resWinData.a * 0.94 : 0.0),
      0.0, 1.0
    );
    if (isEyeWet) { ccStrength = 0.72; }
    else if (isHumanSkin) { ccStrength = 0.14; }
    else if (layerIdx == 10 || layerIdx == 18) ccStrength = 0.05;
    else if (isInterior > 0.5 && (layerIdx == 9 || layerIdx == 15)) ccStrength = 0.0;
    else if (layerIdx == 17) ccStrength = min(ccStrength, 0.06);
    else if (layerIdx == 2) ccStrength = min(ccStrength, 0.24);
    else if (layerIdx == 7) ccStrength = 0.06;
    else if (layerIdx == 22) ccStrength = 0.0;
    else if (layerIdx == 0 || layerIdx == 28) {
      float cobbleCoat = mix(0.38, 1.0, clamp(puddle * 1.25 + smoothstep(0.48, 0.86, surfaceHeight) * 0.36 + duskCobbleSheen, 0.0, 1.0));
      ccStrength = max(ccStrength * cobbleCoat, puddle * 0.96);
    }
    float liquidMask = clamp(puddleMirror * 1.15 + puddle * 0.35 + wallRunnelMask * 0.85 + (isSmokedLanternGlass || (layerIdx == 5 && uIsDynamic > 0.5) ? 0.92 : 0.0) + ((layerIdx == 4 && !isWroughtIron) || isGondolaLacquer26 ? 0.68 : 0.0), 0.0, 1.0);
    float baseCcRough = mix((layerIdx == 11 || layerIdx == 25) ? 0.14 : 0.22, 0.032, liquidMask);
    float toksvigCc = (1.0 - nLen) * 0.36 * (1.0 - liquidMask);
    ccRough = isEyeWet ? 0.036 : (isHumanSkin ? 0.28 : (isResWindow ? 0.040 : (layerIdx == 17 ? 0.38 : (layerIdx == 2 ? 0.20 : clamp(baseCcRough + toksvigCc, 0.032, 0.46)))));
  }
  bool isFabricSheen = (isCharAtlas < 0.5 && !isHumanSkin && !isEyeWet && (layerIdx == 7 || layerIdx == 10));
  vec3 fabricSheenCol = isFabricSheen ? (albedo * 1.25 + mix(vec3(0.07, 0.09, 0.14), vec3(0.10, 0.065, 0.032), isInterior)) : vec3(0.0);

  // -------------------------------------------------------------------------
  // 1. Directional Celestial Cook-Torrance GGX + 2-Cascade Vogel PCF + Skin Wrap SSS + Kajiya-Kay Hair
  // -------------------------------------------------------------------------
  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  float sunVis = clamp(dayF + duskF, 0.0, 1.0);
  float nightF = clamp(1.0 - sunVis, 0.0, 1.0);

  float storyDark = clamp(uStoryDark, 0.0, 1.0) * nightF;
  float storyOutMul = mix(1.0, 0.07, storyDark);
  float storyInMul = mix(1.0, 0.12, storyDark);

  vec3 Lmoon = celDir;
  float rawNdotLm = dot(N, Lmoon);
  float NdotLm = isHumanSkin ? clamp((rawNdotLm + 0.32) / 1.32, 0.0, 1.0) : max(rawNdotLm, 0.0);
  float moonAllow = 1.0 - max(isInterior * 0.94, skyCovered * 0.88);
  float shadow = (NdotLm > 0.001 && moonAllow > 0.02) ? sampleMoonShadow(vWorldPos, Ngeom, max(rawNdotLm, 0.05)) : 0.0;

  vec3 moonRadiance = mix(vec3(0.56, 0.72, 1.08) * 1.48, uCelestialColor, sunVis) * moonAllow * storyOutMul;
  vec3 Lo = vec3(0.0);

  if (NdotLm > 0.0 && moonAllow > 0.02) {
    vec3 Hm = safeNorm3(V + Lmoon, N);
    float NdotHm = clamp(dot(N, Hm), 0.0, 1.0);
    float HdotVm = clamp(dot(Hm, V), 0.0, 1.0);

    float D = distGGX(NdotHm, roughness);
    float G = geomSmith(NdotV, max(rawNdotLm, 0.001), roughness);
    vec3 F = fresnelSchlick(HdotVm, F0);
    float specGate = (isHumanSkin ? smoothstep(-0.04, 0.18, rawNdotLm) : 1.0) * specMicroOcc;
    vec3 spec = isHair
      ? kajiyaKaySpec(hairFlowT, N, V, Lmoon, albedo, surfaceHeight)
      : (((D * G * F) / max(4.0 * NdotV * max(rawNdotLm, 0.001), 0.001)) * specGate);
    vec3 kD = (vec3(1.0) - F) * (1.0 - metallic);
    vec3 diff = isHumanSkin
      ? (kD * skinDiffuseSSS(rawNdotLm, albedo, skinSSSWeight))
      : (isCharEye ? (kD * mix(skinDiffuseSSS(rawNdotLm, albedo, 0.48), albedo / PI * max(rawNdotLm, 0.0), charIrisMask))
      : (kD * albedo / PI));

    // Dual-lobe water / wet-cornea / T-zone clearcoat evaluated against Ncoat with energy conservation
    float NcoatDotLm = clamp(dot(Ncoat, Lmoon), 0.0, 1.0);
    float NcoatDotHm = clamp(dot(Ncoat, Hm), 0.0, 1.0);
    float Dcc = distGGX(NcoatDotHm, ccRough);
    float Gcc = geomSmith(NcoatDotV, max(NcoatDotLm, 0.001), ccRough);
    float Fcc = 0.02 + 0.98 * safePow(1.0 - HdotVm, 5.0);
    float coatEnergy = 1.0 - Fcc * ccStrength * 0.85;
    vec3 clearcoat = vec3((Dcc * Gcc * Fcc) / max(4.0 * NcoatDotV * max(NcoatDotLm, 0.001), 0.001)) * ccStrength * (isEyeWet ? 1.25 : 0.70) * specGate;

    // Tailored melton wool / velvet grazing sheen lobe
    vec3 sheenTerm = isFabricSheen
      ? fabricSheenCol * safePow(1.0 - NdotV, 3.1) * (0.20 + 0.80 * NdotLm) * 0.22
      : vec3(0.0);

    float shadowTerm = shadow * pomShadow * (isCharMouth ? charMouthCav : 1.0);
    float diffMul = (isHumanSkin || isCharEye) ? 1.0 : NdotLm;
    float specMul = (isHumanSkin || isCharEye) ? max(rawNdotLm, 0.0) : NdotLm;
    Lo += ((diff * diffMul + spec * specMul) * coatEnergy + sheenTerm * NdotLm + clearcoat * NcoatDotLm) * moonRadiance * shadowTerm;
  }

  // Restrained brackish Venetian canal waterline caustics on quay walls & bridge piers (zero plastic cyan!)
  if (isCharAtlas < 0.5 && isInterior < 0.5 && vWorldPos.y >= uWaterY - 1.4 && vWorldPos.y <= uWaterY + 1.1 && layerIdx != 7 && !isHumanSkin && !isEyeWet) {
    float hDelta = vWorldPos.y - uWaterY;
    float causMask = smoothstep(-1.4, -0.15, hDelta) * (1.0 - smoothstep(0.08, 1.05, hDelta));
    float caus = computeWaterCaustics(vWorldPos.xz + (uWaterY - vWorldPos.y) * 0.35, uTime);
    Lo += vec3(0.07, 0.11, 0.09) * caus * causMask * albedo * 0.55;
  }

  // -------------------------------------------------------------------------
  // 2. Physical Inverse-Square Point Lights with Smooth Windowed Range + Anisotropic Wet-Street Specular Streaks!
  // -------------------------------------------------------------------------
  int maxL = dist < 56.0 ? min(uLightCount, ${MAX_LIGHTS}) : min(uLightCount, 10);
  bool evalLoopClearcoat = ((dist < 26.0 || (isResWindow && dist < 30.0)) && !(roughness > 0.58 && wetness < 0.05 && duskCobbleSheen < 0.05 && !isEyeWet && !isHumanSkin));
  float ccDistFade = evalLoopClearcoat ? (1.0 - smoothstep(isResWindow ? 20.0 : 17.5, isResWindow ? 30.0 : 26.0, dist)) : 0.0;
  // View-aligned horizontal tangent frame for anisotropic stretched streetlamp/window reflections on wet streets & puddles
  float wetGroundMask = (isCharAtlas < 0.5 && isInterior < 0.5 && !isHumanSkin && !isEyeWet)
    ? (smoothstep(0.68, 0.94, Ngeom.y) * clamp(max(wetness * 0.88, puddle * 1.25 + puddleBrim * 0.85), 0.0, 1.0))
    : 0.0;
  vec3 Tstreet = vec3(1.0, 0.0, 0.0);
  vec3 Bstreet = vec3(0.0, 0.0, 1.0);
  if (wetGroundMask > 0.04) {
    vec3 hFwd = safeNorm3(vec3(V.x, 0.0, V.z), vec3(0.0, 0.0, -1.0));
    vec3 fbT = abs(Ncoat.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
    Tstreet = safeNorm3(hFwd - Ncoat * dot(Ncoat, hFwd), fbT);
    Bstreet = safeNorm3(cross(Ncoat, Tstreet), vec3(0.0, 0.0, 1.0));
  }
  vec3 winExtSpill = vec3(0.0);
  vec3 mieAirHalo = vec3(0.0);
  vec3 mieRayDir = -V;
  float mieSegLen = min(dist, 54.0);
  float mieAtmoDens = (0.28 + 0.72 * clamp(uFogDensity, 0.0, 1.4)) * mix(1.0, 1.45, smoothstep(1.25, 2.55, uFogBoost)) * (1.0 + 0.34 * clamp(uRainDensity, 0.0, 1.0));
  for (int i = 0; i < ${MAX_LIGHTS}; i++) {
    if (i >= maxL) break;
    vec4 lpr = uLightPosRad[i];
    bool isIndoorLight = lpr.w < 0.0;
    bool isPlayerLight = (i < 16 && ((uPlayerLightMask & (1 << i)) != 0));
    float rad = max(abs(lpr.w), 1.0);

    // Analytical closed-form Mie volumetric air-glow halo around warm streetlamps, cathedral windows & handheld brass lantern!
    if (i < 8 && uIsReflect < 0.5 && (!isIndoorLight || isInterior > 0.5)) {
      vec3 toL = lpr.xyz - uCamPos;
      float projT = dot(toL, mieRayDir);
      if (projT > 0.18 && projT < mieSegLen + 1.4) {
        float clampedT = clamp(projT, 0.0, mieSegLen);
        vec3 closestVec = lpr.xyz - (uCamPos + mieRayDir * clampedT);
        float h2 = dot(closestVec, closestVec);
        float haloSpan = isPlayerLight ? 0.52 : (isIndoorLight ? 1.85 : 3.25);
        if (h2 < haloSpan * haloSpan * 3.5) {
          float hDist = sqrt(max(h2, 1e-4));
          float occGate = smoothstep(projT - 0.65, projT + 0.15, dist);
          // For 1P handheld lantern, exclude forward road-fill virtual beam (projT > 1.25) so only the physical brass lantern globe glows softly
          float playerGlobeGate = isPlayerLight ? (1.0 - smoothstep(0.65, 1.25, length(toL))) : 1.0;
          float coreMie = exp(-hDist * (isPlayerLight ? 7.8 : 2.15));
          float outerMie = exp(-hDist * (isPlayerLight ? 2.6 : 0.68)) * 0.34;
          float distAtten = 1.0 / (1.0 + projT * projT * 0.0028);
          float haloGain = isPlayerLight ? 0.011 : (isIndoorLight ? 0.014 : 0.022);
          mieAirHalo += uLightColor[i].rgb * uLightColor[i].a * ((coreMie + outerMie) * occGate * playerGlobeGate * distAtten * haloGain * mieAtmoDens);
        }
      }
    }

    vec3 Lvec = lpr.xyz - vWorldPos;
    float d2 = dot(Lvec, Lvec);
    float effRad = (wetGroundMask > 0.05 && !isIndoorLight) ? (rad * 1.42) : rad;
    if (d2 >= effRad * effRad) continue;

    float d = sqrt(d2);
    float domainWeight = 1.0;
    if (!isPlayerLight) {
      if (isIndoorLight && isInterior < 0.5) {
        float wallSpill = smoothstep(2.0, 0.3, d) * 0.08;
        float portalSpill = smoothstep(7.5, 0.8, d) * doorPortalOpen * 1.15;
        domainWeight = max(wallSpill, portalSpill);
        if (domainWeight < 0.01) continue;
      } else if (!isIndoorLight && isInterior > 0.5) {
        domainWeight = mix(0.05, 0.32, 1.0 - skyCovered) + doorPortalOpen * 0.36;
      }
    }

    vec3 L = Lvec / max(d, 0.001);
    float rawNdotL = dot(N, L);
    float roadLanternWrap = (isPlayerLight && isCharAtlas < 0.5 && !isHumanSkin && !isCharEye)
      ? (0.22 + 0.12 * upMask)
      : 0.0;
    float NdotL = (isHumanSkin || isCharEye)
      ? clamp((rawNdotL + 0.28) / 1.28, 0.0, 1.0)
      : ((isCharAtlas < 0.5 && layerIdx == 15) ? max((rawNdotL + 0.22) / 1.22, 0.0)
      : (roadLanternWrap > 0.0 ? clamp((rawNdotL + roadLanternWrap) / (1.0 + roadLanternWrap), 0.0, 1.0) : max(rawNdotL, 0.0)));
    if (NdotL <= 0.0 && !(isPlayerLight && isSmokedLanternGlass)) continue;

    // Karis windowed attenuation: player lantern uses wide soft-knee road/alley curve; wet streets extend specular reach!
    float ratio = d / effRad;
    float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
    float candleNear = (isPlayerLight && uIsDynamic > 0.5) ? (1.0 + 1.85 * (1.0 - smoothstep(0.05, 0.28, d))) : 1.0;
    float atten = isPlayerLight
      ? (((win * win) / (1.18 + 0.115 * d + 0.034 * d2)) * candleNear)
      : ((win * win) / (isIndoorLight ? (0.22 + 0.44 * d2) : (0.32 + 0.22 * d2)));

    vec3 spec = vec3(0.0);
    vec3 diffPt;
    vec3 streak = vec3(0.0);
    if (!isPlayerLight && wetGroundMask < 0.04 && ((dist > 24.0 && roughness > 0.62) || (i >= 6 && dist > 18.0 && roughness > 0.50)) && !isHair && !isHumanSkin && !isCharEye && !isResWindow) {
      diffPt = (1.0 - metallic) * 0.96 * albedo / PI;
    } else {
      vec3 H = safeNorm3(V + L, N);
      float NdotH = clamp(dot(N, H), 0.0, 1.0);
      float HdotV = clamp(dot(H, V), 0.0, 1.0);

      float D = distGGX(NdotH, roughness);
      float effNdotLSpec = isPlayerLight ? max(max(rawNdotL, NdotL * 0.65), 0.02) : max(rawNdotL, 0.001);
      float G = geomSmith(NdotV, effNdotLSpec, roughness);
      vec3 Fpt = fresnelSchlick(HdotV, F0);
      float specGate = (isHumanSkin ? smoothstep(-0.04, 0.18, rawNdotL) : 1.0) * specMicroOcc;
      float playerSpecBoost = isPlayerLight
        ? (1.0 + 0.42 * clamp(metallic, 0.0, 1.0) + 0.34 * max(wetness * upMask, float(isSmokedLanternGlass)))
        : 1.0;
      spec = isHair
        ? kajiyaKaySpec(hairFlowT, N, V, L, albedo, surfaceHeight)
        : (((D * G * Fpt) / max(4.0 * NdotV * effNdotLSpec, 0.001)) * specGate * playerSpecBoost);
      vec3 kD = (vec3(1.0) - Fpt) * (1.0 - metallic);
      diffPt = isHumanSkin
        ? (kD * skinDiffuseSSS(rawNdotL, albedo, skinSSSWeight))
        : (isCharEye ? (kD * mix(skinDiffuseSSS(rawNdotL, albedo, 0.48), albedo / PI * max(rawNdotL, 0.0), charIrisMask))
        : (kD * albedo / PI));

      bool allowClearcoat = evalLoopClearcoat || (isPlayerLight && dist < 28.5) || (wetGroundMask > 0.04 && dist < 44.0);
      float maxCcD2 = (isResWindow || isPlayerLight || wetGroundMask > 0.04) ? 1444.0 : 324.0;
      if (allowClearcoat && d2 < maxCcD2) {
        float effCcDistFade = isPlayerLight
          ? (1.0 - smoothstep(19.5, 28.5, dist))
          : ((wetGroundMask > 0.04) ? (1.0 - smoothstep(26.0, 44.0, dist)) : ccDistFade);
        if (isResWindow && resWinData.a > 0.02) {
          float NcoatDotH = clamp(dot(Ncoat, H), 0.0, 1.0);
          float FglassPt = 0.045 + 0.85 * safePow(1.0 - HdotV, 4.4);
          float Dsharp = distGGX(NcoatDotH, max(roughness, 0.032));
          float Dmist  = distGGX(NcoatDotH, 0.16) * resWinGrime;
          float dFade = 1.0 - smoothstep(14.0, 28.0, d);
          streak = vec3(min(Dsharp * 0.34 + Dmist * 0.11, 2.2) * FglassPt * resWinData.a * effCcDistFade * dFade);
        } else {
          float ccW = isCharAtlas > 0.5
                    ? (isCharEye ? 1.25 : (isCharSkin ? charSkinCc * 0.55 : (isCharMouth ? 0.56 * charMouthCav : 0.0)))
                    : (isEyeWet ? 1.15
                    : (isHumanSkin ? 0.22
                    : (isSmokedLanternGlass ? 1.35
                    : ((layerIdx == 11 || layerIdx == 25) ? 0.34
                    : ((layerIdx == 7 || layerIdx == 10 || isHair) ? 0.02
                    : ((puddle > 0.10 || puddleBrim > 0.08 || wallRunnelMask > 0.05 || (layerIdx == 4 && !isWroughtIron) || isGondolaLacquer26 || layerIdx == 5 || layerIdx == 12)
                      ? max(mix(0.76, 1.38, puddleMirror), max(puddleBrim * 0.68, wallRunnelMask * 0.92))
                      : (max(wetness, duskCobbleSheen) * ((layerIdx == 0 || layerIdx == 28) ? (isPlayerLight ? 0.62 : 0.44) : 0.34) + ((layerIdx == 6 || layerIdx == 8 || layerIdx == 14 || layerIdx == 24) ? 0.22 : 0.0))))))));
          float NcoatDotH = clamp(dot(Ncoat, H), 0.0, 1.0);
          // Physical water-film F0=0.022..0.040 Fresnel grazing ramp on wet cobblestones & standing puddles
          float FccPt = mix(0.022, 0.040, puddleMirror) + 0.94 * safePow(1.0 - NcoatDotV, 4.6);
          float Dcc = distGGX(NcoatDotH, max(ccRough, isCharEye ? 0.024 : 0.038));
          // Anisotropic view-stretched streetlamp & lantern reflection ribbon along wet cobblestones & puddles!
          float anisoRibbon = 0.0;
          if (wetGroundMask > 0.04) {
            float TdotH = dot(Tstreet, H);
            float BdotH = dot(Bstreet, H);
            float axStreet = mix(0.32, 0.16, puddleMirror);
            float ayStreet = mix(0.066, 0.034, puddleMirror);
            float grazingStretch = smoothstep(0.92, 0.18, NcoatDotV);
            anisoRibbon = distGGXAniso(NcoatDotH, TdotH, BdotH, axStreet, ayStreet) * wetGroundMask * mix(0.38, 1.15, grazingStretch);
          }
          float dFade = isPlayerLight
            ? (1.0 - smoothstep(18.5, 27.8, d))
            : ((wetGroundMask > 0.04) ? (1.0 - smoothstep(22.0, 36.0, d)) : (1.0 - smoothstep(11.0, 16.0, d)));
          float ripGlint = 1.0 + rippleCrest * 1.12;
          streak = vec3((Dcc * 0.44 + anisoRibbon * 0.52) * FccPt * ccW * effCcDistFade * dFade * ripGlint) * specGate;
        }
      }
    }

    vec3 sheenPt = isFabricSheen
      ? fabricSheenCol * safePow(1.0 - NdotV, 3.1) * (0.18 + 0.82 * NdotL) * 0.20
      : vec3(0.0);

    vec3 radiance = uLightColor[i].rgb * uLightColor[i].a * atten * domainWeight * (isCharMouth ? charMouthCav : 1.0);
    if (isPlayerLight && uIsDynamic > 0.5 && d < 0.32 && (isSmokedLanternGlass || layerIdx == 11 || layerIdx == 25 || (layerIdx == 4 && isWroughtIron) || layerIdx == 5)) {
      // Warm internal candle rim catch on 1P handheld lantern smoked-glass panes & burnished brass filigree!
      float glassRim = safePow(1.0 - NdotV, isSmokedLanternGlass ? 2.2 : 3.0);
      Lo += radiance * mix(vec3(0.10, 0.072, 0.034), F0 * 0.26, metallic) * glassRim;
    }
    if (isResWindow && resWinData.a > 0.02 && d2 < (isPlayerLight ? 256.0 : 81.0)) {
      // Nearby streetlamp / player lantern softly kisses the dark pleated curtains just inside the window glass!
      winExtSpill += radiance * (0.28 + 0.72 * NdotL);
    }
    float dMul = (isHumanSkin || isCharEye) ? 1.0 : NdotL;
    float sMul = (isHumanSkin || isCharEye) ? max(rawNdotL, 0.0) : (isPlayerLight ? max(NdotL, 0.14 * float(isSmokedLanternGlass)) : NdotL);
    Lo += ((diffPt * dMul + (spec + streak) * sMul + sheenPt * NdotL)) * radiance * mix(0.66, 1.0, pomShadow);
  }
  if (uLightningFlash > 0.005) {
    vec3 LvecBolt = uLightningPos - vWorldPos;
    float boltDist = length(LvecBolt);
    vec3 Lbolt = LvecBolt / max(boltDist, 0.1);
    float boltNdotL = max(dot(N, Lbolt), 0.0);
    float skyVis = mix(1.0 - skyCovered * 0.72, 0.28 + doorPortalOpen * 0.55, isInterior);
    float boltAtten = 1.0 / (1.0 + boltDist * boltDist * 0.000018);
    vec3 boltRad = vec3(0.70, 0.84, 1.42) * uLightningFlash * boltAtten * skyVis;
    vec3 Hbolt = safeNorm3(V + Lbolt, N);
    float Dbolt = distGGX(clamp(dot(N, Hbolt), 0.0, 1.0), max(roughness, 0.055));
    float Fbolt = 0.04 + 0.96 * safePow(1.0 - clamp(dot(Hbolt, V), 0.0, 1.0), 5.0);
    float wetMirror = mix(0.28, 1.55, max(puddle, wetness * 0.68));
    vec3 boltDiff = (albedo / PI) * (1.0 - metallic) * boltNdotL;
    vec3 boltSpec = vec3(Dbolt * Fbolt * 0.46 * wetMirror) * boltNdotL;
    vec3 wetSkyBounce = vec3(0.18, 0.25, 0.52) * uLightningFlash * boltAtten * skyVis * wetness * upMask * 0.24;
    float glassBoost = (layerIdx == 3) ? (0.45 + 0.85 * orm.a) : 0.0;
    Lo += (boltDiff + boltSpec) * boltRad + wetSkyBounce + vec3(0.55, 0.72, 1.25) * glassBoost * boltRad * 0.65;
  }
  if (isCharSkin || isCharEye) {
    // Apply deep anatomical micro-cavity AO (eye sockets, nostrils, eyelid creases, under-chin neck) to direct lantern light!
    float charDirectAO = mix(0.26, 1.0, safePow(ao, 1.22));
    Lo *= charDirectAO;
  }
  if (isHumanSkin) {
    // Preserve full 3D facial chiaroscuro under close 1P lanterns (let AgX handle bright roll-off cleanly without flat pastel plateau!)
    float skinLum = dot(Lo, vec3(0.2126, 0.7152, 0.0722));
    if (skinLum > 0.34) {
      float ex = (skinLum - 0.34) / 0.44;
      float compLum = 0.34 + 0.44 * (ex / (1.0 + ex));
      Lo *= (compLum / max(skinLum, 1e-4));
    }
  }

  // -------------------------------------------------------------------------
  // 3. Physical Sky/Ground Hemisphere Ambient + Alley-Base & Interior Corner AO
  // -------------------------------------------------------------------------
  float hemiT = N.y * 0.5 + 0.5;
  float skyOccBlend = clamp(max(skyCovered * 0.78, canyonEnclosure * 0.96), 0.0, 1.0);
  float canopyDamp = mix(1.0, 0.18, skyOccBlend * (1.0 - isInterior));
  vec3 outSky = mix(vec3(0.034, 0.054, 0.096), uAmbientSky, sunVis) * canopyDamp * storyOutMul;
  vec3 outGround = mix(vec3(0.018, 0.017, 0.020), uAmbientGround, sunVis) * mix(1.0, 0.30, skyOccBlend * (1.0 - isInterior)) * storyOutMul;
  // Sculpted interior shadow fill: cool twilight/slate shadow pockets so warm candle/sconce pools & reliefs pop (no flat tan wash!)
  vec3 inCeil = mix(mix(vec3(0.014, 0.016, 0.023), vec3(0.020, 0.019, 0.028), duskF), vec3(0.044, 0.054, 0.070), dayF) * storyInMul;
  vec3 inFloor = mix(mix(vec3(0.008, 0.007, 0.009), vec3(0.011, 0.009, 0.012), duskF), vec3(0.022, 0.021, 0.020), dayF) * storyInMul;

  vec3 ambSky = mix(outSky, inCeil, isInterior);
  vec3 ambGround = mix(outGround, inFloor, isInterior);
  vec3 ambientDiff = mix(ambGround, ambSky, hemiT) * albedo * (1.0 - metallic * 0.65);

  vec3 R = reflect(-V, Ncoat);
  float skyElev = safePow(clamp(R.y, 0.0, 1.0), 0.78);
  vec3 nightOutEnvBase = mix(vec3(0.007, 0.011, 0.022), vec3(0.038, 0.062, 0.120), skyElev);
  vec3 dayOutEnvBase = mix(uSkyHorizon * 0.34, uSkyZenith * 0.72, skyElev);
  vec3 outEnv = (mix(nightOutEnvBase, dayOutEnvBase, sunVis) * canopyDamp
              + mix(vec3(0.38, 0.52, 0.86), uCelestialColor * 0.52, sunVis) * safePow(clamp(dot(R, celDir), 0.0, 1.0), mix(56.0, 10.0, roughness)) * (1.0 - roughness) * canopyDamp) * storyOutMul;
  vec3 inEnv = mix(vec3(0.009, 0.010, 0.014), vec3(0.056, 0.040, 0.026), clamp(R.y * 0.5 + 0.5, 0.0, 1.0)) * storyInMul;
  vec3 envRefl = mix(outEnv, inEnv, isInterior);

  vec3 Fenv = fresnelSchlick(NdotV, F0);
  float envGain = isCharAtlas > 0.5
    ? (isCharEye ? 1.15 : (isCharSkin ? 0.48 * specMicroOcc : (isCharMouth ? 0.42 * charMouthCav : 0.30)))
    : ((layerIdx == 6) ? 0.14 : ((layerIdx == 4 || layerIdx == 11) ? 1.38 : (isResWindow ? mix(0.25, 0.60, resWinData.a) : mix(0.64, 0.52, puddleMirror))));
  vec3 ambientSpec = envRefl * Fenv * (1.0 - roughness * 0.75) * envGain;
  // Energy-conserving dual-lobe obsidian wet-film & residential crown-glass Fresnel sky/rooftop/street reflection!
  if (isResWindow && resWinData.a > 0.02) {
    vec3 winEnv = evaluateWindowEnv(R, celDir, vWorldPos, uTime, canyonEnclosure, sunVis, dayF, uCelestialColor, uSkyZenith, uSkyHorizon) * mix(1.0, 0.12, storyDark);
    float FglassEnv = 0.048 + 0.84 * safePow(1.0 - NcoatDotV, 4.0);
    // Grime subtly softens/dims mirror contrast while clean glass reflects dark obsidian alleys & luminous sky slits!
    float glassClarity = mix(1.0, 0.65, resWinGrime);
    vec3 glassRefl = winEnv * FglassEnv * glassClarity * resWinData.a * 1.15;
    ambientSpec = mix(ambientSpec, glassRefl, resWinData.a);
  } else if (ccStrength > 0.05) {
    float FccEnv = mix(0.02, 0.16, puddleMirror) + 0.68 * safePow(1.0 - NcoatDotV, 4.4);
    float coatSpecMask = isCharAtlas > 0.5
      ? (isCharEye ? 0.92 : (isCharMouth ? 0.55 * charMouthCav : 0.32 * specMicroOcc))
      : mix(0.16, 0.90, clamp(puddleMirror * 1.05 + puddle * 0.24 + wallRunnelMask * 0.72 + (layerIdx == 4 && !isWroughtIron ? 0.50 : 0.0), 0.0, 1.0));
    vec3 nightCoatBase = mix(vec3(0.007, 0.011, 0.022), vec3(0.050, 0.080, 0.155), skyElev);
    vec3 dayCoatBase = mix(uSkyHorizon * 0.42, uSkyZenith * 0.82, skyElev);
    vec3 coatEnv = (mix(nightCoatBase, dayCoatBase, sunVis) * mix(canopyDamp, max(canopyDamp, 0.42), puddleMirror)
                 + mix(vec3(0.72, 0.90, 1.32), uCelestialColor * 0.76, sunVis) * safePow(clamp(dot(R, celDir), 0.0, 1.0), isCharEye ? 140.0 : 84.0) * canopyDamp
                 + mix(vec3(0.30, 0.46, 0.78), uSkyHorizon * 0.62, sunVis) * rippleCrest * canopyDamp * 0.52) * storyOutMul;
    ambientSpec = ambientSpec * (1.0 - FccEnv * ccStrength * 0.85) + mix(coatEnv, inEnv, isInterior) * FccEnv * ccStrength * coatSpecMask;
  }

  // Deeper, cleaner ground-contact, stone plinth & crevice/mortar cavity ambient occlusion (heavy planted architecture, zero mid-wall dirt!)
  float contactBaseCurve = safePow(smoothstep(0.68, 0.14, vMatAo.y), 1.36);
  float plinthGroundContact = (isCharAtlas < 0.5 && isInterior < 0.5 && abs(Ngeom.y) < 0.55 && vWorldPos.y >= -0.05 && vWorldPos.y < 0.55)
    ? mix(0.64, 1.0, smoothstep(0.02, 0.52, max(vWorldPos.y, 0.0)))
    : 1.0;
  float alleyBaseAO = (isCharAtlas < 0.5 && isInterior < 0.5 && abs(Ngeom.y) < 0.55)
    ? (mix(1.0, 0.36, contactBaseCurve * (0.48 + 0.52 * canyonEnclosure)) * plinthGroundContact)
    : 1.0;
  float creviceCavity = (isCharAtlas < 0.5 && !isResWindow && !isHumanSkin && !isEyeWet)
    ? mix(0.74, 1.0, smoothstep(0.06, 0.46, surfaceHeight * 0.65 + ao * 0.35))
    : 1.0;
  float aoSculpt = (isCharAtlas < 0.5) ? safePow(clamp(ao, 0.06, 1.0), isInterior > 0.5 ? 1.38 : 1.24) * creviceCavity : ao;
  float aoTerm = mix(isCharMouth ? 0.04 : 0.05, 1.0, aoSculpt * (isResWindow ? mix(alleyBaseAO, 1.0, resWinData.a) : alleyBaseAO));
  float directCreviceGround = (isCharAtlas < 0.5 && !isResWindow) ? mix(0.54, 1.0, smoothstep(0.10, 0.54, aoTerm)) : 1.0;
  Lo *= directCreviceGround;
  vec3 color = (isResWindow && resWinData.a > 0.02)
    ? (ambientDiff * aoTerm + ambientSpec * mix(aoTerm, 1.0, resWinData.a * 0.88) + Lo)
    : ((ambientDiff + ambientSpec) * aoTerm + Lo);

  // Restrained physical rim silhouette on characters/cloth + warm Venetian sunset edge-rim on Dusk cornices & spires!
  float rimStoryMul = mix(storyOutMul, storyInMul, isInterior);
  vec3 celRimBase = mix(vec3(0.38, 0.54, 0.84), uCelestialColor * 0.42, sunVis);
  if (isCharSkin || (isCharAtlas < 0.5 && (layerIdx == 5 || layerIdx == 7 || layerIdx == 23 || layerIdx == 24))) {
    float rim = safePow(1.0 - NdotV, isFabricSheen ? 3.2 : 4.2);
    float rimDir = 0.28 + 0.72 * max(dot(N, safeNorm3(celDir + vec3(0.0, 0.35, 0.0), vec3(0.0, 1.0, 0.0))), 0.0);
    float rimGain = (isHumanSkin ? 0.048 * specMicroOcc : (isFabricSheen ? 0.28 : 0.22)) * mix(1.0, 0.35, isInterior) * rimStoryMul;
    vec3 rimCol = mix(celRimBase * (0.40 + 0.60 * shadow), vec3(0.46, 0.30, 0.18), isInterior);
    if (isFabricSheen) rimCol = mix(rimCol, rimCol * 0.55 + fabricSheenCol * 0.60, 0.40);
    color += rimCol * rim * mix(rimDir, 0.45, isInterior) * rimGain * aoTerm;
  } else if (isCharAtlas < 0.5 && !isHumanSkin && !isEyeWet && !isHair) {
    float moonSil = safePow(1.0 - NdotV, mix(5.0, 3.6, duskF)) * max(dot(N, celDir), 0.0) * (1.0 - isInterior) * shadow;
    vec3 archRimCol = mix(vec3(0.28, 0.42, 0.72), mix(uCelestialColor * 0.30, vec3(1.58, 0.78, 0.42), duskF), sunVis);
    color += archRimCol * moonSil * mix(0.04, 0.16, duskF) * aoTerm * storyOutMul;
  }

  // -------------------------------------------------------------------------
  // 4. Planar Mirror Puddle Reflections ONLY at low canal-slip elevation (<= uWaterY + 0.35)
  //    Elevated quay/plaza puddles use SSR + sky/lamp specular (zero parallax detachment!)
  // -------------------------------------------------------------------------
  float planarHeightFade = (1.0 - smoothstep(uWaterY + 0.05, uWaterY + 0.35, vWorldPos.y)) * (1.0 - skyCovered) * (1.0 - isInterior);
  if (puddle > 0.02 && planarHeightFade > 0.005 && uIsReflect < 0.5) {
    vec3 Rdir = safeNorm3(vec3(R.x, max(R.y, 0.02), R.z), vec3(0.0, 1.0, 0.0));
    vec4 rClip = uReflVP * vec4(uReflCamPos + Rdir * 52.0, 1.0);
    if (rClip.w > 0.05) {
      vec2 reflUv = (rClip.xy / rClip.w) * 0.5 + 0.5;
      vec2 edgeD = min(reflUv, 1.0 - reflUv);
      float validUv = smoothstep(0.0, 0.07, min(edgeD.x, edgeD.y));
      if (validUv > 0.001) {
        vec2 cUv = clamp(reflUv, vec2(0.003), vec2(0.997));
        vec3 reflCol = texture(uReflectTex, cUv).rgb;
        reflCol = 0.65 * reflCol + 0.35 * texture(uReflectTex, clamp(cUv + vec2(0.0, 0.005), vec2(0.003), vec2(0.997))).rgb;
        float fPuddle = mix(0.24, 0.92, safePow(1.0 - NdotV, 3.5));
        color = mix(color, sanitizeHdr3(reflCol, 32.0) * 1.10, puddle * fPuddle * validUv * planarHeightFade * 0.84);
      }
    }
  }

  // -------------------------------------------------------------------------
  // 5. Emissive HDR Sources + Photoreal Residential Interior-Mapped Windows (L3)
  // -------------------------------------------------------------------------
  if (isResWindow) {
    // Transmit dim parallax room & whisper-faint exterior-kissed pleated dark curtains behind glossy dark crown glass!
    // Unlit window interior cavity dims under Story Mode darkness while lit warm windows remain glowing beacons!
    float fresTrans = 1.0 - (0.05 + 0.82 * safePow(1.0 - NcoatDotV, 4.0));
    float unlitDarkMul = mix(mix(1.0, 0.14, storyDark), 1.0, smoothstep(0.02, 0.10, vTint.a));
    float dayWinEmScale = mix(1.0, 0.03, dayF) * mix(1.0, 0.68, duskF);
    vec3 curtainExteriorGlow = resWinCurtain * min(winExtSpill, vec3(1.2)) * 0.075 * mix(1.0, 0.12, dayF);
    color += (resWinData.rgb * unlitDarkMul * dayWinEmScale + curtainExteriorGlow) * resWinData.a * fresTrans;
  } else if (isCharAtlas < 0.5 && vTint.a > 0.005) {
    vec3 emCol;
    if (layerIdx == 3) {
      float glassMask = smoothstep(0.28, 0.72, orm.a);
      if (isInterior > 0.5) {
        // Inside the Cathedral nave: inner stained-glass windows glow richly with gothic jewel radiance!
        float cathGlow = mix(1.0, 1.24, uInCathedral);
        emCol = albedo * vTint.a * (1.28 + 0.42 * glassMask) * max(glassMask, 0.14) * cathGlow;
      } else {
        // Religious stained glass (Cathedral / Abbey) or glowing lantern/clock faces (toned down in Day so glass reads recessed & reflective!)
        emCol = albedo * vTint.a * (1.08 + 0.36 * glassMask) * max(glassMask, 0.20) * mix(1.0, 0.07, dayF);
      }
    } else {
      float audioPulse = 1.0 + 0.10 * uPiano + 0.07 * uBass;
      emCol = max(albedo, vTint.rgb * 0.65) * vTint.a * 1.28 * audioPulse;
    }
    color += emCol;
  }

  // Jewel-toned Rose Window, Apse Lancet & Clerestory stained-glass bounce inside Cathedral Nave
  float cathCx = uCathedralBounds.x;
  float cathCz = uCathedralBounds.y;
  float cathHalfW = uCathedralBounds.z;
  float cathHalfD = uCathedralBounds.w;
  float cathSouthZ = cathCz + cathHalfD;
  float cathNorthZ = cathCz - cathHalfD;
  if (isInterior > 0.5 && uInCathedral > 0.5 && abs(vWorldPos.x - cathCx) < max(cathHalfW - 0.5, 9.5) && vWorldPos.z < cathSouthZ + 0.5 && vWorldPos.z > cathNorthZ - 0.5) {
    float relX = vWorldPos.x - cathCx;
    // 1. North Apse 3 Lancets streaming forward along chancel, altar, aisle & upper nave ribs
    float dzApse = clamp((vWorldPos.z - (cathNorthZ + 0.8)) / 34.0, 0.0, 1.0);
    float apseSpread = mix(3.8, 8.6, dzApse);
    float apseX = exp(-safeSq(relX / apseSpread) * 1.35);
    float apseZ = smoothstep(0.0, 0.06, dzApse) * safePow(1.0 - dzApse * 0.78, 1.3);
    float apsePattern = 0.5 + 0.5 * cos(relX * 0.95 + sin((vWorldPos.z - cathCz) * 0.28) * 1.2);
    vec3 apseJewel = mix(vec3(0.42, 0.68, 1.22), vec3(1.12, 0.52, 0.38), apsePattern * 0.48);

    // 2. Rose Window warm ruby-amber-gold pool streaming down across nave floor & pews from South
    float rosePlaneZ = cathSouthZ - 0.4;
    float dzRose = clamp((rosePlaneZ - vWorldPos.z) / 30.0, 0.0, 1.0);
    float roseX = exp(-safeSq(relX / mix(4.2, 8.8, dzRose)) * 1.45);
    float roseZ = smoothstep(0.04, 0.18, dzRose) * safePow(1.0 - dzRose * 0.72, 1.2);
    float roseAng = safeAtan2(relX, max(rosePlaneZ - vWorldPos.z, 0.5));
    float rosette = 0.5 + 0.5 * cos(roseAng * 12.0 + smoothNoise(vWorldPos.xz * 0.4) * 1.1);
    vec3 roseJewel = mix(vec3(1.18, 0.66, 0.28), vec3(1.16, 0.34, 0.46), rosette * 0.42);

    // 3. Clerestory side stained-glass shafts slanting onto opposite pews & piers (cathCz + [-12,-4,+4,+12])
    float clerZ = safePow(max(cos((vWorldPos.z - (cathCz + 12.0)) * (3.14159265 / 8.0)), 0.0), 4.0);
    float clerBand = smoothstep(cathCz - 14.0, cathCz - 10.0, vWorldPos.z) * (1.0 - smoothstep(cathCz + 13.0, cathCz + 17.0, vWorldPos.z));
    vec3 clerJewel = mix(vec3(0.48, 0.74, 1.18), vec3(1.12, 0.48, 0.44), 0.5 + 0.5 * sin((vWorldPos.z - cathCz) * 0.39));

    float dirCatch = mix(0.28, 1.0, clamp(max(N.y, 0.0) * 0.75 + abs(N.x) * 0.35 + max(N.z, 0.0) * 0.35, 0.0, 1.0));
    float stoneSpecCatch = mix(1.0, 1.55, (1.0 - roughness) * 0.85);
    vec3 cathBounce = apseJewel * (apseX * apseZ * 0.26)
                    + roseJewel * (roseX * roseZ * 0.22)
                    + clerJewel * (clerZ * clerBand * 0.16);
    color += cathBounce * dirCatch * stoneSpecCatch * aoTerm * (albedo * 1.15 + vec3(0.08)) * (1.0 + 0.16 * uPiano);
  }

  // Subtle stained-glass warm amber/ruby bounce from Cathedral Rose Window & Portal onto wet Plaza flagstones
  if (isInterior < 0.5 && upMask > 0.25 && vWorldPos.z > (cathSouthZ - 0.5) && vWorldPos.z < (cathSouthZ + 38.0) && abs(vWorldPos.x - cathCx) < 18.0 && vWorldPos.y < 3.5) {
    vec2 rel = vec2(vWorldPos.x - cathCx, vWorldPos.z - (cathSouthZ - 0.2));
    float dZ = clamp(rel.y / 28.0, 0.0, 1.0);
    float beamSpread = mix(4.2, 13.5, dZ);
    float xMask = exp(-safeSq(rel.x / beamSpread) * 1.8);
    float zMask = smoothstep(0.0, 0.08, dZ) * safePow(1.0 - dZ, 1.35);
    float ang = safeAtan2(rel.x, max(rel.y, 0.5));
    float rosette = 0.5 + 0.5 * cos(ang * 12.0 + smoothNoise(vWorldPos.xz * 0.35) * 1.2);
    vec3 jewelTint = mix(vec3(1.18, 0.68, 0.24), vec3(1.12, 0.36, 0.42), rosette * 0.36);
    float wetBoost = 0.45 + 0.85 * puddle + 0.35 * wetness;
    vec3 bounceCol = jewelTint * xMask * zMask * upMask * wetBoost * (0.24 + 0.08 * uPiano);
    color += bounceCol * (albedo * 1.35 + vec3(0.12));
  }

  // Warm street-level architectural window glow reflection streak on rain-slicked cobblestones flanking buildings
  if (wetGroundMask > 0.05 && canyonEnclosure > 0.18 && nightF > 0.05) {
    float facadeProximity = smoothstep(0.22, 0.82, canyonEnclosure);
    float grazingWin = safePow(1.0 - NcoatDotV, 3.4);
    float winShimmer = 0.55 + 0.45 * smoothNoise(vWorldPos.xz * 0.42 + Ncoat.xz * 1.8);
    color += vec3(0.11, 0.068, 0.028) * (wetGroundMask * facadeProximity * grazingWin * winShimmer * mix(0.35, 1.0, puddleMirror) * nightF * (1.0 - storyDark * 0.45));
  }

  // Add localized atmospheric Mie volumetric glow halos around streetlamps, cathedral stained glass & storm lightning BEFORE fog extinction
  if (uIsReflect < 0.5) {
    color += min(mieAirHalo, vec3(0.55));
    if (uLightningFlash > 0.005 && isInterior < 0.5) {
      vec3 boltDir = safeNorm3(uLightningPos - uCamPos, vec3(0.0, 1.0, 0.0));
      float boltCos = clamp(dot(mieRayDir, boltDir), 0.0, 1.0);
      float stormMie = (0.15 + 0.85 * safePow(boltCos, 4.0)) * clamp(dist * 0.018, 0.0, 1.0) * (1.0 - sheltered * 0.85);
      color += vec3(0.11, 0.16, 0.34) * uLightningFlash * stormMie;
    }
  }

  // -------------------------------------------------------------------------
  // 6. Height-Stratified Deep Obsidian Midnight Fog Outdoors vs Crisp Cozy Air Indoors
  // -------------------------------------------------------------------------
  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float fogDist = max(dist - mix(16.0, 4.8, fogSurge), 0.0);
  float avgY = mix(uCamPos.y, vWorldPos.y, 0.58);
  float relY = max(avgY - uWaterY, 0.0);
  float lowMist = exp(-relY * 0.19);
  float midHaze = exp(-relY * 0.044);
  float heightFactor = lowMist * 0.55 + midHaze * 0.45;
  float density = (0.0017 + 0.0034 * uFogDensity) * (0.40 + 0.96 * heightFactor) * clamp(uFogBoost, 0.30, 3.60) * mix(1.0, mix(0.64, 0.48, dayF), sunVis * (1.0 - fogSurge));
  // Suppress street fog on covered/interior surfaces; blend smoothly to 1.0 over 700..2400m horizon!
  float outFogAmt = clamp(1.0 - exp(-fogDist * density), 0.0, mix(0.84, 0.93, fogSurge)) * (1.0 - sheltered * 0.92);
  float horizonFog = smoothstep(700.0, 2400.0, dist);
  outFogAmt = max(outFogAmt, horizonFog * (1.0 - sheltered * 0.92));
  float inHazeAmt = clamp(1.0 - exp(-max(dist - 8.0, 0.0) * 0.0048), 0.0, 0.20) * isInterior;

  vec3 viewDir = -V;
  float sunCos = clamp(dot(viewDir, celDir), 0.0, 1.0);
  float moonMie = safePow(sunCos, 7.0);
  float duskBroadMie = safePow(sunCos, 2.8);
  vec3 nightFogCol = (vec3(0.0042, 0.0086, 0.0195)
                   + vec3(0.026, 0.046, 0.088) * moonMie
                   + vec3(0.0055, 0.0092, 0.0165) * lowMist * (0.35 + 0.65 * uFogDensity)
                   + vec3(0.0065, 0.0042, 0.0026) * midHaze) * storyOutMul;
  // Two-tone directional Dusk haze (cool indigo shadow air + warm golden-apricot Mie scatter ONLY toward sunset!) & crisp Day azure aerial perspective!
  vec3 duskFogCol = (uFogTint * (0.62 + 0.32 * lowMist + 0.16 * midHaze)
                  + vec3(0.76, 0.34, 0.12) * duskBroadMie * 0.42
                  + vec3(1.10, 0.56, 0.20) * moonMie * 0.55) * storyOutMul;
  vec3 crispDayFog = (uFogTint * (0.66 + 0.26 * lowMist + 0.14 * midHaze)
                   + uCelestialColor * (0.065 * moonMie)) * storyOutMul;
  vec3 dayFogCol = mix(crispDayFog, duskFogCol, duskF);
  vec3 outFogCol = mix(nightFogCol, dayFogCol, sunVis) + vec3(0.056, 0.084, 0.165) * uLightningFlash * 0.26;
  vec3 silverTealFog = mix((vec3(0.024, 0.044, 0.060)
                     + vec3(0.032, 0.054, 0.072) * moonMie
                     + vec3(0.011, 0.018, 0.024) * lowMist) * storyOutMul, dayFogCol, sunVis)
                     + vec3(0.056, 0.084, 0.165) * uLightningFlash * 0.26;
  outFogCol = mix(outFogCol, silverTealFog, fogSurge * 0.88);
  vec3 inHazeCol = vec3(0.010, 0.0095, 0.013) * storyInMul;

  color = mix(color, outFogCol, outFogAmt);
  color = mix(color, inHazeCol, inHazeAmt);

  // MRT Output: Att0.a carries uIsDynamic; keep residential crown glass panes glossy (roughness 0.024..0.20) so SSR reflects opposite alley!
  float emRoughGate = isResWindow ? 0.0 : step(0.3, vTint.a);
  float ssrRough = mix(roughness, 0.92, clamp(outFogAmt * 1.4 + emRoughGate, 0.0, 1.0));
  vec3 Nssr = isResWindow ? N : safeNorm3(mix(N, Ncoat, clamp(puddle * 0.98 + wallRunnelMask * 0.55 + wetness * 0.25, 0.0, 1.0)), Ngeom);
  vec3 viewN = safeNorm3((uViewMat * vec4(Nssr, 0.0)).xyz, vec3(0.0, 0.0, 1.0));

  fragColor = vec4(sanitizeHdr3(color, 64.0), clamp(uIsDynamic, 0.0, 1.0));
  fragNormalRough = vec4(clamp(viewN * 0.5 + 0.5, vec3(0.0), vec3(1.0)), clamp(ssrRough, 0.02, 1.0));
}
`;

  // Optional Weathering Decal Pass (samples 2048^2 decalAtlas: grime, moss creep, cracks, grates, puddles)
  const DECAL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 3) in vec2 aUv;
layout(location = 5) in vec4 aTint;
uniform mat4 uViewProj;
out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;
out vec4 vTint;
void main() {
  vWorldPos = aPos;
  vWorldNorm = aNorm;
  vUv = aUv;
  vTint = aTint;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  const DECAL_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;
in vec4 vTint;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragNormalRough;
uniform sampler2D uDecalAtlas;
uniform mat4 uViewMat;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uAmbientSky;
uniform vec3 uFogTint;
uniform float uWaterY;
uniform float uWeather;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
${SAFE_MATH_GLSL}
void main() {
  vec4 d = texture(uDecalAtlas, vUv);
  float alpha = d.a * max(vTint.a, 0.85);
  if (alpha < 0.02) discard;
  float sunVis = clamp(uDaylight + uDusk, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));
  vec3 N = safeNorm3(vWorldNorm, vec3(0.0, 1.0, 0.0));
  vec3 albedo = d.rgb * vTint.rgb;
  float ndl = max(dot(N, celDir), 0.0);
  vec3 ambC = mix(vec3(0.07, 0.10, 0.17), uAmbientSky, sunVis);
  vec3 radC = mix(vec3(0.62, 0.78, 1.15) * 0.65, uCelestialColor * 0.42, sunVis);
  vec3 col = albedo * (ambC + radC * ndl);
  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float dist = length(uCamPos - vWorldPos);
  float fogDist = max(dist - mix(16.0, 4.5, fogSurge), 0.0);
  float fogAmt = clamp(1.0 - exp(-fogDist * (0.0020 + 0.0034 * uFogDensity) * clamp(uFogBoost, 0.30, 3.60)), 0.0, mix(0.80, 0.92, fogSurge));
  fogAmt = max(fogAmt, smoothstep(700.0, 2400.0, dist));
  vec3 decFogCol = mix(mix(vec3(0.008, 0.016, 0.036), vec3(0.026, 0.048, 0.064), fogSurge * 0.90), uFogTint * 0.65, sunVis);
  col = mix(col, decFogCol, fogAmt);
  vec3 vn = safeNorm3((uViewMat * vec4(N, 0.0)).xyz, vec3(0.0, 0.0, 1.0));
  fragColor = vec4(sanitizeHdr3(col, 64.0), clamp(alpha, 0.0, 1.0));
  fragNormalRough = vec4(clamp(vn * 0.5 + 0.5, vec3(0.0), vec3(1.0)), 0.65);
}
`;

  // Midnight Canal Water Pass (MRT compatible, alpha=0 static)
  const WATER_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aGridPos;

uniform mat4 uViewProj;
uniform vec2 uCenterXZ;
uniform float uWaterY;
uniform float uTime;

out vec3 vWorldPos;

void main() {
  vec2 xz = aGridPos + uCenterXZ;
  float wave = sin(xz.x * 0.32 + uTime * 1.35) * cos(xz.y * 0.28 - uTime * 1.10) * 0.024
             + sin((xz.x - xz.y) * 0.55 + uTime * 1.85) * 0.012;
  vec3 wp = vec3(xz.x, uWaterY + wave, xz.y);
  vWorldPos = wp;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const WATER_FS = `#version 300 es
precision highp float;
precision highp int;

in vec3 vWorldPos;
layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragNormalRough;

uniform sampler2D uReflectTex;
uniform sampler2D uRainNormalTex;
uniform sampler2D uDepthTex;
uniform mat4 uViewMat;
uniform mat4 uReflVP;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogTint;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform float uWaterY;
uniform float uTime;
uniform float uWeather;
uniform float uRainDensity;
uniform float uPuddleRippleAmp;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform vec2 uWindVec;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform vec4 uGondolaWake;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

const float PI = 3.14159265359;

${SAFE_MATH_GLSL}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float waterNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float foamFbm(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  for (int i = 0; i < 3; i++) {
    v += a * waterNoise(p);
    p = p * 2.13 + vec2(7.3, 13.1);
    a *= 0.45;
  }
  return v;
}

float waterCaustics(vec2 p, float t) {
  vec2 uv1 = p * 0.85 + vec2(t * 0.19, -t * 0.14);
  vec2 uv2 = p * 1.32 + vec2(-t * 0.16, t * 0.23);
  float w1 = sin(uv1.x * 2.7 + sin(uv1.y * 2.1 + t)) * cos(uv1.y * 2.5 + cos(uv1.x * 1.9 - t));
  float w2 = sin(uv2.x * 3.1 - cos(uv2.y * 2.6 - t * 1.2)) * cos(uv2.y * 2.9 + sin(uv2.x * 2.3 + t * 0.9));
  return safePow(clamp((1.0 - abs(w1)) * 0.55 + (1.0 - abs(w2)) * 0.55, 0.0, 1.0), 4.0);
}

float linearizeWaterDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 1e-4);
}

vec2 canalRainRings(vec2 wp, float t, float distFade) {
  vec2 grad = vec2(0.0);
  if (distFade <= 0.005) return grad;
  for (int layer = 0; layer < 2; layer++) {
    float sc = layer == 0 ? 0.90 : 1.85;
    float amp = layer == 0 ? 1.0 : 0.65;
    float spd = layer == 0 ? 0.92 : 1.32;
    vec2 p = wp * sc + vec2(float(layer) * 17.3, float(layer) * 9.7);
    vec2 cell = floor(p);
    vec2 f = fract(p);
    float rnd = hash21(cell);
    float cyc = fract(t * (spd + 0.42 * rnd) + rnd * 9.0);
    vec2 ctr = vec2(hash21(cell + 13.7), hash21(cell + 41.3)) * 0.54 + 0.23;
    vec2 diff = f - ctr;
    float d = length(diff);
    float rad = cyc * 0.46;
    float env = exp(-abs(d - rad) * 17.5);
    float ring = env * sin((d - rad) * 50.0) * (1.0 - cyc) * (1.0 - cyc) * smoothstep(0.015, 0.08, cyc);
    grad += (diff / max(d, 0.001)) * ring * amp;
  }
  return grad * distFade;
}

float ggxWater(float NdotH, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float d = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * d * d, 1e-5);
}

// View-aligned anisotropic GGX NDF for elongated shimmering streetlamp & stained-glass reflections on dark canal water
float ggxWaterAniso(float NdotH, float TdotH, float BdotH, float ax, float ay) {
  float a2 = ax * ay;
  vec3 v = vec3(ay * TdotH, ax * BdotH, a2 * NdotH);
  float v2 = dot(v, v);
  float w2 = a2 / max(v2, 1e-5);
  return a2 * w2 * w2 * (1.0 / PI);
}

void main() {
  vec3 viewVec = uCamPos - vWorldPos;
  float dist = length(viewVec);
  vec3 V = viewVec / max(dist, 1e-4);

  vec2 wp = vWorldPos.xz;
  vec2 windDrift = uWindVec * (uTime * 0.0032);
  vec2 uvA = wp * 0.14 + vec2(uTime * 0.024, uTime * 0.036) + windDrift * 0.6;
  vec2 uvB = wp * 0.29 + vec2(-uTime * 0.031, uTime * 0.021) + windDrift * 0.4;
  vec2 uvC = wp * 0.58 + vec2(uTime * 0.018, -uTime * 0.042);

  vec2 nA = texture(uRainNormalTex, uvA).xy * 2.0 - 1.0;
  vec2 nB = texture(uRainNormalTex, uvB).xy * 2.0 - 1.0;
  vec2 nC = texture(uRainNormalTex, uvC).xy * 2.0 - 1.0;

  float swellX = cos(wp.x * 0.45 + uTime * 1.4) * 0.045 + cos((wp.x + wp.y) * 0.9 - uTime * 1.9) * 0.028;
  float swellZ = sin(wp.y * 0.42 - uTime * 1.2) * 0.045 + sin((wp.x - wp.y) * 0.85 + uTime * 1.7) * 0.028;

  float rainRipFade = 1.0 - smoothstep(18.0, 34.0, dist);
  vec2 rainRing = canalRainRings(wp, uTime, rainRipFade) * (0.21 * clamp(uRainDensity * uPuddleRippleAmp, 0.0, 1.25));
  float windChop = clamp(length(uWindVec) * 0.11, 0.15, 1.25);
  vec2 rippleXZ = (nA * 0.065 + nB * 0.055 + nC * 0.035) * (0.55 + 0.45 * windChop) + vec2(swellX, swellZ) + rainRing;

  float wakeFoam = 0.0;
  float wakeFwdLen = length(uGondolaWake.zw);
  if (wakeFwdLen > 0.1) {
    vec2 fwd = uGondolaWake.zw / wakeFwdLen;
    vec2 right = vec2(-fwd.y, fwd.x);
    vec2 rel = wp - uGondolaWake.xy;
    float sternDist = dot(rel, -fwd);
    float latDist = dot(rel, right);
    float absLat = abs(latDist);
    if (sternDist > 0.4 && sternDist < 16.0 && absLat < 6.5) {
      float sternMask = smoothstep(0.6, 3.8, sternDist) * (1.0 - smoothstep(10.5, 15.2, sternDist));
      float vHalfWidth = 0.48 + 0.29 * sternDist;
      float armDist = abs(absLat - vHalfWidth);
      float armEnv = exp(-armDist * armDist * 3.6);
      float innerEnv = smoothstep(vHalfWidth + 0.35, vHalfWidth * 0.45, absLat) * 0.42;
      float phaseV = armDist * 7.2 - uTime * 3.5 + sternDist * 0.65;
      float phaseTrans = sternDist * 4.6 - uTime * 4.0;
      float wakeDistFade = 1.0 - smoothstep(60.0, 140.0, dist);
      float wakeWeight = sternMask * wakeDistFade;

      vec2 armGradDir = safeNorm2(right * sign(latDist + 1e-4) * 0.92 - fwd * 0.38, vec2(1.0, 0.0));
      vec2 wakeGrad = armGradDir * (cos(phaseV) * armEnv * 0.24)
                    + (-fwd) * (cos(phaseTrans) * innerEnv * 0.14);
      rippleXZ += wakeGrad * wakeWeight;

      float foamRidge = smoothstep(0.18, 0.94, 0.5 + 0.5 * sin(phaseV * 0.72)) * armEnv;
      float sternTrail = exp(-absLat * absLat * 4.2) * smoothstep(1.2, 4.0, sternDist) * (1.0 - smoothstep(5.5, 13.5, sternDist));
      wakeFoam = clamp((foamRidge * 0.74 + sternTrail * 0.44) * wakeWeight, 0.0, 0.75);
    }
  }

  vec3 N = safeNorm3(vec3(rippleXZ.x, 1.0, rippleXZ.y), vec3(0.0, 1.0, 0.0));
  float NdotV = clamp(dot(N, V), 0.001, 1.0);

  // Depth-based shoreline/quay/bridge-pier/gondola contact foam & Beer-Lambert absorption
  vec2 suv = gl_FragCoord.xy * uInvScreen;
  float sceneRawD = texture(uDepthTex, suv).r;
  float sceneZ = (sceneRawD < 0.9999) ? linearizeWaterDepth(sceneRawD) : 4600.0;
  float fragZ = linearizeWaterDepth(gl_FragCoord.z);
  float rayDepth = max(sceneZ - fragZ, 0.0);
  float depthDiff = clamp(rayDepth * max(abs(V.y), 0.25), 0.0, 8.0);

  vec4 rClip = uReflVP * vec4(vWorldPos.x, uWaterY, vWorldPos.z, 1.0);
  vec2 baseUv = (rClip.xy / max(rClip.w, 1e-4)) * 0.5 + 0.5;
  float distDamp = clamp(1.0 / (1.0 + dist * 0.018), 0.25, 1.0);
  vec2 distort = N.xz * vec2(0.065, 0.112) * distDamp;
  vec2 reflUv = clamp(baseUv + distort, vec2(0.003), vec2(0.997));

  vec3 reflCol = (dist > 42.0)
    ? sanitizeHdr3(texture(uReflectTex, reflUv).rgb, 32.0)
    : sanitizeHdr3(texture(uReflectTex, reflUv).rgb * 0.68
       + texture(uReflectTex, clamp(reflUv + vec2(0.0, 0.006), vec2(0.003), vec2(0.997))).rgb * 0.32, 32.0);

  // Beer-Lambert Venetian lagoon absorption (midnight slate at Night -> sunlit emerald-jade in Day / bronze-teal at Dusk)
  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  float sunVis = clamp(dayF + duskF, 0.0, 1.0);
  float nightF = clamp(1.0 - sunVis, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));

  vec3 shallowTint = mix(mix(vec3(0.0065, 0.0115, 0.0090), vec3(0.018, 0.032, 0.038), duskF), vec3(0.034, 0.094, 0.078), dayF);
  vec3 deepWater = mix(mix(vec3(0.0018, 0.0042, 0.0075), vec3(0.007, 0.015, 0.030), duskF), vec3(0.012, 0.044, 0.066), dayF);
  vec3 absorb = exp(-vec3(0.58, 0.30, 0.36) * depthDiff);
  float caust = (depthDiff < 2.0 && dist < 42.0) ? (waterCaustics(wp + N.xz * 0.35, uTime) * smoothstep(2.0, 0.18, depthDiff)) : 0.0;
  float wallShadowEdge = mix(0.22, 1.0, smoothstep(0.03, 0.78, depthDiff));
  vec3 caustTint = mix(vec3(0.010, 0.019, 0.014), vec3(0.048, 0.086, 0.068), clamp(dayF + duskF * 0.45, 0.0, 1.0));
  vec3 waterBody = mix(deepWater, shallowTint + caustTint * caust, clamp(absorb.g * 0.72, 0.0, 1.0)) * wallShadowEdge;

  // True physical water F0 = 0.0204 grazing Fresnel reflection curve
  float fresnel = mix(0.08, 0.97, safePow(1.0 - NdotV, 4.4));
  vec3 color = mix(waterBody, reflCol * mix(1.08, 1.14, dayF), fresnel * mix(0.52, 1.0, wallShadowEdge));

  float storyDark = clamp(uStoryDark, 0.0, 1.0) * nightF;
  float storySkyMul = mix(1.0, 0.07, storyDark);
  vec3 Hm = safeNorm3(V + celDir, N);
  float moonSpec = ggxWater(clamp(dot(N, Hm), 0.0, 1.0), 0.070) * 0.24 + ggxWater(clamp(dot(N, Hm), 0.0, 1.0), 0.21) * 0.09;
  color += mix(vec3(0.76, 0.94, 1.38), uCelestialColor * 1.12, sunVis) * moonSpec * (0.42 + 0.58 * fresnel) * storySkyMul;

  if (uLightningFlash > 0.005) {
    vec3 lVec = uLightningPos - vWorldPos;
    vec3 Lbolt = lVec / max(length(lVec), 0.1);
    vec3 Hbolt = safeNorm3(V + Lbolt, N);
    float boltSpec = ggxWater(clamp(dot(N, Hbolt), 0.0, 1.0), 0.075) * 0.48 + ggxWater(clamp(dot(N, Hbolt), 0.0, 1.0), 0.24) * 0.18;
    color += vec3(0.74, 0.88, 1.48) * uLightningFlash * (boltSpec + 0.11 * fresnel);
  }

  vec3 foamLight = vec3(0.0);
  // View-aligned horizontal tangent frame stretches streetlamp & window reflections along the viewer's sightline from any angle!
  vec3 hWaterFwd = safeNorm3(vec3(V.x, 0.0, V.z), vec3(0.0, 0.0, -1.0));
  vec3 fbWaterT = abs(N.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0);
  vec3 Twater = safeNorm3(hWaterFwd - N * dot(N, hWaterFwd), fbWaterT);
  vec3 Bwater = safeNorm3(cross(N, Twater), vec3(0.0, 0.0, 1.0));
  int cnt = dist < 118.0 ? min(uLightCount, 14) : 0;
  for (int i = 0; i < 14; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue; // skip indoor-only lights on outdoor canal water
    vec3 Lvec = lpr.xyz - vWorldPos;
    float d2 = dot(Lvec, Lvec);
    float rad = max(lpr.w * 2.85, 22.0);
    if (d2 >= rad * rad) continue;
    float d = sqrt(d2);
    vec3 L = Lvec / max(d, 0.001);
    if (L.y <= -0.04) continue;

    float ratio = d / rad;
    float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
    float atten = (win * win) / (0.88 + 0.026 * d2);

    vec3 H = safeNorm3(V + L, N);
    float NdotHw = clamp(dot(N, H), 0.0, 1.0);
    float TdotHw = dot(Twater, H);
    float BdotHw = dot(Bwater, H);
    float specAniso = ggxWaterAniso(NdotHw, TdotHw, BdotHw, 0.30, 0.042);
    float specCore  = ggxWater(NdotHw, 0.072);
    float specBroad = (i < 6) ? ggxWater(NdotHw, 0.22) : 0.0;
    float fSpec = 0.022 + 0.978 * safePow(1.0 - clamp(dot(H, V), 0.0, 1.0), 4.6);
    vec3 lRad = uLightColor[i].rgb * uLightColor[i].a * atten;
    color += lRad * ((specAniso * 0.46 + specCore * 0.24 + specBroad * 0.09) * mix(0.45, 1.15, fSpec));
    foamLight += lRad * 0.15;
  }

  // Subtle shoreline contact darkening & gentle broken waterline foam against canal walls & bridge piers
  if (depthDiff < 0.30 && rayDepth > 0.004) {
    float fNoise = foamFbm(wp * 2.4 + vec2(sin(uTime * 0.45) * 0.35, uTime * 0.22));
    float fWave = 0.5 + 0.5 * sin(depthDiff * 26.0 - uTime * 2.6 + fNoise * 4.5);
    float edgeBand = (1.0 - smoothstep(0.02, 0.26, depthDiff));
    float meniscusLap = smoothstep(0.50, 0.86, edgeBand * (0.52 + 0.52 * fNoise + 0.20 * fWave)) * smoothstep(0.0, 0.022, rayDepth);
    meniscusLap *= (1.0 - smoothstep(55.0, 120.0, dist));
    vec3 lapCol = (mix(vec3(0.085, 0.112, 0.124), uSkyHorizon * 0.34, sunVis) + foamLight * 0.32) * (0.76 + 0.24 * fNoise);
    color = mix(color, lapCol, clamp(meniscusLap * 0.38, 0.0, 0.32));
  }

  if (wakeFoam > 0.01) {
    vec3 wakeCol = mix(vec3(0.14, 0.20, 0.26), uSkyHorizon * 0.55, sunVis) + foamLight * 0.65;
    color = mix(color, wakeCol, wakeFoam * 0.36);
  }

  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float fogDist = max(dist - mix(16.0, 4.5, fogSurge), 0.0);
  float density = (0.0019 + 0.0034 * uFogDensity) * 1.25 * clamp(uFogBoost, 0.30, 3.60) * mix(1.0, 0.66, sunVis * (1.0 - fogSurge));
  float fogAmt = clamp(1.0 - exp(-fogDist * density), 0.0, mix(0.84, 0.94, fogSurge));
  fogAmt = max(fogAmt, smoothstep(700.0, 2400.0, dist));
  float waterSunCos = clamp(dot(-V, celDir), 0.0, 1.0);
  float moonMie = safePow(waterSunCos, 6.0);
  vec3 nightWaterFog = (vec3(0.0055, 0.0110, 0.0240) + vec3(0.042, 0.068, 0.125) * moonMie) * storySkyMul;
  vec3 duskWaterFog = (uFogTint * 0.78 + vec3(0.82, 0.38, 0.14) * safePow(waterSunCos, 2.8) * 0.38 + vec3(1.15, 0.58, 0.22) * moonMie * 0.55) * storySkyMul;
  vec3 crispDayWaterFog = (uFogTint * 0.80 + uCelestialColor * (0.075 * moonMie)) * storySkyMul;
  vec3 dayWaterFog = mix(crispDayWaterFog, duskWaterFog, duskF);
  vec3 fogCol = mix(nightWaterFog, dayWaterFog, sunVis) + vec3(0.052, 0.078, 0.155) * uLightningFlash * 0.22;
  vec3 silverTealFog = mix((vec3(0.024, 0.044, 0.060) + vec3(0.032, 0.054, 0.072) * moonMie) * storySkyMul, dayWaterFog, sunVis)
                     + vec3(0.052, 0.078, 0.155) * uLightningFlash * 0.22;
  fogCol = mix(fogCol, silverTealFog, fogSurge * 0.88);
  color = mix(color, fogCol, fogAmt);

  vec3 viewN = safeNorm3((uViewMat * vec4(N, 0.0)).xyz, vec3(0.0, 0.0, 1.0));
  // Output alpha = 0.65 so TAA treats animated ripples/spec glints responsively without ghosting!
  fragColor = vec4(sanitizeHdr3(color, 64.0), 0.65);
  fragNormalRough = vec4(clamp(viewN * 0.5 + 0.5, vec3(0.0), vec3(1.0)), 0.96);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 4A: Half-Res Hemisphere SSAO + Depth-Aware Bilateral Blur
  // ---------------------------------------------------------------------------
  const SSAO_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDepthTex;
uniform sampler2D uNormalRoughTex;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform int uTaps;

${SAFE_MATH_GLSL}

vec3 viewPosFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

void main() {
  float depth = texture(uDepthTex, vUv).r;
  if (depth >= 0.9999) {
    fragColor = vec4(1.0);
    return;
  }

  vec3 vp = viewPosFromDepth(vUv, depth);
  if (-vp.z > 90.0) {
    fragColor = vec4(1.0);
    return;
  }
  vec3 vn = safeNorm3(texture(uNormalRoughTex, vUv).xyz * 2.0 - 1.0, vec3(0.0, 0.0, 1.0));

  vec3 refUp = abs(vn.z) < 0.95 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 vt = safeNorm3(cross(refUp, vn), vec3(1.0, 0.0, 0.0));
  vec3 vb = cross(vn, vt);

  float rot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float dist = max(-vp.z, 0.4);
  // Dual-scale radius: crisp tight architectural corner/curb/prop grounding close-up (0.12..0.50m), broad urban grounding at distance
  float nearRadius = clamp(0.12 + dist * 0.052, 0.13, 0.50);
  float farRadius = clamp(0.38 + dist * 0.040, 0.42, 2.25);
  float radius = mix(nearRadius, farRadius, smoothstep(2.0, 8.0, dist));
  float bias = mix(0.006, 0.020, smoothstep(1.2, 6.8, dist)) + dist * 0.0016;

  float occ = 0.0;
  float totalW = 0.0;
  float fTaps = float(uTaps);

  for (int i = 0; i < 12; i++) {
    if (i >= uTaps) break;
    float fi = (float(i) + 0.5) / fTaps;
    float ang = float(i) * 2.39996323 + rot;
    float r = sqrt(fi);
    vec3 hemi = vec3(cos(ang) * r, sin(ang) * r, sqrt(max(1.0 - r * r, 0.04)));
    float scale = mix(0.11, 1.0, fi * fi);
    vec3 sampleVP = vp + (vt * hemi.x + vb * hemi.y + vn * hemi.z) * (radius * scale);

    vec4 sc = uProj * vec4(sampleVP, 1.0);
    vec2 suv = (sc.xy / max(sc.w, 1e-4)) * 0.5 + 0.5;
    if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) continue;

    float sDepth = texture(uDepthTex, suv).r;
    if (sDepth >= 0.9999) {
      totalW += 1.0;
      continue;
    }
    vec3 occluderVP = viewPosFromDepth(suv, sDepth);
    // Ignore depth-compressed FP viewmodel so held lantern never casts false AO halos onto distant walls
    if (vp.z < -0.12 && occluderVP.z > -0.10) {
      totalW += 1.0;
      continue;
    }
    vec3 diff = occluderVP - vp;
    float dLen = length(diff);
    float rangeFade = smoothstep(radius * 1.40, radius * 0.12, dLen);
    float nDot = max(dot(vn, diff / max(dLen, 1e-4)) - 0.16, 0.0);
    float zTest = step(bias, occluderVP.z - sampleVP.z);
    occ += zTest * nDot * rangeFade;
    totalW += 1.0;
  }

  float ao = safePow(1.0 - clamp((occ / max(totalW, 1.0)) * 3.25, 0.0, 0.92), 1.34);
  ao = mix(ao, 1.0, smoothstep(64.0, 89.0, dist));
  fragColor = vec4(ao, ao, ao, 1.0);
}
`;

  const BILATERAL_BLUR_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSrcTex;
uniform sampler2D uDepthTex;
uniform vec2 uDir;
uniform vec2 uNearFar;
uniform float uDepthSharpness;

float linZ(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 1e-4);
}

void main() {
  float cDepth = texture(uDepthTex, vUv).r;
  if (cDepth >= 0.9999) {
    fragColor = texture(uSrcTex, vUv);
    return;
  }
  float cz = linZ(cDepth);
  vec4 sum = texture(uSrcTex, vUv) * 0.28;
  float wSum = 0.28;

  const float offsets[3] = float[3](1.2, 2.6, 4.2);
  const float weights[3] = float[3](0.22, 0.10, 0.04);

  for (int i = 0; i < 3; i++) {
    vec2 d = uDir * offsets[i];
    vec2 uvP = clamp(vUv + d, vec2(0.001), vec2(0.999));
    vec2 uvN = clamp(vUv - d, vec2(0.001), vec2(0.999));

    float zP = linZ(texture(uDepthTex, uvP).r);
    float zN = linZ(texture(uDepthTex, uvN).r);
    float wP = weights[i] * exp(-abs(zP - cz) * uDepthSharpness / max(cz * 0.15, 1.0));
    float wN = weights[i] * exp(-abs(zN - cz) * uDepthSharpness / max(cz * 0.15, 1.0));

    sum += texture(uSrcTex, uvP) * wP + texture(uSrcTex, uvN) * wN;
    wSum += wP + wN;
  }

  fragColor = sum / max(wSum, 1e-4);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 4B: Half-Res Ray-Marched SSR (28 steps + 4-step Binary Refinement)
  // ---------------------------------------------------------------------------
  const SSR_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneColorTex;
uniform sampler2D uDepthTex;
uniform sampler2D uNormalRoughTex;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform int uMaxSteps;

${SAFE_MATH_GLSL}

vec3 viewPosFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

void main() {
  float depth = texture(uDepthTex, vUv).r;
  if (depth >= 0.9999) {
    fragColor = vec4(0.0);
    return;
  }

  vec4 nr = texture(uNormalRoughTex, vUv);
  float rough = nr.a;
  if (rough > 0.24) {
    fragColor = vec4(0.0);
    return;
  }

  vec3 vp = viewPosFromDepth(vUv, depth);
  if (-vp.z > 85.0) {
    fragColor = vec4(0.0);
    return;
  }
  vec3 vn = safeNorm3(nr.xyz * 2.0 - 1.0, vec3(0.0, 0.0, 1.0));
  vec3 V = safeNorm3(vp, vec3(0.0, 0.0, -1.0));
  vec3 R = safeNorm3(reflect(V, vn), vec3(0.0, 0.0, 1.0));

  float backFade = smoothstep(0.45, -0.05, R.z);
  if (backFade < 0.01) {
    fragColor = vec4(0.0);
    return;
  }

  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float stepLen = clamp(0.18 + (-vp.z) * 0.012, 0.18, 0.75);
  vec3 rayPos = vp + vn * 0.06 + R * (stepLen * (0.35 + 0.65 * jitter));
  vec3 prevPos = vp + vn * 0.06;

  bool hit = false;
  vec2 hitUv = vec2(0.0);
  float hitDistFrac = 1.0;

  for (int i = 0; i < 28; i++) {
    if (i >= uMaxSteps) break;
    if (rayPos.z > -0.25) break;

    vec4 proj = uProj * vec4(rayPos, 1.0);
    vec2 suv = (proj.xy / max(proj.w, 1e-4)) * 0.5 + 0.5;
    if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) break;

    float sDepth = texture(uDepthTex, suv).r;
    if (sDepth < 0.9998) {
      vec3 surfVP = viewPosFromDepth(suv, sDepth);
      float zDiff = surfVP.z - rayPos.z;
      float thickness = 0.26 + stepLen * 1.35 + (-rayPos.z) * 0.025;
      if (zDiff > 0.0 && zDiff < thickness) {
        vec3 lo = prevPos;
        vec3 hi = rayPos;
        vec2 bestUv = suv;
        for (int b = 0; b < 3; b++) {
          vec3 mid = 0.5 * (lo + hi);
          vec4 mp = uProj * vec4(mid, 1.0);
          vec2 muv = clamp((mp.xy / max(mp.w, 1e-4)) * 0.5 + 0.5, vec2(0.002), vec2(0.998));
          float md = texture(uDepthTex, muv).r;
          vec3 mvp = viewPosFromDepth(muv, md);
          if (mvp.z - mid.z > 0.0) {
            hi = mid;
            bestUv = muv;
          } else {
            lo = mid;
          }
        }
        hit = true;
        hitUv = bestUv;
        hitDistFrac = float(i) / max(float(uMaxSteps), 1.0);
        break;
      }
    }

    prevPos = rayPos;
    stepLen *= 1.11;
    rayPos += R * stepLen;
  }

  if (!hit) {
    fragColor = vec4(0.0);
    return;
  }

  vec3 reflCol = sanitizeHdr3(texture(uSceneColorTex, hitUv).rgb, 6.5);
  vec2 edgeD = min(hitUv, 1.0 - hitUv);
  float edgeFade = smoothstep(0.0, 0.11, min(edgeD.x, edgeD.y));
  float roughFade = smoothstep(0.24, 0.04, rough);
  float distFade = 1.0 - smoothstep(0.68, 1.0, hitDistFrac);
  float confidence = sanitizeFloat(edgeFade * roughFade * distFade * backFade, 0.0, 0.0, 1.0);

  fragColor = vec4(reflCol, confidence);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 4C: Half-Res Shadow-Mapped Volumetric Moonbeam God-Rays (24-Step Blue-Noise)
  // ---------------------------------------------------------------------------
  const GODRAY_FS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uDepthTex;
uniform sampler2DShadow uShadowMap;
uniform sampler2D uSkyOccTex;
uniform mat4 uInvViewProj;
uniform mat4 uLightVP;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform float uWaterY;
uniform float uTime;
uniform float uWeather;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uMoonGlow;
uniform float uPiano;
uniform float uBass;
uniform float uInCathedral;
uniform vec4 uCathedralBounds;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform float uIsPreview;
uniform int uSteps;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

float hgPhase(float cosTheta, float g) {
  float g2 = g * g;
  return (1.0 - g2) / max(4.0 * 3.14159265 * safePow(max(1.0 + g2 - 2.0 * g * cosTheta, 0.02), 1.5), 1e-4);
}

void main() {
  if (uInCathedral < 0.5 && uDaylight > 0.85 && uFogDensity < 0.22) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  float depth = texture(uDepthTex, vUv).r;
  float skyBlend = smoothstep(0.996, 0.9997, depth);
  vec4 clipEnd = vec4(vUv * 2.0 - 1.0, min(depth, 0.9998) * 2.0 - 1.0, 1.0);
  vec4 worldEnd4 = uInvViewProj * clipEnd;
  vec3 worldEnd = worldEnd4.xyz / max(worldEnd4.w, 1e-5);

  vec3 rayVec = worldEnd - uCamPos;
  float sceneDist = length(rayVec);
  vec3 rayDir = rayVec / max(sceneDist, 1e-4);

  float maxMarch = min(sceneDist, 108.0);
  if (maxMarch < 1.5) {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  // Interleaved gradient noise jitter (spatially smooth, zero vertical column banding)
  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float jitter = fract(ign + fract(uTime * 0.61803398));
  float fSteps = float(uSteps);
  float stepDist = maxMarch / fSteps;

  float scatterSum = 0.0;
  vec3 cathJewelSum = vec3(0.0);
  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float mistScale = (0.35 + 0.72 * uFogDensity) * clamp(uFogBoost, 0.35, 1.85);

  for (int i = 0; i < 24; i++) {
    if (i >= uSteps) break;
    float t = (float(i) + jitter) * stepDist;
    if (t < 3.5 && uInCathedral < 0.5) continue;
    if (t < 1.2) continue;

    vec3 pos = uCamPos + rayDir * t;
    float relH = max(pos.y - uWaterY, 0.0);
    float heightDens = exp(-relH * 0.044) * (0.55 + 0.45 * smoothstep(0.0, 3.0, relH));

    // Damp outdoor moonbeam fog inside solid roofs (while allowing moon shafts through tall cathedral windows)
    float roofY = sampleRoofY(uSkyOccTex, pos.xz);
    float underRoof = smoothstep(0.5, 1.5, roofY - pos.y);

    // 2 IGN-rotated opposing shadow taps per step (2x faster God-Rays, smooth under bilateral blur + upsample!)
    float stepAng = ign * 6.2831853 + float(i) * 2.39996323;
    float spread = 0.011 + t * 0.00018;
    vec2 tapOff0 = vec2(cos(stepAng), sin(stepAng)) * spread;

    vec4 sc = uLightVP * vec4(pos, 1.0);
    vec3 proj = sc.xyz / max(sc.w, 1e-5) * 0.5 + 0.5;
    float lit = 0.5;
    if (proj.x > 0.01 && proj.x < 0.99 && proj.y > 0.01 && proj.y < 0.99 && proj.z > 0.002 && proj.z < 0.998) {
      lit = 0.5 * (
        texture(uShadowMap, vec3(proj.xy + tapOff0, proj.z)) +
        texture(uShadowMap, vec3(proj.xy - tapOff0, proj.z))
      );
    }
    if (uInCathedral < 0.5) {
      // Smoothly attenuate foreground thin-column shadow curtains & low-horizon contrast
      // so open sky / distant woods behind rotunda columns have continuous moonlit haze without vertical bands
      float nearColSoft = smoothstep(8.0, 34.0, t);
      float skyElevFade = 1.0 - smoothstep(-0.02, 0.12, rayDir.y);
      float shadowStrength = nearColSoft * skyElevFade;
      float baseFloor = mix(0.92, 0.99, max(skyBlend, smoothstep(25.0, 85.0, sceneDist)));
      float compLit = mix(0.72, 1.0, lit);
      lit = mix(1.0, mix(baseFloor, 1.0, compLit), shadowStrength);
    }

    float atten = exp(-t * 0.022) * smoothstep(92.0, 14.0, t);
    float roofScatter = mix(1.0, uInCathedral > 0.5 ? 0.58 : 0.26, underRoof);
    if (uInCathedral < 0.5) {
      float openSkyRelease = max(skyBlend, smoothstep(16.0, 42.0, t)) * smoothstep(-0.04, 0.16, rayDir.y);
      roofScatter = mix(roofScatter, 1.0, openSkyRelease * 0.85);
    }
    scatterSum += lit * heightDens * atten * roofScatter;

    // Analytical Cathedral interior volumetric stained-glass scatter (Rose Window + Apse Lancets + Clerestory)
    float cathCx = uCathedralBounds.x;
    float cathCz = uCathedralBounds.y;
    float cathHalfW = uCathedralBounds.z;
    float cathHalfD = uCathedralBounds.w;
    float cathNorthZ = cathCz - cathHalfD;
    float cathSouthZ = cathCz + cathHalfD;
    if (uInCathedral > 0.5 && abs(pos.x - cathCx) < max(cathHalfW - 1.8, 8.5) && pos.z < cathSouthZ && pos.z > cathNorthZ && pos.y > 1.2 && pos.y < 21.5) {
      float relX = pos.x - cathCx;
      float apseDist = length(vec3(relX * 0.85, (pos.y - 10.5) * 0.9, pos.z - (cathNorthZ + 0.8)));
      float apseBeam = exp(-apseDist * 0.085) * smoothstep(2.0, 8.5, pos.y);
      float roseDist = length(vec3(relX * 0.85, (pos.y - 15.0) * 0.85, pos.z - (cathSouthZ - 0.6)));
      float roseBeam = exp(-roseDist * 0.075) * smoothstep(2.0, 9.0, pos.y);
      float clerGlow = smoothstep(5.5, 14.0, pos.y) * smoothstep(2.0, 8.5, abs(relX)) * 0.35;
      vec3 apseCol = mix(vec3(0.42, 0.72, 1.28), vec3(1.12, 0.58, 0.42), 0.5 + 0.5 * sin(relX * 0.7));
      vec3 roseCol = vec3(1.18, 0.52, 0.38);
      vec3 clerCol = mix(vec3(0.48, 0.76, 1.24), vec3(1.10, 0.46, 0.52), 0.5 + 0.5 * cos((pos.z - (cathCz + 12.0)) * (3.14159265 / 8.0)));
      cathJewelSum += (apseCol * apseBeam + roseCol * roseBeam + clerCol * clerGlow) * exp(-t * 0.022);
    }
  }

  float sunVis = clamp(uDaylight + uDusk, 0.0, 1.0);
  float nightF = clamp(1.0 - sunVis, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));
  float normScatter = (scatterSum / max(fSteps, 1.0)) * (maxMarch * 0.0155) * mistScale;
  float cosTheta = clamp(dot(rayDir, celDir), -1.0, 1.0);
  float phase = mix(0.24, 1.0, clamp(hgPhase(cosTheta, 0.58) * 1.45, 0.0, 2.2));
  float audioLift = 1.0 + 0.24 * uPiano + 0.16 * uBass;

  vec3 nightShaftTint = mix(vec3(0.32, 0.48, 0.82), vec3(0.24, 0.44, 0.54), fogSurge * 0.75);
  vec3 dayShaftTint = uCelestialColor * mix(0.24, 0.42, clamp(uDusk, 0.0, 1.0));
  vec3 shaftTint = mix(nightShaftTint, dayShaftTint, sunVis);
  shaftTint = mix(shaftTint, vec3(0.68, 0.46, 0.62), uInCathedral * 0.55);
  float moonShaftGlow = mix(clamp(uMoonGlow, 0.35, 1.85) * mix(1.0, 0.07, clamp(uStoryDark, 0.0, 1.0) * nightF), 1.0, uInCathedral);
  vec3 moonShaftCol = shaftTint * normScatter * phase * audioLift * mix(0.36, 0.52, uInCathedral) * moonShaftGlow;
  if (uInCathedral > 0.5) {
    vec3 cathVol = (cathJewelSum / max(fSteps, 1.0)) * (maxMarch * 0.013) * audioLift * 0.52;
    moonShaftCol += cathVol;
  } else if (uLightningFlash > 0.005) {
    // Volumetric Mie storm-lightning air-column scatter around Gothic spires & canal alleys
    vec3 boltDir = safeNorm3(uLightningPos - uCamPos, vec3(0.0, 1.0, 0.0));
    float boltPhase = clamp(hgPhase(clamp(dot(rayDir, boltDir), -1.0, 1.0), 0.66) * 1.35, 0.12, 2.4);
    moonShaftCol += vec3(0.26, 0.36, 0.72) * normScatter * boltPhase * uLightningFlash * 0.54;
  }
  fragColor = vec4(sanitizeHdr3(moonShaftCol, 0.72), 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 5: Screen-Space Deferred Resolve (Depth/Normal-Aware Bilateral Upsample of 0.5x SSAO/SSR/God-Rays + Full-Res Contact Shadows)
  // ---------------------------------------------------------------------------
  const RESOLVE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneColorTex;
uniform sampler2D uNormalRoughTex;
uniform sampler2D uDepthTex;
uniform sampler2D uSsaoTex;
uniform sampler2D uSsrTex;
uniform sampler2D uGodRayTex;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform vec3 uContactLightDirView;
uniform vec2 uHalfTexelSize;
uniform vec2 uNearFar;
uniform float uEnableSsao;
uniform float uEnableSsr;
uniform float uEnableGodRays;
uniform int uContactSteps;

${SAFE_MATH_GLSL}

float linZ(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 1e-4);
}

vec3 viewPosFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 vp = uInvProj * clip;
  return vp.xyz / max(vp.w, 1e-5);
}

// Short full-res screen-space contact shadow ray toward moon / dominant overhead indoor light!
float computeContactShadow(vec3 vp, vec3 vn, vec3 lightDirView, int steps) {
  float dist = -vp.z;
  if (dist > 35.0 || steps <= 0) return 1.0;

  float ndl = dot(vn, lightDirView);
  if (ndl < 0.04) return 1.0;

  float rayLen = clamp(mix(0.11, 0.36, smoothstep(1.2, 5.0, dist)) + dist * 0.016, 0.11, 0.92);
  float stepLen = rayLen / float(steps);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));

  vec3 startPos = vp + vn * (mix(0.004, 0.016, smoothstep(1.2, 5.0, dist)) + dist * 0.0008);
  float maxOcc = 0.0;

  for (int i = 0; i < 8; i++) {
    if (i >= steps) break;
    float t = (float(i) + 0.35 + 0.65 * jitter) * stepLen;
    vec3 rayPos = startPos + lightDirView * t;
    vec4 sc = uProj * vec4(rayPos, 1.0);
    vec2 suv = (sc.xy / max(sc.w, 1e-4)) * 0.5 + 0.5;
    if (suv.x < 0.002 || suv.x > 0.998 || suv.y < 0.002 || suv.y > 0.998) break;

    float sd = texture(uDepthTex, suv).r;
    if (sd < 0.9998) {
      vec3 surfVP = viewPosFromDepth(suv, sd);
      float zDiff = surfVP.z - rayPos.z;
      float minBias = mix(0.003, 0.012, smoothstep(1.2, 5.0, dist));
      float thickness = mix(0.028, 0.085, smoothstep(1.2, 5.0, dist)) + dist * 0.006;
      if (zDiff > minBias && zDiff < thickness) {
        float w = 1.0 - float(i) / float(steps);
        maxOcc = max(maxOcc, w);
      }
    }
  }

  float distFade = 1.0 - smoothstep(18.0, 28.0, dist);
  return mix(1.0, 0.22, maxOcc * distFade * smoothstep(0.04, 0.25, ndl));
}

void main() {
  vec4 sceneSample = texture(uSceneColorTex, vUv);
  vec3 col = sanitizeHdr3(sceneSample.rgb, 64.0);
  float dynMask = sanitizeFloat(sceneSample.a, 0.0, 0.0, 1.0);
  float depth = texture(uDepthTex, vUv).r;
  bool isSky = depth >= 0.9999;

  // Shared 4-tap depth/normal-aware joint bilateral upsample grid for 0.5x SSAO, SSR & God-Rays!
  bool needHalfUp = (uEnableGodRays > 0.5) || (!isSky && (uEnableSsao > 0.5 || uEnableSsr > 0.5));
  vec2 tapUvs[4];
  float bWeights[4];
  float depthWeights[4];
  float jointWeights[4];
  float ssrWeights[4];

  vec3 vp = vec3(0.0);
  vec3 vn = vec3(0.0, 0.0, 1.0);
  float rough = 1.0;

  if (!isSky) {
    vec4 nr = texture(uNormalRoughTex, vUv);
    rough = sanitizeFloat(nr.a, 0.9, 0.02, 1.0);
    vp = viewPosFromDepth(vUv, depth);
    vn = safeNorm3(nr.xyz * 2.0 - 1.0, vec3(0.0, 0.0, 1.0));
  }

  if (needHalfUp && !isSky) {
    vec2 halfSize = 1.0 / max(uHalfTexelSize, vec2(1e-5));
    vec2 fCoord = vUv * halfSize - 0.5;
    vec2 baseIdx = floor(fCoord);
    vec2 fracW = clamp(fCoord - baseIdx, vec2(0.0), vec2(1.0));
    tapUvs[0] = clamp((baseIdx + vec2(0.5, 0.5)) * uHalfTexelSize, vec2(0.001), vec2(0.999));
    tapUvs[1] = clamp((baseIdx + vec2(1.5, 0.5)) * uHalfTexelSize, vec2(0.001), vec2(0.999));
    tapUvs[2] = clamp((baseIdx + vec2(0.5, 1.5)) * uHalfTexelSize, vec2(0.001), vec2(0.999));
    tapUvs[3] = clamp((baseIdx + vec2(1.5, 1.5)) * uHalfTexelSize, vec2(0.001), vec2(0.999));

    bWeights[0] = (1.0 - fracW.x) * (1.0 - fracW.y);
    bWeights[1] = fracW.x * (1.0 - fracW.y);
    bWeights[2] = (1.0 - fracW.x) * fracW.y;
    bWeights[3] = fracW.x * fracW.y;

    float curZ = linZ(depth);
    float zScale = max(curZ * 0.055, 0.09);
    for (int k = 0; k < 4; k++) {
      float dK = texture(uDepthTex, tapUvs[k]).r;
      float zK = linZ(dK);
      float wD = (dK >= 0.9998) ? 0.01 : exp(-abs(zK - curZ) / zScale);
      depthWeights[k] = bWeights[k] * wD;
      if (uEnableSsao > 0.5 || (uEnableSsr > 0.5 && rough < 0.24)) {
        vec4 nrK = texture(uNormalRoughTex, tapUvs[k]);
        vec3 vnK = safeNorm3(nrK.xyz * 2.0 - 1.0, vec3(0.0, 0.0, 1.0));
        float wN = safePow(clamp(dot(vn, vnK), 0.0, 1.0), 6.0) + 0.01;
        jointWeights[k] = depthWeights[k] * wN;
        ssrWeights[k] = jointWeights[k] * smoothstep(0.26, 0.06, nrK.a);
      } else {
        jointWeights[k] = depthWeights[k];
        ssrWeights[k] = 0.0;
      }
    }
  }

  if (!isSky) {
    float maxC = max(col.r, max(col.g, col.b));
    float emissiveProtect = smoothstep(0.78, 2.05, maxC);

    // 1. Depth/Normal-Aware Bilateral-Upsampled SSAO contact occlusion
    if (uEnableSsao > 0.5) {
      float aoSum = 0.0;
      float wSum = 0.0;
      for (int k = 0; k < 4; k++) {
        float w = jointWeights[k];
        aoSum += texture(uSsaoTex, tapUvs[k]).r * w;
        wSum += w;
      }
      float ao = (wSum > 1e-4) ? (aoSum / wSum) : texture(uSsaoTex, vUv).r;
      float groundedAo = safePow(clamp(ao, 0.0, 1.0), 1.22);
      // Preserve crisp Fresnel sky/mirror reflections on glossy window glass & puddles (SSAO occludes diffuse, not mirrors!)
      float specAoProtect = smoothstep(0.18, 0.04, rough) * 0.75;
      float aoMult = mix(mix(0.05, 1.0, groundedAo), 1.0, max(emissiveProtect, specAoProtect));
      col *= aoMult;
    }

    // 2. Full-res Screen-Space Contact Shadows (welds boots, props & close-up facial nose/eyelid/neck shadows!)
    if (uContactSteps > 0 && -vp.z < 28.0) {
      float cs = computeContactShadow(vp, vn, uContactLightDirView, uContactSteps);
      float nearCharFactor = mix(0.46, 0.88, smoothstep(1.1, 4.8, -vp.z));
      float dynProtect = smoothstep(0.30, 0.85, dynMask) * nearCharFactor;
      col *= mix(cs, 1.0, max(emissiveProtect, dynProtect));
    }

    // 3. Bilateral-Upsampled Ray-Marched SSR on glossy puddles, piano lacquer, marble & brass
    if (uEnableSsr > 0.5 && rough < 0.24) {
      vec3 ssrColSum = vec3(0.0);
      float ssrColW = 0.0;
      float ssrAlphaSum = 0.0;
      float ssrAlphaW = 0.0;
      for (int k = 0; k < 4; k++) {
        float w = ssrWeights[k];
        if (w > 1e-5) {
          vec4 tap = texture(uSsrTex, tapUvs[k]);
          ssrColSum += tap.rgb * (w * tap.a);
          ssrColW += w * tap.a;
          ssrAlphaSum += tap.a * w;
          ssrAlphaW += w;
        }
      }
      vec4 fallbackSsr = texture(uSsrTex, vUv);
      float ssrA = (ssrAlphaW > 1e-4) ? (ssrAlphaSum / ssrAlphaW) : fallbackSsr.a;
      vec3 ssrRgb = (ssrColW > 1e-4) ? (ssrColSum / ssrColW) : fallbackSsr.rgb;
      if (ssrA > 0.005) {
        float NdotV = clamp(dot(vn, safeNorm3(-vp, vec3(0.0, 0.0, 1.0))), 0.001, 1.0);
        float midFloor = mix(0.18, 0.44, smoothstep(0.10, 0.02, rough));
        float fresnel = mix(midFloor, 0.94, safePow(1.0 - NdotV, 3.6));
        float ssrWeight = ssrA * fresnel * smoothstep(0.22, 0.03, rough) * 0.94;
        col = mix(col, sanitizeHdr3(ssrRgb, 12.0) * 1.20, clamp(ssrWeight, 0.0, 0.90));
      }
    }
  }

  // 4. Depth-Aware Bilateral-Upsampled Shadow-Mapped Volumetric Moonbeam God-Rays (zero spire halo bleed!)
  if (uEnableGodRays > 0.5) {
    if (isSky) {
      col += sanitizeHdr3(texture(uGodRayTex, vUv).rgb, 2.0);
    } else {
      vec3 grSum = vec3(0.0);
      float wSum = 0.0;
      for (int k = 0; k < 4; k++) {
        float w = depthWeights[k];
        grSum += sanitizeHdr3(texture(uGodRayTex, tapUvs[k]).rgb, 2.0) * w;
        wSum += w;
      }
      vec3 grCol = (wSum > 1e-4) ? (grSum / wSum) : sanitizeHdr3(texture(uGodRayTex, vUv).rgb, 2.0);
      col += grCol;
    }
  }

  // Preserve uIsDynamic flag in alpha for TAA anti-ghosting!
  fragColor = vec4(sanitizeHdr3(col, 64.0), dynMask);
}
`;

  // Transmissive Real Glass Pass (Black Conservatory Dome + Enterable Ground-Floor Windows!)
  const GLASS_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec4 aTangent;
layout(location = 3) in vec2 aUv;
layout(location = 4) in vec2 aMatAo;
layout(location = 5) in vec4 aTint;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;
out vec4 vTint;

void main() {
  vWorldPos = aPos;
  vWorldNorm = aNorm;
  vUv = aUv;
  vTint = aTint;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  const GLASS_FS = `#version 300 es
precision highp float;
precision highp int;

in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;
in vec4 vTint;
out vec4 fragColor;

uniform sampler2D uReflectTex;
uniform sampler2D uRainNormalTex;
uniform sampler2D uSkyOccTex;
uniform mat4 uReflVP;
uniform vec3 uCamPos;
uniform vec3 uReflCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogTint;
uniform float uTime;
uniform float uWaterY;
uniform float uWeather;
uniform float uRainDensity;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform float uIsReflect;
uniform float uCamIndoor;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

void main() {
  if (uIsReflect > 0.5 && vWorldPos.y < uWaterY - 0.05) discard;

  vec3 Ngeom = safeNorm3(vWorldNorm, vec3(0.0, 1.0, 0.0));
  if (!gl_FrontFacing) Ngeom = -Ngeom;

  vec2 dripN = vec2(0.0);
  float glassRain = clamp(uRainDensity, 0.0, 1.0);
  if (uIsReflect < 0.5 && glassRain > 0.01) {
    vec2 dripUv = vec2(vUv.x * 3.0, vUv.y * 1.4 - uTime * 0.26);
    dripN = (texture(uRainNormalTex, dripUv).xy * 2.0 - 1.0) * (0.10 * glassRain);
  }
  vec3 N = safeNorm3(Ngeom + vec3(dripN.x, -abs(dripN.y) * 0.3, dripN.y), Ngeom);

  vec3 viewVec = uCamPos - vWorldPos;
  float dist = length(viewVec);
  vec3 V = (dist > 1e-4) ? (viewVec / dist) : vec3(0.0, 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.001, 1.0);

  float fresnel = mix(0.08, 0.90, safePow(1.0 - NdotV, 3.8));
  vec3 R = reflect(-V, N);

  float sunVis = clamp(uDaylight + uDusk, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));

  // Procedural sky/celestial/horizon gradient + rain-streak refraction on vertical windows
  float skyH = clamp(R.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 nightEnvCol = mix(vec3(0.012, 0.020, 0.038), vec3(0.085, 0.135, 0.245), smoothstep(0.25, 0.92, skyH));
  float horizonGlow = exp(-abs(R.y) * 6.5);
  nightEnvCol += vec3(0.055, 0.042, 0.032) * horizonGlow;
  nightEnvCol += vec3(0.32, 0.46, 0.78) * safePow(clamp(dot(R, celDir), 0.0, 1.0), 18.0) * 0.65;
  vec3 dayEnvCol = mix(uSkyHorizon * 0.55, uSkyZenith * 1.05, smoothstep(0.25, 0.92, skyH));
  dayEnvCol += uSkyHorizon * 0.24 * horizonGlow;
  dayEnvCol += uCelestialColor * 0.40 * safePow(clamp(dot(R, celDir), 0.0, 1.0), 18.0);
  vec3 envCol = mix(nightEnvCol, dayEnvCol, sunVis);
  envCol += mix(vec3(0.18, 0.26, 0.42), uSkyHorizon * 0.60, sunVis) * clamp(dripN.x * 2.5 + 0.2, 0.0, 1.0) * (0.15 + 0.65 * glassRain);

  // Use planar uReflectTex strictly for upward-facing glass (e.g. conservatory skylights, N.y > 0.6)
  float upGlass = smoothstep(0.60, 0.82, Ngeom.y);
  if (uIsReflect < 0.5 && upGlass > 0.005) {
    vec3 rDir = safeNorm3(vec3(R.x, max(R.y, 0.01), R.z), vec3(0.0, 1.0, 0.0));
    vec4 rClip = uReflVP * vec4(uReflCamPos + rDir * 48.0, 1.0);
    if (rClip.w > 0.05) {
      vec2 rUv = (rClip.xy / rClip.w) * 0.5 + 0.5;
      float edge = smoothstep(0.0, 0.08, min(min(rUv.x, 1.0 - rUv.x), min(rUv.y, 1.0 - rUv.y)));
      if (edge > 0.001) {
        envCol = mix(envCol, texture(uReflectTex, clamp(rUv, vec2(0.004), vec2(0.996))).rgb, edge * upGlass * 0.72);
      }
    }
  }

  vec3 Hm = safeNorm3(V + celDir, N);
  float moonSpec = safePow(clamp(dot(N, Hm), 0.0, 1.0), 140.0) * 1.75 + safePow(clamp(dot(N, Hm), 0.0, 1.0), 22.0) * 0.24;
  float roofY = sampleRoofY(uSkyOccTex, vWorldPos.xz);
  float glassCovered = smoothstep(0.35, 1.0, roofY - vWorldPos.y);

  vec3 ptSpec = vec3(0.0);
  int cnt = uIsReflect > 0.5 ? min(uLightCount, 6) : min(uLightCount, 12);
  for (int i = 0; i < 12; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    bool isInL = lpr.w < 0.0;
    vec3 Lv = lpr.xyz - vWorldPos;
    float d2 = dot(Lv, Lv);
    float rad = max(abs(lpr.w) * 1.6, 12.0);
    if (d2 >= rad * rad) continue;
    float d = sqrt(d2);
    float domainW = 1.0;
    if (isInL && uCamIndoor < 0.5) {
      domainW = smoothstep(6.0, 1.2, d) * 0.62;
    } else if (!isInL && uCamIndoor > 0.5) {
      domainW = mix(0.28, 0.75, 1.0 - glassCovered);
    }
    if (domainW < 0.02) continue;
    float ratio = d / rad;
    float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
    vec3 L = Lv / max(d, 0.001);
    vec3 H = safeNorm3(V + L, N);
    float att = (win * win) / (1.0 + 0.08 * d2);
    ptSpec += uLightColor[i].rgb * uLightColor[i].a * safePow(clamp(dot(N, H), 0.0, 1.0), 96.0) * att * domainW * 0.78;
  }

  vec3 glassTint = mix(vec3(0.022, 0.034, 0.050), mix(uSkyHorizon * 0.12, uSkyZenith * 0.16, 0.5), sunVis) * max(vTint.rgb, vec3(0.35));
  vec3 col = mix(glassTint, envCol * 1.12, fresnel) + mix(vec3(0.75, 0.90, 1.30), uCelestialColor * 1.05, sunVis) * moonSpec + ptSpec;
  if (uLightningFlash > 0.005) {
    vec3 lVec = uLightningPos - vWorldPos;
    vec3 Lbolt = lVec / max(length(lVec), 0.1);
    vec3 Hbolt = safeNorm3(V + Lbolt, N);
    float boltSpec = safePow(clamp(dot(N, Hbolt), 0.0, 1.0), 80.0) * 1.45 + safePow(clamp(dot(N, Hbolt), 0.0, 1.0), 16.0) * 0.25;
    col += vec3(0.72, 0.85, 1.35) * uLightningFlash * (boltSpec + 0.12 * fresnel) * (1.0 - glassCovered * 0.6);
  }
  col += vTint.rgb * vTint.a * 0.85;

  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float fogDist = max(dist - mix(16.0, 4.5, fogSurge), 0.0);
  float avgY = mix(uCamPos.y, vWorldPos.y, 0.55);
  float heightFactor = exp(-max(avgY - uWaterY, 0.0) * 0.056);
  float density = (0.0019 + 0.0034 * uFogDensity) * (0.42 + 0.88 * heightFactor) * clamp(uFogBoost, 0.30, 3.60);
  float fogAmt = clamp(1.0 - exp(-fogDist * density), 0.0, mix(0.82, 0.93, fogSurge));
  fogAmt = max(fogAmt, smoothstep(700.0, 2400.0, dist));
  float moonMie = safePow(clamp(dot(-V, celDir), 0.0, 1.0), 6.0);
  vec3 nightGlassFog = vec3(0.008, 0.016, 0.036) + vec3(0.056, 0.092, 0.175) * moonMie;
  vec3 dayGlassFog = uFogTint * 0.82 + uCelestialColor * (0.14 * moonMie);
  vec3 fogCol = mix(nightGlassFog, dayGlassFog, sunVis);
  vec3 silverTealFog = mix(vec3(0.028, 0.050, 0.068) + vec3(0.038, 0.064, 0.082) * moonMie, dayGlassFog, sunVis);
  fogCol = mix(fogCol, silverTealFog, fogSurge * 0.90);
  col = mix(col, fogCol, fogAmt);

  // Crystal-clear see-through at normal incidence so real lit interiors & Conservatory roses shine through!
  float alpha = clamp(mix(0.24, 0.84, fresnel), 0.20, 0.86);
  fragColor = vec4(sanitizeHdr3(col, 64.0), alpha);
}
`;

  // Instanced 3D-Oriented Volumetric Light Cones
  const CONE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aConeVert;
layout(location = 1) in vec4 aInstPosH;
layout(location = 2) in vec4 aInstColR;
layout(location = 3) in vec4 aInstDirTop;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vNormal;
out vec3 vColor;
out float vT;

${SAFE_MATH_GLSL}

void main() {
  float t = aConeVert.y;
  float axLen = length(aInstDirTop.xyz);
  vec3 axis = (axLen > 1e-4) ? (aInstDirTop.xyz / axLen) : vec3(0.0, -1.0, 0.0);
  vec3 refVec = abs(axis.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 right = safeNorm3(cross(refVec, axis), vec3(1.0, 0.0, 0.0));
  vec3 up = cross(axis, right);

  float rad = mix(aInstColR.w * aInstDirTop.w, aInstColR.w, t);
  vec3 radial = right * aConeVert.x + up * aConeVert.z;
  vec3 wp = aInstPosH.xyz + axis * (t * aInstPosH.w) + radial * rad;

  float slope = (aInstColR.w * (1.0 - aInstDirTop.w)) / max(aInstPosH.w, 0.5);
  vec3 rawN = radial - axis * slope;
  float nL = length(rawN);
  vec3 n = (nL > 1e-4) ? (rawN / nL) : radial;

  vWorldPos = wp;
  vNormal = n;
  vColor = aInstColR.rgb;
  vT = t;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const CONE_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vNormal;
in vec3 vColor;
in float vT;
out vec4 fragColor;

uniform sampler2D uSceneDepth;
uniform sampler2D uSkyOccTex;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uCamPos;
uniform float uTime;
uniform float uWeather;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uConeBoost;
uniform float uHasSoftDepth;
uniform float uCamIndoor;
uniform float uInCathedral;
uniform float uRainDensity;
uniform float uLightningFlash;
uniform float uLampScale;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float mistNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = hash31(i);
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}

void main() {
  vec3 toCam = uCamPos - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 1e-4);

  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  // Back-face culled cone with smooth Fresnel radial falloff + warm atmospheric Mie emitter-head glow halo!
  float nDotV = clamp(dot(safeNorm3(vNormal, V), V), 0.0, 1.0);
  float edgeFade = safePow(nDotV, mix(mix(2.05, 1.38, fogSurge), 1.60, uInCathedral));
  float vertFade = smoothstep(0.0, 0.12, vT) * safePow(max(1.0 - vT, 0.0), mix(1.38, 1.12, uInCathedral));
  // Rich Henyey-Greenstein / Mie scattering halo bulb right around the warm streetlamp globe / stained-glass lancet apex
  float apexMieHalo = exp(-vT * 4.8) * smoothstep(0.0, 0.035, vT) * safePow(nDotV, 1.24) * mix(0.68, 0.24, uInCathedral);
  float coneProfile = edgeFade * vertFade + apexMieHalo;
  float camFade = smoothstep(mix(0.85, 0.35, uInCathedral), mix(3.6, 2.2, uInCathedral), camDist) * smoothstep(280.0, 110.0, camDist);

  float roofKill = 1.0;
  if (uCamIndoor < 0.5) {
    float roofY = sampleRoofY(uSkyOccTex, vWorldPos.xz);
    roofKill = 1.0 - smoothstep(0.35, 1.4, roofY - vWorldPos.y);
  }

  float swirl = 0.74 + 0.44 * mistNoise3(vWorldPos * 0.24 + vec3(uTime * 0.22, -uTime * 0.18, uTime * 0.14));

  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linearizeDepth(texture(uSceneDepth, suv).r);
    float fragZ = linearizeDepth(gl_FragCoord.z);
    softDepth = smoothstep(0.0, 2.2, sceneZ - fragZ);
  }

  float cathBoost = mix(1.0, 2.65, uInCathedral);
  float isCrimsonCone = step(0.85, vColor.r) * step(vColor.g * 2.4, vColor.r);
  float rainMieBoost = 1.0 + 0.28 * clamp(uRainDensity, 0.0, 1.0) + 0.12 * clamp(uLightningFlash, 0.0, 1.8);
  float coneWeatherBoost = mix(uConeBoost * mix(1.0, 1.36, fogSurge) * rainMieBoost, 1.0, uInCathedral);
  float fogScale = mix(0.135 + 0.155 * uFogDensity, 0.175 + 0.195 * uFogDensity, fogSurge);
  float crimsonLift = mix(1.0, 1.52, isCrimsonCone);
  float lampVis = mix(clamp(uLampScale, 0.0, 1.0), 1.0, max(max(uInCathedral, uCamIndoor), isCrimsonCone));
  float intensity = sanitizeFloat(coneProfile * camFade * swirl * softDepth * roofKill * fogScale * coneWeatherBoost * cathBoost * lampVis * crimsonLift, 0.0, 0.0, 8.0);
  fragColor = vec4(sanitizeHdr3(vColor * intensity, 24.0), clamp(intensity, 0.0, 1.0));
}
`;

  // Ground-Hugging Volumetric Mist Clouds (killed cleanly under roofs via uSkyOccTex!)
  const MIST_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeedPosSize;
layout(location = 2) in vec4 aSeedMeta;

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uPianoPos;
uniform vec3 uRosePos1;
uniform vec3 uRosePos2;
uniform vec3 uCemeteryPos;
uniform float uTime;
uniform vec2 uWindVec;

out vec2 vUv;
out vec3 vWorldPos;
out float vAlpha;

${SKY_OCC_GLSL}

void main() {
  vec3 base = aSeedPosSize.xyz;
  int kind = int(aSeedMeta.z + 0.5);
  if (kind == 1) base += uPianoPos;
  else if (kind == 2) base += uRosePos1;
  else if (kind == 3) base += uRosePos2;
  else if (kind == 4) base += uCemeteryPos;

  float drift = uTime * aSeedMeta.y + aSeedMeta.x;
  vec2 windSway = uWindVec * (uTime * 0.14);
  base.x += sin(drift * 0.45) * 5.2 + sin(drift * 0.2 + windSway.x) * 0.8;
  base.z += cos(drift * 0.37) * 5.2 + cos(drift * 0.2 + windSway.y) * 0.8;
  base.y += sin(drift * 0.65) * 0.45;

  float roofY = sampleRoofY(uSkyOccTex, base.xz);
  if (base.y < roofY - 0.15) {
    vUv = vec2(0.0);
    vWorldPos = base;
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float ang = aSeedMeta.x + uTime * aSeedMeta.y * 0.12;
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 rotCorner = vec2(aCorner.x * ca - aCorner.y * sa, aCorner.x * sa + aCorner.y * ca);

  float sz = aSeedPosSize.w;
  vec3 wp = base + uCamRight * (rotCorner.x * sz) + uCamUp * (rotCorner.y * sz * 0.56);

  vUv = aCorner * 0.5 + 0.5;
  vWorldPos = wp;
  vAlpha = aSeedMeta.w;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const MIST_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
in vec3 vWorldPos;
in float vAlpha;
out vec4 fragColor;

uniform sampler2D uMistTex;
uniform sampler2D uSceneDepth;
uniform sampler2D uSkyOccTex;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialColor;
uniform vec3 uFogTint;
uniform float uDaylight;
uniform float uDusk;
uniform float uWeather;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uMistAlpha;
uniform float uLightningFlash;
uniform float uHasSoftDepth;
uniform float uIsPreview;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

void main() {
  if (vAlpha < 0.01) discard;
  float texA = texture(uMistTex, vUv).a;
  if (texA < 0.01) discard;

  // Also fade fragments of mist puffs clipping into covered doorways/interiors
  float roofY = sampleRoofY(uSkyOccTex, vWorldPos.xz);
  float roofKill = 1.0 - smoothstep(0.15, 0.90, roofY - vWorldPos.y);
  if (vWorldPos.y > 0.6) {
    roofKill = mix(roofKill, 1.0, smoothstep(0.6, 1.6, vWorldPos.y) * 0.85);
  }
  if (roofKill < 0.02) discard;

  vec3 toFrag = vWorldPos - uCamPos;
  float dist = length(toFrag);
  float distFade = smoothstep(4.5, 14.0, dist) * smoothstep(260.0, 120.0, dist);
  if (distFade < 0.005) discard;

  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linearizeDepth(texture(uSceneDepth, suv).r);
    float fragZ = linearizeDepth(gl_FragCoord.z);
    softDepth = smoothstep(0.0, 5.5, sceneZ - fragZ);
  }

  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  float sunVis = clamp(dayF + duskF, 0.0, 1.0);
  float storyMistMul = mix(1.0, 0.08, clamp(uStoryDark, 0.0, 1.0) * (1.0 - sunVis));
  vec3 viewDir = toFrag / max(dist, 1e-4);
  float mie = safePow(clamp(dot(viewDir, uMoonDir), 0.0, 1.0), 4.0);
  vec3 nightMist = (vec3(0.015, 0.028, 0.058) + vec3(0.068, 0.110, 0.195) * mie) * storyMistMul;
  vec3 duskMist = uFogTint * 0.54 + vec3(0.62, 0.30, 0.12) * mie * 0.72;
  vec3 dayMist = uFogTint * 0.72 + uCelestialColor * (0.06 * mie);
  vec3 mistCol = mix(nightMist, mix(dayMist, duskMist, duskF), sunVis) + vec3(0.36, 0.50, 0.92) * uLightningFlash * 0.20;
  vec3 silverTealMist = mix((vec3(0.036, 0.064, 0.084) + vec3(0.052, 0.084, 0.112) * mie) * storyMistMul, mix(dayMist, duskMist, duskF), sunVis) + vec3(0.36, 0.50, 0.92) * uLightningFlash * 0.20;
  mistCol = mix(mistCol, silverTealMist, fogSurge * 0.88);

  int cnt = min(uLightCount, 12);
  float scatterGain = mix(0.095, 0.148, fogSurge);
  for (int i = 0; i < 12; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue;
    vec3 lv = lpr.xyz - vWorldPos;
    float d2 = dot(lv, lv);
    vec3 lc = uLightColor[i].rgb;
    bool isCrimson = (lc.r > lc.g * 2.4 && lc.r > 0.8);
    float r = max(lpr.w * (isCrimson ? 1.50 : 1.35), 10.0);
    if (d2 < r * r) {
      float fall = 1.0 - sqrt(d2) / r;
      mistCol += lc * uLightColor[i].a * (fall * fall) * scatterGain * (isCrimson ? 1.55 : 1.0);
    }
  }

  float todMistDamp = mix(1.0, mix(0.68, 0.22, dayF), sunVis * (1.0 - fogSurge));
  float a = texA * vAlpha * distFade * softDepth * roofKill * (0.06 + 0.12 * uFogDensity) * uMistAlpha * mix(1.0, 1.18, fogSurge) * todMistDamp;
  fragColor = vec4(sanitizeHdr3(mistCol, 16.0), sanitizeFloat(a, 0.0, 0.0, mix(0.28, 0.38, fogSurge)));
}
`;

  // Physical 3D Light-Cone Gated Raindrops (0.16-0.72m 1/60s shutter classes, ±4.5° wind jitter, 1/w perspective, 0.004-0.014 unlit opacity -> ZERO 2D grey jail-bars!)
  const RAIN_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aDropSeed;

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uLanternPos;
uniform vec3 uLanternCol;
uniform vec2 uViewportSize;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform float uTime;
uniform float uWeather;
uniform float uRainDensity;
uniform float uRainStreakWidth;
uniform float uRainShutterScale;
uniform float uRainLightScatter;
uniform float uWindGustTurb;
uniform float uLightningFlash;
uniform vec2 uWindVec;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

out vec2 vUv;
out vec3 vSpecLight;
out float vUnlitAlpha;
out float vFade;
out float vSubPx;
out float vMoonMie;
out vec2 vScreenPerp;
out vec2 vScreenDir;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

void main() {
  int slot = gl_InstanceID % 20;
  int layer = (slot < 9) ? 0 : ((slot < 16) ? 1 : 2);

  vec3 box;
  float speed;
  float streakLen;
  float worldRad;
  float unlitBase;
  float rainAmt = clamp(uRainDensity, 0.0, 1.0);
  float shutterSc = clamp(uRainShutterScale, 0.55, 1.45);
  if (layer == 0) {
    // Class 0: near fine/medium lantern-cone droplets (0.85m - 7.5m, photographic 1/60s shutter 0.08..0.17m)
    box = vec3(15.0, 10.0, 15.0);
    speed = mix(17.0, 24.0, aDropSeed.w);
    streakLen = mix(0.08, 0.17, aDropSeed.w) * (0.86 + 0.24 * rainAmt) * shutterSc;
    worldRad = mix(0.0018, 0.0030, aDropSeed.w);
    unlitBase = mix(0.0008, 0.0020, rainAmt);
  } else if (layer == 1) {
    // Class 1: mid streetlamp/window-cone drops (4.8m - 17.0m, shutter 0.15..0.28m)
    box = vec3(32.0, 18.0, 32.0);
    speed = mix(19.0, 27.0, aDropSeed.w);
    streakLen = mix(0.15, 0.28, aDropSeed.w) * (0.86 + 0.24 * rainAmt) * shutterSc;
    worldRad = mix(0.0024, 0.0038, aDropSeed.w);
    unlitBase = mix(0.0007, 0.0018, rainAmt);
  } else {
    // Class 2: outer heavy drops fading completely by 25m (far distance carried by volumetric RAIN_CURTAIN!)
    box = vec3(50.0, 24.0, 50.0);
    speed = mix(22.0, 30.0, aDropSeed.w);
    streakLen = mix(0.22, 0.36, aDropSeed.w) * (0.86 + 0.24 * rainAmt) * shutterSc;
    worldRad = mix(0.0030, 0.0046, aDropSeed.w);
    unlitBase = mix(0.0005, 0.0015, rainAmt);
  }

  // Per-drop 3D wind-gust angle jitter (±4.5°) breaks artificial ruler-parallel 2D lines!
  float jA = fract(aDropSeed.x * 127.1 + aDropSeed.y * 311.7) * 2.0 - 1.0;
  float jB = fract(aDropSeed.z * 269.5 + aDropSeed.w * 183.3) * 2.0 - 1.0;
  float gustPhase = uTime * (0.55 + 0.55 * uWindGustTurb) + aDropSeed.x * 6.2831853 + aDropSeed.z * 3.7;
  float gust = sin(gustPhase) * (0.55 + 1.65 * uWindGustTurb);
  float jitterAmp = speed * (0.068 + 0.024 * uWindGustTurb);
  vec3 windVel = vec3(uWindVec.x + gust + jA * jitterAmp, -speed, uWindVec.y + gust * 0.35 + jB * jitterAmp);

  vec3 rel = fract(aDropSeed.xyz + (windVel * uTime - uCamPos) / box) - 0.5;
  vec3 wp = uCamPos + rel * box;

  vec3 toCam = uCamPos - wp;
  float dist = length(toCam);
  float horizDist = length(toCam.xz);

  // Near fade keeps 0.95m..5.2m hooded lantern cone crisp without giant near-lens needles; hard fade by 25.5m!
  float nearKill = smoothstep(0.88, 1.65, dist) * smoothstep(0.75, 1.35, horizDist);
  float strataFade;
  if (layer == 0) {
    strataFade = nearKill * smoothstep(8.0, 5.4, horizDist);
  } else if (layer == 1) {
    strataFade = nearKill * smoothstep(4.8, 7.6, horizDist) * smoothstep(17.8, 13.0, horizDist);
  } else {
    strataFade = nearKill * smoothstep(12.5, 16.5, horizDist) * smoothstep(26.2, 18.5, horizDist);
  }
  float vertFade = smoothstep(16.0, 4.0, abs(wp.y - uCamPos.y));
  float totalFade = strataFade * vertFade;

  if (totalFade < 0.008) {
    vUv = vec2(0.0);
    vSpecLight = vec3(0.0);
    vUnlitAlpha = 0.0;
    vFade = 0.0;
    vSubPx = 0.0;
    vMoonMie = 0.0;
    vScreenPerp = vec2(1.0, 0.0);
    vScreenDir = vec2(0.0, -1.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 fallDir = safeNorm3(windVel, vec3(0.0, -1.0, 0.0));
  vec3 pTail = wp - fallDir * (0.5 * streakLen);
  vec3 pHead = wp + fallDir * (0.5 * streakLen);
  vec3 segPos = mix(pTail, pHead, aQuad.y);

  // Strict 3072^2 sky-occlusion & Conservatory glasshouse culling at both center & streak segment!
  float roofCenter = sampleRoofY(uSkyOccTex, wp.xz);
  float roofVert = sampleRoofY(uSkyOccTex, segPos.xz);
  if (wp.y < roofCenter - 0.12 || segPos.y < roofVert - 0.12 || inConservatoryVolume(wp) || inConservatoryVolume(segPos)) {
    vUv = vec2(0.0);
    vSpecLight = vec3(0.0);
    vUnlitAlpha = 0.0;
    vFade = 0.0;
    vSubPx = 0.0;
    vMoonMie = 0.0;
    vScreenPerp = vec2(1.0, 0.0);
    vScreenDir = vec2(0.0, -1.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec4 clipTail = uViewProj * vec4(pTail, 1.0);
  vec4 clipHead = uViewProj * vec4(pHead, 1.0);
  float minClipW = uNearFar.x + 0.14;
  if (clipTail.w < minClipW && clipHead.w < minClipW) {
    vUv = vec2(0.0);
    vSpecLight = vec3(0.0);
    vUnlitAlpha = 0.0;
    vFade = 0.0;
    vSubPx = 0.0;
    vMoonMie = 0.0;
    vScreenPerp = vec2(1.0, 0.0);
    vScreenDir = vec2(0.0, -1.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  if (clipTail.w < minClipW) {
    float tc = clamp((minClipW - clipTail.w) / max(clipHead.w - clipTail.w, 1e-4), 0.0, 1.0);
    clipTail = mix(clipTail, clipHead, tc);
  }
  if (clipHead.w < minClipW) {
    float tc = clamp((minClipW - clipHead.w) / max(clipTail.w - clipHead.w, 1e-4), 0.0, 1.0);
    clipHead = mix(clipHead, clipTail, tc);
  }
  vec4 clipPos = mix(clipTail, clipHead, aQuad.y);

  // True 3D perspective width scaling (~1.0 / clipPos.w): distant drops naturally shrink into sub-pixel mist!
  vec2 ndcTail = clipTail.xy / clipTail.w;
  vec2 ndcHead = clipHead.xy / clipHead.w;
  vec2 pxDirRaw = (ndcHead - ndcTail) * (uViewportSize * 0.5);
  float pxLen = length(pxDirRaw);
  vec2 pxDir = (pxLen > 0.25) ? (pxDirRaw / pxLen) : vec2(0.0, -1.0);
  vec2 pxPerp = vec2(-pxDir.y, pxDir.x);

  // Anti-aliased >=2.6px raster quad width with energy-conserving sub-pixel coverage -> silky continuous threads, ZERO dotted beads!
  float perspHalfPx = (worldRad * uViewportSize.y * 0.72 * clamp(uRainStreakWidth, 0.72, 1.25)) / max(clipPos.w, 0.85);
  float halfPx = clamp(perspHalfPx, 1.30, 1.95);
  float physHalfPx = clamp(perspHalfPx, 0.22, 1.70);
  float subPxCov = clamp(physHalfPx / halfPx, 0.14, 1.0);
  clipPos.xy += (pxPerp * (aQuad.x * halfPx) * 2.0 * uInvScreen) * clipPos.w;

  // Physical 3D light-cone illumination: hooded brass lantern, top 16 streetlamps/windows/killer beam, & lightning!
  vec3 rayDir = (segPos - uCamPos) / max(length(segPos - uCamPos), 0.001);
  float moonMie = safePow(clamp(dot(rayDir, uMoonDir), 0.0, 1.0), 10.0);
  float scatterGain = clamp(uRainLightScatter, 0.4, 2.0);
  vec3 specCol = vec3(0.24, 0.36, 0.64) * moonMie * 0.36 * scatterGain;

  // (a) Hooded player brass lantern: metal pagoda cap blocks upward beam -> warm glistening drops around path & foreground!
  vec3 lanVec = uLanternPos - segPos;
  float lanD2 = dot(lanVec, lanVec);
  float lanRad = 5.2;
  if (lanD2 < lanRad * lanRad) {
    float lanD = sqrt(lanD2);
    float lf = 1.0 - lanD / lanRad;
    float lanHood = smoothstep(0.95, -0.25, segPos.y - uLanternPos.y);
    float lanAtten = (lf * lf) / (1.0 + 0.32 * lanD2) * lanHood;
    float lanFwd = 0.58 + 0.72 * safePow(clamp(dot(rayDir, lanVec / max(lanD, 0.001)), 0.0, 1.0), 2.5);
    vec3 wetGold = mix(vec3(0.78, 0.86, 1.0), uLanternCol * vec3(1.08, 0.88, 0.66), 0.76);
    specCol += wetGold * lanAtten * lanFwd * 1.75 * scatterGain;
  }

  // (b) Nearest 16 streetlamps (hooded downward cone!), Killer's crimson lantern, & glowing shop windows!
  int cnt = min(uLightCount, 12);
  for (int i = 0; i < 12; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    vec3 lv = lpr.xyz - segPos;
    float d2 = dot(lv, lv);
    if (lpr.w < 0.0) {
      float wr = 4.8;
      if (d2 < wr * wr) {
        float dW = sqrt(d2);
        float wf = 1.0 - dW / wr;
        specCol += uLightColor[i].rgb * uLightColor[i].a * ((wf * wf) / (1.0 + 0.18 * d2)) * 0.48 * scatterGain;
      }
      continue;
    }
    vec3 lc = uLightColor[i].rgb;
    bool isCrim = (lc.r > lc.g * 2.4 && lc.r > 0.8);
    float r = max(lpr.w * (isCrim ? 1.05 : 0.84), 7.2);
    if (d2 < r * r) {
      float dL = sqrt(d2);
      float f = 1.0 - dL / r;
      float lampHood = smoothstep(isCrim ? 3.20 : 1.65, -0.55, segPos.y - lpr.y);
      float atten = ((f * f) / (1.0 + (isCrim ? 0.065 : 0.085) * d2)) * (0.12 + 0.88 * lampHood);
      float fwd = 0.54 + 0.76 * safePow(clamp(dot(rayDir, lv / max(dL, 0.001)), 0.0, 1.0), 2.8);
      specCol += lc * uLightColor[i].a * atten * fwd * (isCrim ? 2.45 : 1.65) * scatterGain;
    }
  }

  // (c) Lightning flash illuminates airborne downpour sheets across the sky!
  if (uLightningFlash > 0.01) {
    specCol += vec3(0.68, 0.84, 1.38) * uLightningFlash * 0.68;
  }

  vUv = vec2(aQuad.x * 0.5 + 0.5, aQuad.y);
  vSpecLight = min(specCol, vec3(2.8));
  float specPeak = max(vSpecLight.r, max(vSpecLight.g, vSpecLight.b));
  float unlitA = unlitBase * totalFade * subPxCov;
  // Early-cull faint below-horizon drops that contribute negligible contrast -> big fill-rate win in rain_mist!
  if (specPeak < 0.008 && segPos.y < uCamPos.y + 0.30) {
    vFade = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vUnlitAlpha = unlitA;
  vFade = totalFade;
  vSubPx = subPxCov;
  vMoonMie = moonMie;
  vScreenPerp = pxPerp;
  vScreenDir = pxDir;
  gl_Position = clipPos;
}
`;

  const RAIN_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vSpecLight;
in float vUnlitAlpha;
in float vFade;
in float vSubPx;
in float vMoonMie;
in vec2 vScreenPerp;
in vec2 vScreenDir;
out vec4 fragColor;

uniform sampler2D uSceneColorTex;
uniform sampler2D uSceneDepth;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform float uHasSoftDepth;

${SAFE_MATH_GLSL}

float linearizeRainDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

void main() {
  if (vFade < 0.005) discard;
  float across = vUv.x * 2.0 - 1.0;
  // Smooth anti-aliased Gaussian cylindrical filament (no harsh mid-core discard -> zero dotted beading on diagonal streaks!)
  float radial = exp(-across * across * 3.0) * smoothstep(1.0, 0.45, abs(across));
  float alongSin = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
  float headTail = safePow(clamp(alongSin, 0.0, 1.0), 1.35) * (0.36 + 0.64 * vUv.y);
  float shape = radial * headTail;

  vec2 suv = gl_FragCoord.xy * uInvScreen;
  float softDepth = 1.0;
  float isSky = 0.0;
  if (uHasSoftDepth > 0.5) {
    float rawD = texture(uSceneDepth, suv).r;
    isSky = step(0.9992, rawD);
    float sceneZ = linearizeRainDepth(rawD);
    float fragZ = linearizeRainDepth(gl_FragCoord.z);
    softDepth = smoothstep(0.0, 0.85, sceneZ - fragZ);
    if (softDepth < 0.01) discard;
  }

  // Physical background refraction (reads Pass-3 sceneMRT.colorTex, zero feedback!)
  vec2 refrUv = clamp(suv + vScreenPerp * (across * 0.0018) + vScreenDir * ((vUv.y - 0.5) * 0.0010), vec2(0.002), vec2(0.998));
  vec3 bgRefract = texture(uSceneColorTex, refrUv).rgb;

  // Against dark unlit masonry/cobbles drops vanish (<=0.002); inside 3D light cones & moon backlight they sparkle continuously!
  float headFocus = 0.48 + 0.92 * smoothstep(0.42, 0.90, vUv.y);
  float specMag = max(vSpecLight.r, max(vSpecLight.g, vSpecLight.b));
  float unlitVis = vUnlitAlpha * mix(1.0, 2.4 + 2.6 * vMoonMie, isSky);
  float litAlpha = clamp(specMag * 0.44, 0.0, 0.62) * vFade * vSubPx;
  float alpha = clamp(shape * softDepth * (unlitVis + litAlpha), 0.0, 0.60);
  if (alpha < 0.002) discard;

  vec3 darkMistTint = vec3(0.05, 0.08, 0.14) * isSky;
  vec3 opticalCol = sanitizeHdr3(bgRefract, 32.0) * (0.90 + 0.20 * radial) + darkMistTint + vSpecLight * headFocus * (0.68 + 0.65 * radial);
  fragColor = vec4(sanitizeHdr3(opticalCol, 32.0), sanitizeFloat(alpha, 0.0, 0.0, 0.60));
}
`;

  // Volumetric Wind-Driven Rain-Curtain Sheets (soft depth-faded scrolling slanted FBM veils, 0 indoors/Conservatory!)
  const RAIN_CURTAIN_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aCurtainPosW;  // xyz = anchor or wrap seed, w = width
layout(location = 2) in vec4 aCurtainMeta;  // x = phase, y = height, z = kind (0=camRing, 1=world), w = opacity

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform vec2 uWindVec;

out vec2 vUv;
out vec3 vWorldPos;
out float vAlpha;
out float vSeed;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

void main() {
  int kind = int(aCurtainMeta.z + 0.5);
  vec3 center;
  if (kind == 0) {
    vec3 box = vec3(104.0, 18.0, 104.0);
    vec3 drift = vec3(uWindVec.x * 0.55, 0.0, uWindVec.y * 0.55) * uTime;
    vec3 rel = fract(aCurtainPosW.xyz + (drift - uCamPos) / box) - 0.5;
    center = vec3(uCamPos.x + rel.x * box.x, max(uCamPos.y + rel.y * 10.0 + 4.5, 4.0), uCamPos.z + rel.z * box.z);
  } else {
    center = aCurtainPosW.xyz;
    float sway = uTime * 0.25 + aCurtainMeta.x * 6.2831853;
    center.x += sin(sway) * 4.5;
    center.z += cos(sway * 0.85) * 4.5;
  }

  vec3 toCam = uCamPos - center;
  float horizDist = length(toCam.xz);
  float distFade = smoothstep(14.0, 28.0, horizDist) * smoothstep(96.0, 56.0, horizDist);
  if (distFade < 0.008) {
    vUv = vec2(0.0);
    vWorldPos = center;
    vAlpha = 0.0;
    vSeed = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  // Wind-slanted vertical rain-curtain axis + camera-facing horizontal span
  vec3 slantUp = safeNorm3(vec3(-uWindVec.x * 0.048, 1.0, -uWindVec.y * 0.048), vec3(0.0, 1.0, 0.0));
  vec3 viewXZ = safeNorm3(vec3(toCam.x, 0.0, toCam.z), vec3(1.0, 0.0, 0.0));
  vec3 right = safeNorm3(cross(slantUp, viewXZ), vec3(1.0, 0.0, 0.0));

  vec3 wp = center + right * (aCorner.x * aCurtainPosW.w * 0.5) + slantUp * (aCorner.y * aCurtainMeta.y * 0.5);

  vUv = aCorner * 0.5 + 0.5;
  vWorldPos = wp;
  vAlpha = aCurtainMeta.w * distFade;
  vSeed = aCurtainMeta.x;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const RAIN_CURTAIN_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
in vec3 vWorldPos;
in float vAlpha;
in float vSeed;
out vec4 fragColor;

uniform sampler2D uMistTex;
uniform sampler2D uSceneDepth;
uniform sampler2D uSkyOccTex;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform float uTime;
uniform float uRainDensity;
uniform float uRainSheetOpacity;
uniform float uLightningFlash;
uniform float uHasSoftDepth;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

float linDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 1e-4);
}

float rcHash(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float rcNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(rcHash(i), rcHash(i + vec2(1.0, 0.0)), u.x),
    mix(rcHash(i + vec2(0.0, 1.0)), rcHash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  if (vAlpha < 0.005) discard;
  // Strictly zero rain curtains indoors, under solid roofs, or inside Black Conservatory!
  if (inConservatoryVolume(vWorldPos)) discard;
  float roofY = sampleRoofY(uSkyOccTex, vWorldPos.xz);
  float roofKill = 1.0 - smoothstep(0.10, 0.85, roofY - vWorldPos.y);
  if (roofKill < 0.02) discard;

  // Soft wispy envelope from CLAMP_TO_EDGE uMistTex + smooth XY edge feather (zero billboard borders!)
  float uvFeather = safePow(clamp(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265) * sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), 0.0, 1.0), 1.4);
  if (uvFeather < 0.015) discard;
  vec2 envUv = clamp(vUv + vec2(sin(uTime * 0.32 + vSeed * 6.2831853) * 0.04, 0.0), vec2(0.01), vec2(0.99));
  float mistEnv = texture(uMistTex, envUv).a;
  if (mistEnv < 0.015) discard;

  // Seamless downward-scrolling slanted FBM rain-squall sheets inside the soft mist silhouette!
  vec2 flow1 = vec2(vUv.x * 10.5 + vSeed * 13.7, vUv.y * 1.85 + uTime * 2.25 + vSeed * 7.1);
  vec2 flow2 = vec2(vUv.x * 23.0 - vSeed * 9.3,  vUv.y * 2.95 + uTime * 3.45 + vSeed * 4.3);
  float fbmRain = rcNoise(flow1) * 0.58 + rcNoise(flow2) * 0.42;
  float curtain = mistEnv * uvFeather * (0.45 + 0.85 * fbmRain);
  if (curtain < 0.02) discard;

  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linDepth(texture(uSceneDepth, suv).r);
    float fragZ = linDepth(gl_FragCoord.z);
    softDepth = smoothstep(0.0, 7.0, sceneZ - fragZ);
    if (softDepth < 0.01) discard;
  }

  float rainGain = smoothstep(0.14, 0.85, clamp(uRainDensity, 0.0, 1.0));
  float sheetDrive = clamp(uRainSheetOpacity * 2.2, 0.0, 1.35);
  float alpha = clamp(curtain * vAlpha * softDepth * roofKill * max(rainGain, sheetDrive * 0.35) * sheetDrive * 0.25, 0.0, 0.22);
  if (alpha < 0.008) discard;

  vec3 viewDir = safeNorm3(vWorldPos - uCamPos, vec3(0.0, 0.0, -1.0));
  float moonMie = safePow(clamp(dot(viewDir, uMoonDir), 0.0, 1.0), 4.5);
  vec3 col = vec3(0.055, 0.088, 0.155)
           + vec3(0.16, 0.24, 0.40) * moonMie
           + vec3(0.36, 0.48, 0.82) * uLightningFlash * 0.22;

  int cnt = min(uLightCount, 6);
  for (int i = 0; i < 6; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue;
    vec3 lv = lpr.xyz - vWorldPos;
    float d2 = dot(lv, lv);
    float r = max(lpr.w * 1.30, 11.0);
    if (d2 < r * r) {
      float f = 1.0 - sqrt(d2) / r;
      col += uLightColor[i].rgb * uLightColor[i].a * (f * f) * 0.12;
    }
  }

  fragColor = vec4(sanitizeHdr3(col, 16.0), sanitizeFloat(alpha, 0.0, 0.0, 0.22));
}
`;

  // Dense Near-Player Ground Rain-Splash Micro-Crowns (2-4.5cm) + Ankle-Skimming Bounce Mist (lit by lamps & lantern!)
  const SPLASH_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeed;

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uLanternPos;
uniform vec3 uLanternCol;
uniform vec2 uPatchOrigin;
uniform float uPatchSpan;
uniform float uHeights[25];
uniform float uTime;
uniform float uWeather;
uniform float uRainDensity;
uniform float uLightningFlash;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

out vec2 vLocal;
out float vLife;
out float vFade;
out float vIsMist;
out vec3 vLightCol;

${SKY_OCC_GLSL}

float sampleGroundH(vec2 xz) {
  vec2 g = clamp((xz - uPatchOrigin) / uPatchSpan * 4.0, vec2(0.0), vec2(3.999));
  ivec2 i0 = ivec2(floor(g));
  ivec2 i1 = min(i0 + ivec2(1), ivec2(4));
  vec2 f = fract(g);
  float h00 = uHeights[i0.y * 5 + i0.x];
  float h10 = uHeights[i0.y * 5 + i1.x];
  float h01 = uHeights[i1.y * 5 + i0.x];
  float h11 = uHeights[i1.y * 5 + i1.x];
  return mix(mix(h00, h10, f.x), mix(h01, h11, f.x), f.y);
}

void main() {
  bool isBounceMist = (gl_InstanceID % 7) == 0;
  float rate = isBounceMist ? mix(0.45, 0.85, aSeed.w) : mix(2.10, 3.85, aSeed.w);
  float life = fract(uTime * rate + aSeed.z);
  vec2 cellOffset = floor(uTime * rate + aSeed.z) * vec2(0.31, 0.73);
  vec2 uv = fract(aSeed.xy + cellOffset);
  vec2 xz = uPatchOrigin + uv * uPatchSpan;

  float groundY = sampleGroundH(xz) + 0.015;
  float roofY = sampleRoofY(uSkyOccTex, xz);
  if (groundY < roofY - 0.12 || inConservatoryVolume(vec3(xz.x, groundY, xz.y))) {
    vLocal = vec2(2.0);
    vLife = 1.0;
    vFade = 0.0;
    vIsMist = 0.0;
    vLightCol = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 centerPos = vec3(xz.x, groundY, xz.y);
  float camDist = length(centerPos - uCamPos);
  vec2 centered = (xz - (uPatchOrigin + uPatchSpan * 0.5)) / (uPatchSpan * 0.5);
  float edgeFade = smoothstep(1.0, 0.38, length(centered));

  vec3 wp;
  if (isBounceMist) {
    // Low ankle-skimming rain-bounce mist puff hovering 0.08..0.28m above wet cobbles!
    float mw = mix(0.32, 0.64, life) * (0.75 + 0.50 * aSeed.w);
    float mh = mix(0.11, 0.24, life);
    float nearM = smoothstep(0.95, 2.2, camDist);
    edgeFade *= nearM;
    wp = centerPos + vec3(0.0, mh * (0.55 + 0.45 * aCorner.y), 0.0) + uCamRight * (aCorner.x * mw);
  } else {
    // Fast-popping delicate 2-4.5cm water crown micro-splash on wet cobbles/puddles
    float rad = mix(0.014, 0.045, life);
    wp = vec3(xz.x + aCorner.x * rad, groundY, xz.y + aCorner.y * rad);
  }

  // Evaluate 3D illumination from player lantern, nearest 12 streetlamps, & lightning!
  vec3 lCol = vec3(0.16, 0.24, 0.38) + vec3(0.55, 0.70, 1.15) * uLightningFlash * 0.45;
  vec3 lanVec = uLanternPos - centerPos;
  float lanD2 = dot(lanVec, lanVec);
  if (lanD2 < 49.0) {
    float lf = 1.0 - sqrt(lanD2) / 7.0;
    lCol += uLanternCol * vec3(1.12, 0.88, 0.66) * (lf * lf) * 1.45;
  }
  int cnt = camDist < 55.0 ? min(uLightCount, 10) : 0;
  for (int i = 0; i < 10; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue;
    vec3 lv = lpr.xyz - centerPos;
    float d2 = dot(lv, lv);
    float r = max(lpr.w * 0.90, 8.5);
    if (d2 < r * r) {
      float f = 1.0 - sqrt(d2) / r;
      lCol += uLightColor[i].rgb * uLightColor[i].a * (f * f) * 0.72;
    }
  }

  vLocal = aCorner;
  vLife = life;
  vIsMist = isBounceMist ? 1.0 : 0.0;
  vLightCol = min(lCol, vec3(2.4));
  vFade = edgeFade * (0.24 + 0.62 * clamp(uRainDensity, 0.0, 1.0));
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const SPLASH_FS = `#version 300 es
precision highp float;

in vec2 vLocal;
in float vLife;
in float vFade;
in float vIsMist;
in vec3 vLightCol;
out vec4 fragColor;

${SAFE_MATH_GLSL}

void main() {
  float r = length(vLocal);
  if (r > 1.0 || vFade < 0.01) discard;
  if (vIsMist > 0.5) {
    // Delicate low ankle-skimming rain-bounce mist spray
    float puff = exp(-r * r * 3.4) * smoothstep(1.0, 0.2, r);
    float env = clamp(sin(clamp(vLife, 0.0, 1.0) * 3.14159265), 0.0, 1.0);
    float alpha = sanitizeFloat(puff * env * vFade * 0.085, 0.0, 0.0, 1.0);
    if (alpha < 0.003) discard;
    fragColor = vec4(sanitizeHdr3(vLightCol * alpha, 16.0), alpha);
    return;
  }
  float ang = safeAtan2(vLocal.y, vLocal.x);
  float crownBevel = 0.64 + 0.36 * cos(ang * 8.0 + vLife * 7.5);
  float ring = exp(-safeSq((r - 0.74) * 13.5)) * crownBevel;
  float innerRipple = exp(-safeSq((r - 0.42) * 15.0)) * 0.46;
  float microBead = exp(-r * r * 17.0) * smoothstep(0.45, 0.02, vLife) * 0.72;
  float alpha = sanitizeFloat((ring + innerRipple + microBead) * (1.0 - vLife) * smoothstep(0.0, 0.08, vLife) * vFade * 0.72, 0.0, 0.0, 1.0);
  if (alpha < 0.005) discard;
  fragColor = vec4(sanitizeHdr3(vLightCol * alpha, 16.0), alpha);
}
`;

  // Dedicated Building Eave & Balcony Drip Streams (hairline screen-clamped, <1.35m near fade!)
  const EAVE_DRIP_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec4 aDripPosSeed; // xyz = anchor on eave, w = rate seed
layout(location = 2) in vec2 aDripMeta;    // x = groundY, y = phase offset

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uLanternPos;
uniform vec3 uLanternCol;
uniform vec2 uViewportSize;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform float uTime;
uniform float uWeather;
uniform float uEaveDripRate;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

out vec2 vUv;
out vec3 vLightCol;
out float vAlpha;

${SKY_OCC_GLSL}

void main() {
  float cyc = fract(uTime * mix(0.60, 1.12, aDripPosSeed.w) + aDripMeta.y);
  float eaveY = aDripPosSeed.y;
  float groundY = aDripMeta.x;
  float fallT = max(cyc - 0.16, 0.0) / 0.84;
  float fallDist = 0.5 * 9.8 * fallT * fallT * 1.45;
  float curY = eaveY - 0.03 - fallDist;

  if (curY < groundY + 0.04) {
    vUv = vec2(0.0);
    vLightCol = vec3(0.0);
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 wp = vec3(aDripPosSeed.x, curY, aDripPosSeed.z);
  float roofY = sampleRoofY(uSkyOccTex, wp.xz);
  // Cull only against lower protruding roofs/arcades (not self-roof cornice) & Conservatory glasshouse
  if (inConservatoryVolume(wp) || (curY < roofY - 0.12 && roofY < eaveY - 0.5)) {
    vUv = vec2(0.0);
    vLightCol = vec3(0.0);
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec3 toCam = uCamPos - wp;
  float dist = length(toCam);
  float distFade = smoothstep(1.35, 2.4, dist) * smoothstep(34.0, 16.0, dist);
  if (distFade < 0.01) {
    vUv = vec2(0.0);
    vLightCol = vec3(0.0);
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float dripLen = mix(0.032, 0.22, fallT);
  vec3 pTop = wp + vec3(0.0, 0.5 * dripLen, 0.0);
  vec3 pBot = wp - vec3(0.0, 0.5 * dripLen, 0.0);
  vec3 pos = mix(pTop, pBot, aQuad.y);

  vec4 clipTop = uViewProj * vec4(pTop, 1.0);
  vec4 clipBot = uViewProj * vec4(pBot, 1.0);
  vec4 clipPos = uViewProj * vec4(pos, 1.0);
  if (clipPos.w <= 0.2 || clipTop.w <= 0.1 || clipBot.w <= 0.1) {
    vUv = vec2(0.0);
    vLightCol = vec3(0.0);
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  vec2 pxDirRaw = (clipBot.xy / clipBot.w - clipTop.xy / clipTop.w) * (uViewportSize * 0.5);
  float pxLen = length(pxDirRaw);
  vec2 pxDir = (pxLen > 0.25) ? (pxDirRaw / pxLen) : vec2(0.0, -1.0);
  vec2 pxPerp = vec2(-pxDir.y, pxDir.x);
  float halfPx = mix(1.25, 0.90, fallT);
  clipPos.xy += (pxPerp * (aQuad.x * halfPx) * 2.0 * uInvScreen) * clipPos.w;

  vec3 lCol = vec3(0.10, 0.15, 0.25) + vec3(0.18, 0.28, 0.46) * max(uMoonDir.y, 0.0);
  vec3 lanVec = uLanternPos - pos;
  float lanD2 = dot(lanVec, lanVec);
  if (lanD2 < 100.0) {
    float lf = 1.0 - sqrt(lanD2) / 10.0;
    lCol += uLanternCol * (lf * lf) * 0.92;
  }
  int cnt = dist < 96.0 ? min(uLightCount, 10) : 0;
  for (int i = 0; i < 10; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue;
    vec3 lv = lpr.xyz - pos;
    float d2 = dot(lv, lv);
    float r = max(lpr.w * 0.90, 8.5);
    if (d2 < r * r) {
      float f = 1.0 - sqrt(d2) / r;
      lCol += uLightColor[i].rgb * uLightColor[i].a * (f * f) * 0.56;
    }
  }

  float hangFade = smoothstep(0.0, 0.08, cyc) * smoothstep(groundY + 0.04, groundY + 0.35, curY);
  vUv = vec2(aQuad.x * 0.5 + 0.5, aQuad.y);
  vLightCol = min(lCol, vec3(2.2));
  vAlpha = distFade * hangFade * (0.16 + 0.36 * clamp(uEaveDripRate, 0.0, 1.0));
  gl_Position = clipPos;
}
`;

  const EAVE_DRIP_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vLightCol;
in float vAlpha;
out vec4 fragColor;

const float PI = 3.14159265359;
${SAFE_MATH_GLSL}

void main() {
  if (vAlpha < 0.005) discard;
  float across = vUv.x * 2.0 - 1.0;
  float radial = exp(-across * across * 8.0);
  float along = safePow(clamp(sin(clamp(vUv.y, 0.0, 1.0) * PI), 0.0, 1.0), 1.2);
  float shape = radial * along;
  if (shape < 0.01) discard;
  float a = sanitizeFloat(shape * vAlpha, 0.0, 0.0, 1.0);
  fragColor = vec4(sanitizeHdr3(vLightCol * a, 16.0), a);
}
`;

  // 5,000 Delicate 3D Tumbling White Rose Petals (killed cleanly under roofs via uSkyOccTex, vertex-lit!)
  const PETAL_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeedPos;
layout(location = 2) in vec4 aSeedMotion;

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uPianoPos;
uniform vec3 uRosePos1;
uniform vec3 uRosePos2;
uniform vec3 uCemeteryPos;
uniform float uTime;
uniform vec2 uWindVec;
uniform float uPiano;
uniform float uRoseBurst;
uniform vec3 uMoonDir;
uniform float uWeather;
uniform float uPetalBoost;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

out vec2 vUv;
out vec3 vLightCol;
out float vFogAmt;
out float vAlpha;

${SAFE_MATH_GLSL}
${SKY_OCC_GLSL}

void main() {
  int cid = int(aSeedMotion.z + 0.5);
  float t = uTime * mix(0.65, 1.35, aSeedMotion.w) + aSeedMotion.x * 6.2831853;
  float swirlBoost = 1.0 + uPiano * 1.15 + uRoseBurst * 2.4 + uPetalBoost * 0.75;

  vec3 center;
  if (cid == 0) {
    vec3 box = vec3(52.0, 22.0, 52.0);
    vec3 drift = vec3(uWindVec.x * 0.45, -0.75 + uRoseBurst * 1.4, uWindVec.y * 0.45) * uTime;
    vec3 rel = fract(aSeedPos.xyz + (drift - uCamPos) / box) - 0.5;
    center = uCamPos + rel * box;
    center.x += sin(t * 1.3) * 0.95;
    center.z += cos(t * 1.1) * 0.95;
  } else {
    vec3 anchor = uPianoPos;
    if (cid == 2) anchor = uRosePos1;
    else if (cid == 3) anchor = uRosePos2;
    else if (cid == 4) anchor = uCemeteryPos;

    float ang = aSeedMotion.x * 6.2831853 + uTime * (0.28 + 0.42 * aSeedMotion.w) * (cid == 1 ? swirlBoost : (1.0 + uRoseBurst * 1.2));
    float rad = aSeedMotion.y * (1.0 + 0.25 * sin(t * 0.7)) + (cid == 1 ? uRoseBurst * 3.5 : 0.0);
    float maxH = (cid == 1 ? 14.0 + uPiano * 5.0 + uRoseBurst * 9.0 : 12.0 + uRoseBurst * 5.0);
    float yCycle = fract(aSeedPos.y + uTime * (0.045 + 0.06 * aSeedMotion.w) * (cid == 1 ? swirlBoost : 1.0));
    float h = 0.4 + yCycle * maxH;

    center = anchor + vec3(cos(ang) * rad, h, sin(ang) * rad);
    center.x += sin(t * 1.7 + aSeedPos.x * 9.0) * 0.65;
    center.z += cos(t * 1.5 + aSeedPos.z * 9.0) * 0.65;
  }

  // Keep falling rose petals out of solid building interiors & roofs
  float roofY = sampleRoofY(uSkyOccTex, center.xz);
  if (center.y < roofY - 0.30) {
    vUv = vec2(0.0);
    vLightCol = vec3(0.0);
    vFogAmt = 0.0;
    vAlpha = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float rx = t * 1.85 + aSeedPos.x * 12.0;
  float ry = t * 1.35 + aSeedPos.y * 12.0;
  float rz = t * 2.15 + aSeedPos.z * 12.0;
  float cx = cos(rx), sx = sin(rx);
  float cy = cos(ry), sy = sin(ry);
  float cz = cos(rz), sz = sin(rz);

  vec3 right = vec3(cy * cz, sx * sy * cz + cx * sz, -cx * sy * cz + sx * sz);
  vec3 up    = vec3(-cy * sz, -sx * sy * sz + cx * cz, cx * sy * sz + sx * cz);
  vec3 norm  = cross(right, up);

  float pSize = aSeedPos.w * (1.0 + 0.14 * min(uRoseBurst, 1.5));
  float cup = (1.0 - dot(aCorner, aCorner)) * 0.22 * pSize;
  vec3 wp = center + right * (aCorner.x * pSize) + up * (aCorner.y * pSize) + norm * cup;

  vec3 toCam = uCamPos - wp;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);
  vec3 N = safeNorm3(norm, vec3(0.0, 1.0, 0.0));
  if (dot(N, V) < 0.0) N = -N;

  float NdotL = dot(N, uMoonDir);
  float frontLight = max(NdotL, 0.0);
  float backScatter = max(-NdotL, 0.0) * 0.45;
  float rim = safePow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.8);

  float moonPetalGain = 1.0 + clamp(uPetalBoost - 0.35, 0.0, 1.0) * 0.65;
  vec3 lightSum = vec3(0.12, 0.17, 0.27)
    + vec3(0.56, 0.70, 0.96) * (frontLight * 0.92 + backScatter) * moonPetalGain
    + vec3(0.36, 0.50, 0.76) * rim * 0.34 * moonPetalGain;

  int cnt = dist < 96.0 ? min(uLightCount, 10) : 0;
  for (int i = 0; i < 10; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    vec3 lv = lpr.xyz - wp;
    float d2 = dot(lv, lv);
    float r = max(abs(lpr.w) * 1.1, 10.0);
    if (d2 < r * r) {
      float f = 1.0 - sqrt(d2) / r;
      float att = (f * f) / (1.0 + 0.16 * d2);
      lightSum += uLightColor[i].rgb * uLightColor[i].a * att * 0.42;
    }
  }

  vLightCol = lightSum;
  vFogAmt = clamp(1.0 - exp(-max(dist - 18.0, 0.0) * (0.0028 + 0.002 * uWeather)), 0.0, 0.75);
  vAlpha = smoothstep(1.2, 3.2, dist) * smoothstep(105.0, 50.0, dist) * clamp(0.75 + 0.35 * uPetalBoost, 0.55, 1.15);
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const PETAL_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vLightCol;
in float vFogAmt;
in float vAlpha;
out vec4 fragColor;

uniform sampler2D uPetalTex;

${SAFE_MATH_GLSL}

void main() {
  if (vAlpha < 0.01) discard;
  vec4 tex = texture(uPetalTex, vUv);
  if (tex.a < 0.14) discard;

  vec3 baseIvory = safePow3(max(tex.rgb, vec3(0.05)), vec3(2.2)) * vec3(0.86, 0.84, 0.80);
  vec3 col = baseIvory * vLightCol;
  col = (col / (1.0 + max(col, vec3(0.0)) * 0.42)) * 1.12;
  col = min(col, vec3(0.90));
  col = mix(col, vec3(0.020, 0.035, 0.068), clamp(vFogAmt, 0.0, 1.0));

  fragColor = vec4(sanitizeHdr3(col, 4.0), sanitizeFloat(tex.a * vAlpha, 0.0, 0.0, 1.0));
}
`;

  // 2,500 Glowing Golden Candle Embers, Chopin Motes & Indoor Volumetric Dust Motes
  const EMBER_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSeedA;
layout(location = 2) in vec4 aSeedB;

uniform sampler2D uSkyOccTex;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamPos;
uniform vec3 uPianoPos;
uniform vec3 uRosePos1;
uniform vec3 uCemeteryPos;
uniform float uTime;
uniform float uPiano;
uniform float uHigh;
uniform float uBass;
uniform float uRoseBurst;
uniform float uCamIndoor;
uniform float uInCathedral;
uniform float uRainDensity;

out vec2 vLocal;
out vec3 vCol;
out float vIntensity;

${SKY_OCC_GLSL}

void main() {
  int kind = int(aSeedB.z + 0.5);
  if (kind == 0 && uCamIndoor < 0.5 && uRainDensity > 0.05) {
    vLocal = vec2(2.0);
    vCol = vec3(0.0);
    vIntensity = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float ph = aSeedB.x * 6.2831853;
  float spd = mix(0.28, 0.78, aSeedB.y);
  vec3 wp;
  vec3 col;
  float pulse = 1.0;
  float szScale = 1.0;

  if (kind == 1) {
    float lift = 1.0 + uPiano * 1.85 + uHigh * 1.35 + uRoseBurst * 2.2;
    float cyc = fract(aSeedA.y + uTime * spd * 0.22 * lift);
    float ang = ph + uTime * (0.55 + uPiano * 0.9) + cyc * 3.8;
    float r = mix(0.35, aSeedB.w * (1.0 + cyc * 1.6), cyc);
    wp = uPianoPos + vec3(cos(ang) * r, 0.9 + cyc * (7.5 + uPiano * 5.0 + uRoseBurst * 6.0), sin(ang) * r);
    col = mix(vec3(0.68, 1.28, 2.45), vec3(1.25, 1.80, 2.85), uHigh);
    pulse = smoothstep(0.0, 0.14, cyc) * smoothstep(1.0, 0.65, cyc) * (0.58 + 0.85 * uPiano + 0.45 * uHigh);
    szScale = 0.50;
  } else if (kind == 2) {
    float cyc = fract(aSeedA.y + uTime * spd * 0.18);
    float ang = ph + sin(uTime * 0.8 + ph) * 0.6;
    float r = aSeedB.w + sin(cyc * 6.28 + ph) * 0.45;
    wp = uPianoPos + vec3(cos(ang) * r, 0.4 + cyc * 6.2, sin(ang) * r);
    col = vec3(2.65, 1.38, 0.42);
    pulse = smoothstep(0.0, 0.12, cyc) * smoothstep(1.0, 0.62, cyc) * (0.65 + 0.28 * sin(uTime * 7.0 + ph));
    szScale = 0.54;
  } else if (kind == 3) {
    vec3 anchor = aSeedA.x > 0.5 ? uCemeteryPos : uRosePos1;
    float cyc = fract(aSeedA.y + uTime * spd * 0.16);
    float ang = ph + uTime * 0.22;
    wp = anchor + vec3(cos(ang) * aSeedB.w, 0.5 + cyc * 9.0, sin(ang) * aSeedB.w);
    col = aSeedA.x > 0.5 ? vec3(2.45, 1.28, 0.44) : vec3(0.95, 1.50, 2.35);
    pulse = smoothstep(0.0, 0.15, cyc) * smoothstep(1.0, 0.68, cyc) * (1.0 - uCamIndoor * 0.85) * 0.78;
    szScale = 0.52;
  } else {
    if (uCamIndoor > 0.5) {
      // Slow-drifting Volumetric Dust Motes inside candlelit interiors & Cathedral rose shafts
      vec3 box = uInCathedral > 0.5 ? vec3(16.0, 14.0, 28.0) : vec3(11.0, 4.2, 11.0);
      vec3 drift = vec3(0.055, 0.042, -0.038) * uTime;
      vec3 rel = fract(aSeedA.xyz + (drift - uCamPos) / box) - 0.5;
      wp = uCamPos + rel * box;
      wp.x += sin(uTime * 0.45 + ph) * 0.28;
      wp.y += cos(uTime * 0.38 + ph * 1.3) * 0.22;
      wp.z += cos(uTime * 0.41 + ph) * 0.28;
      if (uInCathedral > 0.5) {
        if (aSeedA.z > 0.58) {
          col = mix(vec3(1.55, 0.72, 0.52), vec3(0.78, 1.08, 1.72), fract(aSeedB.y * 5.3));
        } else if (aSeedA.z > 0.28) {
          col = vec3(1.48, 0.92, 0.46);
        } else {
          col = vec3(1.32, 0.96, 0.52);
        }
        pulse = 0.34 + 0.36 * (0.5 + 0.5 * sin(uTime * 1.45 + ph));
        szScale = 0.84;
      } else {
        col = vec3(1.15, 0.82, 0.42);
        pulse = (0.16 + 0.18 * (0.5 + 0.5 * sin(uTime * 1.3 + ph)));
        szScale = 0.58;
      }
    } else {
      vec3 box = vec3(48.0, 18.0, 48.0);
      vec3 drift = vec3(0.45, 0.85 + uBass * 0.45, 0.35) * uTime;
      vec3 rel = fract(aSeedA.xyz + (drift - uCamPos) / box) - 0.5;
      wp = uCamPos + rel * box;
      wp.x += sin(uTime * 1.1 + ph) * 0.5;
      wp.z += cos(uTime * 0.9 + ph) * 0.5;
      float roofY = sampleRoofY(uSkyOccTex, wp.xz);
      if (wp.y < roofY - 0.15 || inConservatoryVolume(wp)) {
        vLocal = vec2(2.0);
        vCol = vec3(0.0);
        vIntensity = 0.0;
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      bool silver = aSeedA.x > 0.64;
      col = silver ? vec3(0.72, 1.25, 2.25) : vec3(2.45, 1.30, 0.44);
      pulse = (0.42 + 0.38 * sin(uTime * 3.8 + ph));
      szScale = 0.54;
    }
  }

  float dist = length(uCamPos - wp);
  float distFade = (uCamIndoor > 0.5 && kind == 0)
    ? smoothstep(0.45, 1.6, dist) * smoothstep(24.0, 7.0, dist)
    : smoothstep(0.8, 2.6, dist) * smoothstep(105.0, 35.0, dist);
  float sz = aSeedA.w * szScale * (1.0 + 0.22 * uPiano + 0.14 * uBass) * clamp(dist * 0.026, 0.48, 1.48);

  vec3 pos = wp + uCamRight * (aCorner.x * sz) + uCamUp * (aCorner.y * sz);
  vLocal = aCorner;
  vCol = col;
  vIntensity = pulse * distFade;
  gl_Position = uViewProj * vec4(pos, 1.0);
}
`;

  const EMBER_FS = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec3 vCol;
in float vIntensity;
out vec4 fragColor;

${SAFE_MATH_GLSL}

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 > 1.0) discard;
  float glow = exp(-r2 * 7.2) * (1.0 - r2);
  float a = sanitizeFloat(glow * vIntensity, 0.0, 0.0, 1.0);
  if (a < 0.005) discard;
  fragColor = vec4(sanitizeHdr3(vCol * a, 16.0), a);
}
`;

  // Volumetric Multi-Tongue Procedural Fire (Cemetery Braziers + Indoor Hearths)
  const FIRE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec4 aVert;      // x: [-1..1] uLocal, y: [0..1] vLocal, z: planeAngle, w: planeType (<2.5 crossed, >=2.5 camera billboard)
layout(location = 1) in vec4 aInstPosR;  // xyz: emitter base center, w: radius
layout(location = 2) in vec4 aInstMeta;  // x: height, y: seed, z: kind (0=brazier, 1=hearth, 2=candelabra), w: intensity

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform float uTime;
uniform vec2 uWindVec;

out vec2 vUv;
out vec3 vWorldPos;
out vec3 vNormal;
out float vSeed;
out float vKind;
out float vIntensity;

${SAFE_MATH_GLSL}

void main() {
  float rad = aInstPosR.w;
  float h = aInstMeta.x;
  float seed = aInstMeta.y;
  float kind = aInstMeta.z;
  float u = aVert.x;
  float v = aVert.y;

  vec3 base = aInstPosR.xyz;
  vec3 axis;
  vec3 nrm;
  if (aVert.w >= 2.5) {
    axis = safeNorm3(vec3(uCamRight.x, 0.0, uCamRight.z), vec3(1.0, 0.0, 0.0));
    vec3 toCam = uCamPos - base;
    float hl = length(toCam.xz);
    nrm = hl > 1e-3 ? vec3(toCam.x / hl, 0.0, toCam.z / hl) : vec3(0.0, 0.0, 1.0);
  } else {
    float ang = aVert.z + seed * 1.37;
    float ca = cos(ang);
    float sa = sin(ang);
    axis = vec3(ca, 0.0, sa);
    nrm = vec3(-sa, 0.0, ca);
  }

  // Wind sway (stronger outdoors on cemetery braziers, gentle draft indoors on hearths)
  float windScale = (kind < 0.5) ? 0.022 : 0.004;
  float gust = sin(uTime * 3.8 + seed * 11.0 + v * 2.5) * 0.045 * rad;
  vec2 swayXZ = (uWindVec * windScale + vec2(gust, gust * 0.7)) * (v * v);

  vec3 wp = base + axis * (u * rad * 1.15) + vec3(swayXZ.x, v * h, swayXZ.y);
  vUv = vec2(u * 0.5 + 0.5, v);
  vWorldPos = wp;
  vNormal = nrm;
  vSeed = seed;
  vKind = kind;
  vIntensity = aInstMeta.w;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const FIRE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in vec3 vWorldPos;
in vec3 vNormal;
in float vSeed;
in float vKind;
in float vIntensity;
out vec4 fragColor;

uniform vec3 uCamPos;
uniform float uTime;

${SAFE_MATH_GLSL}

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.53);
  return fract(p.x * p.y);
}

float fnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fireFbm(vec2 p) {
  float v = 0.0;
  float a = 0.54;
  mat2 r = mat2(0.82, -0.57, 0.57, 0.82);
  for (int i = 0; i < 3; i++) {
    v += a * fnoise(p);
    p = r * p * 2.08 + vec2(9.2, 5.7);
    a *= 0.48;
  }
  return v;
}

void main() {
  vec3 toCam = uCamPos - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 1e-4);

  // Smoothly fade edge-on crossed planes so no hard planar intersection seams appear
  float nLenF = length(vNormal);
  vec3 fNorm = (nLenF > 1e-4) ? (vNormal / nLenF) : V;
  float viewFade = safePow(clamp(abs(dot(fNorm, V)), 0.0, 1.0), 0.72);
  float distFade = smoothstep(0.35, 1.0, dist) * smoothstep(64.0, 42.0, dist);
  if (viewFade * distFade < 0.01) discard;

  float x = vUv.x * 2.0 - 1.0;
  float y = vUv.y;

  // Dual-octave upward-scrolling turbulence + billowing curl
  float t = uTime * 2.45 + vSeed * 19.7;
  vec2 q1 = vec2(x * 2.25 + sin(y * 4.2 - t * 1.4) * 0.18, y * 2.1 - t * 1.15);
  vec2 q2 = vec2(x * 4.6 - cos(y * 6.5 - t * 2.1) * 0.14, y * 3.9 - t * 2.05 + 4.3);
  float n1 = fireFbm(q1);
  float n2 = fireFbm(q2 + vec2(n1 - 0.5) * 0.65);
  float turb = n1 * 0.62 + n2 * 0.38;

  // Multi-tongue silhouette envelope: broad glowing base -> split dancing flame tongues -> tapered tips
  float tongueWave = sin(x * 7.8 + (turb - 0.5) * 5.2 + vSeed * 3.1) * 0.24 * smoothstep(0.08, 0.65, y);
  float widthProfile = mix(0.86, 0.18, safePow(clamp(y, 0.0, 1.0), 0.68));
  float radial = abs(x + (turb - 0.5) * 0.58 * y + tongueWave) / max(widthProfile, 0.08);

  float baseMask = smoothstep(0.0, 0.14, y);
  float tipMask = 1.0 - smoothstep(0.28, 0.98, y + (0.52 - turb) * 0.55);
  float coreShape = smoothstep(1.05, 0.12, radial) * baseMask * tipMask;

  // Flickering tongue separation near mid/upper flame
  float lick = smoothstep(0.26, 0.78, turb + (1.0 - y) * 0.38 - radial * 0.42);
  float heat = clamp(coreShape * (0.65 + 0.55 * lick) * (1.0 - y * 0.35), 0.0, 1.0);
  if (heat < 0.02) discard;

  // Physical blackbody HDR temperature ramp (white-gold core -> amber-orange -> crimson tips)
  vec3 crimson = vec3(1.55, 0.26, 0.04);
  vec3 amber   = vec3(2.85, 1.12, 0.18);
  vec3 gold    = vec3(3.95, 2.95, 1.38);
  vec3 col = mix(crimson, amber, smoothstep(0.08, 0.52, heat));
  col = mix(col, gold, smoothstep(0.50, 0.92, heat));

  float flicker = 0.88 + 0.12 * sin(uTime * 11.3 + vSeed * 7.1) + 0.06 * cos(uTime * 17.9 + vSeed * 3.3);
  float alpha = sanitizeFloat(heat * 0.92 * viewFade * distFade, 0.0, 0.0, 0.95);
  fragColor = vec4(sanitizeHdr3(col * vIntensity * flicker * alpha, 32.0), alpha);
}
`;

  // Engraved Hilltop Marble Angel Bronze & Gold-Leaf Epitaph Plaque Pass (MRT compatible)
  const EPITAPH_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec2 aUv;

uniform mat4 uViewProj;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec2 vUv;

void main() {
  vWorldPos = aPos;
  vWorldNorm = aNorm;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

  const EPITAPH_FS = `#version 300 es
precision highp float;
precision highp int;

in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec2 vUv;

layout(location = 0) out vec4 fragColor;
layout(location = 1) out vec4 fragNormalRough;

uniform sampler2D uEpitaphTex;
uniform mat4 uViewMat;
uniform vec3 uCamPos;
uniform vec3 uMoonDir;
uniform vec3 uCelestialDir;
uniform vec3 uCelestialColor;
uniform float uDaylight;
uniform float uDusk;
uniform vec3 uAmbientSky;
uniform vec3 uFogTint;
uniform float uWaterY;
uniform float uFogDensity;
uniform float uFogBoost;
uniform float uStoryDark;
uniform float uLightningFlash;
uniform vec3 uLightningPos;
uniform float uIsReflect;
uniform int uLightCount;
uniform vec4 uLightPosRad[${MAX_LIGHTS}];
uniform vec4 uLightColor[${MAX_LIGHTS}];

const float PI = 3.14159265359;

${SAFE_MATH_GLSL}

float distGGX(float NdotH, float rough) {
  float a = rough * rough;
  float a2 = a * a;
  float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 1e-5);
}

void main() {
  if (uIsReflect > 0.5 && vWorldPos.y < uWaterY - 0.05) discard;

  vec3 texCol = texture(uEpitaphTex, vUv).rgb;
  // Engraved relief micro-normal from 4-tap luminance gradient (gilded lettering raised from bronze bed)
  vec2 eps = vec2(1.0 / 1024.0, 1.0 / 512.0);
  float hL = dot(texture(uEpitaphTex, vUv - vec2(eps.x, 0.0)).rgb, vec3(0.3, 0.6, 0.1));
  float hR = dot(texture(uEpitaphTex, vUv + vec2(eps.x, 0.0)).rgb, vec3(0.3, 0.6, 0.1));
  float hD = dot(texture(uEpitaphTex, vUv - vec2(0.0, eps.y)).rgb, vec3(0.3, 0.6, 0.1));
  float hU = dot(texture(uEpitaphTex, vUv + vec2(0.0, eps.y)).rgb, vec3(0.3, 0.6, 0.1));

  vec3 Ngeom = safeNorm3(vWorldNorm, vec3(0.0, 0.0, 1.0));
  vec3 refUp = abs(Ngeom.y) < 0.96 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = safeNorm3(cross(refUp, Ngeom), vec3(1.0, 0.0, 0.0));
  vec3 B = cross(Ngeom, T);
  vec3 N = safeNorm3(Ngeom + T * ((hL - hR) * 1.85) + B * ((hD - hU) * 1.85), Ngeom);

  float goldMask = smoothstep(0.28, 0.66, dot(texCol, vec3(0.45, 0.40, 0.15)));
  float metallic = mix(0.76, 0.94, goldMask);
  float roughness = mix(0.38, 0.18, goldMask);

  vec3 viewVec = uCamPos - vWorldPos;
  float dist = length(viewVec);
  vec3 V = (dist > 1e-4) ? (viewVec / dist) : vec3(0.0, 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.001, 1.0);
  vec3 F0 = mix(vec3(0.04), texCol, metallic);

  // Celestial light (moon at Night -> sun at Day/Dusk)
  float sunVis = clamp(uDaylight + uDusk, 0.0, 1.0);
  vec3 celDir = safeNorm3(uCelestialDir, vec3(0.0, 0.5, -0.866));
  float NdotLm = max(dot(N, celDir), 0.0);
  vec3 Hm = safeNorm3(V + celDir, N);
  float Dm = distGGX(max(dot(N, Hm), 0.0), roughness);
  vec3 Fm = F0 + (1.0 - F0) * safePow(1.0 - clamp(dot(Hm, V), 0.0, 1.0), 5.0);
  vec3 celRad = mix(vec3(0.66, 0.84, 1.24) * 1.45, uCelestialColor, sunVis);
  vec3 Lo = ((1.0 - Fm) * (1.0 - metallic) * texCol / PI + (Dm * Fm * 0.25)) * NdotLm * celRad;

  // Dynamic lights (cemetery braziers + angel lantern)
  int cnt = dist < 96.0 ? min(uLightCount, 10) : 0;
  for (int i = 0; i < 10; i++) {
    if (i >= cnt) break;
    vec4 lpr = uLightPosRad[i];
    if (lpr.w < 0.0) continue;
    vec3 Lv = lpr.xyz - vWorldPos;
    float d2 = dot(Lv, Lv);
    float rad = max(lpr.w, 1.0);
    if (d2 >= rad * rad) continue;
    float d = sqrt(d2);
    vec3 L = Lv / max(d, 0.001);
    float ndl = max(dot(N, L), 0.0);
    if (ndl <= 0.0) continue;
    float ratio = d / rad;
    float win = clamp(1.0 - ratio * ratio * ratio * ratio, 0.0, 1.0);
    float att = (win * win) / (1.0 + 0.12 * d2);
    vec3 H = safeNorm3(V + L, N);
    float D = distGGX(clamp(dot(N, H), 0.0, 1.0), roughness);
    vec3 F = F0 + (1.0 - F0) * safePow(1.0 - clamp(dot(H, V), 0.0, 1.0), 5.0);
    vec3 radCol = uLightColor[i].rgb * uLightColor[i].a * att;
    Lo += ((1.0 - F) * (1.0 - metallic) * texCol / PI + (D * F * 0.25)) * ndl * radCol;
  }

  if (uLightningFlash > 0.005) {
    vec3 Lbolt = safeNorm3(uLightningPos - vWorldPos, vec3(0.0, 1.0, 0.0));
    float ndlb = max(dot(N, Lbolt), 0.0);
    Lo += texCol * vec3(0.65, 0.78, 1.32) * uLightningFlash * ndlb * 0.55;
  }

  // Subtle celestial/brazier gold-leaf readability lift + bronze ambient
  vec3 amb = mix(vec3(0.04, 0.035, 0.03), mix(vec3(0.08, 0.11, 0.17), uAmbientSky, sunVis), N.y * 0.5 + 0.5) * texCol;
  vec3 goldGlow = texCol * goldMask * 0.22;
  vec3 color = amb + Lo + goldGlow;

  // Fog
  float fogSurge = smoothstep(1.25, 2.55, uFogBoost);
  float fogDist = max(dist - mix(15.0, 4.5, fogSurge), 0.0);
  float density = (0.0018 + 0.0036 * uFogDensity) * 0.65 * clamp(uFogBoost, 0.30, 3.60);
  float fogAmt = clamp(1.0 - exp(-fogDist * density), 0.0, mix(0.84, 0.94, fogSurge));
  fogAmt = max(fogAmt, smoothstep(700.0, 2400.0, dist));
  vec3 fogCol = mix(mix(vec3(0.016, 0.029, 0.060), vec3(0.068, 0.118, 0.138), fogSurge * 0.92), uFogTint * 0.65, sunVis);
  color = mix(color, fogCol, fogAmt);

  vec3 vn = safeNorm3((uViewMat * vec4(N, 0.0)).xyz, vec3(0.0, 0.0, 1.0));
  fragColor = vec4(sanitizeHdr3(color, 64.0), 0.0);
  fragNormalRough = vec4(clamp(vn * 0.5 + 0.5, vec3(0.0), vec3(1.0)), roughness);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 6H: Diegetic 3D [Q] Golden Wind-Ribbon, Floating Firefly Motes & World Objective Beacon
  // ---------------------------------------------------------------------------
  const GUIDING_RIBBON_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aTangent;
layout(location = 2) in vec4 aMeta; // x = sideSign (-1..+1), y = arcDist, z = pathFrac (0..1), w = widthScale

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;

out float vAcross;
out float vArcDist;
out float vFrac;
out vec3 vWorldPos;

${SAFE_MATH_GLSL}

void main() {
  float endEnv = clamp(sin(clamp(aMeta.z, 0.0, 1.0) * 3.14159265), 0.0, 1.0);
  vec3 tang = safeNorm3(aTangent, vec3(0.0, 0.0, 1.0));
  vec3 lat = safeNorm3(vec3(-tang.z, 0.0, tang.x), vec3(1.0, 0.0, 0.0));
  float sway = sin(aMeta.y * 0.72 - uTime * 2.9) * 0.14 * endEnv;
  float lift = cos(aMeta.y * 0.58 - uTime * 2.3) * 0.075 * endEnv;
  vec3 centerPos = aPos + lat * sway + vec3(0.0, lift, 0.0);

  vec3 toCam = safeNorm3(uCamPos - centerPos, vec3(0.0, 1.0, 0.0));
  vec3 side = safeNorm3(cross(tang, toCam), vec3(0.0, 1.0, 0.0));

  float camNearSlim = mix(0.54, 1.0, smoothstep(2.5, 9.0, length(uCamPos - centerPos)));
  float halfW = aMeta.w * mix(0.14, 0.27, endEnv) * camNearSlim;
  vec3 wp = centerPos + side * (aMeta.x * halfW);

  vAcross = aMeta.x;
  vArcDist = aMeta.y;
  vFrac = aMeta.z;
  vWorldPos = wp;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const GUIDING_RIBBON_FS = `#version 300 es
precision highp float;

in float vAcross;
in float vArcDist;
in float vFrac;
in vec3 vWorldPos;
out vec4 fragColor;

uniform sampler2D uSceneDepth;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uCamPos;
uniform vec3 uTrailColor;
uniform float uTime;
uniform float uAlpha;
uniform float uPulse;
uniform float uDaylight;
uniform float uHasSoftDepth;

${SAFE_MATH_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

void main() {
  float absX = abs(vAcross);
  if (absX >= 0.995) discard;

  // Twin-silk woven golden wind-stream core + gossamer outer aura
  float weave = sin(vArcDist * 1.45 - uTime * 4.2) * 0.24;
  float strandA = exp(-safeSq((vAcross - weave) * 3.8));
  float strandB = exp(-safeSq((vAcross + weave * 0.75) * 4.4)) * 0.72;
  float coreThread = exp(-safeSq(absX * 5.2)) * 0.85;
  float outerSilk = safePow(clamp(1.0 - absX, 0.0, 1.0), 2.1) * 0.34;
  float profile = clamp(coreThread + (strandA + strandB) * 0.58 + outerSilk, 0.0, 1.45);

  // Flowing golden directional pulse waves gliding from player toward objective (continuous silk stream + brighter travelling comets!)
  float flowWave = 0.62 + 0.38 * sin(vArcDist * 0.82 - uTime * 4.6);
  float cometPhase = fract(vArcDist * 0.065 - uTime * 0.58);
  float comet = exp(-safeSq((cometPhase - 0.5) * 4.6)) * 0.90;
  float endFade = smoothstep(0.0, 0.06, vFrac) * smoothstep(1.0, 0.88, vFrac);
  float camDist = length(vWorldPos - uCamPos);
  float distFade = smoothstep(0.55, 1.8, camDist) * smoothstep(150.0, 68.0, camDist);

  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linearizeDepth(texture(uSceneDepth, suv).r);
    float fragZ = linearizeDepth(gl_FragCoord.z);
    softDepth = smoothstep(-0.08, 0.55, sceneZ - fragZ);
  }

  float todBoost = mix(1.0, 1.72, clamp(uDaylight, 0.0, 1.0)) * (1.0 + 0.38 * clamp(uPulse, 0.0, 1.0));
  vec3 hotCore = mix(uTrailColor, vec3(2.15, 1.82, 1.12), clamp(coreThread * 0.68 + comet * 0.35, 0.0, 1.0));
  float energy = profile * (0.48 + flowWave * 0.62 + comet) * endFade * distFade * softDepth * uAlpha * todBoost;
  if (energy < 0.004) discard;
  fragColor = vec4(sanitizeHdr3(hotCore * energy * 0.95, 32.0), sanitizeFloat(energy, 0.0, 0.0, 1.0));
}
`;

  const GUIDING_MOTE_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aPosSize; // xyz = worldPos, w = size
layout(location = 2) in vec4 aMeta;    // x = alpha, y = twinklePhase, z = frac, w = seed

uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTime;

out vec2 vUv;
out float vAlpha;
out float vTwinkle;

void main() {
  if (aMeta.x < 0.005) {
    vUv = vec2(0.0);
    vAlpha = 0.0;
    vTwinkle = 0.0;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float tw = 0.55 + 0.45 * sin(uTime * (4.2 + aMeta.w * 3.5) + aMeta.y);
  float sz = aPosSize.w * (0.78 + 0.36 * tw);
  vec3 wp = aPosSize.xyz + uCamRight * (aCorner.x * sz) + uCamUp * (aCorner.y * sz);
  vUv = aCorner;
  vAlpha = aMeta.x;
  vTwinkle = tw;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const GUIDING_MOTE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;
in float vTwinkle;
out vec4 fragColor;

uniform sampler2D uSceneDepth;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uTrailColor;
uniform float uAlpha;
uniform float uPulse;
uniform float uDaylight;
uniform float uHasSoftDepth;

${SAFE_MATH_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

void main() {
  float r2 = dot(vUv, vUv);
  if (r2 >= 1.0 || vAlpha < 0.005) discard;
  float core = exp(-r2 * 10.5);
  float halo = exp(-r2 * 2.8) * 0.45;
  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linearizeDepth(texture(uSceneDepth, suv).r);
    float fragZ = linearizeDepth(gl_FragCoord.z);
    softDepth = smoothstep(-0.04, 0.38, sceneZ - fragZ);
  }
  float todBoost = mix(1.0, 1.65, clamp(uDaylight, 0.0, 1.0)) * (1.0 + 0.40 * clamp(uPulse, 0.0, 1.0));
  vec3 col = mix(uTrailColor, vec3(2.4, 2.05, 1.28), core);
  float inten = (core + halo) * vAlpha * vTwinkle * softDepth * uAlpha * todBoost;
  fragColor = vec4(sanitizeHdr3(col * inten * 1.25, 32.0), sanitizeFloat(inten, 0.0, 0.0, 1.0));
}
`;

  const QUEST_BEACON_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNorm;
layout(location = 2) in vec3 aMeta; // x = kind (0=pillar, 1=diamond, 2=ring), y = frac, z = extra

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uBeaconPos;
uniform float uBeaconHeight;
uniform float uTime;

out vec3 vWorldPos;
out vec3 vWorldNorm;
out vec3 vMeta;

${SAFE_MATH_GLSL}

void main() {
  vec3 p = aPos;
  vec3 n = aNorm;
  float bDist = length(uCamPos - uBeaconPos);
  float nearTaper = smoothstep(3.2, 15.0, bDist);
  if (aMeta.x < 0.5) {
    // Tapered vertical golden light column rising above Venetian rooftops (slims cleanly up close)
    p.y *= uBeaconHeight;
    float breathe = (1.0 + 0.08 * sin(uTime * 2.6 + aMeta.y * 5.0)) * mix(0.42, 1.0, nearTaper);
    p.xz *= breathe;
  } else if (aMeta.x < 1.5) {
    // Rotating floating filigree golden diamond sigil (tapers to refined ~0.28m jeweler's sigil inside 14m, vivid at 15..300m!)
    float dScale = mix(0.22, 1.0, nearTaper);
    p *= dScale;
    float ang = uTime * 1.45;
    float ca = cos(ang), sa = sin(ang);
    p.xz = vec2(p.x * ca - p.z * sa, p.x * sa + p.z * ca);
    n.xz = vec2(n.x * ca - n.z * sa, n.x * sa + n.z * ca);
    p.y += mix(2.36, 2.72, nearTaper) + sin(uTime * 2.4) * mix(0.06, 0.22, nearTaper);
  } else {
    // Pulsing ground halo ring
    float ringWave = (1.0 + 0.14 * sin(uTime * 3.1)) * mix(0.72, 1.0, nearTaper);
    p.xz *= ringWave;
    p.y += 0.14;
  }
  vec3 wp = uBeaconPos + p;
  vWorldPos = wp;
  vWorldNorm = safeNorm3(n, vec3(0.0, 1.0, 0.0));
  vMeta = aMeta;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

  const QUEST_BEACON_FS = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNorm;
in vec3 vMeta;
out vec4 fragColor;

uniform sampler2D uSceneDepth;
uniform vec2 uInvScreen;
uniform vec2 uNearFar;
uniform vec3 uCamPos;
uniform vec3 uBeaconColor;
uniform float uTime;
uniform float uAlpha;
uniform float uPulse;
uniform float uDaylight;
uniform float uHasSoftDepth;

${SAFE_MATH_GLSL}

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNearFar.x * uNearFar.y) / max(uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x), 0.0001);
}

void main() {
  vec3 toCam = uCamPos - vWorldPos;
  float camDist = length(toCam);
  vec3 V = toCam / max(camDist, 1e-4);
  float nLenB = length(vWorldNorm);
  vec3 nB = (nLenB > 1e-4) ? (vWorldNorm / nLenB) : V;
  float ndv = clamp(abs(dot(nB, V)), 0.0, 1.0);

  float softDepth = 1.0;
  if (uHasSoftDepth > 0.5) {
    vec2 suv = gl_FragCoord.xy * uInvScreen;
    float sceneZ = linearizeDepth(texture(uSceneDepth, suv).r);
    float fragZ = linearizeDepth(gl_FragCoord.z);
    softDepth = smoothstep(-0.08, 0.85, sceneZ - fragZ);
  }

  float todBoost = mix(1.0, 1.65, clamp(uDaylight, 0.0, 1.0)) * (1.0 + 0.42 * clamp(uPulse, 0.0, 1.0));
  float closeFade = smoothstep(2.4, 4.2, camDist);
  float closeGlow = mix(0.46, 1.0, smoothstep(4.5, 14.0, camDist));
  vec3 col = uBeaconColor;
  float intensity = 0.0;

  if (vMeta.x < 0.5) {
    // Soft translucent rising golden light pillar (Fresnel-feathered edges, fades gently up close!)
    float h = clamp(vMeta.y, 0.0, 1.0);
    float vertEnv = smoothstep(0.0, 0.08, h) * safePow(1.0 - h, 1.55);
    float riseBand = 0.62 + 0.38 * sin(h * 18.0 - uTime * 4.4);
    float edgeSoft = safePow(ndv, 1.85);
    float pillarNear = smoothstep(3.2, 12.5, camDist);
    intensity = vertEnv * riseBand * edgeSoft * mix(0.10, 0.52, pillarNear) * closeFade * softDepth;
    col = mix(uBeaconColor, vec3(2.2, 1.88, 1.18), safePow(ndv, 2.5) * 0.55);
  } else if (vMeta.x < 1.5) {
    // Luminous faceted golden diamond sigil (refined low-glare glow inside 14m, vivid landmark at distance!)
    float rim = safePow(1.0 - ndv, 1.8);
    float core = 0.58 + 0.42 * ndv;
    intensity = (core * 0.88 + rim * 0.72) * closeGlow * closeFade * softDepth;
    col = mix(uBeaconColor * 1.12, vec3(2.35, 2.02, 1.32), clamp(rim + 0.30, 0.0, 1.0));
  } else {
    // Pulsing concentric golden pavement ring
    float rBand = 1.0 - abs(vMeta.y * 2.0 - 1.0);
    float ringProfile = safePow(clamp(rBand, 0.0, 1.0), 1.8);
    float shimmer = 0.70 + 0.30 * sin(vMeta.z * 6.0 - uTime * 3.6);
    intensity = ringProfile * shimmer * 0.72 * closeFade * softDepth;
    col = mix(uBeaconColor, vec3(2.15, 1.85, 1.15), ringProfile * 0.6);
  }

  float finalI = intensity * uAlpha * todBoost;
  if (finalI < 0.004) discard;
  fragColor = vec4(sanitizeHdr3(col * finalI, 32.0), sanitizeFloat(finalI, 0.0, 0.0, 1.0));
}
`;

  // ---------------------------------------------------------------------------
  // Pass 7A: True TAA (Unjittered Depth-Reprojected Velocity + YCoCg Variance Clamp + Dynamic Anti-Ghosting)
  //          and FXAA 3.11 Fallback on Medium / Camera Cut Frames
  // ---------------------------------------------------------------------------
  const TAA_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uCurTex;
uniform sampler2D uHistoryTex;
uniform sampler2D uDepthTex;
uniform mat4 uInvViewProjJittered;
uniform mat4 uCurViewProjUnjittered;
uniform mat4 uPrevViewProjUnjittered;
uniform vec2 uTexelSize;
uniform float uResetHistory;

${SAFE_MATH_GLSL}

vec3 rgbToYCoCg(vec3 c) {
  return vec3(
     0.25 * c.r + 0.5 * c.g + 0.25 * c.b,
     0.5  * c.r             - 0.5  * c.b,
    -0.25 * c.r + 0.5 * c.g - 0.25 * c.b
  );
}

vec3 yCoCgToRgb(vec3 y) {
  float tmp = y.x - y.z;
  return max(vec3(tmp + y.y, y.x + y.z, tmp - y.y), vec3(0.0));
}

float lumaVal(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 karisCompress(vec3 c) {
  return c / (1.0 + lumaVal(c));
}

vec3 karisExpand(vec3 c) {
  float l = min(lumaVal(c), 0.96);
  return c / max(1.0 - l, 0.04);
}

// 5-tap Catmull-Rom bicubic history lookup eliminates temporal pan softening
vec3 sampleHistoryCatmullRom(sampler2D tex, vec2 uv, vec2 texelSize) {
  vec2 texSize = 1.0 / max(texelSize, vec2(1e-6));
  vec2 samplePos = uv * texSize;
  vec2 tc1 = floor(samplePos - 0.5) + 0.5;
  vec2 f = samplePos - tc1;
  vec2 f2 = f * f;
  vec2 f3 = f2 * f;

  vec2 w0 = f2 - 0.5 * (f3 + f);
  vec2 w1 = 1.5 * f3 - 2.5 * f2 + 1.0;
  vec2 w3 = 0.5 * (f3 - f2);
  vec2 w2 = 1.0 - w0 - w1 - w3;

  vec2 w12 = w1 + w2;
  vec2 offset12 = w2 / max(w12, vec2(1e-5));
  vec2 tc0 = clamp((tc1 - 1.0) * texelSize, vec2(0.001), vec2(0.999));
  vec2 tc3 = clamp((tc1 + 2.0) * texelSize, vec2(0.001), vec2(0.999));
  vec2 tc12 = clamp((tc1 + offset12) * texelSize, vec2(0.001), vec2(0.999));

  vec3 res = vec3(0.0);
  res += sanitizeHdr3(texture(tex, vec2(tc12.x, tc0.y)).rgb, 64.0) * (w12.x * w0.y);
  res += sanitizeHdr3(texture(tex, vec2(tc0.x,  tc12.y)).rgb, 64.0) * (w0.x  * w12.y);
  res += sanitizeHdr3(texture(tex, vec2(tc12.x, tc12.y)).rgb, 64.0) * (w12.x * w12.y);
  res += sanitizeHdr3(texture(tex, vec2(tc3.x,  tc12.y)).rgb, 64.0) * (w3.x  * w12.y);
  res += sanitizeHdr3(texture(tex, vec2(tc12.x, tc3.y)).rgb, 64.0) * (w12.x * w3.y);
  float wSum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return sanitizeHdr3(res / max(wSum, 1e-4), 64.0);
}

// Fast FXAA edge pass used cleanly on first frame / teleport cut frames so Frame 0 has zero jaggies!
vec3 quickFxaa(vec2 uv) {
  vec3 cM  = sanitizeHdr3(texture(uCurTex, uv).rgb, 64.0);
  vec3 cNW = sanitizeHdr3(texture(uCurTex, uv + vec2(-uTexelSize.x,  uTexelSize.y)).rgb, 64.0);
  vec3 cNE = sanitizeHdr3(texture(uCurTex, uv + vec2( uTexelSize.x,  uTexelSize.y)).rgb, 64.0);
  vec3 cSW = sanitizeHdr3(texture(uCurTex, uv + vec2(-uTexelSize.x, -uTexelSize.y)).rgb, 64.0);
  vec3 cSE = sanitizeHdr3(texture(uCurTex, uv + vec2( uTexelSize.x, -uTexelSize.y)).rgb, 64.0);

  float lM  = lumaVal(karisCompress(cM));
  float lNW = lumaVal(karisCompress(cNW));
  float lNE = lumaVal(karisCompress(cNE));
  float lSW = lumaVal(karisCompress(cSW));
  float lSE = lumaVal(karisCompress(cSE));

  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.032, lMax * 0.12)) return cM;

  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpMin, vec2(-6.0), vec2(6.0)) * uTexelSize;

  vec3 rA = 0.5 * (sanitizeHdr3(texture(uCurTex, clamp(uv + dir * -0.1667, vec2(0.001), vec2(0.999))).rgb, 64.0) +
                   sanitizeHdr3(texture(uCurTex, clamp(uv + dir *  0.1667, vec2(0.001), vec2(0.999))).rgb, 64.0));
  vec3 rB = rA * 0.5 + 0.25 * (sanitizeHdr3(texture(uCurTex, clamp(uv + dir * -0.5, vec2(0.001), vec2(0.999))).rgb, 64.0) +
                               sanitizeHdr3(texture(uCurTex, clamp(uv + dir *  0.5, vec2(0.001), vec2(0.999))).rgb, 64.0));
  float lB = lumaVal(karisCompress(rB));
  return sanitizeHdr3((lB < lMin || lB > lMax) ? rA : rB, 64.0);
}

void main() {
  if (uResetHistory > 0.5) {
    fragColor = vec4(quickFxaa(vUv), 1.0);
    return;
  }

  // 1. 3x3 Closest-Depth Dilation + YCoCg neighborhood moments & [nMin, nMax] + Dynamic-Pixel mask
  float bestDepth = 1.0;
  vec2 bestUv = vUv;
  float dynMask = 0.0;
  vec3 m1 = vec3(0.0);
  vec3 m2 = vec3(0.0);
  vec3 nMin = vec3(1e4);
  vec3 nMax = vec3(-1e4);
  vec3 curCenter = vec3(0.0);

  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      vec2 suv = clamp(vUv + vec2(float(dx), float(dy)) * uTexelSize, vec2(0.001), vec2(0.999));
      vec4 tap = texture(uCurTex, suv);
      vec3 tapRgb = sanitizeHdr3(tap.rgb, 64.0);
      float tapA = sanitizeFloat(tap.a, 0.0, 0.0, 1.0);
      dynMask = max(dynMask, tapA);
      vec3 ycc = rgbToYCoCg(karisCompress(tapRgb));
      m1 += ycc;
      m2 += ycc * ycc;
      nMin = min(nMin, ycc);
      nMax = max(nMax, ycc);
      if (dx == 0 && dy == 0) curCenter = ycc;

      float d = sanitizeFloat(texture(uDepthTex, suv).r, 1.0, 0.0, 1.0);
      if (d < bestDepth) {
        bestDepth = d;
        bestUv = suv;
      }
    }
  }
  m1 /= 9.0;
  m2 /= 9.0;
  vec3 sigma = sqrt(max(m2 - m1 * m1, vec3(0.0)));

  // 2. Karis exact unjittered screen-space velocity reprojection
  vec4 wp = uInvViewProjJittered * vec4(bestUv * 2.0 - 1.0, bestDepth * 2.0 - 1.0, 1.0);
  if (!(abs(wp.w) > 1e-5) || isnan(wp.w) || isinf(wp.w)) {
    fragColor = vec4(sanitizeHdr3(karisExpand(yCoCgToRgb(curCenter)), 64.0), 1.0);
    return;
  }
  wp /= wp.w;
  vec4 curClip = uCurViewProjUnjittered * wp;
  vec4 prevClip = uPrevViewProjUnjittered * wp;
  if (!(curClip.w > 1e-5) || !(prevClip.w > 1e-5) || isnan(curClip.w) || isnan(prevClip.w)) {
    fragColor = vec4(sanitizeHdr3(karisExpand(yCoCgToRgb(curCenter)), 64.0), 1.0);
    return;
  }
  vec2 curNdc = curClip.xy / curClip.w;
  vec2 prevNdc = prevClip.xy / prevClip.w;
  vec2 velocity = (curNdc - prevNdc) * 0.5;
  vec2 prevUv = vUv - velocity;

  // Off-screen disocclusion or NaN UV -> clean current sample (negated range comparison also catches NaN!)
  if (!(prevUv.x >= 0.001 && prevUv.x <= 0.999 && prevUv.y >= 0.001 && prevUv.y <= 0.999)) {
    fragColor = vec4(sanitizeHdr3(karisExpand(yCoCgToRgb(curCenter)), 64.0), 1.0);
    return;
  }

  vec3 histRgb = sampleHistoryCatmullRom(uHistoryTex, prevUv, uTexelSize);
  vec3 histYcc = rgbToYCoCg(karisCompress(histRgb));

  // 3. YCoCg Variance Clipping intersected with 3x3 [nMin, nMax] (zero overshoot/ghosting!)
  float velPixels = sanitizeFloat(length(velocity / max(uTexelSize, vec2(1e-5))), 0.0, 0.0, 1000.0);
  float gamma = mix(1.18, 0.35, clamp(dynMask + smoothstep(2.0, 14.0, velPixels) * 0.55, 0.0, 1.0));
  vec3 minBox = max(nMin, m1 - sigma * gamma);
  vec3 maxBox = min(nMax, m1 + sigma * gamma);
  minBox = min(minBox, maxBox);
  vec3 clampedHist = clamp(histYcc, minBox, maxBox);

  // Adaptive temporal blend factor: silky 10% static convergence, 65% water, 82% dynamic anti-ghosting
  float alpha = mix(0.10, 0.82, smoothstep(0.4, 0.95, dynMask));
  if (dynMask > 0.45 && dynMask < 0.80) alpha = max(alpha, 0.65);
  alpha = max(alpha, mix(0.10, 0.42, smoothstep(1.5, 16.0, velPixels)));

  vec3 resolvedYcc = mix(clampedHist, curCenter, alpha);
  fragColor = vec4(sanitizeHdr3(karisExpand(yCoCgToRgb(resolvedYcc)), 64.0), 1.0);
}
`;

  const FXAA_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uCurTex;
uniform vec2 uTexelSize;

${SAFE_MATH_GLSL}

float lumaVal(vec3 c) {
  vec3 k = c / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)));
  return dot(k, vec3(0.2126, 0.7152, 0.0722));
}

void main() {
  vec3 cM  = sanitizeHdr3(texture(uCurTex, vUv).rgb, 64.0);
  vec3 cNW = sanitizeHdr3(texture(uCurTex, vUv + vec2(-uTexelSize.x,  uTexelSize.y)).rgb, 64.0);
  vec3 cNE = sanitizeHdr3(texture(uCurTex, vUv + vec2( uTexelSize.x,  uTexelSize.y)).rgb, 64.0);
  vec3 cSW = sanitizeHdr3(texture(uCurTex, vUv + vec2(-uTexelSize.x, -uTexelSize.y)).rgb, 64.0);
  vec3 cSE = sanitizeHdr3(texture(uCurTex, vUv + vec2( uTexelSize.x, -uTexelSize.y)).rgb, 64.0);

  float lM = lumaVal(cM), lNW = lumaVal(cNW), lNE = lumaVal(cNE), lSW = lumaVal(cSW), lSE = lumaVal(cSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.030, lMax * 0.11)) {
    fragColor = vec4(cM, 1.0);
    return;
  }

  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpMin, vec2(-8.0), vec2(8.0)) * uTexelSize;

  vec3 rA = 0.5 * (sanitizeHdr3(texture(uCurTex, clamp(vUv + dir * -0.1667, vec2(0.001), vec2(0.999))).rgb, 64.0) +
                   sanitizeHdr3(texture(uCurTex, clamp(vUv + dir *  0.1667, vec2(0.001), vec2(0.999))).rgb, 64.0));
  vec3 rB = rA * 0.5 + 0.25 * (sanitizeHdr3(texture(uCurTex, clamp(vUv + dir * -0.5, vec2(0.001), vec2(0.999))).rgb, 64.0) +
                               sanitizeHdr3(texture(uCurTex, clamp(vUv + dir *  0.5, vec2(0.001), vec2(0.999))).rgb, 64.0));
  float lB = lumaVal(rB);
  fragColor = vec4(sanitizeHdr3((lB < lMin || lB > lMax) ? rA : rB, 64.0), 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 7B: GPU Auto-Exposure / Smooth Eye Adaptation (16x16 -> 4x4 -> 1x1 ping-pong)
  // ---------------------------------------------------------------------------
  const LUM_INIT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
${SAFE_MATH_GLSL}
void main() {
  // Center-weighted metering (focuses gently on doorways & interiors ahead of the camera; NaN-immune!)
  vec3 c = sanitizeHdr3(texture(uSrcTex, vUv).rgb, 32.0);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float logLum = log(clamp(lum, 0.015, 16.0));
  vec2 d = vUv * 2.0 - 1.0;
  float w = mix(0.65, 1.35, exp(-dot(d, d) * 1.4));
  fragColor = vec4(logLum * w, w, 0.0, 1.0);
}
`;

  const LUM_DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec2 uTexelSize;
${SAFE_MATH_GLSL}
void main() {
  vec2 h = uTexelSize;
  vec2 s0 = texture(uSrcTex, vUv + vec2(-h.x, -h.y)).rg;
  vec2 s1 = texture(uSrcTex, vUv + vec2( h.x, -h.y)).rg;
  vec2 s2 = texture(uSrcTex, vUv + vec2(-h.x,  h.y)).rg;
  vec2 s3 = texture(uSrcTex, vUv + vec2( h.x,  h.y)).rg;
  float sx = (sanitizeFloat(s0.x, -1.6, -8.0, 6.0) + sanitizeFloat(s1.x, -1.6, -8.0, 6.0)
            + sanitizeFloat(s2.x, -1.6, -8.0, 6.0) + sanitizeFloat(s3.x, -1.6, -8.0, 6.0)) * 0.25;
  float sy = (sanitizeFloat(s0.y, 1.0, 0.01, 4.0) + sanitizeFloat(s1.y, 1.0, 0.01, 4.0)
            + sanitizeFloat(s2.y, 1.0, 0.01, 4.0) + sanitizeFloat(s3.y, 1.0, 0.01, 4.0)) * 0.25;
  fragColor = vec4(sx, sy, 0.0, 1.0);
}
`;

  const LUM_ADAPT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uLumTex;
uniform sampler2D uPrevAdaptTex;
uniform float uDt;
uniform float uReset;
uniform float uDaylight;
uniform float uDusk;
${SAFE_MATH_GLSL}
void main() {
  vec2 sum = vec2(0.0);
  for (int y = 0; y < 4; y++) {
    for (int x = 0; x < 4; x++) {
      vec2 t = texture(uLumTex, (vec2(float(x), float(y)) + 0.5) * 0.25).rg;
      sum.x += sanitizeFloat(t.x, -1.6, -8.0, 6.0);
      sum.y += sanitizeFloat(t.y, 1.0, 0.01, 4.0);
    }
  }
  float curLogLum = sanitizeFloat(sum.x / max(sum.y, 1e-4), -1.6, -4.5, 3.0);
  float rawPrev = texture(uPrevAdaptTex, vec2(0.5)).r;
  float prevLogLum = sanitizeFloat(rawPrev, curLogLum, -4.5, 3.0);
  float rate = curLogLum > prevLogLum ? 2.4 : 1.35;
  float adapted = (uReset > 0.5) ? curLogLum : mix(prevLogLum, curLogLum, 1.0 - exp(-clamp(uDt, 0.001, 0.25) * rate));
  adapted = sanitizeFloat(adapted, curLogLum, -4.5, 3.0);
  float avgLum = exp(adapted);
  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  // Key value tuned per time-of-day: Deep Midnight Chiaroscuro (0.162, maxExp 1.12 -> never washes dark fog grey!), Golden Dusk (0.225), Mediterranean Day (0.310)
  float keyVal = mix(mix(0.162, 0.225, duskF), 0.310, dayF);
  float minExp = mix(mix(0.68, 0.60, duskF), 0.58, dayF);
  float maxExp = mix(mix(1.12, 1.20, duskF), 1.15, dayF);
  float exposure = sanitizeFloat(keyVal / max(avgLum, 0.048), 1.0, minExp, maxExp);
  fragColor = vec4(adapted, exposure, avgLum, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 7C: Multi-Mip Karis HDR Bloom + Horizontal Anamorphic Cinema Streaks
  // ---------------------------------------------------------------------------
  const BLOOM_PREFILTER_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
${SAFE_MATH_GLSL}
vec3 softPrefilter(vec3 rawC) {
  vec3 c = sanitizeHdr3(rawC, 32.0);
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(4.0 * uKnee, 1e-4);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-4);
  return c * contrib;
}
float karisWeight(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
void main() {
  vec2 d = uTexelSize * 0.5;
  vec3 c0 = softPrefilter(texture(uSrcTex, vUv + vec2(-d.x, -d.y)).rgb);
  vec3 c1 = softPrefilter(texture(uSrcTex, vUv + vec2( d.x, -d.y)).rgb);
  vec3 c2 = softPrefilter(texture(uSrcTex, vUv + vec2(-d.x,  d.y)).rgb);
  vec3 c3 = softPrefilter(texture(uSrcTex, vUv + vec2( d.x,  d.y)).rgb);
  float w0 = karisWeight(c0), w1 = karisWeight(c1), w2 = karisWeight(c2), w3 = karisWeight(c3);
  vec3 avg = (c0 * w0 + c1 * w1 + c2 * w2 + c3 * w3) / max(w0 + w1 + w2 + w3, 1e-4);
  fragColor = vec4(sanitizeHdr3(avg, 12.0), 1.0);
}
`;

  const BLOOM_DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec2 uTexelSize;
void main() {
  vec2 d = uTexelSize;
  vec3 sum = texture(uSrcTex, vUv).rgb * 4.0
           + texture(uSrcTex, vUv + vec2(-d.x, -d.y)).rgb
           + texture(uSrcTex, vUv + vec2( d.x, -d.y)).rgb
           + texture(uSrcTex, vUv + vec2(-d.x,  d.y)).rgb
           + texture(uSrcTex, vUv + vec2( d.x,  d.y)).rgb;
  fragColor = vec4(sum * 0.125, 1.0);
}
`;

  const BLOOM_BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform vec2 uDir;
void main() {
  vec3 col = texture(uSrcTex, vUv).rgb * 0.22702703;
  col += (texture(uSrcTex, vUv + uDir * 1.38461538).rgb +
          texture(uSrcTex, vUv - uDir * 1.38461538).rgb) * 0.31621622;
  col += (texture(uSrcTex, vUv + uDir * 3.23076923).rgb +
          texture(uSrcTex, vUv - uDir * 3.23076923).rgb) * 0.07027027;
  fragColor = vec4(col, 1.0);
}
`;

  const ANAMORPHIC_STREAK_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrcTex;
uniform float uStepX;
uniform float uDecay;
void main() {
  vec3 sum = texture(uSrcTex, vUv).rgb * 0.26;
  float w = 0.20;
  for (int i = 1; i <= 5; i++) {
    float dx = float(i) * uStepX;
    vec3 cL = texture(uSrcTex, vec2(clamp(vUv.x - dx, 0.001, 0.999), vUv.y)).rgb;
    vec3 cR = texture(uSrcTex, vec2(clamp(vUv.x + dx, 0.001, 0.999), vUv.y)).rgb;
    sum += (cL + cR) * w;
    w *= uDecay;
  }
  fragColor = vec4(sum * vec3(1.02, 0.96, 1.08), 1.0);
}
`;

  const BLOOM_UP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uHighTex;
uniform sampler2D uLowTex;
uniform vec2 uLowTexelSize;
uniform float uWeight;
void main() {
  vec2 d = uLowTexelSize * 1.25;
  vec3 low = texture(uLowTex, vUv).rgb * 4.0
           + (texture(uLowTex, vUv + vec2( d.x, 0.0)).rgb +
              texture(uLowTex, vUv + vec2(-d.x, 0.0)).rgb +
              texture(uLowTex, vUv + vec2(0.0,  d.y)).rgb +
              texture(uLowTex, vUv + vec2(0.0, -d.y)).rgb) * 2.0
           + texture(uLowTex, vUv + vec2(-d.x, -d.y)).rgb
           + texture(uLowTex, vUv + vec2( d.x, -d.y)).rgb
           + texture(uLowTex, vUv + vec2(-d.x,  d.y)).rgb
           + texture(uLowTex, vUv + vec2( d.x,  d.y)).rgb;
  low *= (1.0 / 16.0);
  fragColor = vec4(texture(uHighTex, vUv).rgb + low * uWeight, 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Pass 8: Perceptual CAS Sharpening + Auto-Exposure + ACES Tone Map + Sliding Lens Raindrops + Grading
  // ---------------------------------------------------------------------------
  const COMPOSITE_FS = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform sampler2D uAnamorphicTex;
uniform sampler2D uRainNormalTex;
uniform sampler2D uAdaptTex;
uniform vec2 uTexelSize;
uniform vec2 uOutTexelSize;
uniform float uTime;
uniform float uWeather;
uniform float uLensRain;
uniform float uBass;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uEnableBloom;
uniform float uEnableLensRain;
uniform float uEnableCas;
uniform float uEnableAutoExp;
uniform float uAspect;
uniform float uIndoor;
uniform vec2 uSpyglass;
uniform float uAdrenalinePulse;
uniform float uStealthFactor;
uniform vec2 uTerrorFX;
uniform float uStoryDark;
uniform float uDread;
uniform float uDreadPulse;
uniform float uFlare;
uniform float uDaylight;
uniform float uDusk;

${SAFE_MATH_GLSL}

// Narkowicz ACES Filmic Tone Mapping + RRT Gamut Sweetener & Incandescent Highlight Roll-Off
vec3 acesNarkowicz(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / max(x * (c * x + d) + e, vec3(1e-5)), 0.0, 1.0);
}

vec3 toneMapACES(vec3 hdrIn) {
  vec3 v = max(hdrIn, vec3(0.0));
  // Subtle RRT gamut cross-talk prevents harsh single-channel neon clipping on intense 2700K brass lanterns & stained glass
  float lum = dot(v, vec3(0.2126, 0.7152, 0.0722));
  v = mix(vec3(lum), v, 0.95);
  vec3 rrtIn = vec3(
    dot(v, vec3(0.926, 0.046, 0.028)),
    dot(v, vec3(0.032, 0.938, 0.030)),
    dot(v, vec3(0.024, 0.042, 0.934))
  );
  vec3 mapped = acesNarkowicz(rrtIn * 0.84);
  // Natural incandescent highlight desaturation into creamy candle/moon cores above 0.74 luma
  float mLum = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(mapped, vec3(mLum), smoothstep(0.72, 0.99, mLum) * 0.36);
  return clamp(mapped, vec3(0.0), vec3(1.0));
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

// Perceptual AMD FidelityFX-inspired Contrast-Adaptive Sharpening (CAS) in Karis-compressed space
vec3 sampleSceneCAS(vec2 uv, float sharpAmt) {
  vec3 e = sanitizeHdr3(texture(uSceneTex, uv).rgb, 64.0);
  if (sharpAmt < 0.01) return e;

  vec3 b = sanitizeHdr3(texture(uSceneTex, clamp(uv + vec2(0.0,  uTexelSize.y), vec2(0.001), vec2(0.999))).rgb, 64.0);
  vec3 d = sanitizeHdr3(texture(uSceneTex, clamp(uv + vec2(-uTexelSize.x, 0.0), vec2(0.001), vec2(0.999))).rgb, 64.0);
  vec3 f = sanitizeHdr3(texture(uSceneTex, clamp(uv + vec2( uTexelSize.x, 0.0), vec2(0.001), vec2(0.999))).rgb, 64.0);
  vec3 h = sanitizeHdr3(texture(uSceneTex, clamp(uv + vec2(0.0, -uTexelSize.y), vec2(0.001), vec2(0.999))).rgb, 64.0);

  // Operate in compressed perceptual domain to avoid HDR firefly ringing
  vec3 cE = e / (1.0 + e);
  vec3 cB = b / (1.0 + b);
  vec3 cD = d / (1.0 + d);
  vec3 cF = f / (1.0 + f);
  vec3 cH = h / (1.0 + h);

  vec3 mn = min(cE, min(min(cB, cH), min(cD, cF)));
  vec3 mx = max(cE, max(max(cB, cH), max(cD, cF)));
  vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
  float lumE = dot(cE, vec3(0.2126, 0.7152, 0.0722));
  float lumRange = max(dot(mx - mn, vec3(0.2126, 0.7152, 0.0722)), 0.0);
  float specDamp = 1.0 - smoothstep(0.58, 0.90, lumE) * smoothstep(0.06, 0.24, lumRange);
  // Anti-halo silhouette guard: +16% fine masonry/cobble micro-contrast while clamping high-contrast edges strictly inside [mn, mx]
  float fineTexBoost = 1.16 - 0.42 * smoothstep(0.16, 0.40, lumRange);
  vec3 w = amp * (-0.205 * sharpAmt * fineTexBoost * mix(0.42, 1.0, specDamp));
  vec3 outC = clamp((cE + (cB + cD + cF + cH) * w) / max(1.0 + 4.0 * w, vec3(0.1)), vec3(0.0), vec3(0.992));
  float haloTight = smoothstep(0.14, 0.34, lumRange);
  vec3 loClamp = mn * mix(0.95, 1.0, haloTight);
  vec3 hiClamp = min(mx * mix(1.025, 1.0, haloTight), vec3(0.992));
  vec3 clampedC = clamp(outC, loClamp, hiClamp);
  return clampedC / max(vec3(1.0) - clampedC, vec3(0.008));
}

vec3 lensRainLayer(vec2 uv, float t, vec2 gridScale) {
  vec2 st = uv * gridScale;
  float colId = floor(st.x);
  float colSeed = hash21(vec2(colId, gridScale.x));
  float slideT = t * (0.20 + 0.18 * colSeed) + colSeed * 19.3;
  st.y += slideT;
  vec2 cell = floor(st);
  vec2 f = fract(st) - 0.5;
  float rnd = hash21(cell + gridScale.y);
  if (rnd < 0.50) return vec3(0.0);

  float wig = sin(st.y * 4.2 + rnd * 6.28) * 0.12;
  float dropY = sin(slideT * 1.85 + rnd * 12.0) * 0.22;
  vec2 p = f - vec2(wig, dropY);
  p.x *= (gridScale.y / gridScale.x) * uAspect;

  // Delicate crisp micro-droplet lens bead (physical meniscus curvature, zero giant smears!)
  float dDrop = length(p * vec2(1.22, 0.88));
  float bead = smoothstep(0.135, 0.025, dDrop);

  vec2 pTrail = f - vec2(wig, 0.0);
  pTrail.x *= (gridScale.y / gridScale.x) * uAspect;
  float trailMask = smoothstep(dropY - 0.02, dropY + 0.07, f.y) * smoothstep(0.46, dropY + 0.04, f.y);
  float trail = smoothstep(0.055, 0.008, abs(pTrail.x)) * trailMask * 0.42;

  vec2 refr = p * (bead * 1.25) + vec2(pTrail.x, 0.0) * (trail * 0.35);
  float highlight = smoothstep(0.12, 0.03, dDrop) * smoothstep(0.0, 0.10, p.y + 0.05);
  return vec3(refr, max(bead * 0.85, trail) + highlight * 0.38);
}

void main() {
  vec2 centered = vUv * 2.0 - 1.0;
  float r2 = dot(centered, centered);

  vec2 sampleUv = vUv;
  float dropSparkle = 0.0;

  // Subtle physical refractive micro-droplets on outer camera lens edge ONLY outdoors (0 indoors!)
  float indoorFade = 1.0 - smoothstep(0.05, 0.35, uIndoor);
  float outdoorRain = clamp(uLensRain, 0.0, 1.0) * indoorFade;
  if (uEnableLensRain > 0.5 && outdoorRain > 0.01) {
    float rimMask = smoothstep(0.58, 1.48, r2) * outdoorRain;
    if (rimMask > 0.005) {
      vec3 d1 = lensRainLayer(vUv, uTime, vec2(15.5, 6.2));
      vec3 d2 = lensRainLayer(vUv + vec2(0.37, 0.19), uTime * 0.82, vec2(25.0, 9.8));
      vec2 microRip = (texture(uRainNormalTex, vUv * vec2(4.2, 2.6) - vec2(0.0, uTime * 0.045)).xy * 2.0 - 1.0) * 0.0007;
      vec2 refractOff = (d1.xy * 0.011 + d2.xy * 0.007 + microRip) * rimMask;
      sampleUv = clamp(vUv + refractOff, vec2(0.001), vec2(0.999));
      dropSparkle = clamp((d1.z + d2.z * 0.65) * rimMask, 0.0, 0.85);
    }
  }

  // Perceptual CAS sharpening recovers crisp micro-detail after TAA
  vec3 rawCenter = sanitizeHdr3(texture(uSceneTex, sampleUv).rgb, 64.0);
  vec3 sceneCol = sampleSceneCAS(sampleUv, uEnableCas);
  vec3 casDelta = sceneCol - rawCenter;

  float spyActive = uSpyglass.x;
  vec2 spyP = vec2(0.0);
  float spyR = 0.0;
  if (spyActive > 0.01) {
    float spyNorm = max(min(uAspect, 1.0), 0.25);
    spyP = vec2(centered.x * uAspect, centered.y) / spyNorm;
    spyR = length(spyP);
    // Gentle peripheral optical lens softening near eyepiece glass rim (zero cost when spyglass inactive)
    float edgeSoft = smoothstep(0.56, 0.82, spyR) * 0.42 * spyActive;
    if (edgeSoft > 0.005) {
      vec2 radDir = spyP / max(spyR, 1e-4);
      vec2 blurStep = radDir * (0.0024 + 0.0018 * uSpyglass.y);
      vec3 b1 = sanitizeHdr3(texture(uSceneTex, clamp(sampleUv + blurStep, vec2(0.001), vec2(0.999))).rgb, 64.0);
      vec3 b2 = sanitizeHdr3(texture(uSceneTex, clamp(sampleUv - blurStep, vec2(0.001), vec2(0.999))).rgb, 64.0);
      sceneCol = mix(sceneCol, (sceneCol + b1 + b2) * 0.333333, edgeSoft);
    }
  }

  // Minimal corner-only optical chromatic dispersion (<= 0.6px strictly at outer corners; ZERO chromatic blur from terrorInj!)
  float terrorProx = clamp(uTerrorFX.x, 0.0, 1.0);
  float terrorInj = clamp(uTerrorFX.y, 0.0, 1.0);
  float terrorDrive = clamp(max(uAdrenalinePulse, terrorProx * 0.85), 0.0, 1.2);
  float terrorBeat = 0.5 + 0.5 * sin(uTime * mix(6.2, 10.5, clamp(terrorDrive, 0.0, 1.0)));
  float outerCornerOnly = smoothstep(0.94, 1.86, r2);
  float chromaAmt = 0.00018 * outerCornerOnly;
  if (spyActive > 0.01) {
    chromaAmt += spyActive * (0.0014 + 0.0010 * uSpyglass.y) * smoothstep(0.32, 0.84, spyR);
  }
  if (terrorDrive > 0.02) {
    chromaAmt += outerCornerOnly * (0.00016 * terrorProx + 0.00012 * clamp(uAdrenalinePulse, 0.0, 1.0)) * (0.65 + 0.35 * terrorBeat);
  }
  float maxChroma = (spyActive > 0.01) ? (uOutTexelSize.x * 2.4) : (uOutTexelSize.x * 0.58);
  chromaAmt = min(chromaAmt, maxChroma);
  if (chromaAmt > 0.00005) {
    vec2 chroma = centered * chromaAmt;
    float cR = sanitizeFloat(texture(uSceneTex, clamp(sampleUv + chroma, vec2(0.001), vec2(0.999))).r, sceneCol.r, 0.0, 64.0);
    float cB = sanitizeFloat(texture(uSceneTex, clamp(sampleUv - chroma, vec2(0.001), vec2(0.999))).b, sceneCol.b, 0.0, 64.0);
    sceneCol.r = max(0.0, cR + casDelta.r);
    sceneCol.b = max(0.0, cB + casDelta.b);
  }

  float flareAmt = clamp(uFlare, 0.0, 1.0);
  float storyDark = clamp(uStoryDark, 0.0, 1.0);
  float lanternLit = 1.0 - clamp(uStealthFactor, 0.0, 1.0);
  vec3 hdr = sanitizeHdr3(sceneCol, 64.0);
  if (uEnableBloom > 0.5) {
    vec3 bloomCol = sanitizeHdr3(texture(uBloomTex, sampleUv).rgb, 16.0);
    vec3 anamorphicCol = sanitizeHdr3(texture(uAnamorphicTex, sampleUv).rgb, 16.0);
    hdr += bloomCol * (uBloomStrength + 0.02 * uBass + flareAmt * 0.82)
         + anamorphicCol * (0.06 + 0.015 * uBass + flareAmt * 0.38);
    hdr += bloomCol * dropSparkle * 0.18;
  }

  // Smooth GPU Eye Adaptation / Auto-Exposure (keep unlit Story Mode alleys dark when stealth/off, but NEVER crush pixels illuminated by the player's lit lantern!)
  float adaptExp = sanitizeFloat(texture(uAdaptTex, vec2(0.5)).g, uExposure, 0.25, 2.50);
  float exposure = mix(uExposure, adaptExp, clamp(uEnableAutoExp, 0.0, 1.0));
  float hdrLum = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
  float litPixelMask = smoothstep(0.0035, 0.038, hdrLum) * lanternLit;
  float storyExpCap = uExposure * mix(0.98, 1.22, lanternLit);
  exposure = mix(exposure, min(exposure, storyExpCap), storyDark * mix(0.88, 0.24, litPixelMask));
  exposure *= (1.0 + 0.14 * litPixelMask * storyDark);
  exposure *= (1.0 + flareAmt * 0.92);

  // Additive linear-HDR magnesium flare optical burst BEFORE AgX (blazing golden-white core, zero flat grey wash!)
  if (flareAmt > 0.005) {
    float flareCore = exp(-r2 * 1.55);
    float flareHalo = exp(-r2 * 0.42);
    hdr += vec3(1.0, 0.93, 0.78) * (flareAmt * flareAmt * (0.025 * flareHalo + 0.24 * flareCore));
  }

  vec3 col = toneMapACES(hdr * exposure);

  // Midnight Chiaroscuro Color Grading: deep obsidian-moonlight shadows vs warm gilded-amber practicals!
  float dayF = clamp(uDaylight, 0.0, 1.0);
  float duskF = clamp(uDusk, 0.0, 1.0);
  float nightF = clamp(1.0 - (dayF + duskF), 0.0, 1.0);
  float dreadAmt = clamp(uDread, 0.0, 1.0);
  float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

  // Rich Midnight Shadow Toe: crushes muddy unlit grey fog into deep obsidian midnight blacks while protecting lantern/streetlamp-lit detail
  float localLightProtect = max(litPixelMask, smoothstep(0.032, 0.16, hdrLum));
  float unlitShadowZone = (1.0 - smoothstep(0.003, 0.052, luma)) * (1.0 - localLightProtect * 0.86) * nightF * (1.0 - uIndoor * 0.45);
  col *= mix(1.0, 0.68, unlitShadowZone);

  vec3 nightShadowTint = mix(vec3(0.85, 0.93, 1.13), vec3(0.94, 0.95, 1.03), uIndoor);
  vec3 duskShadowTint = mix(vec3(0.88, 0.94, 1.11), vec3(0.96, 0.96, 1.02), uIndoor);
  vec3 shadowTint = mix(mix(nightShadowTint, duskShadowTint, duskF), vec3(0.92, 0.97, 1.06), dayF);
  vec3 highlightTint = mix(mix(vec3(1.06, 0.992, 0.90), vec3(1.09, 0.98, 0.86), duskF), vec3(1.04, 1.01, 0.95), dayF);
  col *= mix(shadowTint, highlightTint, smoothstep(0.05, 0.68, luma));

  // Filmic midtone tactile contrast while protecting lantern-lit shadow/cobble detail from toe crush
  float filmicSCurve = mix(0.16, 0.19, duskF) * (1.0 - 0.44 * localLightProtect);
  col = mix(col, col * col * (3.0 - 2.0 * col), filmicSCurve);
  float l2 = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float litProtect = max(smoothstep(0.018, 0.16, l2) * lanternLit, localLightProtect * 0.65);
  float baseSat = mix(mix(0.93, 1.05, duskF), 1.05, dayF);
  float satFactor = mix(baseSat, baseSat * 0.68, dreadAmt * (1.0 - 0.55 * litProtect));
  col = mix(vec3(l2), col, satFactor);

  // Gentle natural optical cos^4 lens vignette
  float vigStrength = mix(mix(0.30, 0.22, duskF), 0.14, dayF) * (1.0 - 0.52 * litProtect);
  float optFalloff = safePow(clamp(r2 * 0.56, 0.0, 1.25), 1.42);
  float vignette = 1.0 - vigStrength * clamp(optFalloff, 0.0, 0.92);
  col *= vignette;

  // Story Mode Darkness Dread: claustrophobic narrowing vignette (never crushes road/props actively illuminated by player's lit lantern!)
  float effDread = dreadAmt * (1.0 - 0.72 * litProtect);
  if (effDread > 0.005) {
    float dPulse = clamp(uDreadPulse, 0.0, 1.0);
    float radNorm = sqrt(r2);
    float dreadOuter = mix(0.96, mix(0.56, 0.74, lanternLit), effDread) - dPulse * 0.05 * effDread;
    float dreadInner = dreadOuter * mix(0.44, 0.62, lanternLit);
    float dreadVig = smoothstep(dreadInner, dreadOuter + 0.34, radNorm);
    float edgeDark = clamp(dreadVig * (0.52 + 0.28 * effDread + 0.16 * dPulse), 0.0, 0.88);
    col *= (1.0 - edgeDark * effDread);
    col = mix(col, col * vec3(0.76, 0.82, 0.96), dreadVig * effDread * (0.30 + 0.24 * dPulse));
  }

  // X Lantern-Off Stealth: dark-cyan peripheral focus vignette & low-light stealth shadow pull
  if (uStealthFactor > 0.01) {
    float sEdge = smoothstep(0.24, 1.38, r2);
    float sAmt = clamp(uStealthFactor, 0.0, 1.0);
    col *= 1.0 - sEdge * 0.54 * sAmt;
    float sl = dot(col, vec3(0.2126, 0.7152, 0.0722));
    vec3 cyanMood = mix(vec3(sl * 0.78, sl * 0.98, sl * 1.18), col * vec3(0.76, 0.96, 1.15), 0.70);
    col = mix(col, cyanMood, sEdge * 0.66 * sAmt);
  }

  if (spyActive > 0.01) {
    // Circular brass-eyepiece optical vignette, bezel, subtle reticle & azimuth ticks
    float lensFalloff = 1.0 - 0.56 * smoothstep(0.46, 0.81, spyR);
    col *= mix(1.0, lensFalloff, spyActive);

    // Fine optical crosshair with open center + azimuth tick marks (scaled to native Retina output pixel size!)
    float pxScale = max(uOutTexelSize.y * 2.1, 0.0011);
    float ax = abs(spyP.x);
    float ay = abs(spyP.y);
    float hLine = (1.0 - smoothstep(pxScale * 0.55, pxScale * 1.4, ay)) * step(0.028, ax) * step(ax, 0.28);
    float vLine = (1.0 - smoothstep(pxScale * 0.55, pxScale * 1.4, ax)) * step(0.028, ay) * step(ay, 0.28);
    float tickStep = 0.06;
    float hTickFrac = abs(fract(ax / tickStep + 0.5) - 0.5) * tickStep;
    float vTickFrac = abs(fract(ay / tickStep + 0.5) - 0.5) * tickStep;
    float hTicks = (1.0 - smoothstep(pxScale * 0.5, pxScale * 1.35, hTickFrac)) * (1.0 - smoothstep(0.006, 0.012, ay)) * step(0.05, ax) * step(ax, 0.26);
    float vTicks = (1.0 - smoothstep(pxScale * 0.5, pxScale * 1.35, vTickFrac)) * (1.0 - smoothstep(0.006, 0.012, ax)) * step(0.05, ay) * step(ay, 0.26);
    float centerRing = exp(-safeSq((spyR - 0.028) / (pxScale * 1.25))) * 0.72;
    float ang = safeAtan2(spyP.y, spyP.x);
    float azTick = safePow(max(0.0, cos(ang * 18.0)), 32.0) * smoothstep(0.72, 0.74, spyR) * (1.0 - smoothstep(0.765, 0.78, spyR));
    float reticleMask = clamp(max(max(hLine, vLine), max(max(hTicks, vTicks), max(centerRing, azTick))), 0.0, 1.0);
    float insideLens = 1.0 - smoothstep(0.785, 0.805, spyR);
    col = mix(col, vec3(0.78, 0.66, 0.42), reticleMask * insideLens * 0.34 * spyActive);

    // Dark brass bezel (r > 0.80) + soft tarnished brass optical rim
    float bezelMask = smoothstep(0.785, 0.822, spyR);
    float innerRim = exp(-safeSq((spyR - 0.802) / 0.011));
    float outerRim = exp(-safeSq((spyR - 0.846) / 0.008)) * 0.36;
    vec2 rimDir = spyP / max(spyR, 1e-4);
    float rimSpec = 0.52 + 0.48 * clamp(dot(rimDir, vec2(-0.52, 0.85)), -0.35, 1.0);
    vec3 brassBevel = vec3(0.36, 0.25, 0.10) * rimSpec;
    vec3 bezelCol = vec3(0.008, 0.006, 0.004) + brassBevel * (innerRim * 0.78 + outerRim * 0.48);
    col = mix(col, bezelCol, bezelMask * spyActive);
    col += brassBevel * (innerRim * 0.28 * (1.0 - bezelMask) * spyActive);
  }

  vec3 srgbCol = safePow3(sanitizeHdr3(col, 1.0), vec3(1.0 / 2.2));
  float bloodDrive = clamp(max(uAdrenalinePulse * 0.68, max(terrorProx * 0.58, terrorInj)), 0.0, 1.0);
  if (bloodDrive > 0.005) {
    // Clean, subtle pulsing crimson heartbeat rim strictly at the outer screen perimeter (0 diagonal streaks, 0 center wash!)
    float pulseFreq = mix(6.2, 8.2, clamp(terrorProx * 0.65 + uAdrenalinePulse * 0.35, 0.0, 1.0));
    float beatWave = safePow(0.5 + 0.5 * sin(uTime * pulseFreq), 1.75);
    float pulseBeat = 0.52 + 0.48 * beatWave;
    float edgeZone = smoothstep(0.86, 1.76, r2);
    float outerRim = smoothstep(1.02, 1.88, r2);
    float rimPulse = bloodDrive * pulseBeat;
    srgbCol *= 1.0 - edgeZone * 0.22 * rimPulse;
    vec3 crimsonRim = mix(vec3(0.22, 0.016, 0.020), vec3(0.34, 0.020, 0.024), terrorInj);
    srgbCol = mix(srgbCol, crimsonRim, clamp((edgeZone * 0.16 + outerRim * 0.28) * rimPulse, 0.0, 0.40));
  }
  float srgbLuma = dot(srgbCol, vec3(0.2126, 0.7152, 0.0722));
  float darkDitherBoost = mix(1.68, 0.85, smoothstep(0.03, 0.20, srgbLuma));
  // Dual-tap silver-halide luminance-weighted micro film grain + 3-channel triangular IGN anti-banding dither in dark midnight fog
  vec2 grainSeed = gl_FragCoord.xy + vec2(fract(uTime * 11.3) * 73.0, fract(uTime * 7.1) * 41.0);
  float gTri = (hash21(grainSeed) + hash21(grainSeed + vec2(19.7, 47.3))) * 0.5 - 0.5;
  float grainEnv = mix(1.28, 0.48, smoothstep(0.04, 0.62, srgbLuma)) * (1.0 - smoothstep(0.86, 0.99, srgbLuma) * 0.65);
  float grain = gTri * 0.0115 * grainEnv;
  float ign0 = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float ign1 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(17.0, 31.0), vec2(0.06711056, 0.00583715))));
  float ign2 = fract(52.9829189 * fract(dot(gl_FragCoord.xy + vec2(37.0, 11.0), vec2(0.06711056, 0.00583715))));
  vec3 triDither = vec3(ign0 + ign1 - 1.0, ign1 + ign2 - 1.0, ign2 + ign0 - 1.0) * (1.35 / 255.0) * darkDitherBoost;
  col = srgbCol + grain + triDither;

  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

  // ---------------------------------------------------------------------------
  // Geometry & Instanced Particle Builders
  // ---------------------------------------------------------------------------
  function setupWorldVAO(gl, vbo) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, VERTEX_STRIDE, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, VERTEX_STRIDE, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, VERTEX_STRIDE, 24);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 2, gl.FLOAT, false, VERTEX_STRIDE, 40);
    gl.enableVertexAttribArray(4);
    gl.vertexAttribPointer(4, 2, gl.FLOAT, false, VERTEX_STRIDE, 48);
    gl.enableVertexAttribArray(5);
    gl.vertexAttribPointer(5, 4, gl.FLOAT, false, VERTEX_STRIDE, 56);

    gl.bindVertexArray(null);
    return vao;
  }

  function concatFloat32(a, b) {
    const la = a instanceof Float32Array ? a.length : 0;
    const lb = b instanceof Float32Array ? b.length : 0;
    if (la === 0) return b instanceof Float32Array ? b : new Float32Array(0);
    if (lb === 0) return a;
    const out = new Float32Array(la + lb);
    out.set(a, 0);
    out.set(b, la);
    return out;
  }

  function bindSamplersOnce(gl, progObj, bindings) {
    gl.useProgram(progObj.prog);
    const u = progObj.u;
    for (let i = 0; i < bindings.length; i += 2) {
      const name = bindings[i];
      const unit = bindings[i + 1];
      if (u[name] !== null && u[name] !== undefined) {
        gl.uniform1i(u[name], unit);
      }
    }
  }

  function chunkStaticVerts(src, cellSize) {
    if (!(src instanceof Float32Array) || src.length < VERTEX_FLOATS * 3) {
      return { verts: src, chunks: null };
    }
    const triFloats = VERTEX_FLOATS * 3;
    const triCount = (src.length / triFloats) | 0;
    const buckets = new Map();
    const bucketList = [];
    const triBucketIdx = new Int32Array(triCount);
    const twoPi = Math.PI * 2.0;

    for (let t = 0; t < triCount; t++) {
      const o = t * triFloats;
      const cx = (src[o] + src[o + VERTEX_FLOATS] + src[o + VERTEX_FLOATS * 2]) / 3.0;
      const cz = (src[o + 2] + src[o + VERTEX_FLOATS + 2] + src[o + VERTEX_FLOATS * 2 + 2]) / 3.0;
      let key;
      if (Math.hypot(cx, cz) > 700.0) {
        const sector = Math.floor(((Math.atan2(cz, cx) + Math.PI) / twoPi) * 8) & 7;
        key = 'sky_' + sector;
      } else {
        const gx = Math.floor(cx / cellSize);
        const gz = Math.floor(cz / cellSize);
        key = gx + '_' + gz;
      }
      let bIdx = buckets.get(key);
      if (bIdx === undefined) {
        bIdx = bucketList.length;
        buckets.set(key, bIdx);
        bucketList.push({
          tris: 0,
          startVert: 0,
          writeFloat: 0,
          minX: 1e9, minY: 1e9, minZ: 1e9,
          maxX: -1e9, maxY: -1e9, maxZ: -1e9
        });
      }
      bucketList[bIdx].tris++;
      triBucketIdx[t] = bIdx;
    }

    const out = new Float32Array(triCount * triFloats);
    let vertCursor = 0;
    for (let i = 0; i < bucketList.length; i++) {
      const b = bucketList[i];
      b.startVert = vertCursor;
      b.writeFloat = vertCursor * VERTEX_FLOATS;
      vertCursor += b.tris * 3;
    }

    for (let t = 0; t < triCount; t++) {
      const b = bucketList[triBucketIdx[t]];
      const srcOff = t * triFloats;
      const dstOff = b.writeFloat;
      out.set(src.subarray(srcOff, srcOff + triFloats), dstOff);
      b.writeFloat = dstOff + triFloats;
      for (let v = 0; v < 3; v++) {
        const vo = srcOff + v * VERTEX_FLOATS;
        const vx = src[vo], vy = src[vo + 1], vz = src[vo + 2];
        if (vx < b.minX) b.minX = vx;
        if (vx > b.maxX) b.maxX = vx;
        if (vy < b.minY) b.minY = vy;
        if (vy > b.maxY) b.maxY = vy;
        if (vz < b.minZ) b.minZ = vz;
        if (vz > b.maxZ) b.maxZ = vz;
      }
    }

    const chunks = new Array(bucketList.length);
    for (let i = 0; i < bucketList.length; i++) {
      const b = bucketList[i];
      chunks[i] = {
        start: b.startVert,
        count: b.tris * 3,
        min: [b.minX, b.minY, b.minZ],
        max: [b.maxX, b.maxY, b.maxZ]
      };
    }
    return { verts: out, chunks };
  }

  function createStaticMesh(gl, data) {
    const arr = data instanceof Float32Array ? data : new Float32Array(0);
    const vertCount = Math.floor(arr.length / VERTEX_FLOATS);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    const vao = setupWorldVAO(gl, vbo);
    return { vbo, vao, vertCount };
  }

  function destroyStaticMesh(gl, mesh) {
    if (!mesh) return;
    if (mesh.vao) gl.deleteVertexArray(mesh.vao);
    if (mesh.vbo) gl.deleteBuffer(mesh.vbo);
  }

  function createWaterGrid(gl, segs, halfExtent) {
    const verts = [];
    // Non-uniform camera-warped grid: dense <1m triangles near camera, smoothly expanding to +/-halfExtent!
    const warp = (t) => {
      const u = t * 2.0 - 1.0;
      return u * (0.12 + 0.88 * u * u) * halfExtent;
    };
    for (let iz = 0; iz < segs; iz++) {
      const z0 = warp(iz / segs);
      const z1 = warp((iz + 1) / segs);
      for (let ix = 0; ix < segs; ix++) {
        const x0 = warp(ix / segs);
        const x1 = warp((ix + 1) / segs);
        // Upward-facing (+Y) CCW winding
        verts.push(x0, z0, x0, z1, x1, z1, x0, z0, x1, z1, x1, z0);
      }
    }
    const f32 = new Float32Array(verts);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STATIC_DRAW);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount: f32.length / 2 };
  }

  function createOuterLagoonRing(gl, innerHalf, outerHalf, rings, sectors) {
    const verts = [];
    for (let r = 0; r < rings; r++) {
      const t0 = r / rings;
      const t1 = (r + 1) / rings;
      const e0 = innerHalf + (outerHalf - innerHalf) * (t0 * t0);
      const e1 = innerHalf + (outerHalf - innerHalf) * (t1 * t1);
      for (let s = 0; s < sectors; s++) {
        const a0 = (s / sectors) * Math.PI * 2.0;
        const a1 = ((s + 1) / sectors) * Math.PI * 2.0;
        // Project onto square perimeter for seamless alignment with square waterGrid & 3,200m lagoon skirt
        const sq = (rad, ang) => {
          const cx = Math.cos(ang), cz = Math.sin(ang);
          const m = Math.max(Math.abs(cx), Math.abs(cz), 1e-4);
          return [(cx / m) * rad, (cz / m) * rad];
        };
        const p00 = sq(e0, a0);
        const p10 = sq(e1, a0);
        const p11 = sq(e1, a1);
        const p01 = sq(e0, a1);
        // Upward-facing (+Y) CCW winding
        verts.push(p00[0], p00[1], p10[0], p10[1], p11[0], p11[1], p00[0], p00[1], p11[0], p11[1], p01[0], p01[1]);
      }
    }
    const f32 = new Float32Array(verts);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, f32, gl.STATIC_DRAW);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount: f32.length / 2 };
  }

  function createConeMesh(gl, sides) {
    const verts = [];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Outward-facing CCW winding in (right, axis, up) basis
      verts.push(c0, 0, s0, c1, 1, s1, c1, 0, s1, c0, 0, s0, c0, 1, s0, c1, 1, s1);
    }
    const meshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_CONES * 12 * 4, gl.DYNAMIC_DRAW);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 48, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, 32);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
    return { vao, meshBuf, instBuf, vertCount: verts.length / 3 };
  }

  function createQuadVBO(gl, centered) {
    const data = centered
      ? new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1])
      : new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return buf;
  }

  function createGuidingTrailResources(gl) {
    // 1. Dynamic Catmull-Rom Golden Wind-Ribbon (up to 96 spine samples -> 192 strip vertices, 10 floats/vert)
    const maxSamples = 96;
    const maxRibbonVerts = maxSamples * 2;
    const ribbonFloats = new Float32Array(maxRibbonVerts * 10);
    const ribbonBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
    gl.bufferData(gl.ARRAY_BUFFER, ribbonFloats.byteLength, gl.DYNAMIC_DRAW);
    const ribbonVao = gl.createVertexArray();
    gl.bindVertexArray(ribbonVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbonBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    gl.bindVertexArray(null);

    // 2. 48 Floating Golden Firefly-Motes gliding along the spline (zero-GC preallocated buffers)
    const maxMotes = 48;
    const moteQuadBuf = createQuadVBO(gl, true);
    const moteInstData = new Float32Array(maxMotes * 8);
    const moteInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, moteInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, moteInstData.byteLength, gl.DYNAMIC_DRAW);
    const moteVao = gl.createVertexArray();
    gl.bindVertexArray(moteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, moteQuadBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, moteInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);

    // 3. Static World Quest Beacon Mesh (tapered golden pillar + rotating 3D diamond + pulsing ground ring)
    const bv = [];
    const pushBV = (px, py, pz, nx, ny, nz, kind, frac, extra) => {
      bv.push(px, py, pz, nx, ny, nz, kind, frac, extra);
    };
    const pushBTri = (a, b, c) => {
      pushBV(a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7], a[8]);
      pushBV(b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8]);
      pushBV(c[0], c[1], c[2], c[3], c[4], c[5], c[6], c[7], c[8]);
    };
    const pSegs = 16;
    const pRings = 5;
    for (let r = 0; r < pRings; r++) {
      const y0 = r / pRings;
      const y1 = (r + 1) / pRings;
      const rad0 = 0.64 * (1.0 - y0 * 0.72);
      const rad1 = 0.64 * (1.0 - y1 * 0.72);
      for (let s = 0; s < pSegs; s++) {
        const a0 = (s / pSegs) * Math.PI * 2;
        const a1 = ((s + 1) / pSegs) * Math.PI * 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0);
        const c1 = Math.cos(a1), s1 = Math.sin(a1);
        const v00 = [c0 * rad0, y0, s0 * rad0, c0, 0.0, s0, 0.0, y0, a0];
        const v10 = [c1 * rad0, y0, s1 * rad0, c1, 0.0, s1, 0.0, y0, a1];
        const v01 = [c0 * rad1, y1, s0 * rad1, c0, 0.0, s0, 0.0, y1, a0];
        const v11 = [c1 * rad1, y1, s1 * rad1, c1, 0.0, s1, 0.0, y1, a1];
        pushBTri(v00, v10, v11);
        pushBTri(v00, v11, v01);
      }
    }
    // 8-sided faceted golden diamond sigil (kind = 1.0)
    const dSegs = 8;
    const dRad = 0.34;
    const dHalfH = 0.56;
    for (let s = 0; s < dSegs; s++) {
      const a0 = (s / dSegs) * Math.PI * 2;
      const a1 = ((s + 1) / dSegs) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const nx = Math.cos(am) * 0.85, nz = Math.sin(am) * 0.85;
      pushBTri([0, dHalfH, 0, nx, 0.52, nz, 1.0, 1.0, am], [c0 * dRad, 0, s0 * dRad, nx, 0.52, nz, 1.0, 0.5, a0], [c1 * dRad, 0, s1 * dRad, nx, 0.52, nz, 1.0, 0.5, a1]);
      pushBTri([0, -dHalfH, 0, nx, -0.52, nz, 1.0, 0.0, am], [c1 * dRad, 0, s1 * dRad, nx, -0.52, nz, 1.0, 0.5, a1], [c0 * dRad, 0, s0 * dRad, nx, -0.52, nz, 1.0, 0.5, a0]);
    }
    // Concentric ground halo ring (kind = 2.0)
    const rSegs = 24;
    const rIn = 0.82;
    const rOut = 1.42;
    for (let s = 0; s < rSegs; s++) {
      const a0 = (s / rSegs) * Math.PI * 2;
      const a1 = ((s + 1) / rSegs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);
      const vi0 = [c0 * rIn, 0.0, s0 * rIn, 0.0, 1.0, 0.0, 2.0, 0.0, a0];
      const vo0 = [c0 * rOut, 0.0, s0 * rOut, 0.0, 1.0, 0.0, 2.0, 1.0, a0];
      const vi1 = [c1 * rIn, 0.0, s1 * rIn, 0.0, 1.0, 0.0, 2.0, 0.0, a1];
      const vo1 = [c1 * rOut, 0.0, s1 * rOut, 0.0, 1.0, 0.0, 2.0, 1.0, a1];
      pushBTri(vi0, vo0, vo1);
      pushBTri(vi0, vo1, vi1);
    }
    const beaconData = new Float32Array(bv);
    const beaconBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, beaconBuf);
    gl.bufferData(gl.ARRAY_BUFFER, beaconData, gl.STATIC_DRAW);
    const beaconVao = gl.createVertexArray();
    gl.bindVertexArray(beaconVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, beaconBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
    gl.bindVertexArray(null);

    return {
      maxSamples,
      maxMotes,
      ribbonVao,
      ribbonBuf,
      ribbonFloats,
      spinePts: new Float32Array(maxSamples * 4), // x, y, z, arcDist
      moteVao,
      moteInstBuf,
      moteInstData,
      beaconVao,
      beaconVertCount: beaconData.length / 9
    };
  }

  function buildParticleSystems(gl, waterY, eaveDripSpans) {
    const rng = makeRng(20051101);
    const quadCentered = createQuadVBO(gl, true);
    const quadStreak = createQuadVBO(gl, false);

    // 1. Ground-Hugging Volumetric Mist Clouds (200 max, partitioned across Canal, Cemetery, Woods, Conservatory, Harbor & Plaza!)
    const maxMist = 200;
    const mistData = new Float32Array(maxMist * 8);
    const canalFn = typeof NOCTURNE.canalCenterX === 'function' ? NOCTURNE.canalCenterX : null;
    const walkFn = typeof NOCTURNE.getWalkableHeight === 'function' ? NOCTURNE.getWalkableHeight : null;
    const lmsRaw = NOCTURNE.LANDMARKS;
    const lms = {};
    if (Array.isArray(lmsRaw)) {
      for (let li = 0; li < lmsRaw.length; li++) {
        if (lmsRaw[li] && lmsRaw[li].id) lms[lmsRaw[li].id] = lmsRaw[li];
      }
    } else if (lmsRaw && typeof lmsRaw === 'object') {
      Object.assign(lms, lmsRaw);
    }
    const cemAnchor = NOCTURNE.CEMETERY_POS || (lms.cemetery ? [lms.cemetery.x, lms.cemetery.y || 38.0, lms.cemetery.z] : [326.0, 38.0, -318.0]);
    const woodsAnchor = lms.woods ? [lms.woods.x, lms.woods.z] : [245.0, 185.0];
    const consBounds = NOCTURNE.CONSERVATORY_BOUNDS;
    const consAnchor = consBounds ? [consBounds.cx, consBounds.cz] : (lms.conservatory ? [lms.conservatory.x, lms.conservatory.z] : [-50.0, -265.0]);
    const harborAnchor = lms.harbor ? [lms.harbor.x, lms.harbor.z] : [-238.0, 292.0];
    const plazaAnchor = lms.plaza ? [lms.plaza.x, lms.plaza.z] : [0.0, 42.0];
    const pianoAnchor = NOCTURNE.PIANO_POS || (lms.piano ? [lms.piano.x, 2.09, lms.piano.z] : [140.0, 2.09, -90.0]);
    const canalSpanZ = NOCTURNE.WORLD_BOUNDS >= 400 ? 380.0 : 195.0;
    const bridgeZs = (Array.isArray(NOCTURNE.BRIDGES) && NOCTURNE.BRIDGES.length > 0)
      ? NOCTURNE.BRIDGES.map(function (b) { return b && typeof b.z === 'number' ? b.z : 0.0; })
      : [-240.0, -80.0, 10.0, 170.0];
    // Interleaved schedule ensures EVERY quality preset (medium=120, high=168, ultra=200) populates all zones!
    const zonePattern = [
      'canal', 'canal', 'canal', 'cemetery', 'woods',
      'conservatory', 'harbor', 'canal', 'plaza', 'piano'
    ];

    for (let i = 0; i < maxMist; i++) {
      const o = i * 8;
      const zone = zonePattern[i % zonePattern.length];
      let kind = 0, x = 0, y = 0, z = 0, sz = 16;
      if (zone === 'canal') {
        if ((i % 7) === 0) {
          const bz = bridgeZs[(i / 7 | 0) % bridgeZs.length];
          z = bz + (rng() * 2 - 1) * 14.0;
        } else {
          z = (rng() * 2 - 1) * canalSpanZ;
        }
        const cx = canalFn ? canalFn(z) : -72.0;
        x = cx + (rng() * 2 - 1) * 18.0;
        y = waterY + 0.30 + rng() * 1.10;
        sz = 12.5 + rng() * 12.5;
      } else if (zone === 'cemetery') {
        const ang = rng() * Math.PI * 2;
        const r = 5.0 + rng() * 28.0;
        x = cemAnchor[0] + Math.cos(ang) * r;
        z = cemAnchor[2] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : (cemAnchor[1] || 24.0);
        y = gh + 0.45 + rng() * 1.75;
        sz = 14.0 + rng() * 13.0;
      } else if (zone === 'woods') {
        const ang = rng() * Math.PI * 2;
        const r = 6.0 + rng() * 32.0;
        x = woodsAnchor[0] + Math.cos(ang) * r;
        z = woodsAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 1.5;
        y = gh + 0.45 + rng() * 1.65;
        sz = 14.0 + rng() * 12.0;
      } else if (zone === 'conservatory') {
        const ang = rng() * Math.PI * 2;
        const r = 8.0 + rng() * 26.0;
        x = consAnchor[0] + Math.cos(ang) * r;
        z = consAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 0.4;
        y = gh + 0.35 + rng() * 1.45;
        sz = 13.0 + rng() * 11.5;
      } else if (zone === 'harbor') {
        const ang = rng() * Math.PI * 2;
        const r = 6.0 + rng() * 34.0;
        x = harborAnchor[0] + Math.cos(ang) * r;
        z = harborAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : waterY;
        y = Math.max(waterY + 0.35, gh + 0.25) + rng() * 1.25;
        sz = 14.0 + rng() * 13.0;
      } else if (zone === 'piano') {
        kind = 1;
        const ang = rng() * Math.PI * 2;
        const r = 8.0 + rng() * 20.0;
        x = pianoAnchor[0] + Math.cos(ang) * r;
        z = pianoAnchor[2] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 0.6;
        y = gh + 0.55 + rng() * 1.85;
        sz = 13.5 + rng() * 11.0;
      } else {
        const ang = rng() * Math.PI * 2;
        const r = 16.0 + rng() * 52.0;
        x = plazaAnchor[0] + Math.cos(ang) * r;
        z = plazaAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 0.0;
        y = gh + 0.8 + rng() * 2.2;
        sz = 15.0 + rng() * 13.0;
      }
      mistData[o] = x; mistData[o + 1] = y; mistData[o + 2] = z; mistData[o + 3] = sz;
      mistData[o + 4] = rng() * 6.283; mistData[o + 5] = 0.14 + rng() * 0.22;
      mistData[o + 6] = kind; mistData[o + 7] = 0.65 + rng() * 0.45;
    }
    const mistInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, mistInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, mistData, gl.STATIC_DRAW);
    const mistVao = gl.createVertexArray();
    gl.bindVertexArray(mistVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadCentered);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, mistInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    // 2. 18,000 Slanted November Rain Streaks
    const maxRain = 18000;
    const rainData = new Float32Array(maxRain * 4);
    for (let i = 0; i < maxRain * 4; i++) rainData[i] = rng();
    const rainInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rainInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, rainData, gl.STATIC_DRAW);
    const rainVao = gl.createVertexArray();
    gl.bindVertexArray(rainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadStreak);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, rainInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);

    // 3. 2,800 Ground Rain-Splash Micro-Rings
    const maxSplash = 2800;
    const splashData = new Float32Array(maxSplash * 4);
    for (let i = 0; i < maxSplash * 4; i++) splashData[i] = rng();
    const splashInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, splashInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, splashData, gl.STATIC_DRAW);
    const splashVao = gl.createVertexArray();
    gl.bindVertexArray(splashVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadCentered);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, splashInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);

    // 4. 5,000 Delicate 3D Tumbling White Rose Petals
    const maxPetals = 5000;
    const petalData = new Float32Array(maxPetals * 8);
    for (let i = 0; i < maxPetals; i++) {
      const o = i * 8;
      let cid = 0;
      if (i < 1600) cid = 0;
      else if (i < 2900) cid = 1;
      else if (i < 3650) cid = 2;
      else if (i < 4300) cid = 3;
      else cid = 4;

      petalData[o]     = rng();
      petalData[o + 1] = rng();
      petalData[o + 2] = rng();
      petalData[o + 3] = 0.042 + rng() * 0.040;
      petalData[o + 4] = rng();
      petalData[o + 5] = cid === 1 ? (4.4 + rng() * 14.0) : (4.2 + rng() * 16.5);
      petalData[o + 6] = cid;
      petalData[o + 7] = rng();
    }
    const petalInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, petalInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, petalData, gl.STATIC_DRAW);
    const petalVao = gl.createVertexArray();
    gl.bindVertexArray(petalVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadCentered);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, petalInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    // 5. 2,500 Glowing Golden Candle Embers & Chopin Silver-Blue Harmonic Motes
    const maxEmbers = 2500;
    const emberData = new Float32Array(maxEmbers * 8);
    for (let i = 0; i < maxEmbers; i++) {
      const o = i * 8;
      let kind = 0;
      if (i < 950) kind = 0;
      else if (i < 1650) kind = 1;
      else if (i < 2100) kind = 2;
      else kind = 3;

      emberData[o]     = rng();
      emberData[o + 1] = rng();
      emberData[o + 2] = rng();
      emberData[o + 3] = kind === 1 ? (0.045 + rng() * 0.065) : (0.032 + rng() * 0.052);
      emberData[o + 4] = rng();
      emberData[o + 5] = rng();
      emberData[o + 6] = kind;
      emberData[o + 7] = kind === 1 ? (0.6 + rng() * 4.5) : (2.2 + rng() * 11.5);
    }
    const emberInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, emberInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, emberData, gl.STATIC_DRAW);
    const emberVao = gl.createVertexArray();
    gl.bindVertexArray(emberVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadCentered);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, emberInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    // 6. Dedicated Eave & Balcony Drip Streams from staticWorld.eaveDripSpans
    let eaveDripVao = null;
    let eaveDripCount = 0;
    const spans = Array.isArray(eaveDripSpans) ? eaveDripSpans : [];
    if (spans.length > 0) {
      let totalLen = 0.0;
      const spanLens = new Float32Array(spans.length);
      for (let s = 0; s < spans.length; s++) {
        const sp = spans[s];
        const l = sp ? Math.hypot((sp.x1 || 0) - (sp.x0 || 0), (sp.z1 || 0) - (sp.z0 || 0)) : 0.0;
        spanLens[s] = l;
        totalLen += l;
      }
      if (totalLen > 0.1) {
        const maxDrips = Math.min(2800, Math.max(360, Math.floor(totalLen * 1.8)));
        const posSeedData = new Float32Array(maxDrips * 4);
        const metaData = new Float32Array(maxDrips * 2);
        let written = 0;
        for (let s = 0; s < spans.length && written < maxDrips; s++) {
          const sp = spans[s];
          if (!sp || spanLens[s] < 0.05) continue;
          const cnt = Math.max(1, Math.round((spanLens[s] / totalLen) * maxDrips));
          for (let j = 0; j < cnt && written < maxDrips; j++) {
            const u = (j + rng()) / cnt;
            const x = sp.x0 + (sp.x1 - sp.x0) * u;
            const z = sp.z0 + (sp.z1 - sp.z0) * u;
            const y = sp.y;
            const gh = walkFn ? walkFn(x, z) : waterY;
            const groundY = Math.max(waterY, Math.min(y - 0.6, gh));
            const pOff = written * 4;
            posSeedData[pOff]     = x;
            posSeedData[pOff + 1] = y;
            posSeedData[pOff + 2] = z;
            posSeedData[pOff + 3] = rng();
            const mOff = written * 2;
            metaData[mOff]     = groundY;
            metaData[mOff + 1] = rng();
            written++;
          }
        }
        eaveDripCount = written;
        if (eaveDripCount > 0) {
          const dripPosBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, dripPosBuf);
          gl.bufferData(gl.ARRAY_BUFFER, posSeedData.subarray(0, eaveDripCount * 4), gl.STATIC_DRAW);
          const dripMetaBuf = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, dripMetaBuf);
          gl.bufferData(gl.ARRAY_BUFFER, metaData.subarray(0, eaveDripCount * 2), gl.STATIC_DRAW);
          eaveDripVao = gl.createVertexArray();
          gl.bindVertexArray(eaveDripVao);
          gl.bindBuffer(gl.ARRAY_BUFFER, quadStreak);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, dripPosBuf);
          gl.enableVertexAttribArray(1);
          gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0);
          gl.vertexAttribDivisor(1, 1);
          gl.bindBuffer(gl.ARRAY_BUFFER, dripMetaBuf);
          gl.enableVertexAttribArray(2);
          gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 8, 0);
          gl.vertexAttribDivisor(2, 1);
        }
      }
    }

    // 7. 64 Volumetric Wind-Driven Rain-Curtain Sheets (24 camera-local mid/far ring + 40 plaza/canal/landmark squall veils)
    const maxCurtains = 64;
    const curtainData = new Float32Array(maxCurtains * 8);
    const curtainZones = ['camRing', 'canal', 'plaza', 'camRing', 'canal', 'cemetery', 'woods', 'harbor'];
    for (let i = 0; i < maxCurtains; i++) {
      const o = i * 8;
      const cz = curtainZones[i % curtainZones.length];
      let x = 0, y = 10.0, z = 0, w = 22.0, h = 22.0, kind = 1;
      if (cz === 'camRing') {
        kind = 0;
        x = rng();
        y = rng();
        z = rng();
        w = 18.0 + rng() * 14.0;
        h = 18.0 + rng() * 10.0;
      } else if (cz === 'canal') {
        z = (rng() * 2 - 1) * canalSpanZ;
        const cx = canalFn ? canalFn(z) : -72.0;
        x = cx + (rng() * 2 - 1) * 20.0;
        y = waterY + 9.5 + rng() * 5.0;
        w = 20.0 + rng() * 14.0;
        h = 20.0 + rng() * 8.0;
      } else if (cz === 'cemetery') {
        const ang = rng() * Math.PI * 2;
        const r = 10.0 + rng() * 34.0;
        x = cemAnchor[0] + Math.cos(ang) * r;
        z = cemAnchor[2] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : (cemAnchor[1] || 24.0);
        y = gh + 9.0 + rng() * 5.0;
        w = 20.0 + rng() * 12.0;
        h = 19.0 + rng() * 8.0;
      } else if (cz === 'woods') {
        const ang = rng() * Math.PI * 2;
        const r = 10.0 + rng() * 36.0;
        x = woodsAnchor[0] + Math.cos(ang) * r;
        z = woodsAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 1.5;
        y = gh + 9.0 + rng() * 5.0;
        w = 20.0 + rng() * 12.0;
        h = 19.0 + rng() * 8.0;
      } else if (cz === 'harbor') {
        const ang = rng() * Math.PI * 2;
        const r = 10.0 + rng() * 38.0;
        x = harborAnchor[0] + Math.cos(ang) * r;
        z = harborAnchor[1] + Math.sin(ang) * r;
        y = waterY + 9.5 + rng() * 5.0;
        w = 22.0 + rng() * 14.0;
        h = 20.0 + rng() * 8.0;
      } else {
        const ang = rng() * Math.PI * 2;
        const r = 18.0 + rng() * 58.0;
        x = plazaAnchor[0] + Math.cos(ang) * r;
        z = plazaAnchor[1] + Math.sin(ang) * r;
        const gh = walkFn ? Math.max(walkFn(x, z), waterY) : 0.0;
        y = gh + 9.5 + rng() * 5.5;
        w = 20.0 + rng() * 14.0;
        h = 20.0 + rng() * 8.0;
      }
      curtainData[o]     = x;
      curtainData[o + 1] = y;
      curtainData[o + 2] = z;
      curtainData[o + 3] = w;
      curtainData[o + 4] = rng();
      curtainData[o + 5] = h;
      curtainData[o + 6] = kind;
      curtainData[o + 7] = 0.62 + rng() * 0.38;
    }
    const rainCurtainInstBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, rainCurtainInstBuf);
    gl.bufferData(gl.ARRAY_BUFFER, curtainData, gl.STATIC_DRAW);
    const rainCurtainVao = gl.createVertexArray();
    gl.bindVertexArray(rainCurtainVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadCentered);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, rainCurtainInstBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
    return { mistVao, rainVao, rainCurtainVao, splashVao, petalVao, emberVao, eaveDripVao, eaveDripCount };
  }

  function createFallbackTex2D(gl, r, g, b, a) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, a]));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return tex;
  }

  function createFireMesh(gl) {
    // 3 crossed vertical planes (0, 60, 120 deg) + 1 camera-aligned ribbon (planeType = 3)
    const verts = [];
    const angles = [0.0, Math.PI / 3.0, (2.0 * Math.PI) / 3.0, 0.0];
    for (let p = 0; p < 4; p++) {
      const ang = angles[p];
      const pt = p;
      verts.push(
        -1, 0, ang, pt,
         1, 0, ang, pt,
         1, 1, ang, pt,
        -1, 0, ang, pt,
         1, 1, ang, pt,
        -1, 1, ang, pt
      );
    }
    const meshBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);

    const instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, MAX_FIRES * 8 * 4, gl.DYNAMIC_DRAW);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    gl.bindBuffer(gl.ARRAY_BUFFER, meshBuf);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
    return { vao, meshBuf, instBuf, vertCount: verts.length / 4 };
  }

  function createEpitaphTexture(gl) {
    if (typeof document === 'undefined') {
      return createFallbackTex2D(gl, 84, 64, 38, 255);
    }
    const W = 1024;
    const H = 512;
    const cvs = document.createElement('canvas');
    cvs.width = W;
    cvs.height = H;
    const ctx = cvs.getContext('2d');
    if (!ctx) return createFallbackTex2D(gl, 84, 64, 38, 255);

    // 1. Patinated aged bronze bed
    const bgGrad = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, W * 0.65);
    bgGrad.addColorStop(0.0, '#3a2b1c');
    bgGrad.addColorStop(0.55, '#271d13');
    bgGrad.addColorStop(1.0, '#16100a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle brushed bronze & verdigris patina streaks
    const rng = makeRng(18491107);
    for (let i = 0; i < 420; i++) {
      const y = rng() * H;
      const len = 40 + rng() * 240;
      const x = rng() * W;
      ctx.strokeStyle = rng() > 0.25 ? 'rgba(205, 168, 108, 0.035)' : 'rgba(64, 106, 92, 0.045)';
      ctx.lineWidth = 1 + rng() * 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y + (rng() - 0.5) * 3);
      ctx.stroke();
    }

    // 2. Ornate double-filigree bronze/gold-leaf border
    ctx.strokeStyle = 'rgba(226, 186, 112, 0.85)';
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.strokeStyle = 'rgba(182, 140, 74, 0.62)';
    ctx.lineWidth = 2;
    ctx.strokeRect(38, 38, W - 76, H - 76);

    // Corner Victorian rosettes & scrollwork
    const corners = [
      [54, 54, 1, 1],
      [W - 54, 54, -1, 1],
      [54, H - 54, 1, -1],
      [W - 54, H - 54, -1, -1]
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sx, sy);
      ctx.strokeStyle = 'rgba(235, 198, 128, 0.82)';
      ctx.lineWidth = 2.4;
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * 10, Math.sin(a) * 10, 7, 3.5, a, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#e8c47a';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(22, -12);
      ctx.bezierCurveTo(46, -12, 54, 4, 78, 0);
      ctx.moveTo(-12, 22);
      ctx.bezierCurveTo(-12, 46, 4, 54, 0, 78);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Central top white-rose wreath & laurel crest
    const rx = W * 0.5;
    const ry = 112;
    ctx.save();
    ctx.translate(rx, ry);
    // Curved laurel sprigs flanking the rose
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(218, 178, 102, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(side * 34, 8);
      ctx.quadraticCurveTo(side * 96, 16, side * 144, -14);
      ctx.stroke();
      for (let l = 0; l < 5; l++) {
        const lx = side * (46 + l * 21);
        const ly = 8 - l * 3.5;
        ctx.fillStyle = 'rgba(222, 184, 110, 0.78)';
        ctx.beginPath();
        ctx.ellipse(lx, ly - 8, 9, 4, side * (-0.55), 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(lx + side * 4, ly + 8, 8, 3.8, side * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Multi-petal engraved white rose emblem
    for (let ring = 2; ring >= 0; ring--) {
      const count = 8 + ring * 2;
      const rad = 10 + ring * 10;
      for (let p = 0; p < count; p++) {
        const a = (p / count) * Math.PI * 2 + ring * 0.35;
        ctx.fillStyle = ring === 0 ? '#fff6e0' : (ring === 1 ? '#edd6a4' : '#d5b272');
        ctx.strokeStyle = 'rgba(38, 26, 14, 0.7)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(Math.cos(a) * rad * 0.65, Math.sin(a) * rad * 0.65, 9 + ring * 2, 5.5 + ring, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.fillStyle = '#fff9eb';
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 4. Engraved gold-leaf memorial lines with bevel shadow
    const drawEngravedText = (text, x, y, font, fill, strokeW) => {
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(10, 6, 3, 0.92)';
      ctx.fillText(text, x + 2, y + 2.5);
      ctx.fillStyle = 'rgba(255, 238, 194, 0.32)';
      ctx.fillText(text, x - 0.8, y - 0.8);
      ctx.fillStyle = fill;
      ctx.fillText(text, x, y);
      if (strokeW > 0) {
        ctx.strokeStyle = 'rgba(255, 240, 200, 0.25)';
        ctx.lineWidth = strokeW;
        ctx.strokeText(text, x, y);
      }
    };

    drawEngravedText(
      'IN MEMORIAM · NOCTURNE IN E♭ MINOR · CHOPIN OP. 9',
      W * 0.5,
      208,
      '600 28px "Cinzel", "Times New Roman", "Georgia", serif',
      '#f1ce88',
      0.5
    );

    // Ornamental divider line
    ctx.strokeStyle = 'rgba(226, 186, 112, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(140, 250);
    ctx.lineTo(W * 0.5 - 24, 250);
    ctx.moveTo(W * 0.5 + 24, 250);
    ctx.lineTo(W - 140, 250);
    ctx.stroke();
    ctx.fillStyle = '#f3d292';
    ctx.beginPath();
    ctx.moveTo(W * 0.5, 242);
    ctx.lineTo(W * 0.5 + 10, 250);
    ctx.lineTo(W * 0.5, 258);
    ctx.lineTo(W * 0.5 - 10, 250);
    ctx.closePath();
    ctx.fill();

    drawEngravedText(
      '十一月的夜曲未央 · 纯白玫瑰长眠于此',
      W * 0.5,
      308,
      '600 38px "Songti SC", "Noto Serif SC", "PingFang SC", serif',
      '#f9dfaa',
      0.6
    );

    drawEngravedText(
      'VII NOVEMBRIS · XI : VII : XXI · SEMPER IN MEMORIA',
      W * 0.5,
      388,
      '500 22px "Cinzel", "Times New Roman", "Georgia", serif',
      '#d8b46e',
      0
    );

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, cvs);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) {
      const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
      gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
    }
    return tex;
  }

  function createEpitaphMesh(gl, plaque) {
    if (!plaque || !Array.isArray(plaque.center) || !Array.isArray(plaque.normal)) return null;
    const c = plaque.center;
    const n = v3Norm(new Float32Array(3), plaque.normal[0], plaque.normal[1], plaque.normal[2]);
    const rawU = Array.isArray(plaque.up) ? plaque.up : [0, 1, 0];
    const u = v3Norm(new Float32Array(3), rawU[0], rawU[1], rawU[2]);
    // Ensure viewer's right = normalize(cross(up, normal)) so text is never mirrored
    const r = new Float32Array(3);
    v3Norm(r, u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]);
    if (Array.isArray(plaque.right)) {
      const dotR = plaque.right[0] * r[0] + plaque.right[1] * r[1] + plaque.right[2] * r[2];
      if (dotR > 0.5) {
        v3Norm(r, plaque.right[0], plaque.right[1], plaque.right[2]);
      }
    }

    const hw = (Number(plaque.width) || 1.12) * 0.5;
    const hh = (Number(plaque.height) || 0.90) * 0.5;
    const off = 0.008;
    const cx = c[0] + n[0] * off;
    const cy = c[1] + n[1] * off;
    const cz = c[2] + n[2] * off;

    const pt = (sx, sy) => [
      cx + r[0] * (sx * hw) + u[0] * (sy * hh),
      cy + r[1] * (sx * hw) + u[1] * (sy * hh),
      cz + r[2] * (sx * hw) + u[2] * (sy * hh)
    ];
    const tl = pt(-1, 1), tr = pt(1, 1), br = pt(1, -1), bl = pt(-1, -1);

    // GL canvas upload without UNPACK_FLIP_Y: v=0 is canvas top, v=1 is canvas bottom
    const data = new Float32Array([
      bl[0], bl[1], bl[2], n[0], n[1], n[2], 0, 1,
      br[0], br[1], br[2], n[0], n[1], n[2], 1, 1,
      tr[0], tr[1], tr[2], n[0], n[1], n[2], 1, 0,
      bl[0], bl[1], bl[2], n[0], n[1], n[2], 0, 1,
      tr[0], tr[1], tr[2], n[0], n[1], n[2], 1, 0,
      tl[0], tl[1], tl[2], n[0], n[1], n[2], 0, 0
    ]);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    gl.bindVertexArray(null);
    return { vao, vbo, vertCount: 6 };
  }

  // ---------------------------------------------------------------------------
  // FBO & Format Management
  // ---------------------------------------------------------------------------
  const LDR_FMT = { useHDR: false, internalFormat: 0x8058 /* RGBA8 */, type: 0x1401 /* UNSIGNED_BYTE */ };

  function detectHDRFormat(gl) {
    const extFloat = gl.getExtension('EXT_color_buffer_float');
    const extHalf = gl.getExtension('EXT_color_buffer_half_float');
    if (!extFloat && !extHalf) {
      return { useHDR: false, internalFormat: gl.RGBA8, type: gl.UNSIGNED_BYTE };
    }
    const t0 = gl.createTexture();
    const t1 = gl.createTexture();
    for (const t of [t0, t1]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, 4, 4, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t0, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, t1, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(t0);
    gl.deleteTexture(t1);

    if (ok) {
      return { useHDR: true, internalFormat: gl.RGBA16F, type: gl.HALF_FLOAT };
    }
    return { useHDR: false, internalFormat: gl.RGBA8, type: gl.UNSIGNED_BYTE };
  }

  function makeTex2D(gl, w, h, fmt, filter) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internalFormat, w, h, 0, gl.RGBA, fmt.type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function createColorTarget(gl, w, h, fmt, withDepthRB, sharedDepthRB, initClearRGBA) {
    const tex = makeTex2D(gl, w, h, fmt, gl.LINEAR);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

    let depthRB = null;
    let ownsDepth = false;
    if (sharedDepthRB) {
      depthRB = sharedDepthRB;
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    } else if (withDepthRB) {
      depthRB = gl.createRenderbuffer();
      ownsDepth = true;
      gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    }

    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) {
      // Zero-clear every newly allocated RGBA16F/RGBA8 target so Safari WebKit Metal never samples uninitialized VRAM NaN bits!
      const cc = initClearRGBA || [0.0, 0.0, 0.0, 1.0];
      gl.colorMask(true, true, true, true);
      gl.clearColor(cc[0], cc[1], cc[2], cc[3]);
      if (withDepthRB && ownsDepth) {
        gl.depthMask(true);
        gl.clearDepth(1.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      } else {
        gl.clear(gl.COLOR_BUFFER_BIT);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, depthRB, ownsDepth, w, h, ok };
  }

  function createSceneMRT(gl, w, h, fmt) {
    const colorTex = makeTex2D(gl, w, h, fmt, gl.LINEAR);
    const normalRoughTex = makeTex2D(gl, w, h, fmt, gl.NEAREST);
    const depthRB = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRB);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, normalRoughTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRB);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    if (ok) {
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.clearBufferfv(gl.COLOR, 0, [0.0, 0.0, 0.0, 0.0]);
      gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 1.0, 1.0]);
      gl.clearBufferfv(gl.DEPTH, 0, [1.0]);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, colorTex, normalRoughTex, depthRB, w, h, ok };
  }

  function destroySceneMRT(gl, target) {
    if (!target) return;
    if (target.fbo) gl.deleteFramebuffer(target.fbo);
    if (target.colorTex) gl.deleteTexture(target.colorTex);
    if (target.normalRoughTex) gl.deleteTexture(target.normalRoughTex);
    if (target.depthRB) gl.deleteRenderbuffer(target.depthRB);
  }

  function destroyColorTarget(gl, target) {
    if (!target) return;
    if (target.fbo) gl.deleteFramebuffer(target.fbo);
    if (target.tex) gl.deleteTexture(target.tex);
    if (target.ownsDepth && target.depthRB) gl.deleteRenderbuffer(target.depthRB);
  }

  function createDepthCopyTarget(gl, w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, w, h, ok };
  }

  function destroyDepthTarget(gl, target) {
    if (!target) return;
    if (target.fbo) gl.deleteFramebuffer(target.fbo);
    if (target.tex) gl.deleteTexture(target.tex);
  }

  function createShadowTarget(gl, res) {
    const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    const clampedRes = Math.min(res, maxTex);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, clampedRes, clampedRes, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { fbo, tex, res: clampedRes, ok };
  }

  // ---------------------------------------------------------------------------
  // Main Factory: window.NOCTURNE.createRenderEngine(gl, canvas, textures, staticWorld, interiors, opts)
  // ---------------------------------------------------------------------------
  NOCTURNE.createRenderEngine = function createRenderEngine(gl, canvas, textures, staticWorld, interiors, opts) {
    const engineOpts = opts || {};
    const hdrFmt = detectHDRFormat(gl);

    NOCTURNE.CHAR_ATLAS_FLAG = 64;

    const safeTex = {
      albedoArray: textures && textures.albedoArray,
      normalArray: textures && textures.normalArray,
      ormArray: textures && textures.ormArray,
      rainNormalTex: (textures && textures.rainNormalTex) || createFallbackTex2D(gl, 128, 128, 255, 128),
      petalTex: (textures && textures.petalTex) || createFallbackTex2D(gl, 245, 242, 238, 255),
      mistTex: (textures && textures.mistTex) || createFallbackTex2D(gl, 255, 255, 255, 180),
      macroVariationTex: (textures && textures.macroVariationTex) || createFallbackTex2D(gl, 128, 128, 128, 255),
      decalAtlas: (textures && textures.decalAtlas) || createFallbackTex2D(gl, 0, 0, 0, 0),
      charAtlasAlbedo: (textures && textures.charAtlasAlbedo) || createFallbackTex2D(gl, 198, 152, 128, 255),
      charAtlasNormal: (textures && textures.charAtlasNormal) || createFallbackTex2D(gl, 128, 128, 255, 128),
      charAtlasOrm: (textures && textures.charAtlasOrm) || createFallbackTex2D(gl, 255, 145, 140, 128),
      maxLayer: Math.max(0, ((textures && textures.layerCount) || NOCTURNE.PBR_LAYER_COUNT || 31) - 1)
    };

    const sw = staticWorld || {};
    let intSrc = interiors || sw.interiors || {};
    const isPreviewMode = !!(engineOpts.isPreview || sw.isPreview || (typeof global !== 'undefined' && global.NOCTURNE_APP_MODE === 'preview'));
    let defaultLights = []
      .concat(Array.isArray(sw.lights) ? sw.lights : [])
      .concat(Array.isArray(intSrc.lights) ? intSrc.lights : []);
    const defaultCones = Array.isArray(sw.volumetricCones) ? sw.volumetricCones : [];
    const defaultWaterY = typeof NOCTURNE.WATER_Y === 'number' ? NOCTURNE.WATER_Y : -1.25;

    // Compile & cache ALL shader programs + uniform locations ONCE at init
    const shadowProg = createProgram(gl, 'shadow', SHADOW_VS, SHADOW_FS, ['uLightVP', 'uHasCharAlpha', 'uCharAtlasAlbedo']);

    const skyProg = createProgram(gl, 'sky', SKY_VS, SKY_FS, [
      'uCamRight', 'uCamUp', 'uCamFwd', 'uCamPos', 'uTanHalfFov', 'uAspect',
      'uMoonDir', 'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk', 'uSkyZenith', 'uSkyMid', 'uSkyHorizon', 'uFogTint',
      'uTime', 'uWeather', 'uBass',
      'uCloudCover', 'uCloudParting', 'uMoonGlow', 'uWindVec',
      'uLightningFlash', 'uLightningPos', 'uLightningSeed', 'uLightningAge', 'uFogBoost', 'uStoryDark'
    ]);

    const pbrProg = createProgram(gl, 'pbr', PBR_VS, PBR_FS, [
      'uViewProj', 'uViewMat', 'uLightVP', 'uLightVPFar', 'uReflVP',
      'uAlbedoArray', 'uNormalArray', 'uOrmArray', 'uRainNormalTex', 'uShadowMap', 'uShadowMapFar', 'uReflectTex',
      'uSkyOccTex', 'uMacroTex', 'uDecalAtlas', 'uCharAtlasAlbedo', 'uCharAtlasNormal', 'uCharAtlasOrm',
      'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uCamPos', 'uReflCamPos', 'uMoonDir', 'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk',
      'uSkyZenith', 'uSkyHorizon', 'uAmbientSky', 'uAmbientGround', 'uFogTint',
      'uPianoPos', 'uTime', 'uWaterY', 'uWeather',
      'uRainDensity', 'uFogDensity', 'uFogBoost', 'uStoryDark', 'uPuddleWetness', 'uPuddleCoverage', 'uRunnelStrength', 'uPuddleRippleAmp', 'uLightningFlash', 'uLightningPos',
      'uPiano', 'uBass',
      'uIsReflect', 'uIsDynamic', 'uInCathedral', 'uMaxLayer', 'uCathedralBounds', 'uShadowTexelSize', 'uShadowFarTexelSize', 'uTaaMipScale',
      'uPcfMode', 'uPomSteps', 'uLightCount', 'uPlayerLightMask', 'uDoorPortalCount', 'uDoorPortals', 'uDoorPortalAxes', 'uLightPosRad', 'uLightColor', 'uLayerWorldScale'
    ]);

    const decalProg = createProgram(gl, 'decal', DECAL_VS, DECAL_FS, [
      'uViewProj', 'uViewMat', 'uDecalAtlas', 'uCamPos', 'uMoonDir',
      'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk', 'uAmbientSky', 'uFogTint',
      'uWaterY', 'uWeather', 'uFogDensity', 'uFogBoost', 'uStoryDark'
    ]);

    const waterProg = createProgram(gl, 'water', WATER_VS, WATER_FS, [
      'uViewProj', 'uViewMat', 'uCenterXZ', 'uWaterY', 'uTime',
      'uReflectTex', 'uRainNormalTex', 'uDepthTex', 'uReflVP', 'uCamPos', 'uMoonDir',
      'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk', 'uSkyZenith', 'uSkyHorizon', 'uFogTint',
      'uInvScreen', 'uNearFar', 'uWeather', 'uRainDensity', 'uPuddleRippleAmp', 'uFogDensity', 'uFogBoost', 'uStoryDark', 'uWindVec', 'uLightningFlash', 'uLightningPos',
      'uGondolaWake', 'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const ssaoProg = createProgram(gl, 'ssao', FULLSCREEN_VS, SSAO_FS, [
      'uDepthTex', 'uNormalRoughTex', 'uProj', 'uInvProj', 'uTaps'
    ]);

    const bilateralProg = createProgram(gl, 'bilateralBlur', FULLSCREEN_VS, BILATERAL_BLUR_FS, [
      'uSrcTex', 'uDepthTex', 'uDir', 'uNearFar', 'uDepthSharpness'
    ]);

    const ssrProg = createProgram(gl, 'ssr', FULLSCREEN_VS, SSR_FS, [
      'uSceneColorTex', 'uDepthTex', 'uNormalRoughTex', 'uProj', 'uInvProj', 'uMaxSteps'
    ]);

    const godRayProg = createProgram(gl, 'godRay', FULLSCREEN_VS, GODRAY_FS, [
      'uDepthTex', 'uShadowMap', 'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uInvViewProj', 'uLightVP', 'uCamPos', 'uMoonDir', 'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk',
      'uWaterY', 'uTime', 'uWeather', 'uFogDensity', 'uFogBoost', 'uStoryDark', 'uMoonGlow', 'uPiano', 'uBass', 'uInCathedral', 'uCathedralBounds',
      'uLightningFlash', 'uLightningPos', 'uIsPreview', 'uSteps'
    ]);

    const resolveProg = createProgram(gl, 'resolve', FULLSCREEN_VS, RESOLVE_FS, [
      'uSceneColorTex', 'uNormalRoughTex', 'uDepthTex', 'uSsaoTex', 'uSsrTex', 'uGodRayTex',
      'uProj', 'uInvProj', 'uContactLightDirView', 'uHalfTexelSize', 'uNearFar',
      'uEnableSsao', 'uEnableSsr', 'uEnableGodRays', 'uContactSteps'
    ]);

    const glassProg = createProgram(gl, 'glass', GLASS_VS, GLASS_FS, [
      'uViewProj', 'uReflectTex', 'uRainNormalTex', 'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds', 'uReflVP',
      'uCamPos', 'uReflCamPos', 'uMoonDir', 'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk', 'uSkyZenith', 'uSkyHorizon', 'uFogTint',
      'uTime', 'uWaterY', 'uWeather',
      'uRainDensity', 'uFogDensity', 'uFogBoost', 'uStoryDark', 'uLightningFlash', 'uLightningPos',
      'uIsReflect', 'uCamIndoor',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const coneProg = createProgram(gl, 'volCone', CONE_VS, CONE_FS, [
      'uViewProj', 'uSceneDepth', 'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uInvScreen', 'uNearFar', 'uCamPos',
      'uTime', 'uWeather', 'uFogDensity', 'uFogBoost', 'uStoryDark', 'uConeBoost', 'uHasSoftDepth', 'uCamIndoor', 'uInCathedral',
      'uRainDensity', 'uLightningFlash', 'uLampScale'
    ]);

    const mistProg = createProgram(gl, 'mist', MIST_VS, MIST_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamRight', 'uCamUp', 'uPianoPos', 'uRosePos1', 'uRosePos2', 'uCemeteryPos', 'uTime', 'uWindVec',
      'uMistTex', 'uSceneDepth', 'uInvScreen', 'uNearFar', 'uCamPos', 'uMoonDir', 'uCelestialColor', 'uFogTint', 'uDaylight', 'uDusk', 'uWeather',
      'uFogDensity', 'uFogBoost', 'uStoryDark', 'uMistAlpha', 'uLightningFlash', 'uHasSoftDepth', 'uIsPreview',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const rainProg = createProgram(gl, 'rain', RAIN_VS, RAIN_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uSceneColorTex', 'uSceneDepth', 'uHasSoftDepth', 'uViewProj', 'uCamPos', 'uMoonDir', 'uLanternPos', 'uLanternCol',
      'uViewportSize', 'uInvScreen', 'uNearFar', 'uTime', 'uWeather', 'uRainDensity', 'uRainStreakWidth',
      'uRainShutterScale', 'uRainLightScatter', 'uWindGustTurb', 'uLightningFlash', 'uWindVec',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const rainCurtainProg = createProgram(gl, 'rainCurtain', RAIN_CURTAIN_VS, RAIN_CURTAIN_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamPos', 'uTime', 'uWindVec',
      'uMistTex', 'uSceneDepth', 'uInvScreen', 'uNearFar', 'uMoonDir',
      'uRainDensity', 'uRainSheetOpacity', 'uLightningFlash', 'uHasSoftDepth',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const splashProg = createProgram(gl, 'splash', SPLASH_VS, SPLASH_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamPos', 'uCamRight', 'uLanternPos', 'uLanternCol',
      'uPatchOrigin', 'uPatchSpan', 'uHeights', 'uTime', 'uWeather', 'uRainDensity', 'uLightningFlash',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const eaveDripProg = createProgram(gl, 'eaveDrip', EAVE_DRIP_VS, EAVE_DRIP_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamPos', 'uMoonDir', 'uLanternPos', 'uLanternCol',
      'uViewportSize', 'uInvScreen', 'uTime', 'uWeather', 'uEaveDripRate',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const petalProg = createProgram(gl, 'petal', PETAL_VS, PETAL_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamPos', 'uPianoPos', 'uRosePos1', 'uRosePos2', 'uCemeteryPos',
      'uTime', 'uWindVec', 'uPiano', 'uRoseBurst', 'uPetalTex', 'uMoonDir', 'uWeather', 'uPetalBoost',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const emberProg = createProgram(gl, 'ember', EMBER_VS, EMBER_FS, [
      'uSkyOccTex', 'uSkyOccOriginXZ', 'uSkyOccSpan', 'uConservatoryBounds',
      'uViewProj', 'uCamRight', 'uCamUp', 'uCamPos', 'uPianoPos', 'uRosePos1', 'uCemeteryPos',
      'uTime', 'uPiano', 'uHigh', 'uBass', 'uRoseBurst', 'uCamIndoor', 'uInCathedral', 'uRainDensity'
    ]);

    const fireProg = createProgram(gl, 'fire', FIRE_VS, FIRE_FS, [
      'uViewProj', 'uCamPos', 'uCamRight', 'uTime', 'uWindVec'
    ]);

    const epitaphProg = createProgram(gl, 'epitaph', EPITAPH_VS, EPITAPH_FS, [
      'uViewProj', 'uEpitaphTex', 'uViewMat', 'uCamPos', 'uMoonDir',
      'uCelestialDir', 'uCelestialColor', 'uDaylight', 'uDusk', 'uAmbientSky', 'uFogTint',
      'uWaterY',
      'uFogDensity', 'uFogBoost', 'uStoryDark', 'uLightningFlash', 'uLightningPos', 'uIsReflect',
      'uLightCount', 'uLightPosRad', 'uLightColor'
    ]);

    const guidingRibbonProg = createProgram(gl, 'guidingRibbon', GUIDING_RIBBON_VS, GUIDING_RIBBON_FS, [
      'uViewProj', 'uCamPos', 'uTime',
      'uSceneDepth', 'uInvScreen', 'uNearFar', 'uTrailColor', 'uAlpha', 'uPulse', 'uDaylight', 'uHasSoftDepth'
    ]);

    const guidingMoteProg = createProgram(gl, 'guidingMote', GUIDING_MOTE_VS, GUIDING_MOTE_FS, [
      'uViewProj', 'uCamRight', 'uCamUp', 'uTime',
      'uSceneDepth', 'uInvScreen', 'uNearFar', 'uTrailColor', 'uAlpha', 'uPulse', 'uDaylight', 'uHasSoftDepth'
    ]);

    const questBeaconProg = createProgram(gl, 'questBeacon', QUEST_BEACON_VS, QUEST_BEACON_FS, [
      'uViewProj', 'uBeaconPos', 'uBeaconHeight', 'uTime',
      'uSceneDepth', 'uInvScreen', 'uNearFar', 'uCamPos', 'uBeaconColor', 'uAlpha', 'uPulse', 'uDaylight', 'uHasSoftDepth'
    ]);

    const taaProg = createProgram(gl, 'taa', FULLSCREEN_VS, TAA_FS, [
      'uCurTex', 'uHistoryTex', 'uDepthTex',
      'uInvViewProjJittered', 'uCurViewProjUnjittered', 'uPrevViewProjUnjittered',
      'uTexelSize', 'uResetHistory'
    ]);

    const fxaaProg = createProgram(gl, 'fxaa', FULLSCREEN_VS, FXAA_FS, ['uCurTex', 'uTexelSize']);

    const lumInitProg = createProgram(gl, 'lumInit', FULLSCREEN_VS, LUM_INIT_FS, ['uSrcTex']);
    const lumDownProg = createProgram(gl, 'lumDown', FULLSCREEN_VS, LUM_DOWN_FS, ['uSrcTex', 'uTexelSize']);
    const lumAdaptProg = createProgram(gl, 'lumAdapt', FULLSCREEN_VS, LUM_ADAPT_FS, [
      'uLumTex', 'uPrevAdaptTex', 'uDt', 'uReset', 'uDaylight', 'uDusk'
    ]);

    const bloomPrefilterProg = createProgram(gl, 'bloomPrefilter', FULLSCREEN_VS, BLOOM_PREFILTER_FS, [
      'uSrcTex', 'uTexelSize', 'uThreshold', 'uKnee'
    ]);
    const bloomDownProg = createProgram(gl, 'bloomDown', FULLSCREEN_VS, BLOOM_DOWN_FS, [
      'uSrcTex', 'uTexelSize'
    ]);
    const bloomBlurProg = createProgram(gl, 'bloomBlur', FULLSCREEN_VS, BLOOM_BLUR_FS, [
      'uSrcTex', 'uDir'
    ]);
    const anamorphicProg = createProgram(gl, 'anamorphic', FULLSCREEN_VS, ANAMORPHIC_STREAK_FS, [
      'uSrcTex', 'uStepX', 'uDecay'
    ]);
    const bloomUpProg = createProgram(gl, 'bloomUp', FULLSCREEN_VS, BLOOM_UP_FS, [
      'uHighTex', 'uLowTex', 'uLowTexelSize', 'uWeight'
    ]);
    const compositeProg = createProgram(gl, 'composite', FULLSCREEN_VS, COMPOSITE_FS, [
      'uSceneTex', 'uBloomTex', 'uAnamorphicTex', 'uRainNormalTex', 'uAdaptTex', 'uTexelSize', 'uOutTexelSize',
      'uTime', 'uWeather', 'uLensRain', 'uBass', 'uExposure', 'uBloomStrength',
      'uEnableBloom', 'uEnableLensRain', 'uEnableCas', 'uEnableAutoExp', 'uAspect', 'uIndoor', 'uSpyglass', 'uAdrenalinePulse',
      'uStealthFactor', 'uTerrorFX', 'uStoryDark', 'uDread', 'uDreadPulse', 'uFlare', 'uDaylight', 'uDusk'
    ]);

    // Bind constant sampler unit integers ONCE at init rather than every frame
    bindSamplersOnce(gl, shadowProg, ['uCharAtlasAlbedo', 10]);
    bindSamplersOnce(gl, pbrProg, [
      'uAlbedoArray', 0, 'uNormalArray', 1, 'uOrmArray', 2, 'uRainNormalTex', 3,
      'uShadowMap', 4, 'uReflectTex', 5, 'uSkyOccTex', 6, 'uMacroTex', 7,
      'uDecalAtlas', 8, 'uShadowMapFar', 9,
      'uCharAtlasAlbedo', 10, 'uCharAtlasNormal', 11, 'uCharAtlasOrm', 12
    ]);
    bindSamplersOnce(gl, decalProg, ['uDecalAtlas', 0]);
    bindSamplersOnce(gl, waterProg, ['uReflectTex', 0, 'uRainNormalTex', 1, 'uDepthTex', 2]);
    bindSamplersOnce(gl, ssaoProg, ['uDepthTex', 0, 'uNormalRoughTex', 1]);
    bindSamplersOnce(gl, bilateralProg, ['uSrcTex', 0, 'uDepthTex', 1]);
    bindSamplersOnce(gl, ssrProg, ['uSceneColorTex', 0, 'uDepthTex', 1, 'uNormalRoughTex', 2]);
    bindSamplersOnce(gl, godRayProg, ['uDepthTex', 0, 'uShadowMap', 4, 'uSkyOccTex', 6]);
    bindSamplersOnce(gl, resolveProg, [
      'uSceneColorTex', 0, 'uNormalRoughTex', 1, 'uDepthTex', 2,
      'uSsaoTex', 3, 'uSsrTex', 4, 'uGodRayTex', 5
    ]);
    bindSamplersOnce(gl, glassProg, ['uReflectTex', 0, 'uRainNormalTex', 1, 'uSkyOccTex', 6]);
    bindSamplersOnce(gl, coneProg, ['uSceneDepth', 6, 'uSkyOccTex', 7]);
    bindSamplersOnce(gl, mistProg, ['uMistTex', 0, 'uSceneDepth', 6, 'uSkyOccTex', 7]);
    bindSamplersOnce(gl, rainProg, ['uSceneColorTex', 0, 'uSceneDepth', 6, 'uSkyOccTex', 7]);
    bindSamplersOnce(gl, rainCurtainProg, ['uMistTex', 0, 'uSceneDepth', 6, 'uSkyOccTex', 7]);
    bindSamplersOnce(gl, splashProg, ['uSkyOccTex', 7]);
    bindSamplersOnce(gl, eaveDripProg, ['uSkyOccTex', 7]);
    bindSamplersOnce(gl, petalProg, ['uPetalTex', 0, 'uSkyOccTex', 7]);
    bindSamplersOnce(gl, emberProg, ['uSkyOccTex', 7]);
    bindSamplersOnce(gl, epitaphProg, ['uEpitaphTex', 0]);
    bindSamplersOnce(gl, guidingRibbonProg, ['uSceneDepth', 6]);
    bindSamplersOnce(gl, guidingMoteProg, ['uSceneDepth', 6]);
    bindSamplersOnce(gl, questBeaconProg, ['uSceneDepth', 6]);
    bindSamplersOnce(gl, taaProg, ['uCurTex', 0, 'uHistoryTex', 1, 'uDepthTex', 2]);
    bindSamplersOnce(gl, fxaaProg, ['uCurTex', 0]);
    bindSamplersOnce(gl, lumInitProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, lumDownProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, lumAdaptProg, ['uLumTex', 0, 'uPrevAdaptTex', 1]);
    bindSamplersOnce(gl, bloomPrefilterProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, bloomDownProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, bloomBlurProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, anamorphicProg, ['uSrcTex', 0]);
    bindSamplersOnce(gl, bloomUpProg, ['uHighTex', 0, 'uLowTex', 1]);
    bindSamplersOnce(gl, compositeProg, [
      'uSceneTex', 0, 'uBloomTex', 1, 'uAnamorphicTex', 2, 'uRainNormalTex', 3, 'uAdaptTex', 4
    ]);
    gl.useProgram(null);

    // Upload static geometry meshes & spatial culling chunks (spatially chunk terrainMesh for frustum culling!)
    const hasProvidedTerrainChunks = Array.isArray(sw.terrainChunks) && sw.terrainChunks.length > 0;
    const terrainPacked = hasProvidedTerrainChunks
      ? { verts: sw.terrainVerts, chunks: sw.terrainChunks }
      : chunkStaticVerts(sw.terrainVerts, 80.0);
    const terrainMesh = createStaticMesh(gl, terrainPacked.verts);
    const terrainChunks = terrainPacked.chunks;
    const worldMesh = createStaticMesh(gl, sw.worldVerts);
    const worldChunks = Array.isArray(sw.worldChunks) && sw.worldChunks.length > 0 ? sw.worldChunks : null;

    let interiorMesh = createStaticMesh(gl, intSrc.interiorVerts || sw.interiorVerts);
    let interiorChunks = Array.isArray(intSrc.interiorChunks) && intSrc.interiorChunks.length > 0
      ? intSrc.interiorChunks
      : (Array.isArray(sw.interiorChunks) && sw.interiorChunks.length > 0 ? sw.interiorChunks : null);

    let glassMesh = createStaticMesh(gl, concatFloat32(sw.glassVerts, intSrc.glassVerts));
    let decalMesh = createStaticMesh(gl, concatFloat32(sw.decalVerts, intSrc.decalVerts));

    // Dynamic vertex buffer (character + 22k-tri Killer + NPCs + swinging doors + tram + piano keys + ravens)
    let dynFloatCapacity = 2600000;
    const dynVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dynVbo);
    gl.bufferData(gl.ARRAY_BUFFER, dynFloatCapacity * 4, gl.DYNAMIC_DRAW);
    const dynVao = setupWorldVAO(gl, dynVbo);

    // Auxiliary procedural meshes (112x112 camera-warped dense canal water grid + 4,200m outer Venetian lagoon skirt)
    const waterMesh = createWaterGrid(gl, 112, 380);
    const lagoonOuterMesh = createOuterLagoonRing(gl, 376.0, 4200.0, 8, 32);
    const coneMesh = createConeMesh(gl, 24);
    const fireMesh = createFireMesh(gl);
    const fireInstData = new Float32Array(MAX_FIRES * 8);
    const guidingRes = createGuidingTrailResources(gl);
    const trailColScratch = new Float32Array([1.48, 1.06, 0.42]);
    const beaconPosScratch = new Float32Array([0.0, 0.0, 0.0]);
    const beaconColScratch = new Float32Array([1.52, 1.10, 0.44]);
    const killerLanternScratch = { active: false, x: 0.0, y: 0.0, z: 0.0, r: 2.1, g: 0.28, b: 0.11, rad: 20.5 };
    let defaultFireEmitters = []
      .concat(Array.isArray(sw.fireEmitters) ? sw.fireEmitters : [])
      .concat(Array.isArray(intSrc.fireEmitters) ? intSrc.fireEmitters : []);
    const epitaphTex = createEpitaphTexture(gl);
    let epitaphMesh = createEpitaphMesh(gl, sw.epitaphPlaque);
    const particles = buildParticleSystems(gl, defaultWaterY, sw.eaveDripSpans);
    const emptyVao = gl.createVertexArray();

    // -------------------------------------------------------------------------
    // Bake Top-Down 4096x4096 Full-World Sky-Occlusion Map (>= ±860m for 1,680m x 1,680m world!)
    // -------------------------------------------------------------------------
    let skyOccHalf = Math.max(DEFAULT_SKY_OCC_HALF, (typeof NOCTURNE.WORLD_BOUNDS === 'number' ? NOCTURNE.WORLD_BOUNDS : 840.0) + 20.0);
    let skyOccSpan = skyOccHalf * 2.0;
    const skyOccRes = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 3072);
    const skyOccTarget = createDepthCopyTarget(gl, skyOccRes, skyOccRes);
    const skyOccOriginScratch = new Float32Array([0.0, 0.0]);
    const conservatoryBoundsScratch = new Float32Array([-50.0, -265.0, 9.0, 11.0]);
    const cathedralBoundsScratch = new Float32Array([0.0, -78.8, 11.0, 19.0]);

    function syncLandmarkBounds(cbOverride, cathOverride) {
      const cbSrc = cbOverride || NOCTURNE.CONSERVATORY_BOUNDS;
      if (cbSrc && typeof cbSrc === 'object') {
        if (Array.isArray(cbSrc) || ArrayBuffer.isView(cbSrc)) {
          if (cbSrc.length >= 4) {
            conservatoryBoundsScratch[0] = cbSrc[0];
            conservatoryBoundsScratch[1] = cbSrc[1];
            conservatoryBoundsScratch[2] = cbSrc[2];
            conservatoryBoundsScratch[3] = cbSrc[3];
          }
        } else {
          conservatoryBoundsScratch[0] = typeof cbSrc.cx === 'number' ? cbSrc.cx : -50.0;
          conservatoryBoundsScratch[1] = typeof cbSrc.cz === 'number' ? cbSrc.cz : -265.0;
          conservatoryBoundsScratch[2] = typeof cbSrc.halfW === 'number' ? cbSrc.halfW : 9.0;
          conservatoryBoundsScratch[3] = typeof cbSrc.halfD === 'number' ? cbSrc.halfD : 11.0;
        }
      }

      if (cathOverride && typeof cathOverride === 'object') {
        if ((Array.isArray(cathOverride) || ArrayBuffer.isView(cathOverride)) && cathOverride.length >= 4) {
          cathedralBoundsScratch[0] = cathOverride[0];
          cathedralBoundsScratch[1] = cathOverride[1];
          cathedralBoundsScratch[2] = cathOverride[2];
          cathedralBoundsScratch[3] = cathOverride[3];
          return;
        }
        cathedralBoundsScratch[0] = typeof cathOverride.cx === 'number' ? cathOverride.cx : 0.0;
        cathedralBoundsScratch[1] = typeof cathOverride.cz === 'number' ? cathOverride.cz : -78.8;
        cathedralBoundsScratch[2] = typeof cathOverride.halfW === 'number' ? cathOverride.halfW : ((cathOverride.width || 20.0) * 0.5 + 1.0);
        cathedralBoundsScratch[3] = typeof cathOverride.halfD === 'number' ? cathOverride.halfD : ((cathOverride.depth || 38.0) * 0.5);
        return;
      }

      const buildings = NOCTURNE.BUILDINGS;
      if (Array.isArray(buildings)) {
        for (let bi = 0; bi < buildings.length; bi++) {
          const b = buildings[bi];
          if (b && b.id === 'cathedral') {
            cathedralBoundsScratch[0] = typeof b.cx === 'number' ? b.cx : 0.0;
            cathedralBoundsScratch[1] = typeof b.cz === 'number' ? b.cz : -78.8;
            cathedralBoundsScratch[2] = ((typeof b.width === 'number' ? b.width : 20.0) * 0.5) + 1.0;
            cathedralBoundsScratch[3] = (typeof b.depth === 'number' ? b.depth : 38.0) * 0.5;
            break;
          }
        }
      }
    }
    syncLandmarkBounds(null, null);

    function drawChunksInXZBox(mesh, chunks, minX, maxX, minZ, maxZ) {
      if (!mesh || mesh.vertCount <= 0) return;
      gl.bindVertexArray(mesh.vao);
      if (!chunks || chunks.length === 0) {
        gl.drawArrays(gl.TRIANGLES, 0, mesh.vertCount);
        return;
      }
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (!ch || ch.count <= 0) continue;
        if (ch.max && ch.min && (ch.max[0] < minX || ch.min[0] > maxX || ch.max[2] < minZ || ch.min[2] > maxZ)) {
          continue;
        }
        const safeCount = Math.min(ch.count, mesh.vertCount - ch.start);
        if (safeCount > 0) gl.drawArrays(gl.TRIANGLES, ch.start, safeCount);
      }
    }

    function bindSkyOccUniforms(u) {
      if (!u) return;
      if (u.uSkyOccOriginXZ !== null && u.uSkyOccOriginXZ !== undefined) {
        gl.uniform2fv(u.uSkyOccOriginXZ, skyOccOriginScratch);
      }
      if (u.uSkyOccSpan !== null && u.uSkyOccSpan !== undefined) {
        gl.uniform1f(u.uSkyOccSpan, skyOccSpan);
      }
      if (u.uConservatoryBounds !== null && u.uConservatoryBounds !== undefined) {
        gl.uniform4fv(u.uConservatoryBounds, conservatoryBoundsScratch);
      }
    }

    function bakeSkyOcclusionMap(originXZ) {
      if (!skyOccTarget || !skyOccTarget.ok) return;
      skyOccHalf = Math.max(DEFAULT_SKY_OCC_HALF, (typeof NOCTURNE.WORLD_BOUNDS === 'number' ? NOCTURNE.WORLD_BOUNDS : 840.0) + 20.0);
      skyOccSpan = skyOccHalf * 2.0;
      const rawX = (originXZ && originXZ.length >= 2) ? (originXZ[0] || 0.0) : 0.0;
      const rawZ = (originXZ && originXZ.length >= 2) ? (originXZ[1] || 0.0) : 0.0;
      const texelWorld = skyOccSpan / skyOccRes;
      const ox = Math.round(rawX / texelWorld) * texelWorld;
      const oz = Math.round(rawZ / texelWorld) * texelWorld;
      skyOccOriginScratch[0] = ox;
      skyOccOriginScratch[1] = oz;

      const skyView = new Float32Array(16);
      const skyProj = new Float32Array(16);
      const skyVP = new Float32Array(16);
      mat4LookAt(skyView, [ox, 120.0, oz], [ox, 0.0, oz], [0, 0, -1], null);
      mat4Ortho(skyProj, -skyOccHalf, skyOccHalf, -skyOccHalf, skyOccHalf, 1.0, 150.0);
      mat4Mul(skyVP, skyProj, skyView);

      gl.bindFramebuffer(gl.FRAMEBUFFER, skyOccTarget.fbo);
      gl.viewport(0, 0, skyOccTarget.w, skyOccTarget.h);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.colorMask(false, false, false, false);
      gl.clearDepth(1.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      gl.useProgram(shadowProg.prog);
      gl.uniformMatrix4fv(shadowProg.u.uLightVP, false, skyVP);
      gl.uniform1f(shadowProg.u.uHasCharAlpha, 0.0);

      const padHalf = skyOccHalf + 8.0; // covers full ±668m expanded Venetian world!
      const minX = ox - padHalf;
      const maxX = ox + padHalf;
      const minZ = oz - padHalf;
      const maxZ = oz + padHalf;

      // Draw opaque world shell + interiors ONLY (exclude transmissive glassMesh so moonlight streams into Conservatory & Cathedral!)
      drawChunksInXZBox(worldMesh, worldChunks, minX, maxX, minZ, maxZ);
      drawChunksInXZBox(interiorMesh, interiorChunks, minX, maxX, minZ, maxZ);
      gl.bindVertexArray(null);
      gl.colorMask(true, true, true, true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    bakeSkyOcclusionMap([0.0, 0.0]);

    // Runtime quality, options & telemetry stats (with rolling frameTime & glErrors!)
    let qualityName = 'high';
    let quality = QUALITY_PRESETS.high;
    const options = {
      pom: true,
      ssao: true,
      ssr: true,
      godRays: true,
      lensRain: true,
      bloom: true,
      taa: true,
      contactShadows: true,
      autoExposure: true
    };
    let pomExplicit = false;
    let taaExplicit = false;
    const FRAME_RING_CAP = 60;
    const frameTimeRing = new Float32Array(FRAME_RING_CAP);
    const frameTimeSortScratch = new Float32Array(FRAME_RING_CAP);
    let frameTimeHead = 0;
    let frameTimeCount = 0;
    let lastRenderNowMs = 0;
    const glErrorRing = [];
    const stats = {
      drawCalls: 0,
      triangles: 0,
      culledChunks: 0,
      quality: qualityName,
      fboMode: hdrFmt.useHDR ? 'RGBA16F' : 'RGBA8',
      dpr: 1,
      frameTimeMs: 16.67,
      frameTimeAvgMs: 16.67,
      frameTimeP95Ms: 16.67,
      glErrorCount: 0,
      petalDrawCount: 0,
      rainDrawCount: 0,
      unjitteredPostTaa: false
    };

    function drawTris(count) {
      gl.drawArrays(gl.TRIANGLES, 0, count);
      stats.drawCalls++;
      stats.triangles += Math.floor(count / 3);
    }
    function drawTrisRange(start, count) {
      gl.drawArrays(gl.TRIANGLES, start, count);
      stats.drawCalls++;
      stats.triangles += Math.floor(count / 3);
    }
    function drawInstancedTris(vertsPerInst, instances) {
      gl.drawArraysInstanced(gl.TRIANGLES, 0, vertsPerInst, instances);
      stats.drawCalls++;
      stats.triangles += Math.floor(vertsPerInst / 3) * instances;
    }

    function drawChunkedMesh(mesh, chunks, planes, maxYFloor, camPos, maxDistSq, tallLandmarkY, minVertsAfterDist, smallDistSq, minSpanY, tallMaxDistSq, minFarHeight, farHeightDistSq) {
      if (!mesh || mesh.vertCount <= 0) return;
      gl.bindVertexArray(mesh.vao);
      if (!chunks || chunks.length === 0) {
        drawTris(mesh.vertCount);
        return;
      }
      const checkVerts = minVertsAfterDist > 0;
      const checkSpanY = minSpanY > 0;
      const checkFarH = minFarHeight > 0;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (!ch || ch.count <= 0) continue;
        if (maxYFloor !== null && ch.max && ch.max[1] < maxYFloor) {
          stats.culledChunks++;
          continue;
        }
        if (checkSpanY && ch.min && ch.max && (ch.max[1] - ch.min[1]) < minSpanY) {
          stats.culledChunks++;
          continue;
        }
        if (ch.min && ch.max && (maxDistSq > 0 || checkVerts || checkFarH)) {
          const d2 = aabbDistSq(camPos, ch.min, ch.max);
          if (maxDistSq > 0) {
            const isTallLandmark = tallLandmarkY > 0 && ch.max[1] >= tallLandmarkY;
            if ((!isTallLandmark && d2 > maxDistSq) || (isTallLandmark && tallMaxDistSq > 0 && d2 > tallMaxDistSq)) {
              stats.culledChunks++;
              continue;
            }
          }
          if (checkVerts && ch.count < minVertsAfterDist && d2 > smallDistSq) {
            stats.culledChunks++;
            continue;
          }
          if (checkFarH && ch.max[1] < minFarHeight && d2 > farHeightDistSq) {
            stats.culledChunks++;
            continue;
          }
        }
        if (planes && ch.min && ch.max && !aabbInFrustum(planes, ch.min, ch.max)) {
          stats.culledChunks++;
          continue;
        }
        const safeCount = Math.min(ch.count, mesh.vertCount - ch.start);
        if (safeCount > 0) drawTrisRange(ch.start, safeCount);
      }
    }

    // Framebuffer Targets (2-Cascade CSM: Near 28m @ 2048^2 + Far 125m @ 2048^2)
    // Decoupled native display canvas (displayW x displayH) vs internal HDR render targets (width x height)
    let displayW = 0;
    let displayH = 0;
    let width = 0;
    let height = 0;
    let offscreenBaseW = 0;
    let offscreenBaseH = 0;
    const isSafari = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent || '');
    let renderScaleMode = 'auto'; // 'auto' | 'native1x' | 'quality' | 'native2x'
    let dynamicScale = 1.0;       // smooth 60-FPS governor scale in [0.64..1.0]
    const GOV_WINDOW = 10;
    const govRing = new Float32Array(GOV_WINDOW);
    const govSortScratch = new Float32Array(GOV_WINDOW);
    let govHead = 0;
    let govCount = 0;
    let govWarmup = 4;
    let govCooldown = 0;
    let shadowTarget = createShadowTarget(gl, quality.shadowRes);
    let shadowFarTarget = createShadowTarget(gl, quality.shadowFarRes || quality.shadowRes);
    let farShadowValid = false;
    let reflectValid = false;
    let sceneMRT = null;
    let resolvedTarget = null;
    let depthCopyTarget = null;
    let reflectTarget = null;
    let ssaoA = null, ssaoB = null;
    let ssrTarget = null;
    let godRayA = null, godRayB = null;
    let taaHistA = null, taaHistB = null;
    let anamorphicA = null, anamorphicB = null;
    let bloomMips = [];

    // Constant-size GPU Eye Adaptation pyramid (16x16 -> 4x4 -> 1x1 ping-pong; pre-initialized to exposure=1.0)
    const lum16Target = createColorTarget(gl, 16, 16, hdrFmt, false, null, [-1.6, 1.0, 0.0, 1.0]);
    const lum4Target = createColorTarget(gl, 4, 4, hdrFmt, false, null, [-1.6, 1.0, 0.0, 1.0]);
    let adaptRead = createColorTarget(gl, 1, 1, hdrFmt, false, null, [-1.6, 1.0, 0.20, 1.0]);
    let adaptWrite = createColorTarget(gl, 1, 1, hdrFmt, false, null, [-1.6, 1.0, 0.20, 1.0]);

    // TAA temporal state & last-known-good camera pose recovery buffers
    let frameIndex = 0;
    let farShadowFrameAge = 0;
    let lastGoodTime = 0.0;
    const safeCamPos = new Float32Array([0.0, 3.0, 26.0]);
    const safeLookAt = new Float32Array([0.0, 3.0, -20.0]);
    const lastGoodCamPos = new Float32Array([0.0, 3.0, 26.0]);
    const lastGoodLookAt = new Float32Array([0.0, 3.0, -20.0]);
    const lastGoodFwd = new Float32Array([0.0, 0.0, -1.0]);
    const safePianoPos = new Float32Array([140.0, 2.09, -90.0]);
    const safeRosePos1 = new Float32Array([-50.0, 0.6, -265.0]);
    const safeRosePos2 = new Float32Array([0.0, 0.2, 18.0]);
    const safeCemeteryPos = new Float32Array([326.0, 38.0, -318.0]);
    const lastFarShadowCamPos = new Float32Array(3);
    const lastFarShadowCelDir = new Float32Array(3);
    const lastReflCelDir = new Float32Array(3);
    let lastReflSunVis = -1.0;
    let taaHistoryValid = false;
    const prevViewProjUnjittered = new Float32Array(16);
    const prevCamPos = new Float32Array(3);
    const prevCamFwd = new Float32Array(3);

    function rebuildScreenTargets(w, h) {
      width = Math.max(4, w | 0);
      height = Math.max(4, h | 0);
      taaHistoryValid = false;
      reflectValid = false;

      destroySceneMRT(gl, sceneMRT);
      destroyColorTarget(gl, resolvedTarget);
      destroyDepthTarget(gl, depthCopyTarget);
      destroyColorTarget(gl, reflectTarget);
      destroyColorTarget(gl, ssaoA);
      destroyColorTarget(gl, ssaoB);
      destroyColorTarget(gl, ssrTarget);
      destroyColorTarget(gl, godRayA);
      destroyColorTarget(gl, godRayB);
      destroyColorTarget(gl, taaHistA);
      destroyColorTarget(gl, taaHistB);
      destroyColorTarget(gl, anamorphicA);
      destroyColorTarget(gl, anamorphicB);
      for (let i = 0; i < bloomMips.length; i++) {
        destroyColorTarget(gl, bloomMips[i].a);
        destroyColorTarget(gl, bloomMips[i].b);
      }
      bloomMips = [];

      sceneMRT = createSceneMRT(gl, width, height, hdrFmt);
      resolvedTarget = createColorTarget(gl, width, height, hdrFmt, true, null);
      depthCopyTarget = createDepthCopyTarget(gl, width, height);

      const rw = Math.max(4, Math.floor(width * quality.reflScale));
      const rh = Math.max(4, Math.floor(height * quality.reflScale));
      reflectTarget = createColorTarget(gl, rw, rh, hdrFmt, true, null);

      const hw = Math.max(4, width >> 1);
      const hh = Math.max(4, height >> 1);
      ssaoA = createColorTarget(gl, hw, hh, LDR_FMT, false, null);
      ssaoB = createColorTarget(gl, hw, hh, LDR_FMT, false, null);
      ssrTarget = createColorTarget(gl, hw, hh, hdrFmt, false, null);
      godRayA = createColorTarget(gl, hw, hh, hdrFmt, false, null);
      godRayB = createColorTarget(gl, hw, hh, hdrFmt, false, null);

      taaHistA = createColorTarget(gl, width, height, hdrFmt, false, null);
      taaHistB = createColorTarget(gl, width, height, hdrFmt, false, null);

      const qw = Math.max(4, width >> 2);
      const qh = Math.max(4, height >> 2);
      anamorphicA = createColorTarget(gl, qw, qh, hdrFmt, false, null);
      anamorphicB = createColorTarget(gl, qw, qh, hdrFmt, false, null);

      let bw = hw;
      let bh = hh;
      for (let m = 0; m < 4; m++) {
        bloomMips.push({
          a: createColorTarget(gl, bw, bh, hdrFmt, false, null),
          b: createColorTarget(gl, bw, bh, hdrFmt, false, null),
          w: bw,
          h: bh
        });
        bw = Math.max(2, bw >> 1);
        bh = Math.max(2, bh >> 1);
      }
    }

    function computeAndApplyResolution(allowCanvasSync) {
      const rawDpr = Math.max(1.0, global.devicePixelRatio || 1.0);
      const nativeDpr = Math.min(rawDpr, 2.0);
      let cssW, cssH;

      if (canvas.clientWidth > 0 && canvas.clientHeight > 0) {
        cssW = canvas.clientWidth;
        cssH = canvas.clientHeight;
        offscreenBaseW = 0;
        offscreenBaseH = 0;
      } else {
        // Explicit offscreen/headless backing dimensions: anchor logical CSS size once so mode switches never compound
        if (offscreenBaseW <= 0 || (canvas.width !== displayW && displayW > 0)) {
          offscreenBaseW = Math.max(4, (canvas.width || global.innerWidth || 1280) | 0);
          offscreenBaseH = Math.max(4, (canvas.height || global.innerHeight || 720) | 0);
        }
        cssW = offscreenBaseW / nativeDpr;
        cssH = offscreenBaseH / nativeDpr;
      }

      // Cap WebGL canvas backing store itself in 'auto' mode so Safari/Metal swapchain + Pass-8 CAS never choke on 5M Retina px!
      // Browser hardware compositor presents the crisp CAS-sharpened canvas into the full CSS box at zero extra WebGL cost.
      let backingDpr;
      if (renderScaleMode === 'native2x') {
        backingDpr = nativeDpr;
      } else if (renderScaleMode === 'native1x') {
        backingDpr = 1.0;
      } else if (renderScaleMode === 'quality') {
        backingDpr = Math.min(nativeDpr, 1.45);
      } else {
        const autoDprCap = isSafari ? Math.min(quality.dprCap, 1.04) : quality.dprCap;
        backingDpr = Math.min(nativeDpr, autoDprCap);
      }

      let targetDispW = Math.max(4, Math.round(cssW * backingDpr));
      let targetDispH = Math.max(4, Math.round(cssH * backingDpr));
      let maxDispPixels;
      if (renderScaleMode === 'native2x') {
        maxDispPixels = 3840 * 2160;
      } else if (renderScaleMode === 'quality' || renderScaleMode === 'native1x') {
        maxDispPixels = 2560 * 1600;
      } else {
        maxDispPixels = qualityName === 'ultra'
          ? (isSafari ? (1580 * 980) : (1560 * 975))
          : (qualityName === 'high' ? (1560 * 975) : (1360 * 850));
      }
      const dispPx = targetDispW * targetDispH;
      if (dispPx > maxDispPixels) {
        const sc = Math.sqrt(maxDispPixels / dispPx);
        targetDispW = Math.max(4, Math.round(targetDispW * sc));
        targetDispH = Math.max(4, Math.round(targetDispH * sc));
      }

      // Internal HDR target scales smoothly [0.68..1.0] in 'auto' mode when dynamic 60-FPS governor engages
      const intScale = (renderScaleMode === 'auto') ? dynamicScale : 1.0;
      let internalW = Math.max(4, Math.round(targetDispW * intScale));
      let internalH = Math.max(4, Math.round(targetDispH * intScale));
      if (internalW > targetDispW) internalW = targetDispW;
      if (internalH > targetDispH) internalH = targetDispH;

      displayW = targetDispW;
      displayH = targetDispH;
      if (allowCanvasSync && (canvas.width !== displayW || canvas.height !== displayH)) {
        canvas.width = displayW;
        canvas.height = displayH;
      }
      stats.dpr = Number((internalW / Math.max(cssW, 1)).toFixed(3));
      if (!sceneMRT || internalW !== width || internalH !== height) {
        rebuildScreenTargets(internalW, internalH);
      }
    }

    function resize() {
      computeAndApplyResolution(true);
    }

    function setRenderScale(mode) {
      const norm = typeof mode === 'string' ? mode.toLowerCase().trim() : 'auto';
      let nextMode = 'auto';
      if (norm === 'quality') nextMode = 'quality';
      else if (norm === 'native1x' || norm === '1x' || norm === 'standard') nextMode = 'native1x';
      else if (norm === 'native2x' || norm === 'native' || norm === '2x') nextMode = 'native2x';
      renderScaleMode = nextMode;
      dynamicScale = 1.0;
      govHead = 0;
      govCount = 0;
      govWarmup = 4;
      govCooldown = 0;
      computeAndApplyResolution(true);
      return renderScaleMode;
    }

    function getRenderScale() {
      return renderScaleMode;
    }

    function getQuality() {
      return qualityName;
    }

    function getOptions() {
      return {
        pom: options.pom,
        ssao: options.ssao,
        ssr: options.ssr,
        godRays: options.godRays,
        lensRain: options.lensRain,
        bloom: options.bloom,
        taa: options.taa,
        contactShadows: options.contactShadows,
        autoExposure: options.autoExposure
      };
    }

    function setQuality(level) {
      const key = QUALITY_PRESETS[level] ? level : 'high';
      if (key === qualityName && sceneMRT) return;
      qualityName = key;
      quality = QUALITY_PRESETS[key];
      stats.quality = qualityName;
      dynamicScale = 1.0;
      govHead = 0;
      govCount = 0;
      govWarmup = 4;
      govCooldown = 0;
      const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
      const desiredShadow = Math.min(quality.shadowRes, maxTex);
      const desiredFarShadow = Math.min(quality.shadowFarRes || quality.shadowRes, maxTex);
      if (shadowTarget.res !== desiredShadow) {
        destroyDepthTarget(gl, shadowTarget);
        shadowTarget = createShadowTarget(gl, desiredShadow);
      }
      if (shadowFarTarget.res !== desiredFarShadow) {
        destroyDepthTarget(gl, shadowFarTarget);
        shadowFarTarget = createShadowTarget(gl, desiredFarShadow);
        farShadowValid = false;
      }
      width = 0;
      height = 0;
      resize();
    }

    function setOptions(opts) {
      if (!opts || typeof opts !== 'object') return;
      if (typeof opts.pom === 'boolean') { options.pom = opts.pom; pomExplicit = true; }
      if (typeof opts.ssao === 'boolean') options.ssao = opts.ssao;
      if (typeof opts.ssr === 'boolean') options.ssr = opts.ssr;
      if (typeof opts.godRays === 'boolean') options.godRays = opts.godRays;
      if (typeof opts.lensRain === 'boolean') options.lensRain = opts.lensRain;
      if (typeof opts.bloom === 'boolean') options.bloom = opts.bloom;
      if (typeof opts.taa === 'boolean') { options.taa = opts.taa; taaExplicit = true; taaHistoryValid = false; }
      if (typeof opts.contactShadows === 'boolean') options.contactShadows = opts.contactShadows;
      if (typeof opts.autoExposure === 'boolean') options.autoExposure = opts.autoExposure;
    }

    function setInteriors(newInt) {
      intSrc = newInt || {};
      destroyStaticMesh(gl, interiorMesh);
      interiorMesh = createStaticMesh(gl, intSrc.interiorVerts);
      interiorChunks = Array.isArray(intSrc.interiorChunks) && intSrc.interiorChunks.length > 0 ? intSrc.interiorChunks : null;

      destroyStaticMesh(gl, glassMesh);
      glassMesh = createStaticMesh(gl, concatFloat32(sw.glassVerts, intSrc.glassVerts));
      destroyStaticMesh(gl, decalMesh);
      decalMesh = createStaticMesh(gl, concatFloat32(sw.decalVerts, intSrc.decalVerts));

      defaultLights = []
        .concat(Array.isArray(sw.lights) ? sw.lights : [])
        .concat(Array.isArray(intSrc.lights) ? intSrc.lights : []);
      defaultFireEmitters = []
        .concat(Array.isArray(sw.fireEmitters) ? sw.fireEmitters : [])
        .concat(Array.isArray(intSrc.fireEmitters) ? intSrc.fireEmitters : []);
      if (!epitaphMesh && sw.epitaphPlaque) {
        epitaphMesh = createEpitaphMesh(gl, sw.epitaphPlaque);
      }
      bakeSkyOcclusionMap(skyOccOriginScratch);
      taaHistoryValid = false;
      reflectValid = false;
    }

    function getStats() {
      return {
        drawCalls: stats.drawCalls,
        triangles: stats.triangles,
        culledChunks: stats.culledChunks,
        quality: stats.quality,
        fboMode: stats.fboMode,
        frameTimeMs: Number(stats.frameTimeMs.toFixed(2)),
        frameTimeAvgMs: Number(stats.frameTimeAvgMs.toFixed(2)),
        frameTimeP95Ms: Number(stats.frameTimeP95Ms.toFixed(2)),
        resolution: [width, height],
        displayResolution: [displayW, displayH],
        renderScaleMode: renderScaleMode,
        renderScale: Number(dynamicScale.toFixed(3)),
        dpr: stats.dpr,
        glErrors: glErrorRing.slice(),
        glErrorCount: stats.glErrorCount,
        petalDrawCount: stats.petalDrawCount,
        rainDrawCount: stats.rainDrawCount,
        unjitteredPostTaa: stats.unjitteredPostTaa,
        skyOccOrigin: [skyOccOriginScratch[0], skyOccOriginScratch[1]],
        skyOccSpan: skyOccSpan
      };
    }

    // Reusable per-frame matrices & buffers (zero GC churn)
    const projUnjitMat = new Float32Array(16);
    const projJitMat = new Float32Array(16);
    const invProjJitMat = new Float32Array(16);
    const viewMat = new Float32Array(16);
    const vpUnjitMat = new Float32Array(16);
    const vpJitMat = new Float32Array(16);
    const invVpJitMat = new Float32Array(16);
    const reflViewMat = new Float32Array(16);
    const reflVPMat = new Float32Array(16);
    const lightViewMat = new Float32Array(16);
    const lightProjMat = new Float32Array(16);
    const lightVPMat = new Float32Array(16);
    const lightVPFarMat = new Float32Array(16);

    const frustumMain = new Float32Array(24);
    const frustumShadow = new Float32Array(24);
    const frustumShadowFar = new Float32Array(24);
    const frustumRefl = new Float32Array(24);

    const camBasis = { right: new Float32Array(3), up: new Float32Array(3), fwd: new Float32Array(3) };
    const reflBasis = { right: new Float32Array(3), up: new Float32Array(3), fwd: new Float32Array(3) };
    const worldUp = new Float32Array([0, 1, 0]);
    const reflCamPos = new Float32Array(3);
    const reflLookAt = new Float32Array(3);
    const shadowEye = new Float32Array(3);
    const shadowZero = new Float32Array([0, 0, 0]);
    const contactLightView = new Float32Array(3);

    const clearColorBuf = new Float32Array([0.008, 0.014, 0.034, 0.0]);
    const clearNormBuf = new Float32Array([0.5, 0.5, 1.0, 1.0]);
    const clearDepthBuf = new Float32Array([1.0]);
    const DRAW_BUF_1 = [gl.COLOR_ATTACHMENT0];
    const DRAW_BUF_2 = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1];
    const CATHEDRAL_CLERESTORY_OFFSETS = [-12.0, -4.0, 4.0, 12.0];

    const lightPosRadBuf = new Float32Array(MAX_LIGHTS * 4);
    const lightColorBuf = new Float32Array(MAX_LIGHTS * 4);
    const layerWorldScaleBuf = new Float32Array([
      1.75, 1.95, 2.0, 2.40, 1.35, 0.35, 1.55, 0.30,
      1.75, 1.40, 0.45, 0.60, 2.0, 1.80, 1.65, 1.20,
      1.55, 1.70, 1.10, 1.75, 1.45, 0.30, 0.40, 0.45,
      0.45, 0.50, 0.85, 1.60, 2.10, 2.20, 2.40
    ]);
    function syncLayerWorldScales() {
      const src = NOCTURNE.PBR_LAYER_WORLD_SCALE;
      if (src && src.length) {
        const len = Math.min(31, src.length);
        for (let i = 0; i < len; i++) {
          const v = src[i];
          if (typeof v === 'number' && v > 0.05) layerWorldScaleBuf[i] = v;
        }
      }
    }
    syncLayerWorldScales();
    let lightScoreCap = 512;
    let lightScoreVals = new Float32Array(lightScoreCap);
    let lightScoreIdx = new Int32Array(lightScoreCap);
    const doorPortalBuf = new Float32Array(16);
    const doorPortalAxesBuf = new Float32Array(16);
    let doorPortalCount = 0;
    const closedDoorBuildings = new Set();
    const coneInstData = new Float32Array(MAX_CONES * 12);
    const groundPatchH = new Float32Array(25);

    const fallbackCamPos = [0, 3, 26];
    const fallbackLookAt = [0, 3, -20];
    const fallbackPiano = [140, 2.09, -90];
    const fallbackRose1 = [-50, 0.6, -265];
    const fallbackRose2 = [0, 0.2, 18];
    const fallbackCem = [326, 38, -318];
    const celestialDirScratch = new Float32Array([MOON_DIR[0], MOON_DIR[1], MOON_DIR[2]]);
    const celestialColScratch = new Float32Array([0.8288, 1.0656, 1.5984]);
    const skyZenithScratch = new Float32Array([0.0025, 0.0055, 0.017]);
    const skyMidScratch = new Float32Array([0.0085, 0.017, 0.042]);
    const skyHorizonScratch = new Float32Array([0.019, 0.029, 0.054]);
    const ambientSkyScratch = new Float32Array([0.034, 0.054, 0.096]);
    const ambientGroundScratch = new Float32Array([0.018, 0.017, 0.020]);
    const fogTintScratch = new Float32Array([0.007, 0.013, 0.027]);
    const todState = {
      daylight: 0.0,
      dusk: 0.0,
      lampScale: 1.0
    };
    function copyVec3Scratch(dst, src, fx, fy, fz) {
      if (src && src.length >= 3 && Number.isFinite(src[0]) && Number.isFinite(src[1]) && Number.isFinite(src[2])) {
        dst[0] = src[0];
        dst[1] = src[1];
        dst[2] = src[2];
      } else {
        dst[0] = fx;
        dst[1] = fy;
        dst[2] = fz;
      }
    }

    const lanternPosScratch = new Float32Array([0, -100, 0]);
    const lanternColScratch = new Float32Array([1.45, 1.02, 0.48]);
    const windVecScratch = new Float32Array([3.6, 2.0]);
    const lightningPosScratch = new Float32Array([0, 48, -26]);
    const gondolaWakeScratch = new Float32Array([0, 0, 0, 0]);
    const wState = {
      rainDensity: 0.78,
      eaveDripRate: 0.78,
      puddleWetness: 0.88,
      puddleCoverage: 0.42,
      rainStreakWidth: 1.0,
      storyDark: 0.0,
      dread: 0.0,
      dreadPulse: 0.0,
      flare: 0.0,
      rainShutterScale: 1.0,
      rainLightScatter: 1.25,
      rainSheetOpacity: 0.34,
      runnelStrength: 0.82,
      puddleRippleAmp: 0.86,
      windGustTurbulence: 0.45,
      cloudCover: 0.72,
      cloudParting: 0.20,
      moonGlow: 0.90,
      fogDensity: 0.60,
      fogBoost: 1.0,
      mistAlpha: 1.0,
      coneBoost: 1.0,
      petalBoost: 0.45,
      lensRain: 0.78,
      lightningFlash: 0.0,
      lightningSeed: 1107.0,
      lightningAge: 0.0
    };
    let stealthSmooth = 0.0;
    let activePlayerLightMask = 0;
    const indoorInfoScratch = { indoor: false, buildingId: null };
    const bloomOutScratch = { bloomTex: null, anamorphicTex: null };

    function drawDynSubset(dynVertCount, fpOffset, fpCount, skipFP, compressDepth) {
      if (dynVertCount <= 0) return;
      gl.bindVertexArray(dynVao);
      if (fpCount <= 0) {
        drawTris(dynVertCount);
        return;
      }
      const fpStart = Math.min(fpOffset, dynVertCount);
      const fpEnd = Math.min(fpOffset + fpCount, dynVertCount);
      if (fpStart > 0) drawTrisRange(0, fpStart);
      if (fpEnd < dynVertCount) drawTrisRange(fpEnd, dynVertCount - fpEnd);
      if (!skipFP && fpEnd > fpStart) {
        if (compressDepth) gl.depthRange(0.0, 0.35);
        drawTrisRange(fpStart, fpEnd - fpStart);
        if (compressDepth) gl.depthRange(0.0, 1.0);
      }
    }

    function buildTexelSnappedShadowVP(camPos, halfSpan, res, outVP, zNearPad, zFarPad) {
      const texelWorld = (halfSpan * 2.0) / res;

      shadowEye[0] = celestialDirScratch[0];
      shadowEye[1] = celestialDirScratch[1];
      shadowEye[2] = celestialDirScratch[2];
      mat4LookAt(lightViewMat, shadowEye, shadowZero, worldUp, null);

      const lx = lightViewMat[0] * camPos[0] + lightViewMat[4] * camPos[1] + lightViewMat[8]  * camPos[2] + lightViewMat[12];
      const ly = lightViewMat[1] * camPos[0] + lightViewMat[5] * camPos[1] + lightViewMat[9]  * camPos[2] + lightViewMat[13];
      const lz = lightViewMat[2] * camPos[0] + lightViewMat[6] * camPos[1] + lightViewMat[10] * camPos[2] + lightViewMat[14];

      const snapX = Math.floor(lx / texelWorld) * texelWorld;
      const snapY = Math.floor(ly / texelWorld) * texelWorld;

      mat4Ortho(
        lightProjMat,
        snapX - halfSpan, snapX + halfSpan,
        snapY - halfSpan, snapY + halfSpan,
        -lz - zNearPad, -lz + zFarPad
      );
      mat4Mul(outVP, lightProjMat, lightViewMat);
    }

    function detectCameraBuilding(camPos, explicitIndoor, explicitBuildingId) {
      if (explicitBuildingId) {
        indoorInfoScratch.indoor = true;
        indoorInfoScratch.buildingId = explicitBuildingId;
        return indoorInfoScratch;
      }
      const buildings = NOCTURNE.BUILDINGS;
      if (Array.isArray(buildings)) {
        for (let i = 0; i < buildings.length; i++) {
          const b = buildings[i];
          if (!b || !b.enterable) continue;
          const dx = camPos[0] - b.cx;
          const dz = camPos[2] - b.cz;
          const cy = Math.cos(b.yaw || 0), sy = Math.sin(b.yaw || 0);
          // Inverse of forward=(sin yaw,0,-cos yaw), right=(cos yaw,0,sin yaw)
          const lx = dx * cy + dz * sy;
          const lz = dx * sy - dz * cy;
          const hw = b.width * 0.5 + 0.5;
          const hd = b.depth * 0.5 + 0.5;
          if (Math.abs(lx) <= hw && Math.abs(lz) <= hd && camPos[1] >= (b.floorY - 0.5) && camPos[1] <= (b.floorY + b.interiorHeight + 1.0)) {
            indoorInfoScratch.indoor = true;
            indoorInfoScratch.buildingId = b.id;
            return indoorInfoScratch;
          }
        }
      }
      indoorInfoScratch.indoor = !!explicitIndoor;
      indoorInfoScratch.buildingId = null;
      return indoorInfoScratch;
    }

    function selectActiveLights(rawLights, camPos, lookAt, time, piano, bass, indoorInfo, doorOccluders, frustumMainPlanes, frustumReflPlanes, maxLightsCap, stealthAmt, storyDarkAmt, flareAmt, lampScale) {
      killerLanternScratch.active = false;
      activePlayerLightMask = 0;
      const list = Array.isArray(rawLights) && rawLights.length > 0 ? rawLights : defaultLights;
      const n = list.length;
      if (n === 0) return 0;

      if (n > lightScoreCap) {
        lightScoreCap = Math.max(n, lightScoreCap * 2);
        lightScoreVals = new Float32Array(lightScoreCap);
        lightScoreIdx = new Int32Array(lightScoreCap);
      }

      closedDoorBuildings.clear();
      if (Array.isArray(doorOccluders)) {
        for (let di = 0; di < doorOccluders.length; di++) {
          const d = doorOccluders[di];
          if (d && d.buildingId && (d.open || 0) < 0.25) {
            closedDoorBuildings.add(d.buildingId);
          }
        }
      }

      const fx = camPos[0] * 0.45 + lookAt[0] * 0.55;
      const fy = camPos[1] * 0.45 + lookAt[1] * 0.55;
      const fz = camPos[2] * 0.45 + lookAt[2] * 0.55;
      const activeBid = indoorInfo.buildingId;
      const isIndoor = indoorInfo.indoor;

      let hasExplicitPlayerBeam = false;
      for (let i = 0; i < n; i++) {
        const L0 = list[i];
        if (L0 && (L0.isPlayerBeam || L0.kind === 'player_beam')) {
          hasExplicitPlayerBeam = true;
          break;
        }
      }

      let keptCount = 0;
      for (let i = 0; i < n; i++) {
        const L = list[i];
        if (!L || !Number.isFinite(L.x) || !Number.isFinite(L.y) || !Number.isFinite(L.z)) continue;
        const dx1 = L.x - camPos[0], dy1 = L.y - camPos[1], dz1 = L.z - camPos[2];
        const distXZSq = dx1 * dx1 + dz1 * dz1;
        const rad = Math.max(finiteOr(L.radius, 16.0), 4.0);
        const lr0 = finiteOr(L.r, 1.0);
        const lg0 = finiteOr(L.g, 0.72);
        const lb0 = finiteOr(L.b, 0.36);
        const isPlayerBeamL = !!(L.isPlayerBeam || L.kind === 'player_beam');
        const isPlayerLanternL = !!(
          L.isPlayerLantern || L.kind === 'player_lantern' ||
          (!isPlayerBeamL && i === 0 && lr0 > 0.35 && lg0 > 0.18 && Math.abs(dy1) < 1.95 && distXZSq < 18.0)
        );
        const isPlayerOwnedL = isPlayerLanternL || isPlayerBeamL;
        const isKillerL = !!(
          !isPlayerOwnedL && (
            L.isKillerLantern || L.kind === 'killer_lantern' ||
            (!L.indoor && lr0 > 1.2 && lg0 < 0.48 && lb0 < 0.25)
          )
        );

        if (!isPlayerOwnedL && distXZSq > 900.0 && !(isKillerL && distXZSq < 6400.0)) {
          const inMain = frustumMainPlanes ? sphereInFrustum(frustumMainPlanes, L.x, L.y, L.z, rad) : true;
          const inRefl = !inMain && frustumReflPlanes ? sphereInFrustum(frustumReflPlanes, L.x, L.y, L.z, rad) : false;
          if (!inMain && !inRefl) continue;
        }

        const d1 = distXZSq + dy1 * dy1;
        const dx2 = L.x - fx, dy2 = L.y - fy, dz2 = L.z - fz;
        const d2 = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
        let score = Math.min(d1, d2 * 0.72) / (rad * 0.14 + 1.0);
        if (isPlayerLanternL) {
          // Top slot #0 priority for player's handheld lantern!
          score = -1e6;
        } else if (isPlayerBeamL) {
          // Top slot #1 priority for player's forward road-fill beam!
          score = -5e5;
        } else if (isKillerL && d1 < 75.0 * 75.0) {
          // Prioritize Killer's crimson lantern into top GPU light slots so wet cobbles, brick walls, mist & rain always catch its eerie glow!
          score *= 0.015;
        } else if (activeBid && L.indoor && L.buildingId === activeBid) {
          score *= 0.04;
        } else if (isIndoor && !L.indoor) {
          score *= 3.8;
        } else if (!isIndoor && L.indoor) {
          // Strongly penalize indoor palazzo lights outdoors so closed chandeliers never steal streetlamp slots
          score *= (d1 > 64.0 ? 18.0 : 4.5);
          if (L.buildingId && closedDoorBuildings.has(L.buildingId)) {
            score *= 3.0;
          }
        }
        lightScoreVals[keptCount] = score;
        lightScoreIdx[keptCount] = i;
        keptCount++;
      }

      if (keptCount === 0) return 0;

      // Zero-allocation partial selection of top active lights (capped per quality tier)
      const cap = Math.min(MAX_LIGHTS, maxLightsCap || MAX_LIGHTS);
      const count = Math.min(keptCount, cap);
      for (let k = 0; k < count; k++) {
        let bestPos = k;
        let bestScore = lightScoreVals[k];
        for (let j = k + 1; j < keptCount; j++) {
          if (lightScoreVals[j] < bestScore) {
            bestScore = lightScoreVals[j];
            bestPos = j;
          }
        }
        if (bestPos !== k) {
          lightScoreVals[bestPos] = lightScoreVals[k];
          lightScoreVals[k] = bestScore;
          const tmpI = lightScoreIdx[k];
          lightScoreIdx[k] = lightScoreIdx[bestPos];
          lightScoreIdx[bestPos] = tmpI;
        }

        const origIdx = lightScoreIdx[k];
        const L = list[origIdx];
        const o = k * 4;
        const flick = 1.0 + 0.042 * Math.sin(time * 7.1 + k * 2.17) + 0.024 * Math.sin(time * 13.7 + k * 0.91);
        const audioBoost = 1.0 + piano * 0.10 + bass * 0.08;
        let rad = Math.max(L.radius || 16.0, 1.5);

        const lr = L.r !== undefined ? L.r : 1.0;
        const lg = L.g !== undefined ? L.g : 0.72;
        const lb = L.b !== undefined ? L.b : 0.36;
        const dCamX = L.x - camPos[0], dCamY = L.y - camPos[1], dCamZ = L.z - camPos[2];
        const isPlayerBeam = !!(L.isPlayerBeam || L.kind === 'player_beam');
        const isPlayerLantern = !!(
          L.isPlayerLantern || L.kind === 'player_lantern' ||
          (!isPlayerBeam && origIdx === 0 && lr > 0.35 && lg > 0.18 && Math.abs(dCamY) < 1.95 && (dCamX * dCamX + dCamZ * dCamZ) < 18.0)
        );
        const isPlayerOwned = isPlayerLantern || isPlayerBeam;
        const isKillerLantern = !!(
          !isPlayerOwned && (
            L.isKillerLantern || L.kind === 'killer_lantern' ||
            (!L.indoor && lr > 1.2 && lg < 0.48 && lb < 0.25)
          )
        );

        if (isPlayerOwned && k < 16) {
          activePlayerLightMask |= (1 << k);
        }

        // Generous 25-28m road & alley illumination reach when player's handheld lantern is LIT!
        if (isPlayerOwned && rad > 2.4 && (stealthAmt < 0.95 || flareAmt > 0.01)) {
          const minLitRad = isPlayerBeam
            ? (L.indoor ? 21.0 : 28.0)
            : (L.indoor ? 19.5 : 26.5);
          rad = Math.max(rad, minLitRad);
        }

        let stealthScale = 1.0;
        if (stealthAmt > 0.01 && !(flareAmt > 0.01)) {
          if (isPlayerOwned && lr > 0.18 && rad > 2.4) {
            rad = Math.max(1.25, rad * (1.0 - 0.88 * stealthAmt));
            stealthScale = 1.0 - 0.97 * stealthAmt;
          }
        }
        // Story Mode darkness: tighten ordinary streetlamp pools (~11.2m), while player lantern/beam & Killer crimson lantern NEVER get clamped!
        if (storyDarkAmt > 0.01 && !isPlayerOwned && !isKillerLantern && !L.indoor && rad > 11.2) {
          rad = rad + (11.2 - rad) * storyDarkAmt;
        }
        if (isKillerLantern && rad >= 11.0) {
          rad = clamp(Math.max(rad, 20.8), 18.5, 22.8);
          killerLanternScratch.active = true;
          killerLanternScratch.x = L.x;
          killerLanternScratch.y = L.y;
          killerLanternScratch.z = L.z;
          killerLanternScratch.r = lr;
          killerLanternScratch.g = lg;
          killerLanternScratch.b = lb;
          killerLanternScratch.rad = rad;
        }

        lightPosRadBuf[o]     = L.x;
        lightPosRadBuf[o + 1] = L.y;
        lightPosRadBuf[o + 2] = L.z;
        lightPosRadBuf[o + 3] = L.indoor ? -rad : rad;

        const isCathLight = (L.buildingId === 'cathedral');
        const inIntScale = L.indoor ? clamp(L.intensity !== undefined ? L.intensity : 1.0, 0.65, 1.65) : 1.0;
        const todLampMul = (!L.indoor && !isPlayerOwned)
          ? (isKillerLantern ? Math.max(clamp(lampScale !== undefined ? lampScale : 1.0, 0.0, 1.0), 0.88) : clamp(lampScale !== undefined ? lampScale : 1.0, 0.0, 1.0))
          : 1.0;
        let baseIntensity;
        if (isPlayerLantern) {
          baseIntensity = (hasExplicitPlayerBeam ? (L.indoor ? 3.85 : 4.68) : (L.indoor ? 4.25 : 5.38))
            * clamp(L.intensity !== undefined ? L.intensity : 1.0, 0.65, 1.85);
        } else if (isPlayerBeam) {
          baseIntensity = (L.indoor ? 2.68 : 3.35) * clamp(L.intensity !== undefined ? L.intensity : 1.0, 0.50, 1.85);
        } else if (L.indoor) {
          baseIntensity = (isCathLight ? 2.98 : 2.48) * inIntScale;
        } else {
          baseIntensity = isKillerLantern ? 4.48 * todLampMul : 3.48 * todLampMul;
        }
        lightColorBuf[o]     = lr;
        lightColorBuf[o + 1] = lg;
        lightColorBuf[o + 2] = lb;
        lightColorBuf[o + 3] = baseIntensity * flick * audioBoost * stealthScale;
      }
      return count;
    }

    function pushConeInstance(coneCount, choral, x, y, z, h, r, g, b, rad, dx, dy, dz, topR) {
      if (coneCount >= MAX_CONES) return coneCount;
      const o = coneCount * 12;
      const dl = Math.hypot(dx, dy, dz) || 1;
      coneInstData[o] = x; coneInstData[o + 1] = y; coneInstData[o + 2] = z; coneInstData[o + 3] = h;
      coneInstData[o + 4] = r * choral; coneInstData[o + 5] = g * choral; coneInstData[o + 6] = b * choral; coneInstData[o + 7] = rad;
      coneInstData[o + 8] = dx / dl; coneInstData[o + 9] = dy / dl; coneInstData[o + 10] = dz / dl; coneInstData[o + 11] = topR;
      return coneCount + 1;
    }

    function drawInteriorChunks(mesh, chunks, planes, camPos, activeBid, inCathedral, isCamIndoor) {
      if (!mesh || mesh.vertCount <= 0) return;
      gl.bindVertexArray(mesh.vao);
      if (!chunks || chunks.length === 0) {
        drawTris(mesh.vertCount);
        return;
      }
      const openDistSq = (inCathedral || isCamIndoor) ? (58.0 * 58.0) : (42.0 * 42.0);
      const closedDistSq = 22.0 * 22.0;
      const nearDoorDistSq = 12.0 * 12.0;
      for (let i = 0; i < chunks.length; i++) {
        const ch = chunks[i];
        if (!ch || ch.count <= 0) continue;
        const bid = ch.buildingId || ch.id;
        if (isCamIndoor && !inCathedral && activeBid && bid !== activeBid) {
          if (closedDoorBuildings.has(bid) || (ch.min && ch.max && aabbDistSq(camPos, ch.min, ch.max) > nearDoorDistSq)) {
            stats.culledChunks++;
            continue;
          }
        }
        const isHeroOpen = (bid === 'cathedral' || bid === 'conservatory' || !closedDoorBuildings.has(bid));
        const maxDistSq = isHeroOpen ? openDistSq : closedDistSq;
        if (ch.min && ch.max && aabbDistSq(camPos, ch.min, ch.max) > maxDistSq) {
          stats.culledChunks++;
          continue;
        }
        if (planes && ch.min && ch.max && !aabbInFrustum(planes, ch.min, ch.max)) {
          stats.culledChunks++;
          continue;
        }
        const safeCount = Math.min(ch.count, mesh.vertCount - ch.start);
        if (safeCount > 0) drawTrisRange(ch.start, safeCount);
      }
    }

    function drawPBRGeometry(vpMat, vMat, camPos, waterY, time, weather, piano, bass, pianoPos, isReflect, useTaa, lightCount, dynVertCount, frustumPlanes, inCathedral, fpOffset, fpCount, isCamIndoor, activeBid) {
      gl.useProgram(pbrProg.prog);
      const u = pbrProg.u;
      bindSkyOccUniforms(u);
      gl.uniformMatrix4fv(u.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(u.uViewMat, false, vMat);
      gl.uniformMatrix4fv(u.uLightVP, false, lightVPMat);
      gl.uniformMatrix4fv(u.uLightVPFar, false, lightVPFarMat);
      gl.uniformMatrix4fv(u.uReflVP, false, reflVPMat);

      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uReflCamPos, reflCamPos);
      gl.uniform3fv(u.uMoonDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialColor, celestialColScratch);
      gl.uniform1f(u.uDaylight, todState.daylight);
      gl.uniform1f(u.uDusk, todState.dusk);
      gl.uniform3fv(u.uSkyZenith, skyZenithScratch);
      gl.uniform3fv(u.uSkyHorizon, skyHorizonScratch);
      gl.uniform3fv(u.uAmbientSky, ambientSkyScratch);
      gl.uniform3fv(u.uAmbientGround, ambientGroundScratch);
      gl.uniform3fv(u.uFogTint, fogTintScratch);
      gl.uniform3fv(u.uPianoPos, pianoPos);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uWaterY, waterY);
      gl.uniform1f(u.uWeather, weather);
      gl.uniform1f(u.uRainDensity, wState.rainDensity);
      gl.uniform1f(u.uFogDensity, wState.fogDensity);
      gl.uniform1f(u.uFogBoost, wState.fogBoost);
      gl.uniform1f(u.uStoryDark, wState.storyDark);
      gl.uniform1f(u.uPuddleWetness, wState.puddleWetness);
      gl.uniform1f(u.uPuddleCoverage, wState.puddleCoverage);
      gl.uniform1f(u.uRunnelStrength, wState.runnelStrength);
      gl.uniform1f(u.uPuddleRippleAmp, wState.puddleRippleAmp);
      gl.uniform1f(u.uLightningFlash, wState.lightningFlash);
      gl.uniform3fv(u.uLightningPos, lightningPosScratch);
      gl.uniform1f(u.uPiano, piano);
      gl.uniform1f(u.uBass, bass);
      gl.uniform1f(u.uIsReflect, isReflect ? 1.0 : 0.0);
      gl.uniform1f(u.uInCathedral, inCathedral ? 1.0 : 0.0);
      gl.uniform1f(u.uMaxLayer, safeTex.maxLayer);
      if (u.uCathedralBounds !== null && u.uCathedralBounds !== undefined) {
        gl.uniform4fv(u.uCathedralBounds, cathedralBoundsScratch);
      }
      gl.uniform1f(u.uShadowTexelSize, 1.0 / shadowTarget.res);
      gl.uniform1f(u.uShadowFarTexelSize, 1.0 / shadowFarTarget.res);
      gl.uniform1f(u.uTaaMipScale, useTaa ? 0.65 : 1.0);
      gl.uniform1i(u.uPcfMode, quality.pcfMode);
      const pomSteps = options.pom ? (quality.pomSteps > 0 ? quality.pomSteps : (pomExplicit ? 4 : 0)) : 0;
      gl.uniform1i(u.uPomSteps, isReflect ? 0 : pomSteps);
      gl.uniform1i(u.uLightCount, lightCount);
      gl.uniform1i(u.uPlayerLightMask, activePlayerLightMask);
      gl.uniform1i(u.uDoorPortalCount, doorPortalCount);
      if (doorPortalCount > 0) {
        gl.uniform4fv(u.uDoorPortals, doorPortalBuf);
        gl.uniform4fv(u.uDoorPortalAxes, doorPortalAxesBuf);
      }
      if (lightCount > 0) {
        gl.uniform4fv(u.uLightPosRad, lightPosRadBuf);
        gl.uniform4fv(u.uLightColor, lightColorBuf);
      }
      if (u.uLayerWorldScale !== null && u.uLayerWorldScale !== undefined) {
        syncLayerWorldScales();
        gl.uniform1fv(u.uLayerWorldScale, layerWorldScaleBuf);
      }

      // Bind PBR arrays & maps on slots 0..9 (sampler units bound once at init)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, safeTex.albedoArray);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, safeTex.normalArray);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, safeTex.ormArray);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.rainNormalTex);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, shadowTarget.tex);

      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, isReflect ? safeTex.rainNormalTex : reflectTarget.tex);

      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, skyOccTarget.ok ? skyOccTarget.tex : safeTex.rainNormalTex);

      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.macroVariationTex);

      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.decalAtlas);

      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, shadowFarTarget.tex);

      // Bind 2048^2 MakeHuman Character Atlas on slots 10..12 (live textures.* handles with safe fallbacks)
      gl.activeTexture(gl.TEXTURE10);
      gl.bindTexture(gl.TEXTURE_2D, (textures && textures.charAtlasAlbedo) || safeTex.charAtlasAlbedo);

      gl.activeTexture(gl.TEXTURE11);
      gl.bindTexture(gl.TEXTURE_2D, (textures && textures.charAtlasNormal) || safeTex.charAtlasNormal);

      gl.activeTexture(gl.TEXTURE12);
      gl.bindTexture(gl.TEXTURE_2D, (textures && textures.charAtlasOrm) || safeTex.charAtlasOrm);

      // Static opaque geometry: enable back-face culling (CCW) to eliminate all back-to-back card/wall z-fighting under TAA!
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);

      // Static geometry: uIsDynamic = 0.0 (silky full-strength TAA convergence)
      // Cap Pass-2 reflection to 76m (keeping tall spires >=24m); cull dense low alley worldChunks >155m in Pass 3 while keeping tall landmarks (maxY >= 24m) visible to 4800m!
      const reflDistSq = isReflect ? (58.0 * 58.0) : 0;
      const terrainDistSq = isReflect ? reflDistSq : (1250.0 * 1250.0);
      const worldDistSq = isReflect ? reflDistSq : (108.0 * 108.0);
      const worldTallY = isReflect ? 31.0 : 26.5;
      const tallMaxDistSq = isReflect ? (150.0 * 150.0) : (340.0 * 340.0);
      gl.uniform1f(u.uIsDynamic, 0.0);
      drawChunkedMesh(terrainMesh, terrainChunks, frustumPlanes, isReflect ? waterY - 0.15 : null, camPos, terrainDistSq, 0);

      // Frustum-cull worldChunks (preserve tall skyline landmarks >=26.5m up to 340m; skip below-water & distant low-rises in reflection pass)
      drawChunkedMesh(worldMesh, worldChunks, frustumPlanes, isReflect ? waterY - 0.15 : null, camPos, worldDistSq, worldTallY, isReflect ? 1800 : 1200, isReflect ? (36.0 * 36.0) : (76.0 * 76.0), 0, tallMaxDistSq);

      // Frustum-cull interiorChunks (SKIP interiors in reflection pass; strict indoor & closed-door culling!)
      if (!isReflect && interiorMesh.vertCount > 0) {
        drawInteriorChunks(interiorMesh, interiorChunks, frustumPlanes, camPos, activeBid, inCathedral, isCamIndoor);
      }

      // Dynamic geometry (skip tiny distant actors in Pass-2 reflection when high above canal water!)
      gl.disable(gl.CULL_FACE);
      if (dynVertCount > 0 && (!isReflect || camPos[1] <= waterY + 6.5)) {
        gl.uniform1f(u.uIsDynamic, 1.0);
        drawDynSubset(dynVertCount, fpOffset, fpCount, isReflect, !isReflect);
      }
      gl.bindVertexArray(null);
    }

    function drawSky(basis, camPos, tanHalfFov, aspect, time, weather, bass) {
      gl.useProgram(skyProg.prog);
      const u = skyProg.u;
      gl.uniform3fv(u.uCamRight, basis.right);
      gl.uniform3fv(u.uCamUp, basis.up);
      gl.uniform3fv(u.uCamFwd, basis.fwd);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform1f(u.uTanHalfFov, tanHalfFov);
      gl.uniform1f(u.uAspect, aspect);
      gl.uniform3fv(u.uMoonDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialColor, celestialColScratch);
      gl.uniform1f(u.uDaylight, todState.daylight);
      gl.uniform1f(u.uDusk, todState.dusk);
      gl.uniform3fv(u.uSkyZenith, skyZenithScratch);
      gl.uniform3fv(u.uSkyMid, skyMidScratch);
      gl.uniform3fv(u.uSkyHorizon, skyHorizonScratch);
      gl.uniform3fv(u.uFogTint, fogTintScratch);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uWeather, weather);
      gl.uniform1f(u.uBass, bass);
      gl.uniform1f(u.uCloudCover, wState.cloudCover);
      gl.uniform1f(u.uCloudParting, wState.cloudParting);
      gl.uniform1f(u.uMoonGlow, wState.moonGlow);
      gl.uniform2fv(u.uWindVec, windVecScratch);
      gl.uniform1f(u.uLightningFlash, wState.lightningFlash);
      gl.uniform3fv(u.uLightningPos, lightningPosScratch);
      gl.uniform1f(u.uLightningSeed, wState.lightningSeed);
      gl.uniform1f(u.uLightningAge, wState.lightningAge);
      gl.uniform1f(u.uFogBoost, wState.fogBoost);
      gl.uniform1f(u.uStoryDark, wState.storyDark);

      gl.depthMask(false);
      gl.depthFunc(gl.LEQUAL);
      gl.bindVertexArray(emptyVao);
      drawTris(3);
      gl.bindVertexArray(null);
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
    }

    function drawEpitaphPlaque(vpMat, vMat, camPos, waterY, isReflect, lightCount) {
      if (!epitaphMesh || epitaphMesh.vertCount <= 0) return;
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.5);

      gl.useProgram(epitaphProg.prog);
      const u = epitaphProg.u;
      gl.uniformMatrix4fv(u.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(u.uViewMat, false, vMat);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uMoonDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialColor, celestialColScratch);
      gl.uniform1f(u.uDaylight, todState.daylight);
      gl.uniform1f(u.uDusk, todState.dusk);
      gl.uniform3fv(u.uAmbientSky, ambientSkyScratch);
      gl.uniform3fv(u.uFogTint, fogTintScratch);
      gl.uniform1f(u.uWaterY, waterY);
      gl.uniform1f(u.uFogDensity, wState.fogDensity);
      gl.uniform1f(u.uFogBoost, wState.fogBoost);
      gl.uniform1f(u.uStoryDark, wState.storyDark);
      gl.uniform1f(u.uLightningFlash, wState.lightningFlash);
      gl.uniform3fv(u.uLightningPos, lightningPosScratch);
      gl.uniform1f(u.uIsReflect, isReflect ? 1.0 : 0.0);
      gl.uniform1i(u.uLightCount, lightCount);
      if (lightCount > 0) {
        gl.uniform4fv(u.uLightPosRad, lightPosRadBuf);
        gl.uniform4fv(u.uLightColor, lightColorBuf);
      }
      if (u.uLayerWorldScale !== null && u.uLayerWorldScale !== undefined) {
        syncLayerWorldScales();
        gl.uniform1fv(u.uLayerWorldScale, layerWorldScaleBuf);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, epitaphTex);
      gl.bindVertexArray(epitaphMesh.vao);
      drawTris(epitaphMesh.vertCount);
      gl.bindVertexArray(null);

      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.CULL_FACE);
    }

    function drawGlass(vpMat, camPos, waterY, time, weather, isReflect, lightCount, isIndoorCam) {
      if (glassMesh.vertCount <= 0) return;
      gl.enable(gl.BLEND);
      // Preserve destination alpha (uIsDynamic TAA mask) untouched!
      gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
      gl.depthMask(false);

      gl.useProgram(glassProg.prog);
      const u = glassProg.u;
      bindSkyOccUniforms(u);
      gl.uniformMatrix4fv(u.uViewProj, false, vpMat);
      gl.uniformMatrix4fv(u.uReflVP, false, reflVPMat);
      gl.uniform3fv(u.uCamPos, camPos);
      gl.uniform3fv(u.uReflCamPos, reflCamPos);
      gl.uniform3fv(u.uMoonDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialDir, celestialDirScratch);
      gl.uniform3fv(u.uCelestialColor, celestialColScratch);
      gl.uniform1f(u.uDaylight, todState.daylight);
      gl.uniform1f(u.uDusk, todState.dusk);
      gl.uniform3fv(u.uSkyZenith, skyZenithScratch);
      gl.uniform3fv(u.uSkyHorizon, skyHorizonScratch);
      gl.uniform3fv(u.uFogTint, fogTintScratch);
      gl.uniform1f(u.uTime, time);
      gl.uniform1f(u.uWaterY, waterY);
      gl.uniform1f(u.uWeather, weather);
      gl.uniform1f(u.uRainDensity, wState.rainDensity);
      gl.uniform1f(u.uFogDensity, wState.fogDensity);
      gl.uniform1f(u.uFogBoost, wState.fogBoost);
      gl.uniform1f(u.uStoryDark, wState.storyDark);
      gl.uniform1f(u.uLightningFlash, wState.lightningFlash);
      gl.uniform3fv(u.uLightningPos, lightningPosScratch);
      gl.uniform1f(u.uIsReflect, isReflect ? 1.0 : 0.0);
      gl.uniform1f(u.uCamIndoor, isIndoorCam ? 1.0 : 0.0);
      gl.uniform1i(u.uLightCount, lightCount);
      if (lightCount > 0) {
        gl.uniform4fv(u.uLightPosRad, lightPosRadBuf);
        gl.uniform4fv(u.uLightColor, lightColorBuf);
      }
      if (u.uLayerWorldScale !== null && u.uLayerWorldScale !== undefined) {
        syncLayerWorldScales();
        gl.uniform1fv(u.uLayerWorldScale, layerWorldScaleBuf);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, isReflect ? safeTex.rainNormalTex : reflectTarget.tex);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.rainNormalTex);

      gl.activeTexture(gl.TEXTURE6);
      gl.bindTexture(gl.TEXTURE_2D, skyOccTarget.ok ? skyOccTarget.tex : safeTex.rainNormalTex);

      gl.bindVertexArray(glassMesh.vao);
      drawTris(glassMesh.vertCount);
      gl.bindVertexArray(null);

      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    function runBilateralBlur(srcTarget, dstTarget, depthTex, nearPlane, farPlane, sharpness) {
      const w = srcTarget.w;
      const h = srcTarget.h;
      gl.viewport(0, 0, w, h);
      gl.useProgram(bilateralProg.prog);
      const bu = bilateralProg.u;
      gl.uniform2f(bu.uNearFar, nearPlane, farPlane);
      gl.uniform1f(bu.uDepthSharpness, sharpness);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, depthTex);

      gl.bindFramebuffer(gl.FRAMEBUFFER, dstTarget.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcTarget.tex);
      gl.uniform2f(bu.uDir, 1.0 / w, 0.0);
      drawTris(3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, srcTarget.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, dstTarget.tex);
      gl.uniform2f(bu.uDir, 0.0, 1.0 / h);
      drawTris(3);
    }

    function runAutoExposure(srcColorTex, dt, resetFlag) {
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVao);

      // 16x16 log-luminance center-weighted sample
      gl.bindFramebuffer(gl.FRAMEBUFFER, lum16Target.fbo);
      gl.viewport(0, 0, 16, 16);
      gl.useProgram(lumInitProg.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcColorTex);
      drawTris(3);

      // 4x4 average downsample
      gl.bindFramebuffer(gl.FRAMEBUFFER, lum4Target.fbo);
      gl.viewport(0, 0, 4, 4);
      gl.useProgram(lumDownProg.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, lum16Target.tex);
      gl.uniform2f(lumDownProg.u.uTexelSize, 1.0 / 16.0, 1.0 / 16.0);
      drawTris(3);

      // 1x1 smooth exponential eye adaptation
      gl.bindFramebuffer(gl.FRAMEBUFFER, adaptWrite.fbo);
      gl.viewport(0, 0, 1, 1);
      gl.useProgram(lumAdaptProg.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, lum4Target.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, adaptRead.tex);
      gl.uniform1f(lumAdaptProg.u.uDt, dt);
      gl.uniform1f(lumAdaptProg.u.uReset, resetFlag ? 1.0 : 0.0);
      gl.uniform1f(lumAdaptProg.u.uDaylight, todState.daylight);
      gl.uniform1f(lumAdaptProg.u.uDusk, todState.dusk);
      drawTris(3);

      const tmp = adaptRead;
      adaptRead = adaptWrite;
      adaptWrite = tmp;
      gl.bindVertexArray(null);
      return adaptRead.tex;
    }

    function runBloomAndAnamorphic(srcColorTex) {
      const mips = quality.bloomMips;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVao);

      const m0 = bloomMips[0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, m0.a.fbo);
      gl.viewport(0, 0, m0.w, m0.h);
      gl.useProgram(bloomPrefilterProg.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcColorTex);
      gl.uniform2f(bloomPrefilterProg.u.uTexelSize, 1.0 / width, 1.0 / height);
      const dayBloomLift = todState.daylight * 0.72 + todState.dusk * 0.20;
      gl.uniform1f(bloomPrefilterProg.u.uThreshold, hdrFmt.useHDR ? (1.45 + dayBloomLift) : (0.88 + dayBloomLift * 0.16));
      gl.uniform1f(bloomPrefilterProg.u.uKnee, hdrFmt.useHDR ? 0.48 : 0.24);
      drawTris(3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, anamorphicA.fbo);
      gl.viewport(0, 0, anamorphicA.w, anamorphicA.h);
      gl.useProgram(bloomPrefilterProg.prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, srcColorTex);
      gl.uniform2f(bloomPrefilterProg.u.uTexelSize, 1.0 / width, 1.0 / height);
      gl.uniform1f(bloomPrefilterProg.u.uThreshold, hdrFmt.useHDR ? (2.35 + dayBloomLift * 0.95) : 0.94);
      gl.uniform1f(bloomPrefilterProg.u.uKnee, hdrFmt.useHDR ? 0.40 : 0.18);
      drawTris(3);

      gl.useProgram(anamorphicProg.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, anamorphicB.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, anamorphicA.tex);
      gl.uniform1f(anamorphicProg.u.uStepX, 2.2 / anamorphicA.w);
      gl.uniform1f(anamorphicProg.u.uDecay, 0.76);
      drawTris(3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, anamorphicA.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, anamorphicB.tex);
      gl.uniform1f(anamorphicProg.u.uStepX, 5.2 / anamorphicA.w);
      gl.uniform1f(anamorphicProg.u.uDecay, 0.72);
      drawTris(3);

      for (let i = 0; i < mips; i++) {
        const cur = bloomMips[i];
        if (i > 0) {
          const prev = bloomMips[i - 1];
          gl.bindFramebuffer(gl.FRAMEBUFFER, cur.a.fbo);
          gl.viewport(0, 0, cur.w, cur.h);
          gl.useProgram(bloomDownProg.prog);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, prev.a.tex);
          gl.uniform2f(bloomDownProg.u.uTexelSize, 1.0 / prev.w, 1.0 / prev.h);
          drawTris(3);
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.b.fbo);
        gl.viewport(0, 0, cur.w, cur.h);
        gl.useProgram(bloomBlurProg.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cur.a.tex);
        gl.uniform2f(bloomBlurProg.u.uDir, 1.0 / cur.w, 0.0);
        drawTris(3);

        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.a.fbo);
        gl.viewport(0, 0, cur.w, cur.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, cur.b.tex);
        gl.uniform2f(bloomBlurProg.u.uDir, 0.0, 1.0 / cur.h);
        drawTris(3);
      }

      for (let i = mips - 1; i > 0; i--) {
        const low = bloomMips[i];
        const high = bloomMips[i - 1];
        gl.bindFramebuffer(gl.FRAMEBUFFER, high.b.fbo);
        gl.viewport(0, 0, high.w, high.h);
        gl.useProgram(bloomUpProg.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, high.a.tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, low.a.tex);
        gl.uniform2f(bloomUpProg.u.uLowTexelSize, 1.0 / low.w, 1.0 / low.h);
        gl.uniform1f(bloomUpProg.u.uWeight, 0.72);
        drawTris(3);

        const tmp = high.a;
        high.a = high.b;
        high.b = tmp;
      }

      gl.bindVertexArray(null);
      bloomOutScratch.bloomTex = bloomMips[0].a.tex;
      bloomOutScratch.anamorphicTex = anamorphicA.tex;
      return bloomOutScratch;
    }

    function renderShadowCascade(target, vpMatrix, frustumPlanes, worldMaxDistSq, camPos, dynVertCount, fpOffset, fpCount, isFarCascade) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.res, target.res);
      gl.colorMask(false, false, false, false);
      gl.clearDepth(1.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(0.95, 1.65);
      gl.useProgram(shadowProg.prog);
      gl.uniformMatrix4fv(shadowProg.u.uLightVP, false, vpMatrix);
      gl.uniform1f(shadowProg.u.uHasCharAlpha, 0.0);

      // Skip interiorChunks in directional moonlight shadow maps (0 exterior impact; cuts ~450k hidden shadow tris!)
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.frontFace(gl.CCW);
      // Flat cobble terrain <= 3.5m doesn't cast building shadows; only elevated hills (San Michele) cast beyond 34m!
      drawChunkedMesh(terrainMesh, terrainChunks, frustumPlanes, null, camPos, 34.0 * 34.0, 3.6);
      if (isFarCascade) {
        drawChunkedMesh(worldMesh, worldChunks, frustumPlanes, null, camPos, worldMaxDistSq, 0, 2800, 0.0, 1.8);
      } else {
        // Near 28m cascade preserves upwind 135m building shadows (>=11.5m tall beyond 55m) while skipping distant sub-11.5m ground trims/props!
        drawChunkedMesh(worldMesh, worldChunks, frustumPlanes, null, camPos, worldMaxDistSq, 0, 1600, 42.0 * 42.0, 0, 0, 11.5, 55.0 * 55.0);
      }
      gl.disable(gl.CULL_FACE);
      if (dynVertCount > 0) {
        gl.uniform1f(shadowProg.u.uHasCharAlpha, 1.0);
        gl.activeTexture(gl.TEXTURE10);
        gl.bindTexture(gl.TEXTURE_2D, (textures && textures.charAtlasAlbedo) || safeTex.charAtlasAlbedo);
        drawDynSubset(dynVertCount, fpOffset, fpCount, true, false);
      }
      gl.bindVertexArray(null);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.colorMask(true, true, true, true);
    }

    function renderFrame(params) {
      if (!params) return;
      const frameNowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const dt = clamp(params.dt || 0.016, 0.001, 0.15);
      const rawFrameMs = lastRenderNowMs > 0 ? clamp(frameNowMs - lastRenderNowMs, 0.1, 250.0) : (dt * 1000.0);
      lastRenderNowMs = frameNowMs;
      frameTimeRing[frameTimeHead] = rawFrameMs;
      frameTimeHead = (frameTimeHead + 1) % FRAME_RING_CAP;
      if (frameTimeCount < FRAME_RING_CAP) frameTimeCount++;
      let ftSum = 0;
      for (let fi = 0; fi < frameTimeCount; fi++) {
        const v = frameTimeRing[fi];
        ftSum += v;
        frameTimeSortScratch[fi] = v;
      }
      // Zero-allocation insertion sort over active ring window
      for (let fi = 1; fi < frameTimeCount; fi++) {
        const key = frameTimeSortScratch[fi];
        let fj = fi - 1;
        while (fj >= 0 && frameTimeSortScratch[fj] > key) {
          frameTimeSortScratch[fj + 1] = frameTimeSortScratch[fj];
          fj--;
        }
        frameTimeSortScratch[fj + 1] = key;
      }
      stats.frameTimeMs = rawFrameMs;
      stats.frameTimeAvgMs = ftSum / frameTimeCount;
      stats.frameTimeP95Ms = frameTimeSortScratch[Math.min(frameTimeCount - 1, Math.floor(frameTimeCount * 0.95))];

      // Automatic 60-FPS dynamic internal render scale governor (0.75..1.0 in 'auto' mode, trimmed mean ignores single-frame OS hiccups & skips cooldown stalls!)
      if (renderScaleMode === 'auto') {
        if (govWarmup > 0) {
          govWarmup--;
        } else if (govCooldown > 0) {
          govCooldown--;
        } else {
          if (rawFrameMs < 90.0) {
            govRing[govHead] = clamp(rawFrameMs, 4.0, 45.0);
            govHead = (govHead + 1) % GOV_WINDOW;
            if (govCount < GOV_WINDOW) govCount++;
          }
          if (govCount >= GOV_WINDOW) {
            // Trimmed mean over middle 12 of 16 frames (drops top-2 & bottom-2 outliers -> immune to single hiccups!)
            for (let gi = 0; gi < GOV_WINDOW; gi++) govSortScratch[gi] = govRing[gi];
            for (let gi = 1; gi < GOV_WINDOW; gi++) {
              const key = govSortScratch[gi];
              let gj = gi - 1;
              while (gj >= 0 && govSortScratch[gj] > key) {
                govSortScratch[gj + 1] = govSortScratch[gj];
                gj--;
              }
              govSortScratch[gj + 1] = key;
            }
            let gSum = 0.0;
            for (let gi = 2; gi < GOV_WINDOW - 2; gi++) gSum += govSortScratch[gi];
            const gAvg = gSum / (GOV_WINDOW - 4);
            if (gAvg > 16.4 && dynamicScale > 0.64) {
              dynamicScale = Math.max(0.64, Math.round((dynamicScale - 0.08) * 100) / 100);
              govCooldown = 4;
              govCount = 0;
              govHead = 0;
              computeAndApplyResolution(false);
            } else if (gAvg < 13.5 && dynamicScale < 1.0) {
              dynamicScale = Math.min(1.0, Math.round((dynamicScale + 0.04) * 100) / 100);
              govCooldown = 24;
              govCount = 0;
              govHead = 0;
              computeAndApplyResolution(false);
            }
          }
        }
      }

      stats.drawCalls = 0;
      stats.triangles = 0;
      stats.culledChunks = 0;
      stats.petalDrawCount = 0;
      stats.rainDrawCount = 0;
      stats.unjitteredPostTaa = false;

      if (!sceneMRT || canvas.width !== displayW || canvas.height !== displayH) {
        resize();
      }

      const waterY = finiteOr(params.waterY, defaultWaterY);
      const time = finiteOr(params.time, lastGoodTime);
      lastGoodTime = time;
      const fovDeg = clamp(finiteOr(params.fovDeg, 58.0), 12.0, 120.0);

      // Component-level finite camera & lookAt recovery: even if upstream passes [x, NaN, z] or lookAt == camPos,
      // viewMat/vpJitMat NEVER turn NaN or singular!
      let poseRecovered = false;
      const rawCam = params.camPos;
      if (rawCam && rawCam.length >= 3) {
        const cxOk = Number.isFinite(rawCam[0]);
        const cyOk = Number.isFinite(rawCam[1]);
        const czOk = Number.isFinite(rawCam[2]);
        safeCamPos[0] = cxOk ? clamp(rawCam[0], -4600.0, 4600.0) : lastGoodCamPos[0];
        safeCamPos[2] = czOk ? clamp(rawCam[2], -4600.0, 4600.0) : lastGoodCamPos[2];
        if (cyOk) {
          safeCamPos[1] = clamp(rawCam[1], -80.0, 480.0);
        } else {
          const recWalkY = (typeof NOCTURNE.getWalkableHeight === 'function')
            ? NOCTURNE.getWalkableHeight(safeCamPos[0], safeCamPos[2])
            : NaN;
          safeCamPos[1] = Number.isFinite(recWalkY) ? (Math.max(recWalkY, waterY) + 1.68) : lastGoodCamPos[1];
        }
        if (!cxOk || !cyOk || !czOk) poseRecovered = true;
      } else {
        safeCamPos[0] = lastGoodCamPos[0];
        safeCamPos[1] = lastGoodCamPos[1];
        safeCamPos[2] = lastGoodCamPos[2];
        poseRecovered = true;
      }

      const rawLook = params.lookAt;
      if (rawLook && rawLook.length >= 3) {
        const lxOk = Number.isFinite(rawLook[0]);
        const lyOk = Number.isFinite(rawLook[1]);
        const lzOk = Number.isFinite(rawLook[2]);
        if (lxOk && lzOk) {
          safeLookAt[0] = clamp(rawLook[0], -4800.0, 4800.0);
          safeLookAt[2] = clamp(rawLook[2], -4800.0, 4800.0);
          safeLookAt[1] = lyOk
            ? clamp(rawLook[1], -120.0, 520.0)
            : (safeCamPos[1] + (lastGoodLookAt[1] - lastGoodCamPos[1]));
        } else {
          safeLookAt[0] = safeCamPos[0] + lastGoodFwd[0] * 4.0;
          safeLookAt[1] = safeCamPos[1] + lastGoodFwd[1] * 4.0;
          safeLookAt[2] = safeCamPos[2] + lastGoodFwd[2] * 4.0;
        }
        if (!lxOk || !lyOk || !lzOk) poseRecovered = true;
      } else {
        safeLookAt[0] = safeCamPos[0] + lastGoodFwd[0] * 4.0;
        safeLookAt[1] = safeCamPos[1] + lastGoodFwd[1] * 4.0;
        safeLookAt[2] = safeCamPos[2] + lastGoodFwd[2] * 4.0;
        poseRecovered = true;
      }

      const lookDx = safeLookAt[0] - safeCamPos[0];
      const lookDy = safeLookAt[1] - safeCamPos[1];
      const lookDz = safeLookAt[2] - safeCamPos[2];
      const lookLen = Math.hypot(lookDx, lookDy, lookDz);
      if (!(lookLen > 1e-4) || !Number.isFinite(lookLen)) {
        safeLookAt[0] = safeCamPos[0] + lastGoodFwd[0] * 4.0;
        safeLookAt[1] = safeCamPos[1] + lastGoodFwd[1] * 4.0;
        safeLookAt[2] = safeCamPos[2] + lastGoodFwd[2] * 4.0;
        poseRecovered = true;
      } else {
        lastGoodFwd[0] = lookDx / lookLen;
        lastGoodFwd[1] = lookDy / lookLen;
        lastGoodFwd[2] = lookDz / lookLen;
      }
      lastGoodCamPos[0] = safeCamPos[0];
      lastGoodCamPos[1] = safeCamPos[1];
      lastGoodCamPos[2] = safeCamPos[2];
      lastGoodLookAt[0] = safeLookAt[0];
      lastGoodLookAt[1] = safeLookAt[1];
      lastGoodLookAt[2] = safeLookAt[2];

      const camPos = safeCamPos;
      const lookAt = safeLookAt;

      // Update dynamic Conservatory & Cathedral bounds uniforms from params / NOCTURNE
      syncLandmarkBounds(params.conservatoryBounds, params.cathedralBounds);
      const bass = clamp(params.bass || 0, 0, 1.5);
      const piano = clamp(params.piano || 0, 0, 1.5);
      const high = clamp(params.high || 0, 0, 1.5);
      const weather = clamp(typeof params.weather === 'number' ? params.weather : 0.78, 0, 1);
      const roseBurst = clamp(params.roseBurst || 0, 0, 2.8);

      // Resolve decoupled weather/lightning/wind/fog/petal parameters (clean defaults when weatherDirector omitted)
      const wdRaw = params.weatherDirector;
      const wdState = wdRaw ? (typeof wdRaw.getState === 'function' ? wdRaw.getState() : wdRaw) : null;
      const wdParams = (wdState && wdState.params) ? wdState.params : wdState;

      wState.rainDensity = clamp(
        typeof params.rainDensity === 'number' ? params.rainDensity
          : (wdParams && typeof wdParams.rainDensity === 'number' ? wdParams.rainDensity : weather),
        0, 1
      );
      wState.eaveDripRate = clamp(
        typeof params.eaveDripRate === 'number' ? params.eaveDripRate
          : (wdParams && typeof wdParams.eaveDripRate === 'number' ? wdParams.eaveDripRate : weather),
        0, 1
      );
      wState.puddleWetness = clamp(
        typeof params.puddleWetness === 'number' ? params.puddleWetness
          : (wdParams && typeof wdParams.puddleWetness === 'number' ? wdParams.puddleWetness : (0.45 + 0.55 * weather)),
        0, 1
      );
      wState.puddleCoverage = clamp(
        typeof params.puddleCoverage === 'number' ? params.puddleCoverage
          : (wdParams && typeof wdParams.puddleCoverage === 'number' ? wdParams.puddleCoverage : (0.16 + 0.34 * wState.rainDensity)),
        0.05, 0.85
      );
      wState.rainStreakWidth = clamp(
        typeof params.rainStreakWidth === 'number' ? params.rainStreakWidth
          : (wdParams && typeof wdParams.rainStreakWidth === 'number' ? wdParams.rainStreakWidth : 1.0),
        0.72, 1.25
      );
      const rawShutterLen = typeof params.rainShutterLength === 'number' ? params.rainShutterLength
        : (wdParams && typeof wdParams.rainShutterLength === 'number' ? wdParams.rainShutterLength : null);
      wState.rainShutterScale = clamp(
        typeof params.rainShutterScale === 'number' ? params.rainShutterScale
          : (typeof params.dropletShutterScale === 'number' ? params.dropletShutterScale
            : (wdParams && typeof wdParams.dropletShutterScale === 'number' ? wdParams.dropletShutterScale
              : (rawShutterLen !== null ? (rawShutterLen / 0.38) : 1.0))),
        0.55, 1.45
      );
      wState.rainLightScatter = clamp(
        typeof params.rainLightScatter === 'number' ? params.rainLightScatter
          : (typeof params.lightConeRainScatter === 'number' ? params.lightConeRainScatter
            : (wdParams && typeof wdParams.lightConeRainScatter === 'number' ? wdParams.lightConeRainScatter : 1.25)),
        0.4, 2.0
      );
      wState.rainSheetOpacity = clamp(
        typeof params.rainSheetOpacity === 'number' ? params.rainSheetOpacity
          : (wdParams && typeof wdParams.rainSheetOpacity === 'number' ? wdParams.rainSheetOpacity : (0.36 * wState.rainDensity)),
        0, 1.0
      );
      wState.runnelStrength = clamp(
        typeof params.runnelStrength === 'number' ? params.runnelStrength
          : (wdParams && typeof wdParams.runnelStrength === 'number' ? wdParams.runnelStrength : 0.82),
        0, 1.25
      );
      wState.puddleRippleAmp = clamp(
        typeof params.puddleRippleAmp === 'number' ? params.puddleRippleAmp
          : (wdParams && typeof wdParams.puddleRippleAmp === 'number' ? wdParams.puddleRippleAmp : 0.86),
        0, 1.25
      );
      wState.windGustTurbulence = clamp(
        typeof params.windGustTurbulence === 'number' ? params.windGustTurbulence
          : (wdParams && typeof wdParams.windGustTurbulence === 'number' ? wdParams.windGustTurbulence : 0.45),
        0, 1.25
      );
      wState.cloudCover = clamp(
        typeof params.cloudCover === 'number' ? params.cloudCover
          : (wdParams && typeof wdParams.cloudCover === 'number' ? wdParams.cloudCover : 0.72),
        0, 1
      );
      wState.cloudParting = clamp(
        typeof params.cloudParting === 'number' ? params.cloudParting
          : (wdParams && typeof wdParams.cloudParting === 'number' ? wdParams.cloudParting : 0.20),
        0, 1
      );
      wState.moonGlow = clamp(
        typeof params.moonGlow === 'number' ? params.moonGlow
          : (wdParams && typeof wdParams.moonGlow === 'number' ? wdParams.moonGlow : 0.90),
        0, 2.5
      );
      wState.fogDensity = clamp(
        typeof params.fogDensity === 'number' ? params.fogDensity
          : (wdParams && typeof wdParams.fogDensity === 'number' ? wdParams.fogDensity : 0.60),
        0, 1.5
      );
      wState.fogBoost = clamp(
        typeof params.fogBoost === 'number' ? params.fogBoost
          : (wdParams && typeof wdParams.fogBoost === 'number' ? wdParams.fogBoost : 1.0),
        0.2, 4.0
      );
      wState.mistAlpha = clamp(
        typeof params.mistAlpha === 'number' ? params.mistAlpha
          : (wdParams && typeof wdParams.mistAlpha === 'number' ? wdParams.mistAlpha : 1.0),
        0, 1.5
      );
      wState.coneBoost = clamp(
        typeof params.coneBoost === 'number' ? params.coneBoost
          : (wdParams && typeof wdParams.coneBoost === 'number' ? wdParams.coneBoost : 1.0),
        0.2, 2.5
      );
      wState.petalBoost = clamp(
        typeof params.petalBoost === 'number' ? params.petalBoost
          : (wdParams && typeof wdParams.petalBoost === 'number' ? wdParams.petalBoost
            : (wdParams && typeof wdParams.petalSwirl === 'number' ? wdParams.petalSwirl : 0.45)),
        0, 2.0
      );
      wState.lensRain = clamp(
        typeof params.lensRain === 'number' ? params.lensRain
          : (wdParams && typeof wdParams.lensRain === 'number' ? wdParams.lensRain : weather),
        0, 1
      );
      wState.lightningFlash = clamp(
        typeof params.lightningFlash === 'number' ? params.lightningFlash
          : (wdState && typeof wdState.lightningFlash === 'number' ? wdState.lightningFlash : 0.0),
        0, 2.5
      );
      wState.lightningSeed = finiteOr(
        typeof params.lightningSeed === 'number' ? params.lightningSeed
          : (wdState && typeof wdState.lightningSeed === 'number' ? wdState.lightningSeed : 1107.0),
        1107.0
      );
      wState.lightningAge = clamp(
        typeof params.lightningAge === 'number' ? params.lightningAge
          : (wdState && typeof wdState.lightningAge === 'number' ? wdState.lightningAge : 0.0),
        0, 1.0
      );
      // Story Mode darkness, dread & magnesium lantern flare (0 in Free-Roam)
      wState.storyDark = clamp(
        typeof params.storyDarkness === 'number' ? params.storyDarkness
          : (typeof params.uStoryDark === 'number' ? params.uStoryDark
            : (wdState && typeof wdState.storyDarkness === 'number' ? wdState.storyDarkness : 0.0)),
        0, 1.0
      );
      wState.dread = clamp(
        typeof params.dread === 'number' ? params.dread
          : (typeof params.uDread === 'number' ? params.uDread : 0.0),
        0, 1.0
      );
      wState.dreadPulse = clamp(
        typeof params.dreadPulse === 'number' ? params.dreadPulse
          : (typeof params.uDreadPulse === 'number' ? params.uDreadPulse : 0.0),
        0, 1.0
      );
      wState.flare = clamp(
        typeof params.flare === 'number' ? params.flare
          : (typeof params.uFlare === 'number' ? params.uFlare : 0.0),
        0, 1.0
      );
      // Resolve Time-of-Day lighting parameters (falls back cleanly to exact Midnight Venice when omitted)
      const todSrc = params.todParams || (wdState && wdState.todParams) || null;
      if (todSrc) {
        copyVec3Scratch(celestialDirScratch, todSrc.celestialDir, MOON_DIR[0], MOON_DIR[1], MOON_DIR[2]);
        v3Norm(celestialDirScratch, celestialDirScratch[0], celestialDirScratch[1], celestialDirScratch[2]);
        copyVec3Scratch(celestialColScratch, todSrc.celestialColor, 0.8288, 1.0656, 1.5984);
        copyVec3Scratch(skyZenithScratch, todSrc.skyZenith, 0.0025, 0.0055, 0.017);
        copyVec3Scratch(skyMidScratch, todSrc.skyMid, 0.0085, 0.017, 0.042);
        copyVec3Scratch(skyHorizonScratch, todSrc.skyHorizon, 0.019, 0.029, 0.054);
        copyVec3Scratch(ambientSkyScratch, todSrc.ambientSky, 0.034, 0.054, 0.096);
        copyVec3Scratch(ambientGroundScratch, todSrc.ambientGround, 0.018, 0.017, 0.020);
        copyVec3Scratch(fogTintScratch, todSrc.fogTint, 0.007, 0.013, 0.027);
        todState.daylight = clamp(typeof todSrc.daylight === 'number' ? todSrc.daylight : 0.0, 0.0, 1.0);
        todState.dusk = clamp(typeof todSrc.dusk === 'number' ? todSrc.dusk : 0.0, 0.0, 1.0);
        todState.lampScale = clamp(typeof todSrc.lampScale === 'number' ? todSrc.lampScale : 1.0, 0.0, 1.0);
      } else {
        celestialDirScratch[0] = MOON_DIR[0]; celestialDirScratch[1] = MOON_DIR[1]; celestialDirScratch[2] = MOON_DIR[2];
        celestialColScratch[0] = 0.8288; celestialColScratch[1] = 1.0656; celestialColScratch[2] = 1.5984;
        skyZenithScratch[0] = 0.0025; skyZenithScratch[1] = 0.0055; skyZenithScratch[2] = 0.017;
        skyMidScratch[0] = 0.0085; skyMidScratch[1] = 0.017; skyMidScratch[2] = 0.042;
        skyHorizonScratch[0] = 0.019; skyHorizonScratch[1] = 0.029; skyHorizonScratch[2] = 0.054;
        ambientSkyScratch[0] = 0.034; ambientSkyScratch[1] = 0.054; ambientSkyScratch[2] = 0.096;
        ambientGroundScratch[0] = 0.018; ambientGroundScratch[1] = 0.017; ambientGroundScratch[2] = 0.020;
        fogTintScratch[0] = 0.007; fogTintScratch[1] = 0.013; fogTintScratch[2] = 0.027;
        todState.daylight = 0.0;
        todState.dusk = 0.0;
        todState.lampScale = 1.0;
      }
      const sunVisFrame = clamp(todState.daylight + todState.dusk, 0.0, 1.0);
      clearColorBuf[0] = 0.008 + (skyHorizonScratch[0] * 0.55 - 0.008) * sunVisFrame;
      clearColorBuf[1] = 0.014 + (skyHorizonScratch[1] * 0.55 - 0.014) * sunVisFrame;
      clearColorBuf[2] = 0.034 + (skyHorizonScratch[2] * 0.55 - 0.034) * sunVisFrame;

      const isPreviewVal = (typeof params.isPreview === 'boolean'
        ? params.isPreview
        : (isPreviewMode || (typeof global !== 'undefined' && global.NOCTURNE_APP_MODE === 'preview'))) ? 1.0 : 0.0;
      const lPosSrc = params.lightningPos || (wdState && wdState.lightningPos) || null;
      copyVec3Scratch(lightningPosScratch, lPosSrc, 0.0, 48.0, -26.0);
      const wVecSrc = params.windVec || (wdParams && wdParams.windVec) || null;
      if (wVecSrc && wVecSrc.length >= 2 && Number.isFinite(wVecSrc[0]) && Number.isFinite(wVecSrc[1])) {
        windVecScratch[0] = wVecSrc[0];
        windVecScratch[1] = wVecSrc[1];
      } else {
        windVecScratch[0] = 3.6;
        windVecScratch[1] = 2.0;
      }

      copyVec3Scratch(safePianoPos, params.pianoPos || NOCTURNE.PIANO_POS, fallbackPiano[0], fallbackPiano[1], fallbackPiano[2]);
      copyVec3Scratch(safeRosePos1, params.rosePos1 || NOCTURNE.ROSE_POS_1, fallbackRose1[0], fallbackRose1[1], fallbackRose1[2]);
      copyVec3Scratch(safeRosePos2, params.rosePos2 || NOCTURNE.ROSE_POS_2, fallbackRose2[0], fallbackRose2[1], fallbackRose2[2]);
      copyVec3Scratch(safeCemeteryPos, params.cemeteryPos || NOCTURNE.CEMETERY_POS, fallbackCem[0], fallbackCem[1], fallbackCem[2]);
      const pianoPos = safePianoPos;
      const rosePos1 = safeRosePos1;
      const rosePos2 = safeRosePos2;
      const cemeteryPos = safeCemeteryPos;

      const indoorInfo = detectCameraBuilding(camPos, params.indoor, params.buildingId);
      const inCathedral = !!(indoorInfo.indoor && indoorInfo.buildingId === 'cathedral');
      const camIndoorVal = typeof params.camIndoor === 'number'
        ? clamp(params.camIndoor, 0.0, 1.0)
        : (indoorInfo.indoor ? 1.0 : 0.0);

      if (params.lanternPos && params.lanternPos.length >= 3 && Number.isFinite(params.lanternPos[0]) && Number.isFinite(params.lanternPos[1]) && Number.isFinite(params.lanternPos[2])) {
        lanternPosScratch[0] = params.lanternPos[0];
        lanternPosScratch[1] = params.lanternPos[1];
        lanternPosScratch[2] = params.lanternPos[2];
      } else if (Array.isArray(params.activeLights) && params.activeLights.length > 0 && params.activeLights[0] && Number.isFinite(params.activeLights[0].x) && Number.isFinite(params.activeLights[0].y) && Number.isFinite(params.activeLights[0].z)) {
        const l0 = params.activeLights[0];
        lanternPosScratch[0] = l0.x;
        lanternPosScratch[1] = l0.y;
        lanternPosScratch[2] = l0.z;
        lanternColScratch[0] = finiteOr(l0.r, 1.45);
        lanternColScratch[1] = finiteOr(l0.g, 1.02);
        lanternColScratch[2] = finiteOr(l0.b, 0.48);
      } else {
        lanternPosScratch[0] = camPos[0];
        lanternPosScratch[1] = camPos[1] - 0.35;
        lanternPosScratch[2] = camPos[2];
      }
      if (params.lanternCol && params.lanternCol.length >= 3 && Number.isFinite(params.lanternCol[0]) && Number.isFinite(params.lanternCol[1]) && Number.isFinite(params.lanternCol[2])) {
        lanternColScratch[0] = params.lanternCol[0];
        lanternColScratch[1] = params.lanternCol[1];
        lanternColScratch[2] = params.lanternCol[2];
      } else if (!(Array.isArray(params.activeLights) && params.activeLights.length > 0 && params.activeLights[0] && !params.lanternPos)) {
        lanternColScratch[0] = 1.45;
        lanternColScratch[1] = 1.02;
        lanternColScratch[2] = 0.48;
      }

      // X Lantern-Off Stealth smooth transition: extinguishes lantern light & rain-cone sparkle to tiny 0.03 ember!
      const isLanternDimmed = !!(params.lanternDimmed || params.lanternStealth || params.stealthLanternOff);
      const targetStealth = typeof params.stealthFactor === 'number'
        ? clamp(params.stealthFactor, 0.0, 1.0)
        : (isLanternDimmed ? 1.0 : 0.0);
      const stealthLerp = Math.min(1.0, dt * 8.5);
      stealthSmooth += (targetStealth - stealthSmooth) * stealthLerp;
      if (Math.abs(stealthSmooth - targetStealth) < 0.002) stealthSmooth = targetStealth;
      if (lanternColScratch[0] > 0.25) {
        const lanternVis = 1.0 - 0.97 * stealthSmooth;
        lanternColScratch[0] *= lanternVis;
        lanternColScratch[1] *= lanternVis;
        lanternColScratch[2] *= lanternVis;
      }

      // Populate up to 4 nearest optional doorOccluders for soft doorway portal light/wetness spill
      const doorOccluders = Array.isArray(params.doorOccluders) ? params.doorOccluders : null;
      doorPortalCount = 0;
      if (doorOccluders && doorOccluders.length > 0) {
        for (let di = 0; di < doorOccluders.length && doorPortalCount < 4; di++) {
          const d = doorOccluders[di];
          if (!d || (d.open || 0) <= 0.05) continue;
          const px = d.x !== undefined ? d.x : d.cx;
          const py = d.y !== undefined ? d.y : ((d.y0 !== undefined ? d.y0 : 0.0) + 1.2);
          const pz = d.z !== undefined ? d.z : d.cz;
          if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;
          const dx = px - camPos[0], dz = pz - camPos[2];
          if (dx * dx + dz * dz > 28.0 * 28.0) continue;
          const o = doorPortalCount * 4;
          doorPortalBuf[o]     = px;
          doorPortalBuf[o + 1] = py;
          doorPortalBuf[o + 2] = pz;
          doorPortalBuf[o + 3] = clamp(d.open, 0.0, 1.0);
          doorPortalAxesBuf[o]     = d.nx !== undefined ? d.nx : 0.0;
          doorPortalAxesBuf[o + 1] = d.nz !== undefined ? d.nz : 0.0;
          doorPortalAxesBuf[o + 2] = d.halfW !== undefined ? d.halfW : 0.75;
          doorPortalAxesBuf[o + 3] = 0.0;
          doorPortalCount++;
        }
      }

      // Upload dynamic vertex stream (character, doors, tram, piano keys, ravens, FP viewmodel)
      let dynVertCount = 0;
      if (params.dynVerts && params.dynVertCount > 0 && params.dynVerts.length >= VERTEX_FLOATS) {
        const maxAvailVerts = Math.floor(params.dynVerts.length / VERTEX_FLOATS);
        dynVertCount = Math.max(0, Math.min(params.dynVertCount | 0, maxAvailVerts));
        if (dynVertCount > 0) {
          const neededFloats = dynVertCount * VERTEX_FLOATS;
          gl.bindBuffer(gl.ARRAY_BUFFER, dynVbo);
          if (neededFloats > dynFloatCapacity) {
            dynFloatCapacity = Math.ceil(neededFloats * 1.25);
            gl.bufferData(gl.ARRAY_BUFFER, dynFloatCapacity * 4, gl.DYNAMIC_DRAW);
          }
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, params.dynVerts.subarray(0, neededFloats));
        }
      }

      const hasFpRange = !!(params.firstPerson !== false && params.fpViewVertCount > 0 && dynVertCount > 0);
      const fpOffset = hasFpRange ? clamp(params.fpViewVertOffset | 0, 0, dynVertCount) : 0;
      let fpCount = hasFpRange ? clamp(params.fpViewVertCount | 0, 0, dynVertCount - fpOffset) : 0;
      if (fpCount > 0 && params.dynVerts) {
        // Fast O(1) strided spot-check of FP viewmodel vertices so a corrupted skinning pose can never poison depthRange(0, 0.35)!
        const fpStep = Math.max(1, Math.floor(fpCount / 16));
        for (let vi = fpOffset; vi < fpOffset + fpCount; vi += fpStep) {
          const base = vi * VERTEX_FLOATS;
          if (!Number.isFinite(params.dynVerts[base]) || !Number.isFinite(params.dynVerts[base + 1]) || !Number.isFinite(params.dynVerts[base + 2])) {
            fpCount = 0;
            break;
          }
        }
      }
      const shadowFarDynCount = (typeof params.shadowFarDynVertCount === 'number' && params.shadowFarDynVertCount >= 0)
        ? clamp(params.shadowFarDynVertCount | 0, 0, dynVertCount)
        : dynVertCount;

      // Compute camera matrices, detect teleport cut, apply Halton subpixel jitter for TAA
      const nearPlane = clamp(typeof params.nearPlane === 'number' ? params.nearPlane : 0.20, 0.045, 0.25);
      const farPlane = 4800.0;
      const aspect = width / Math.max(height, 1);
      const fovRad = (fovDeg * Math.PI) / 180.0;
      const tanHalfFov = Math.tan(fovRad * 0.5);

      mat4Perspective(projUnjitMat, fovRad, aspect, nearPlane, farPlane);
      mat4LookAt(viewMat, camPos, lookAt, worldUp, camBasis);
      mat4Mul(vpUnjitMat, projUnjitMat, viewMat);

      const camJump = Math.hypot(camPos[0] - prevCamPos[0], camPos[1] - prevCamPos[1], camPos[2] - prevCamPos[2]);
      const fwdDot = camBasis.fwd[0] * prevCamFwd[0] + camBasis.fwd[1] * prevCamFwd[1] + camBasis.fwd[2] * prevCamFwd[2];
      const resetHistory = !taaHistoryValid || poseRecovered || !!params.resetHistory || !(camJump <= 3.5) || !(fwdDot >= 0.72);

      // Full-world 4096^2 Sky-Occlusion map covers 100% of ±860m (1,680m x 1,680m) with ZERO mid-game rebakes unless out-of-bounds or forced!
      const skyOccDrift = Math.hypot(camPos[0] - skyOccOriginScratch[0], camPos[2] - skyOccOriginScratch[1]);
      const desiredWorldHalf = Math.max(DEFAULT_SKY_OCC_HALF, (typeof NOCTURNE.WORLD_BOUNDS === 'number' ? NOCTURNE.WORLD_BOUNDS : 840.0) + 20.0);
      if (skyOccHalf < desiredWorldHalf - 1.0 || skyOccDrift > (skyOccHalf - 60.0) || !!params.forceSkyOccRebake) {
        bakeSkyOcclusionMap(skyOccDrift > (skyOccHalf - 60.0) ? [camPos[0], camPos[2]] : [0.0, 0.0]);
      }

      const useTaa = (quality.useTaa || taaExplicit) && options.taa;
      projJitMat.set(projUnjitMat);
      if (useTaa && !resetHistory) {
        const h = HALTON_16[frameIndex % quality.taaLen];
        projJitMat[8] += (h[0] * 2.0) / width;
        projJitMat[9] += (h[1] * 2.0) / height;
      }
      mat4Invert(invProjJitMat, projJitMat);
      mat4Mul(vpJitMat, projJitMat, viewMat);
      mat4Invert(invVpJitMat, vpJitMat);

      reflCamPos[0] = camPos[0];
      reflCamPos[1] = 2.0 * waterY - camPos[1];
      reflCamPos[2] = camPos[2];
      reflLookAt[0] = lookAt[0];
      reflLookAt[1] = 2.0 * waterY - lookAt[1];
      reflLookAt[2] = lookAt[2];
      mat4LookAt(reflViewMat, reflCamPos, reflLookAt, worldUp, reflBasis);
      mat4Mul(reflVPMat, projUnjitMat, reflViewMat);

      // 2-Cascade CSM: Near 28m (hero/doorway precision) + Far 125m (city skyline, every 3rd frame on slow motion)
      buildTexelSnappedShadowVP(camPos, 28.0, shadowTarget.res, lightVPMat, 120.0, 140.0);
      farShadowFrameAge++;
      const farCamMove = Math.hypot(
        camPos[0] - lastFarShadowCamPos[0],
        camPos[1] - lastFarShadowCamPos[1],
        camPos[2] - lastFarShadowCamPos[2]
      );
      const farCadence = farCamMove < 0.35 ? 16 : (farCamMove < 1.5 ? 8 : 6);
      const celDirDot = celestialDirScratch[0] * lastFarShadowCelDir[0]
                      + celestialDirScratch[1] * lastFarShadowCelDir[1]
                      + celestialDirScratch[2] * lastFarShadowCelDir[2];
      const celDirChanged = celDirDot < 0.9996;
      const updateFarShadow = !farShadowValid || celDirChanged || (!indoorInfo.indoor && (resetHistory || !!params.lightningCut || farShadowFrameAge >= farCadence));
      if (updateFarShadow) {
        buildTexelSnappedShadowVP(camPos, 125.0, shadowFarTarget.res, lightVPFarMat, 185.0, 225.0);
        extractFrustumPlanes(frustumShadowFar, lightVPFarMat);
        lastFarShadowCamPos[0] = camPos[0];
        lastFarShadowCamPos[1] = camPos[1];
        lastFarShadowCamPos[2] = camPos[2];
        lastFarShadowCelDir[0] = celestialDirScratch[0];
        lastFarShadowCelDir[1] = celestialDirScratch[1];
        lastFarShadowCelDir[2] = celestialDirScratch[2];
        farShadowFrameAge = 0;
      }

      // Extract 6-plane frustums for spatial chunk culling across all passes
      extractFrustumPlanes(frustumMain, vpUnjitMat);
      extractFrustumPlanes(frustumShadow, lightVPMat);
      extractFrustumPlanes(frustumRefl, reflVPMat);

      // Dominant contact shadow direction in view space (celestial light outdoors, warm ceiling chandelier angle indoors!)
      const cLx = indoorInfo.indoor ? 0.18 : celestialDirScratch[0];
      const cLy = indoorInfo.indoor ? 0.96 : celestialDirScratch[1];
      const cLz = indoorInfo.indoor ? -0.18 : celestialDirScratch[2];
      v3Norm(
        contactLightView,
        viewMat[0] * cLx + viewMat[4] * cLy + viewMat[8]  * cLz,
        viewMat[1] * cLx + viewMat[5] * cLy + viewMat[9]  * cLz,
        viewMat[2] * cLx + viewMat[6] * cLy + viewMat[10] * cLz
      );

      const lightCount = selectActiveLights(params.activeLights, camPos, lookAt, time, piano, bass, indoorInfo, doorOccluders, frustumMain, frustumRefl, quality.maxLights, stealthSmooth, wState.storyDark, wState.flare, todState.lampScale);

      // Clean WebGL state reset
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.CULL_FACE);
      gl.colorMask(true, true, true, true);
      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.BLEND);

      // =====================================================================
      // PASS 1 — 2-Cascade Directional Moonlight Shadow Maps (Near 28m + Far 125m)
      // =====================================================================
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, null);

      renderShadowCascade(shadowTarget, lightVPMat, frustumShadow, 135.0 * 135.0, camPos, dynVertCount, fpOffset, fpCount, false);
      if (updateFarShadow) {
        renderShadowCascade(shadowFarTarget, lightVPFarMat, frustumShadowFar, 126.0 * 126.0, camPos, 0, 0, 0, true);
        farShadowValid = true;
      }

      // =====================================================================
      // PASS 2 — Planar Mirror Reflection FBO (All 5 Canals/Rii; crisp 30Hz on smooth/still camera!)
      // =====================================================================
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, null);

      const reflCelDot = celestialDirScratch[0] * lastReflCelDir[0]
                       + celestialDirScratch[1] * lastReflCelDir[1]
                       + celestialDirScratch[2] * lastReflCelDir[2];
      const reflTodChanged = reflCelDot < 0.9996 || Math.abs(sunVisFrame - lastReflSunVis) > 0.01;
      const stillReflCam = !resetHistory && !reflTodChanged && reflectValid && camJump < 0.04 && fwdDot > 0.9992;
      const slowReflPan = !resetHistory && !reflTodChanged && reflectValid && camJump < 1.50 && fwdDot > 0.940;
      const skipReflFrame = !reflTodChanged && (indoorInfo.indoor
        || (stillReflCam && (frameIndex % 3) !== 0)
        || (slowReflPan && ((frameIndex & 1) === 1))
        || (camPos[1] > 14.0 && reflectValid && !resetHistory && (frameIndex % 3) !== 0));
      if (!skipReflFrame || !reflectValid) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, reflectTarget.fbo);
        gl.drawBuffers(DRAW_BUF_1);
        gl.viewport(0, 0, reflectTarget.w, reflectTarget.h);
        gl.clearColor(clearColorBuf[0], clearColorBuf[1], clearColorBuf[2], 0.0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        drawPBRGeometry(reflVPMat, reflViewMat, reflCamPos, waterY, time, weather, piano, bass, pianoPos, true, useTaa, lightCount, dynVertCount, frustumRefl, false, fpOffset, fpCount, false, null);
        drawSky(reflBasis, reflCamPos, tanHalfFov, aspect, time, weather, bass);
        const dConsX = camPos[0] - conservatoryBoundsScratch[0];
        const dConsZ = camPos[2] - conservatoryBoundsScratch[1];
        if (dConsX * dConsX + dConsZ * dConsZ < 65.0 * 65.0) {
          drawGlass(reflVPMat, reflCamPos, waterY, time, weather, true, lightCount, indoorInfo.indoor);
        }
        lastReflCelDir[0] = celestialDirScratch[0];
        lastReflCelDir[1] = celestialDirScratch[1];
        lastReflCelDir[2] = celestialDirScratch[2];
        lastReflSunVis = sunVisFrame;
        reflectValid = true;
      }

      // =====================================================================
      // PASS 3 — Main HDR Scene MRT Pass (Att0: HDR + DynMask, Att1: ViewNormal + Roughness)
      // =====================================================================
      gl.bindFramebuffer(gl.FRAMEBUFFER, sceneMRT.fbo);
      gl.drawBuffers(DRAW_BUF_2);
      gl.viewport(0, 0, width, height);
      gl.clearBufferfv(gl.COLOR, 0, clearColorBuf);
      gl.clearBufferfv(gl.COLOR, 1, clearNormBuf);
      gl.clearBufferfv(gl.DEPTH, 0, clearDepthBuf);

      // 3A. Opaque 28-Layer PBR Terrain + Frustum-Culled World + Interiors + Dynamic Actors
      drawPBRGeometry(vpJitMat, viewMat, camPos, waterY, time, weather, piano, bass, pianoPos, false, useTaa, lightCount, dynVertCount, frustumMain, inCathedral, fpOffset, fpCount, indoorInfo.indoor, indoorInfo.buildingId);

      // 3A-i. Engraved Hilltop Marble Angel Bronze & Gold-Leaf Epitaph Plaque
      drawEpitaphPlaque(vpJitMat, viewMat, camPos, waterY, false, lightCount);

      // 3A-ii. Optional World Weathering Decals (decalAtlas)
      if (decalMesh.vertCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(-1.5, -2.0);
        gl.useProgram(decalProg.prog);
        const du = decalProg.u;
        gl.uniformMatrix4fv(du.uViewProj, false, vpJitMat);
        gl.uniformMatrix4fv(du.uViewMat, false, viewMat);
        gl.uniform3fv(du.uCamPos, camPos);
        gl.uniform3fv(du.uMoonDir, celestialDirScratch);
        gl.uniform3fv(du.uCelestialDir, celestialDirScratch);
        gl.uniform3fv(du.uCelestialColor, celestialColScratch);
        gl.uniform1f(du.uDaylight, todState.daylight);
        gl.uniform1f(du.uDusk, todState.dusk);
        gl.uniform3fv(du.uAmbientSky, ambientSkyScratch);
        gl.uniform3fv(du.uFogTint, fogTintScratch);
        gl.uniform1f(du.uWaterY, waterY);
        gl.uniform1f(du.uWeather, weather);
        gl.uniform1f(du.uFogDensity, wState.fogDensity);
        gl.uniform1f(du.uFogBoost, wState.fogBoost);
        gl.uniform1f(du.uStoryDark, wState.storyDark);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, safeTex.decalAtlas);
        gl.bindVertexArray(decalMesh.vao);
        drawTris(decalMesh.vertCount);
        gl.bindVertexArray(null);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
      }

      // 3B-pre. Blit pre-water depth to depthCopyTarget so WATER_FS computes shoreline/pier/gondola contact foam!
      const hasSoftDepth = depthCopyTarget && depthCopyTarget.ok;
      if (hasSoftDepth) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneMRT.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, depthCopyTarget.fbo);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.FRAMEBUFFER, sceneMRT.fbo);
        gl.drawBuffers(DRAW_BUF_2);
      }

      // 3B. Midnight Canal Water Plane + 3,400m Outer Venetian Lagoon Skirt
      const gwSrc = params.gondolaWake;
      if (gwSrc && gwSrc.length >= 4) {
        gondolaWakeScratch[0] = gwSrc[0] || 0.0;
        gondolaWakeScratch[1] = gwSrc[1] || 0.0;
        gondolaWakeScratch[2] = gwSrc[2] || 0.0;
        gondolaWakeScratch[3] = gwSrc[3] || 0.0;
      } else if (gwSrc && typeof gwSrc === 'object') {
        gondolaWakeScratch[0] = gwSrc.gx !== undefined ? gwSrc.gx : (gwSrc.x || 0.0);
        gondolaWakeScratch[1] = gwSrc.gz !== undefined ? gwSrc.gz : (gwSrc.z || 0.0);
        gondolaWakeScratch[2] = gwSrc.fwdX || 0.0;
        gondolaWakeScratch[3] = gwSrc.fwdZ || 0.0;
      } else {
        gondolaWakeScratch[0] = 0.0;
        gondolaWakeScratch[1] = 0.0;
        gondolaWakeScratch[2] = 0.0;
        gondolaWakeScratch[3] = 0.0;
      }

      gl.useProgram(waterProg.prog);
      const wu = waterProg.u;
      gl.uniformMatrix4fv(wu.uViewProj, false, vpJitMat);
      gl.uniformMatrix4fv(wu.uViewMat, false, viewMat);
      gl.uniformMatrix4fv(wu.uReflVP, false, reflVPMat);
      const waterStep = 0.85;
      const waterCenterX = Math.round(camPos[0] / waterStep) * waterStep;
      const waterCenterZ = Math.round(camPos[2] / waterStep) * waterStep;
      gl.uniform2f(wu.uCenterXZ, waterCenterX, waterCenterZ);
      gl.uniform1f(wu.uWaterY, waterY);
      gl.uniform1f(wu.uTime, time);
      gl.uniform3fv(wu.uCamPos, camPos);
      gl.uniform3fv(wu.uMoonDir, celestialDirScratch);
      gl.uniform3fv(wu.uCelestialDir, celestialDirScratch);
      gl.uniform3fv(wu.uCelestialColor, celestialColScratch);
      gl.uniform1f(wu.uDaylight, todState.daylight);
      gl.uniform1f(wu.uDusk, todState.dusk);
      gl.uniform3fv(wu.uSkyZenith, skyZenithScratch);
      gl.uniform3fv(wu.uSkyHorizon, skyHorizonScratch);
      gl.uniform3fv(wu.uFogTint, fogTintScratch);
      gl.uniform2f(wu.uInvScreen, 1.0 / width, 1.0 / height);
      gl.uniform2f(wu.uNearFar, nearPlane, farPlane);
      gl.uniform1f(wu.uWeather, weather);
      gl.uniform1f(wu.uRainDensity, wState.rainDensity);
      gl.uniform1f(wu.uPuddleRippleAmp, wState.puddleRippleAmp);
      gl.uniform1f(wu.uFogDensity, wState.fogDensity);
      gl.uniform1f(wu.uFogBoost, wState.fogBoost);
      gl.uniform1f(wu.uStoryDark, wState.storyDark);
      gl.uniform2fv(wu.uWindVec, windVecScratch);
      gl.uniform1f(wu.uLightningFlash, wState.lightningFlash);
      gl.uniform3fv(wu.uLightningPos, lightningPosScratch);
      gl.uniform4fv(wu.uGondolaWake, gondolaWakeScratch);
      gl.uniform1i(wu.uLightCount, lightCount);
      if (lightCount > 0) {
        gl.uniform4fv(wu.uLightPosRad, lightPosRadBuf);
        gl.uniform4fv(wu.uLightColor, lightColorBuf);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, reflectTarget.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.rainNormalTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, hasSoftDepth ? depthCopyTarget.tex : safeTex.rainNormalTex);

      gl.bindVertexArray(waterMesh.vao);
      drawTris(waterMesh.vertCount);

      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.0, 1.0);
      gl.bindVertexArray(lagoonOuterMesh.vao);
      drawTris(lagoonOuterMesh.vertCount);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.bindVertexArray(null);

      // 3C. Atmospheric Night Sky Dome
      drawSky(camBasis, camPos, tanHalfFov, aspect, time, weather, bass);

      // 3D. Blit final scene+water depth to depthCopyTarget (feedback-free depth for SSAO, SSR, Contact Shadows, God-Rays, TAA, Soft VFX!)
      if (hasSoftDepth) {
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneMRT.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, depthCopyTarget.fbo);
        gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      }

      // =====================================================================
      // PASS 4 — Half-Res Screen-Space AAA Passes (SSAO + SSR + Shadow-Mapped God-Rays)
      // =====================================================================
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVao);

      const useSsao = options.ssao && hasSoftDepth;
      const useSsr = options.ssr && hasSoftDepth;
      const useGodRays = options.godRays && hasSoftDepth;

      if (useSsao) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, ssaoA.fbo);
        gl.viewport(0, 0, ssaoA.w, ssaoA.h);
        gl.useProgram(ssaoProg.prog);
        const su = ssaoProg.u;
        gl.uniformMatrix4fv(su.uProj, false, projJitMat);
        gl.uniformMatrix4fv(su.uInvProj, false, invProjJitMat);
        gl.uniform1i(su.uTaps, quality.ssaoTaps);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, depthCopyTarget.tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, sceneMRT.normalRoughTex);
        drawTris(3);

        runBilateralBlur(ssaoA, ssaoB, depthCopyTarget.tex, nearPlane, farPlane, 2.2);
      }

      if (useSsr) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, ssrTarget.fbo);
        gl.viewport(0, 0, ssrTarget.w, ssrTarget.h);
        gl.useProgram(ssrProg.prog);
        const ru = ssrProg.u;
        gl.uniformMatrix4fv(ru.uProj, false, projJitMat);
        gl.uniformMatrix4fv(ru.uInvProj, false, invProjJitMat);
        gl.uniform1i(ru.uMaxSteps, quality.ssrSteps);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, sceneMRT.colorTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, depthCopyTarget.tex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, sceneMRT.normalRoughTex);
        drawTris(3);
      }

      if (useGodRays) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, godRayA.fbo);
        gl.viewport(0, 0, godRayA.w, godRayA.h);
        gl.useProgram(godRayProg.prog);
        const gu = godRayProg.u;
        bindSkyOccUniforms(gu);
        gl.uniformMatrix4fv(gu.uInvViewProj, false, invVpJitMat);
        gl.uniformMatrix4fv(gu.uLightVP, false, lightVPFarMat);
        gl.uniform3fv(gu.uCamPos, camPos);
        gl.uniform3fv(gu.uMoonDir, celestialDirScratch);
        gl.uniform3fv(gu.uCelestialDir, celestialDirScratch);
        gl.uniform3fv(gu.uCelestialColor, celestialColScratch);
        gl.uniform1f(gu.uDaylight, todState.daylight);
        gl.uniform1f(gu.uDusk, todState.dusk);
        gl.uniform1f(gu.uWaterY, waterY);
        gl.uniform1f(gu.uTime, time);
        gl.uniform1f(gu.uWeather, weather);
        gl.uniform1f(gu.uFogDensity, wState.fogDensity);
        gl.uniform1f(gu.uFogBoost, wState.fogBoost);
        gl.uniform1f(gu.uStoryDark, wState.storyDark);
        gl.uniform1f(gu.uMoonGlow, wState.moonGlow);
        gl.uniform1f(gu.uPiano, piano);
        gl.uniform1f(gu.uBass, bass);
        gl.uniform1f(gu.uInCathedral, inCathedral ? 1.0 : 0.0);
        if (gu.uCathedralBounds !== null && gu.uCathedralBounds !== undefined) {
          gl.uniform4fv(gu.uCathedralBounds, cathedralBoundsScratch);
        }
        gl.uniform1f(gu.uLightningFlash, wState.lightningFlash);
        gl.uniform3fv(gu.uLightningPos, lightningPosScratch);
        gl.uniform1f(gu.uIsPreview, isPreviewVal);
        gl.uniform1i(gu.uSteps, quality.godRaySteps);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, depthCopyTarget.tex);
        gl.activeTexture(gl.TEXTURE4);
        gl.bindTexture(gl.TEXTURE_2D, shadowFarTarget.tex);
        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, skyOccTarget.ok ? skyOccTarget.tex : safeTex.rainNormalTex);
        drawTris(3);

        runBilateralBlur(godRayA, godRayB, depthCopyTarget.tex, nearPlane, farPlane, inCathedral ? 0.28 : 0.055);
      }

      // =====================================================================
      // PASS 5 — Deferred Screen-Space Resolve (SSAO + Contact Shadows + SSR + God-Rays)
      // =====================================================================
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolvedTarget.fbo);
      gl.drawBuffers(DRAW_BUF_1);
      gl.viewport(0, 0, width, height);
      gl.useProgram(resolveProg.prog);
      const rvu = resolveProg.u;
      gl.uniformMatrix4fv(rvu.uProj, false, projJitMat);
      gl.uniformMatrix4fv(rvu.uInvProj, false, invProjJitMat);
      gl.uniform3fv(rvu.uContactLightDirView, contactLightView);
      gl.uniform2f(rvu.uHalfTexelSize, 1.0 / Math.max(ssaoA.w, 1), 1.0 / Math.max(ssaoA.h, 1));
      gl.uniform2f(rvu.uNearFar, nearPlane, farPlane);
      gl.uniform1f(rvu.uEnableSsao, useSsao ? 1.0 : 0.0);
      gl.uniform1f(rvu.uEnableSsr, useSsr ? 1.0 : 0.0);
      gl.uniform1f(rvu.uEnableGodRays, useGodRays ? 1.0 : 0.0);
      gl.uniform1i(rvu.uContactSteps, (options.contactShadows && hasSoftDepth) ? quality.contactSteps : 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, sceneMRT.colorTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, sceneMRT.normalRoughTex);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, hasSoftDepth ? depthCopyTarget.tex : safeTex.rainNormalTex);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, ssaoA.tex);
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, ssrTarget.tex);
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, godRayA.tex);
      drawTris(3);
      gl.bindVertexArray(null);

      // Blit opaque+water scene depth into resolvedTarget BEFORE Pass 6A/6B so transmissive glass & light cones occlude strictly behind solid walls!
      for (let slot = 0; slot <= 6; slot++) {
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneMRT.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolvedTarget.fbo);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, resolvedTarget.fbo);
      gl.drawBuffers(DRAW_BUF_1);
      gl.viewport(0, 0, width, height);

      // =====================================================================
      // PASS 6A & 6B — Pre-TAA Real Transmissive Glass & Volumetric Light Cones
      // =====================================================================
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);

      // 6A. Real Transmissive Glass (Black Conservatory + Enterable Building Windows)
      drawGlass(vpJitMat, camPos, waterY, time, weather, false, lightCount, indoorInfo.indoor);

      // 6B. Volumetric Light Cones (Streetlamps + Cathedral Rose/Clerestory/Apse Shafts + Tram + Lighthouse)
      const cones = Array.isArray(params.volumetricCones) && params.volumetricCones.length > 0
        ? params.volumetricCones
        : defaultCones;
      let coneCount = 0;
      let hasLighthouseCone = false;

      if (!indoorInfo.indoor) {
        const limit = Math.min(cones.length, MAX_CONES - 18);
        for (let i = 0; i < limit; i++) {
          const c = cones[i];
          if (!c || !Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.z)) continue;
          const o = coneCount * 12;
          const cr = finiteOr(c.r, 1.0);
          const cg = finiteOr(c.g, 0.72);
          const cb = finiteOr(c.b, 0.36);
          const isCrimCone = (cr > 1.2 && cg < 0.45 && cb < 0.25);
          const cBoost = isCrimCone ? 1.56 : 1.08;
          coneInstData[o]     = c.x;
          coneInstData[o + 1] = c.y;
          coneInstData[o + 2] = c.z;
          coneInstData[o + 3] = Math.max(0.5, finiteOr(c.height, 8.0));
          coneInstData[o + 4] = cr * cBoost;
          coneInstData[o + 5] = cg * cBoost;
          coneInstData[o + 6] = cb * cBoost;
          coneInstData[o + 7] = Math.max(0.2, finiteOr(c.radius, 3.4)) * (isCrimCone ? 1.16 : 1.05);

          let dx = 0, dy = -1, dz = 0;
          let topRatio = finiteOr(c.topRatio, 0.14);
          if (c.sweep) {
            hasLighthouseCone = true;
            const ang = time * 0.45 + finiteOr(c.phase, 0.0);
            dx = Math.cos(ang);
            dy = finiteOr(c.dy, -0.14);
            dz = Math.sin(ang);
            topRatio = 0.06;
          } else if (c.dirX !== undefined || c.dirY !== undefined || c.dirZ !== undefined) {
            dx = finiteOr(c.dirX, 0); dy = finiteOr(c.dirY, -1); dz = finiteOr(c.dirZ, 0);
          } else if (c.dx !== undefined || c.dy !== undefined || c.dz !== undefined) {
            dx = finiteOr(c.dx, 0); dy = finiteOr(c.dy, -1); dz = finiteOr(c.dz, 0);
          } else if (Array.isArray(c.dir) && c.dir.length >= 3) {
            dx = finiteOr(c.dir[0], 0); dy = finiteOr(c.dir[1], -1); dz = finiteOr(c.dir[2], 0);
          } else if (c.yaw !== undefined && Number.isFinite(c.yaw)) {
            const pitch = finiteOr(c.pitch, -0.08);
            const cp = Math.cos(pitch);
            dx = Math.sin(c.yaw) * cp;
            dy = Math.sin(pitch);
            dz = -Math.cos(c.yaw) * cp;
          }
          const dLen = Math.hypot(dx, dy, dz);
          if (dLen > 1e-5 && Number.isFinite(dLen)) {
            coneInstData[o + 8]  = dx / dLen;
            coneInstData[o + 9]  = dy / dLen;
            coneInstData[o + 10] = dz / dLen;
          } else {
            coneInstData[o + 8]  = 0.0;
            coneInstData[o + 9]  = -1.0;
            coneInstData[o + 10] = 0.0;
          }
          coneInstData[o + 11] = topRatio;
          coneCount++;
        }

        const cathCx = cathedralBoundsScratch[0];
        const cathCz = cathedralBoundsScratch[1];
        const cathHalfW = cathedralBoundsScratch[2];
        const cathHalfD = cathedralBoundsScratch[3];
        const cathSouthZ = cathCz + cathHalfD;
        const cathNorthZ = cathCz - cathHalfD;

        if (coneCount + 2 <= MAX_CONES) {
          const choral = 1.0 + 0.20 * piano + 0.12 * bass;
          // Cathedral South Rose Window warm ruby-amber Mie volumetric glow halo radiating over Moonshadow Piazza
          coneCount = pushConeInstance(coneCount, choral, cathCx, 18.54, cathSouthZ, 36.0, 0.88, 0.50, 0.26, 11.2, 0.0, -0.36, 0.933, 0.42);
          // Cathedral Portal golden-amber welcome shaft
          coneCount = pushConeInstance(coneCount, choral, cathCx, 5.2, cathSouthZ + 0.4, 24.0, 0.86, 0.54, 0.23, 7.8, 0.0, -0.18, 0.984, 0.36);
          // Exterior North Apse & East/West Clerestory stained-glass lancet Mie volumetric halos in the midnight rain!
          coneCount = pushConeInstance(coneCount, choral, cathCx, 11.6, cathNorthZ - 0.3, 18.0, 0.46, 0.68, 1.12, 5.8, 0.0, -0.32, -0.947, 0.44);
          for (let ci = 0; ci < CATHEDRAL_CLERESTORY_OFFSETS.length; ci += 2) {
            const cz = cathCz + CATHEDRAL_CLERESTORY_OFFSETS[ci];
            coneCount = pushConeInstance(coneCount, choral, cathCx + cathHalfW - 0.4, 15.6, cz, 15.5, 0.92, 0.44, 0.36, 4.4, 0.88, -0.42, 0.20, 0.40);
            coneCount = pushConeInstance(coneCount, choral, cathCx - cathHalfW + 0.4, 15.6, cz + 8.0, 15.5, 0.44, 0.66, 1.08, 4.4, -0.88, -0.42, 0.20, 0.40);
          }
        }

        // Delicate forward rain-mist Mie volumetric beam halo from the player's lit handheld brass storm lantern
        if (stealthSmooth < 0.85 && (wState.rainDensity > 0.05 || wState.fogDensity > 0.20) && coneCount < MAX_CONES) {
          const lanVis = (1.0 - stealthSmooth) * (0.24 + 0.42 * wState.rainDensity + 0.28 * clamp(wState.fogDensity, 0.0, 1.0));
          const bx = lanternPosScratch[0] + camBasis.fwd[0] * 1.85;
          const by = lanternPosScratch[1] + camBasis.fwd[1] * 1.35 + 0.15;
          const bz = lanternPosScratch[2] + camBasis.fwd[2] * 1.85;
          coneCount = pushConeInstance(
            coneCount,
            lanVis,
            bx, by, bz,
            7.2,
            0.52, 0.34, 0.14,
            2.65,
            camBasis.fwd[0], camBasis.fwd[1] - 0.18, camBasis.fwd[2],
            0.52
          );
        }

        if (killerLanternScratch.active && coneCount < MAX_CONES) {
          // Depth-occluded crimson rain-mist aura halo spilling ominously past Venetian alley corners!
          const kl = killerLanternScratch;
          const o = coneCount * 12;
          coneInstData[o]     = kl.x;
          coneInstData[o + 1] = kl.y + 2.35;
          coneInstData[o + 2] = kl.z;
          coneInstData[o + 3] = 5.4;
          coneInstData[o + 4] = 2.25;
          coneInstData[o + 5] = 0.22;
          coneInstData[o + 6] = 0.08;
          coneInstData[o + 7] = 5.8;
          coneInstData[o + 8] = 0.0;
          coneInstData[o + 9] = -1.0;
          coneInstData[o + 10] = 0.0;
          coneInstData[o + 11] = 0.62;
          coneCount++;
        }

        if (!hasLighthouseCone && NOCTURNE.LIGHTHOUSE_POS && coneCount < MAX_CONES) {
          const lp = NOCTURNE.LIGHTHOUSE_POS;
          const o = coneCount * 12;
          const ang = time * 0.38;
          const dx = Math.cos(ang), dy = -0.16, dz = Math.sin(ang);
          const dl = Math.hypot(dx, dy, dz);
          coneInstData[o] = lp[0]; coneInstData[o + 1] = lp[1]; coneInstData[o + 2] = lp[2]; coneInstData[o + 3] = 72.0;
          coneInstData[o + 4] = 1.25; coneInstData[o + 5] = 0.98; coneInstData[o + 6] = 0.62; coneInstData[o + 7] = 11.5;
          coneInstData[o + 8] = dx / dl; coneInstData[o + 9] = dy / dl; coneInstData[o + 10] = dz / dl; coneInstData[o + 11] = 0.05;
          coneCount++;
        }
      } else if (inCathedral) {
        // Slanted jewel-toned Rose Window, Apse Lancet & Clerestory stained-glass volumetric shafts inside Cathedral Nave!
        const cathCx = cathedralBoundsScratch[0];
        const cathCz = cathedralBoundsScratch[1];
        const cathHalfD = cathedralBoundsScratch[3];
        const cathSouthZ = cathCz + cathHalfD;
        const cathNorthZ = cathCz - cathHalfD;
        const choral = 1.0 + 0.22 * piano + 0.12 * bass;
        // Rose Window main ruby-amber-gold shaft streaming deep into nave
        coneCount = pushConeInstance(coneCount, choral, cathCx, 17.04, cathSouthZ - 0.7, 34.0, 1.38, 0.64, 0.36, 7.2, 0.0, -0.44, -0.90, 0.48);
        // Secondary Rose Window sapphire-violet prism shaft
        coneCount = pushConeInstance(coneCount, choral, cathCx, 15.60, cathSouthZ - 0.7, 28.0, 0.62, 0.52, 1.24, 5.4, 0.0, -0.48, -0.88, 0.42);
        // 3 North Apse lancet jewel shafts streaming across altar & chancel into nave
        coneCount = pushConeInstance(coneCount, choral, cathCx - 3.4, 11.2, cathNorthZ + 1.3, 26.0, 1.18, 0.56, 0.46, 2.8, -0.18, -0.48, 0.86, 0.34);
        coneCount = pushConeInstance(coneCount, choral, cathCx,       11.4, cathNorthZ + 1.3, 28.0, 0.72, 0.94, 1.36, 3.2, -0.14, -0.46, 0.88, 0.36);
        coneCount = pushConeInstance(coneCount, choral, cathCx + 3.4, 11.2, cathNorthZ + 1.3, 26.0, 0.48, 0.78, 1.34, 2.8, -0.18, -0.48, 0.86, 0.34);
        // East & West Clerestory stained-glass shafts crisscrossing down across the nave pews
        for (let ci = 0; ci < CATHEDRAL_CLERESTORY_OFFSETS.length; ci++) {
          const jewel = ci % 2 === 0;
          const cz = cathCz + CATHEDRAL_CLERESTORY_OFFSETS[ci];
          coneCount = pushConeInstance(coneCount, choral, cathCx + 8.2, 16.2, cz, 22.0, jewel ? 1.18 : 0.52, jewel ? 0.50 : 0.78, jewel ? 0.48 : 1.34, 2.4, -0.62, -0.68, 0.38, 0.32);
          coneCount = pushConeInstance(coneCount, choral, cathCx - 8.2, 16.2, cz, 22.0, jewel ? 0.52 : 1.16, jewel ? 0.78 : 0.54, jewel ? 1.32 : 0.48, 2.4,  0.62, -0.68, 0.38, 0.32);
        }
      }

      if (coneCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, coneMesh.instBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, coneInstData.subarray(0, coneCount * 12));

        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.frontFace(gl.CCW);
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
        gl.depthMask(false);

        gl.useProgram(coneProg.prog);
        const cu = coneProg.u;
        bindSkyOccUniforms(cu);
        gl.uniformMatrix4fv(cu.uViewProj, false, vpJitMat);
        gl.uniform2f(cu.uInvScreen, 1.0 / width, 1.0 / height);
        gl.uniform2f(cu.uNearFar, nearPlane, farPlane);
        gl.uniform3fv(cu.uCamPos, camPos);
        gl.uniform1f(cu.uTime, time);
        gl.uniform1f(cu.uWeather, weather);
        gl.uniform1f(cu.uFogDensity, wState.fogDensity);
        gl.uniform1f(cu.uFogBoost, wState.fogBoost);
        gl.uniform1f(cu.uStoryDark, wState.storyDark);
        gl.uniform1f(cu.uConeBoost, wState.coneBoost);
        gl.uniform1f(cu.uHasSoftDepth, hasSoftDepth ? 1.0 : 0.0);
        gl.uniform1f(cu.uCamIndoor, indoorInfo.indoor ? 1.0 : 0.0);
        gl.uniform1f(cu.uInCathedral, inCathedral ? 1.0 : 0.0);
        gl.uniform1f(cu.uRainDensity, wState.rainDensity);
        gl.uniform1f(cu.uLightningFlash, wState.lightningFlash);
        gl.uniform1f(cu.uLampScale, todState.lampScale);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, skyOccTarget.ok ? skyOccTarget.tex : safeTex.rainNormalTex);
        if (hasSoftDepth) {
          gl.activeTexture(gl.TEXTURE6);
          gl.bindTexture(gl.TEXTURE_2D, depthCopyTarget.tex);
        }

        gl.bindVertexArray(coneMesh.vao);
        drawInstancedTris(coneMesh.vertCount, coneCount);
        gl.bindVertexArray(null);
        gl.disable(gl.CULL_FACE);
      }

      // =====================================================================
      // PASS 7A — True TAA (High/Ultra) OR Crisp FXAA Fallback (Medium)
      // =====================================================================
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);
      gl.bindVertexArray(emptyVao);

      let aaOutFbo = resolvedTarget.fbo;
      let aaOutTex = resolvedTarget.tex;
      if (useTaa && hasSoftDepth) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, taaHistB.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(taaProg.prog);
        const tu = taaProg.u;
        gl.uniformMatrix4fv(tu.uInvViewProjJittered, false, invVpJitMat);
        gl.uniformMatrix4fv(tu.uCurViewProjUnjittered, false, vpUnjitMat);
        gl.uniformMatrix4fv(tu.uPrevViewProjUnjittered, false, resetHistory ? vpUnjitMat : prevViewProjUnjittered);
        gl.uniform2f(tu.uTexelSize, 1.0 / width, 1.0 / height);
        gl.uniform1f(tu.uResetHistory, resetHistory ? 1.0 : 0.0);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, resolvedTarget.tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, taaHistA.tex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, depthCopyTarget.tex);
        drawTris(3);

        // Swap TAA history ping-pong so taaHistA holds the clean particle-free resolved frame!
        const tmpH = taaHistA;
        taaHistA = taaHistB;
        taaHistB = tmpH;
        aaOutFbo = taaHistA.fbo;
        aaOutTex = taaHistA.tex;
        taaHistoryValid = true;
      } else {
        // Medium / TAA-off FXAA 3.11 edge anti-aliasing fallback
        gl.bindFramebuffer(gl.FRAMEBUFFER, taaHistB.fbo);
        gl.viewport(0, 0, width, height);
        gl.useProgram(fxaaProg.prog);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, resolvedTarget.tex);
        gl.uniform2f(fxaaProg.u.uTexelSize, 1.0 / width, 1.0 / height);
        drawTris(3);
        aaOutFbo = taaHistB.fbo;
        aaOutTex = taaHistB.tex;
        taaHistoryValid = false;
      }
      gl.bindVertexArray(null);

      // Copy clean TAA/FXAA color + sceneMRT depth directly into resolvedTarget (eliminates redundant Pass-7B city depth re-rasterization!)
      for (let slot = 0; slot <= 9; slot++) {
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, aaOutFbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolvedTarget.fbo);
      gl.drawBuffers(DRAW_BUF_1);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, sceneMRT.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolvedTarget.fbo);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);

      const postDepthTex = hasSoftDepth ? depthCopyTarget.tex : null;
      stats.unjitteredPostTaa = true;

      const hasPostSoftDepth = !!postDepthTex;

      gl.bindFramebuffer(gl.FRAMEBUFFER, resolvedTarget.fbo);
      gl.drawBuffers(DRAW_BUF_1);
      gl.viewport(0, 0, width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);

      // Bind Sky-Occlusion texture on unit 7 for Post-TAA Mist, Petals, Rain, Splashes & Embers
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, skyOccTarget.ok ? skyOccTarget.tex : safeTex.rainNormalTex);

      // 6C. Ground-Hugging Volumetric Mist Clouds (post-TAA, unjittered, sky-occluded out of interiors!)
      if (quality.mistCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(false);

        gl.useProgram(mistProg.prog);
        const mu = mistProg.u;
        bindSkyOccUniforms(mu);
        gl.uniformMatrix4fv(mu.uViewProj, false, vpUnjitMat);
        gl.uniform3fv(mu.uCamRight, camBasis.right);
        gl.uniform3fv(mu.uCamUp, camBasis.up);
        gl.uniform3fv(mu.uPianoPos, pianoPos);
        gl.uniform3fv(mu.uRosePos1, rosePos1);
        gl.uniform3fv(mu.uRosePos2, rosePos2);
        gl.uniform3fv(mu.uCemeteryPos, cemeteryPos);
        gl.uniform1f(mu.uTime, time);
        gl.uniform2fv(mu.uWindVec, windVecScratch);
        gl.uniform2f(mu.uInvScreen, 1.0 / width, 1.0 / height);
        gl.uniform2f(mu.uNearFar, nearPlane, farPlane);
        gl.uniform3fv(mu.uCamPos, camPos);
        gl.uniform3fv(mu.uMoonDir, celestialDirScratch);
        gl.uniform3fv(mu.uCelestialColor, celestialColScratch);
        gl.uniform3fv(mu.uFogTint, fogTintScratch);
        gl.uniform1f(mu.uDaylight, todState.daylight);
        gl.uniform1f(mu.uDusk, todState.dusk);
        gl.uniform1f(mu.uWeather, weather);
        gl.uniform1f(mu.uFogDensity, wState.fogDensity);
        gl.uniform1f(mu.uFogBoost, wState.fogBoost);
        gl.uniform1f(mu.uStoryDark, wState.storyDark);
        gl.uniform1f(mu.uMistAlpha, wState.mistAlpha);
        gl.uniform1f(mu.uLightningFlash, wState.lightningFlash);
        gl.uniform1f(mu.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
        gl.uniform1f(mu.uIsPreview, isPreviewVal);
        gl.uniform1i(mu.uLightCount, lightCount);
        if (lightCount > 0) {
          gl.uniform4fv(mu.uLightPosRad, lightPosRadBuf);
          gl.uniform4fv(mu.uLightColor, lightColorBuf);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, safeTex.mistTex);
        if (hasPostSoftDepth) {
          gl.activeTexture(gl.TEXTURE6);
          gl.bindTexture(gl.TEXTURE_2D, postDepthTex);
        }

        gl.bindVertexArray(particles.mistVao);
        drawInstancedTris(6, quality.mistCount);
        gl.bindVertexArray(null);
      }

      // 6D. 5,000 Delicate 3D Tumbling White Rose Petals (STRICTLY moonlit_petals only, 0 during rain/fog/chase!)
      const allowPetals = (params.weatherId === 'moonlit_petals' || (!params.weatherId && wState.petalBoost > 0.02))
        && wState.rainDensity < 0.05
        && !params.chaseActive;
      if (allowPetals && quality.petalCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.depthMask(true);

        gl.useProgram(petalProg.prog);
        const pu = petalProg.u;
        bindSkyOccUniforms(pu);
        gl.uniformMatrix4fv(pu.uViewProj, false, vpUnjitMat);
        gl.uniform3fv(pu.uCamPos, camPos);
        gl.uniform3fv(pu.uPianoPos, pianoPos);
        gl.uniform3fv(pu.uRosePos1, rosePos1);
        gl.uniform3fv(pu.uRosePos2, rosePos2);
        gl.uniform3fv(pu.uCemeteryPos, cemeteryPos);
        gl.uniform1f(pu.uTime, time);
        gl.uniform2fv(pu.uWindVec, windVecScratch);
        gl.uniform1f(pu.uPiano, piano);
        gl.uniform1f(pu.uRoseBurst, roseBurst);
        gl.uniform3fv(pu.uMoonDir, celestialDirScratch);
        gl.uniform1f(pu.uWeather, weather);
        gl.uniform1f(pu.uPetalBoost, wState.petalBoost);
        gl.uniform1i(pu.uLightCount, lightCount);
        if (lightCount > 0) {
          gl.uniform4fv(pu.uLightPosRad, lightPosRadBuf);
          gl.uniform4fv(pu.uLightColor, lightColorBuf);
        }
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, safeTex.petalTex);

        gl.bindVertexArray(particles.petalVao);
        drawInstancedTris(6, quality.petalCount);
        gl.bindVertexArray(null);
        stats.petalDrawCount = quality.petalCount;
      }

      // 6E. Volumetric Rain-Curtain Sheets + Cool-Slate Optical Rain Streaks + Hairline Eave Drips + Crown Micro-Splashes
      if (wState.rainDensity > 0.02 || wState.eaveDripRate > 0.02 || wState.rainSheetOpacity > 0.05) {
        gl.enable(gl.BLEND);
        gl.depthMask(false);

        // 6E-i. Soft Depth-Faded Wind-Driven Volumetric Rain-Curtain Sheets
        if ((wState.rainDensity > 0.14 || wState.rainSheetOpacity > 0.05) && quality.rainCurtainCount > 0 && particles.rainCurtainVao) {
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
          gl.useProgram(rainCurtainProg.prog);
          const rcu = rainCurtainProg.u;
          bindSkyOccUniforms(rcu);
          gl.uniformMatrix4fv(rcu.uViewProj, false, vpUnjitMat);
          gl.uniform3fv(rcu.uCamPos, camPos);
          gl.uniform1f(rcu.uTime, time);
          gl.uniform2fv(rcu.uWindVec, windVecScratch);
          gl.uniform2f(rcu.uInvScreen, 1.0 / width, 1.0 / height);
          gl.uniform2f(rcu.uNearFar, nearPlane, farPlane);
          gl.uniform3fv(rcu.uMoonDir, celestialDirScratch);
          gl.uniform1f(rcu.uRainDensity, wState.rainDensity);
          gl.uniform1f(rcu.uRainSheetOpacity, wState.rainSheetOpacity);
          gl.uniform1f(rcu.uLightningFlash, wState.lightningFlash);
          gl.uniform1f(rcu.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
          gl.uniform1i(rcu.uLightCount, lightCount);
          if (lightCount > 0) {
            gl.uniform4fv(rcu.uLightPosRad, lightPosRadBuf);
            gl.uniform4fv(rcu.uLightColor, lightColorBuf);
          }
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, safeTex.mistTex);
          if (hasPostSoftDepth) {
            gl.activeTexture(gl.TEXTURE6);
            gl.bindTexture(gl.TEXTURE_2D, postDepthTex);
          }
          gl.bindVertexArray(particles.rainCurtainVao);
          drawInstancedTris(6, quality.rainCurtainCount);
        }

        // 6E-ii. Unjittered Physical 3D Light-Cone Gated Raindrops (refraction reads feedback-free sceneMRT.colorTex on TEXTURE0!)
        if (wState.rainDensity > 0.02) {
          const activeRain = Math.max(100, Math.floor(quality.rainCount * (0.20 + 0.80 * wState.rainDensity)));
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
          gl.useProgram(rainProg.prog);
          const ru = rainProg.u;
          bindSkyOccUniforms(ru);
          gl.uniformMatrix4fv(ru.uViewProj, false, vpUnjitMat);
          gl.uniform3fv(ru.uCamPos, camPos);
          gl.uniform3fv(ru.uMoonDir, celestialDirScratch);
          gl.uniform3fv(ru.uLanternPos, lanternPosScratch);
          gl.uniform3fv(ru.uLanternCol, lanternColScratch);
          gl.uniform2f(ru.uViewportSize, width, height);
          gl.uniform2f(ru.uInvScreen, 1.0 / width, 1.0 / height);
          gl.uniform2f(ru.uNearFar, nearPlane, farPlane);
          gl.uniform1f(ru.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
          gl.uniform1f(ru.uTime, time);
          gl.uniform1f(ru.uWeather, weather);
          gl.uniform1f(ru.uRainDensity, wState.rainDensity);
          gl.uniform1f(ru.uRainStreakWidth, wState.rainStreakWidth);
          gl.uniform1f(ru.uRainShutterScale, wState.rainShutterScale);
          gl.uniform1f(ru.uRainLightScatter, wState.rainLightScatter);
          gl.uniform1f(ru.uWindGustTurb, wState.windGustTurbulence);
          gl.uniform1f(ru.uLightningFlash, wState.lightningFlash);
          gl.uniform2fv(ru.uWindVec, windVecScratch);
          gl.uniform1i(ru.uLightCount, lightCount);
          if (lightCount > 0) {
            gl.uniform4fv(ru.uLightPosRad, lightPosRadBuf);
            gl.uniform4fv(ru.uLightColor, lightColorBuf);
          }
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, sceneMRT.colorTex);
          if (hasPostSoftDepth) {
            gl.activeTexture(gl.TEXTURE6);
            gl.bindTexture(gl.TEXTURE_2D, postDepthTex);
          }
          gl.bindVertexArray(particles.rainVao);
          drawInstancedTris(6, activeRain);
          stats.rainDrawCount = activeRain;
        }

        // 6E-iii. Hairline Eave Drips + Delicate 2-4cm Crown Micro-Splashes (additive specular highlight)
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
        if (wState.eaveDripRate > 0.02 && particles.eaveDripVao && particles.eaveDripCount > 0) {
          gl.useProgram(eaveDripProg.prog);
          const du = eaveDripProg.u;
          bindSkyOccUniforms(du);
          gl.uniformMatrix4fv(du.uViewProj, false, vpUnjitMat);
          gl.uniform3fv(du.uCamPos, camPos);
          gl.uniform3fv(du.uMoonDir, celestialDirScratch);
          gl.uniform3fv(du.uLanternPos, lanternPosScratch);
          gl.uniform3fv(du.uLanternCol, lanternColScratch);
          gl.uniform2f(du.uViewportSize, width, height);
          gl.uniform2f(du.uInvScreen, 1.0 / width, 1.0 / height);
          gl.uniform1f(du.uTime, time);
          gl.uniform1f(du.uWeather, weather);
          gl.uniform1f(du.uEaveDripRate, wState.eaveDripRate);
          gl.uniform1i(du.uLightCount, lightCount);
          if (lightCount > 0) {
            gl.uniform4fv(du.uLightPosRad, lightPosRadBuf);
            gl.uniform4fv(du.uLightColor, lightColorBuf);
          }
          gl.bindVertexArray(particles.eaveDripVao);
          drawInstancedTris(6, particles.eaveDripCount);
        }

        if (wState.rainDensity > 0.02) {
          const patchSpan = 20.0;
          const originX = camPos[0] - patchSpan * 0.5;
          const originZ = camPos[2] - patchSpan * 0.5;
          const walkFn = typeof NOCTURNE.getWalkableHeight === 'function' ? NOCTURNE.getWalkableHeight : null;
          for (let iz = 0; iz < 5; iz++) {
            const wz = originZ + (iz / 4.0) * patchSpan;
            for (let ix = 0; ix < 5; ix++) {
              const wx = originX + (ix / 4.0) * patchSpan;
              const gh = walkFn ? walkFn(wx, wz) : 0.0;
              groundPatchH[iz * 5 + ix] = gh > waterY ? gh : waterY;
            }
          }
          gl.useProgram(splashProg.prog);
          const su = splashProg.u;
          bindSkyOccUniforms(su);
          gl.uniformMatrix4fv(su.uViewProj, false, vpUnjitMat);
          gl.uniform3fv(su.uCamPos, camPos);
          gl.uniform3fv(su.uCamRight, camBasis.right);
          gl.uniform3fv(su.uLanternPos, lanternPosScratch);
          gl.uniform3fv(su.uLanternCol, lanternColScratch);
          gl.uniform2f(su.uPatchOrigin, originX, originZ);
          gl.uniform1f(su.uPatchSpan, patchSpan);
          gl.uniform1fv(su.uHeights, groundPatchH);
          gl.uniform1f(su.uTime, time);
          gl.uniform1f(su.uWeather, weather);
          gl.uniform1f(su.uRainDensity, wState.rainDensity);
          gl.uniform1f(su.uLightningFlash, wState.lightningFlash);
          gl.uniform1i(su.uLightCount, lightCount);
          if (lightCount > 0) {
            gl.uniform4fv(su.uLightPosRad, lightPosRadBuf);
            gl.uniform4fv(su.uLightColor, lightColorBuf);
          }
          gl.bindVertexArray(particles.splashVao);
          drawInstancedTris(6, Math.floor(quality.splashCount * (0.28 + 0.72 * wState.rainDensity)));
        }
        gl.bindVertexArray(null);
      }

      // 6F. Embers, Chopin Motes & Indoor Volumetric Dust Motes (post-TAA, unjittered, outdoor flecks suppressed in rain!)
      if (quality.emberCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
        gl.depthMask(false);

        gl.useProgram(emberProg.prog);
        const eu = emberProg.u;
        bindSkyOccUniforms(eu);
        gl.uniformMatrix4fv(eu.uViewProj, false, vpUnjitMat);
        gl.uniform3fv(eu.uCamRight, camBasis.right);
        gl.uniform3fv(eu.uCamUp, camBasis.up);
        gl.uniform3fv(eu.uCamPos, camPos);
        gl.uniform3fv(eu.uPianoPos, pianoPos);
        gl.uniform3fv(eu.uRosePos1, rosePos1);
        gl.uniform3fv(eu.uCemeteryPos, cemeteryPos);
        gl.uniform1f(eu.uTime, time);
        gl.uniform1f(eu.uPiano, piano);
        gl.uniform1f(eu.uHigh, high);
        gl.uniform1f(eu.uBass, bass);
        gl.uniform1f(eu.uRoseBurst, roseBurst);
        gl.uniform1f(eu.uCamIndoor, indoorInfo.indoor ? 1.0 : 0.0);
        gl.uniform1f(eu.uInCathedral, inCathedral ? 1.0 : 0.0);
        gl.uniform1f(eu.uRainDensity, wState.rainDensity);

        gl.bindVertexArray(particles.emberVao);
        drawInstancedTris(6, quality.emberCount);
        gl.bindVertexArray(null);
      }

      // 6G. Volumetric Multi-Tongue Procedural Fire Plumes (Cemetery Braziers & Indoor Hearths)
      const fireSrc = Array.isArray(params.fireEmitters) && params.fireEmitters.length > 0
        ? params.fireEmitters
        : defaultFireEmitters;
      if (fireSrc.length > 0) {
        const cullFovDeg = params.fovDeg || 60;
        const fovScale = clamp(60.0 / Math.max(12.0, cullFovDeg), 1.0, 5.0);
        const fireCullDist = 64.0 * fovScale;
        const fireCullDistSq = fireCullDist * fireCullDist;
        let fireCount = 0;
        for (let fi = 0; fi < fireSrc.length && fireCount < MAX_FIRES; fi++) {
          const fe = fireSrc[fi];
          if (!fe) continue;
          const dx = fe.x - camPos[0];
          const dy = fe.y - camPos[1];
          const dz = fe.z - camPos[2];
          if (dx * dx + dy * dy + dz * dz > fireCullDistSq) continue;
          const isHearth = fe.kind === 'hearth' || fe.kind === 'candelabra' || !!fe.indoor || !!fe.buildingId;
          if (!indoorInfo.indoor && isHearth && (dx * dx + dz * dz > 22.0 * 22.0)) continue;
          if (indoorInfo.indoor && !isHearth && (dx * dx + dz * dz > 26.0 * 26.0)) continue;

          const sc = fe.scale !== undefined ? fe.scale : 1.0;
          const rad = (fe.radius !== undefined ? fe.radius : (fe.kind === 'hearth' ? 0.34 : 0.42)) * sc;
          const h = (fe.height !== undefined ? fe.height : (fe.kind === 'hearth' ? 0.62 : 0.92)) * sc;
          const kindVal = fe.kind === 'hearth' ? 1.0 : (fe.kind === 'candelabra' ? 2.0 : 0.0);
          const seed = fe.seed !== undefined ? fe.seed : (fi * 1.37 + 0.5);
          const intensity = fe.intensity !== undefined ? fe.intensity : 1.05;

          const o = fireCount * 8;
          fireInstData[o]     = fe.x;
          fireInstData[o + 1] = fe.y;
          fireInstData[o + 2] = fe.z;
          fireInstData[o + 3] = rad;
          fireInstData[o + 4] = h;
          fireInstData[o + 5] = seed;
          fireInstData[o + 6] = kindVal;
          fireInstData[o + 7] = intensity;
          fireCount++;
        }
        if (fireCount > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, fireMesh.instBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, fireInstData.subarray(0, fireCount * 8));

          gl.disable(gl.CULL_FACE);
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
          gl.depthMask(false);

          gl.useProgram(fireProg.prog);
          const fu = fireProg.u;
          gl.uniformMatrix4fv(fu.uViewProj, false, vpUnjitMat);
          gl.uniform3fv(fu.uCamPos, camPos);
          gl.uniform3fv(fu.uCamRight, camBasis.right);
          gl.uniform1f(fu.uTime, time);
          gl.uniform2fv(fu.uWindVec, windVecScratch);

          gl.bindVertexArray(fireMesh.vao);
          drawInstancedTris(fireMesh.vertCount, fireCount);
          gl.bindVertexArray(null);
        }
      }

      // 6H. 3D world guiding ribbon, motes & 3D beacon intentionally skipped ([Q] ping renders strictly as a luminous beacon dot on the top-right minimap — 0 3D draw calls!).
      if (false) {
        const rawTrail = params.guidingTrail;
        let trailPts = null;
        let trailAlpha = 0.0;
        let trailPulse = 0.0;
        let trailColorSrc = null;
        if (Array.isArray(rawTrail) && rawTrail.length >= 2) {
          trailPts = rawTrail;
          trailAlpha = clamp(
            typeof rawTrail.alpha === 'number' ? rawTrail.alpha
              : (typeof params.guidingTrailAlpha === 'number' ? params.guidingTrailAlpha
                : (typeof params.questPingAlpha === 'number' ? params.questPingAlpha : 1.0)),
            0.0, 1.0
          );
          trailPulse = clamp(typeof rawTrail.pulse === 'number' ? rawTrail.pulse : (typeof params.questPingPulse === 'number' ? params.questPingPulse : 0.0), 0.0, 1.0);
          trailColorSrc = rawTrail.color || null;
        } else if (rawTrail && Array.isArray(rawTrail.points) && rawTrail.points.length >= 2) {
          trailPts = rawTrail.points;
          trailAlpha = clamp(
            typeof rawTrail.alpha === 'number' ? rawTrail.alpha
              : (typeof params.guidingTrailAlpha === 'number' ? params.guidingTrailAlpha
                : (typeof params.questPingAlpha === 'number' ? params.questPingAlpha : 1.0)),
            0.0, 1.0
          );
          trailPulse = clamp(typeof rawTrail.pulse === 'number' ? rawTrail.pulse : (params.questPingPulse || 0.0), 0.0, 1.0);
          trailColorSrc = rawTrail.color || null;
        }

        const rawBeacon = params.questBeacon;
        let beaconAlpha = 0.0;
        let beaconPulse = trailPulse;
        let beaconHeight = 22.0;
        let beaconColorSrc = null;
        if (rawBeacon && typeof rawBeacon.x === 'number' && typeof rawBeacon.z === 'number') {
          beaconAlpha = clamp(
            typeof rawBeacon.alpha === 'number' ? rawBeacon.alpha
              : (trailAlpha > 0.005 ? trailAlpha : (typeof params.questPingAlpha === 'number' ? params.questPingAlpha : 0.0)),
            0.0, 1.0
          );
          beaconPulse = clamp(typeof rawBeacon.pulse === 'number' ? rawBeacon.pulse : trailPulse, 0.0, 1.0);
          beaconHeight = clamp(typeof rawBeacon.height === 'number' ? rawBeacon.height : 22.0, 6.0, 48.0);
          beaconColorSrc = rawBeacon.color || null;
          beaconPosScratch[0] = rawBeacon.x;
          beaconPosScratch[1] = typeof rawBeacon.groundY === 'number' ? rawBeacon.groundY
            : (typeof rawBeacon.y === 'number' ? rawBeacon.y : 0.0);
          beaconPosScratch[2] = rawBeacon.z;
        }

        if ((trailPts && trailAlpha > 0.005) || beaconAlpha > 0.005) {
          gl.disable(gl.CULL_FACE);
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LESS);
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ZERO, gl.ONE);
          if (hasPostSoftDepth) {
            gl.activeTexture(gl.TEXTURE6);
            gl.bindTexture(gl.TEXTURE_2D, postDepthTex);
          }

          if (trailPts && trailAlpha > 0.005) {
            if (trailColorSrc && trailColorSrc.length >= 3) {
              trailColScratch[0] = trailColorSrc[0];
              trailColScratch[1] = trailColorSrc[1];
              trailColScratch[2] = trailColorSrc[2];
            } else {
              trailColScratch[0] = 1.48;
              trailColScratch[1] = 1.06;
              trailColScratch[2] = 0.42;
            }

            // Build smooth Catmull-Rom spine into preallocated guidingRes.spinePts (zero heap allocations!)
            const ptCount = trailPts.length;
            const maxS = guidingRes.maxSamples;
            const sampleCount = Math.min(maxS, Math.max(12, (ptCount - 1) * 6 + 1));
            const spine = guidingRes.spinePts;
            let totalArc = 0.0;
            for (let si = 0; si < sampleCount; si++) {
              const u = (si / (sampleCount - 1)) * (ptCount - 1);
              const seg = Math.min(ptCount - 2, u | 0);
              const t = u - seg;
              const t2 = t * t;
              const t3 = t2 * t;
              const p0 = trailPts[seg > 0 ? seg - 1 : 0];
              const p1 = trailPts[seg];
              const p2 = trailPts[seg + 1];
              const p3 = trailPts[seg + 2 < ptCount ? seg + 2 : ptCount - 1];
              const x0 = p0.x !== undefined ? p0.x : p0[0], y0 = (p0.y !== undefined ? p0.y : p0[1]) || 0.85, z0 = p0.z !== undefined ? p0.z : p0[2];
              const x1 = p1.x !== undefined ? p1.x : p1[0], y1 = (p1.y !== undefined ? p1.y : p1[1]) || 0.85, z1 = p1.z !== undefined ? p1.z : p1[2];
              const x2 = p2.x !== undefined ? p2.x : p2[0], y2 = (p2.y !== undefined ? p2.y : p2[1]) || 0.85, z2 = p2.z !== undefined ? p2.z : p2[2];
              const x3 = p3.x !== undefined ? p3.x : p3[0], y3 = (p3.y !== undefined ? p3.y : p3[1]) || 0.85, z3 = p3.z !== undefined ? p3.z : p3[2];

              const sx = 0.5 * ((2 * x1) + (-x0 + x2) * t + (2 * x0 - 5 * x1 + 4 * x2 - x3) * t2 + (-x0 + 3 * x1 - 3 * x2 + x3) * t3);
              const sy = 0.5 * ((2 * y1) + (-y0 + y2) * t + (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 + (-y0 + 3 * y1 - 3 * y2 + y3) * t3);
              const sz = 0.5 * ((2 * z1) + (-z0 + z2) * t + (2 * z0 - 5 * z1 + 4 * z2 - z3) * t2 + (-z0 + 3 * z1 - 3 * z2 + z3) * t3);
              if (si > 0) {
                const po = (si - 1) * 4;
                totalArc += Math.hypot(sx - spine[po], sy - spine[po + 1], sz - spine[po + 2]);
              }
              const so = si * 4;
              spine[so] = sx;
              spine[so + 1] = sy;
              spine[so + 2] = sz;
              spine[so + 3] = totalArc;
            }

            if (totalArc > 0.25) {
              const rf = guidingRes.ribbonFloats;
              for (let si = 0; si < sampleCount; si++) {
                const so = si * 4;
                const po = (si > 0 ? si - 1 : 0) * 4;
                const no = (si + 1 < sampleCount ? si + 1 : sampleCount - 1) * 4;
                let tx = spine[no] - spine[po];
                let ty = spine[no + 1] - spine[po + 1];
                let tz = spine[no + 2] - spine[po + 2];
                const tl = Math.hypot(tx, ty, tz) || 1.0;
                tx /= tl; ty /= tl; tz /= tl;

                const frac = si / (sampleCount - 1);
                const arc = spine[so + 3];
                const vBase = si * 20;
                // Left edge (-1)
                rf[vBase]      = spine[so];     rf[vBase + 1]  = spine[so + 1]; rf[vBase + 2]  = spine[so + 2];
                rf[vBase + 3]  = tx;            rf[vBase + 4]  = ty;            rf[vBase + 5]  = tz;
                rf[vBase + 6]  = -1.0;          rf[vBase + 7]  = arc;           rf[vBase + 8]  = frac; rf[vBase + 9]  = 1.0;
                // Right edge (+1)
                rf[vBase + 10] = spine[so];     rf[vBase + 11] = spine[so + 1]; rf[vBase + 12] = spine[so + 2];
                rf[vBase + 13] = tx;            rf[vBase + 14] = ty;            rf[vBase + 15] = tz;
                rf[vBase + 16] = 1.0;           rf[vBase + 17] = arc;           rf[vBase + 18] = frac; rf[vBase + 19] = 1.0;
              }

              gl.bindBuffer(gl.ARRAY_BUFFER, guidingRes.ribbonBuf);
              gl.bufferSubData(gl.ARRAY_BUFFER, 0, rf.subarray(0, sampleCount * 20));
              gl.useProgram(guidingRibbonProg.prog);
              const gru = guidingRibbonProg.u;
              gl.uniformMatrix4fv(gru.uViewProj, false, vpUnjitMat);
              gl.uniform3fv(gru.uCamPos, camPos);
              gl.uniform1f(gru.uTime, time);
              gl.uniform2f(gru.uInvScreen, 1.0 / width, 1.0 / height);
              gl.uniform2f(gru.uNearFar, nearPlane, farPlane);
              gl.uniform3fv(gru.uTrailColor, trailColScratch);
              gl.uniform1f(gru.uAlpha, trailAlpha);
              gl.uniform1f(gru.uPulse, trailPulse);
              gl.uniform1f(gru.uDaylight, todState.daylight);
              gl.uniform1f(gru.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
              gl.bindVertexArray(guidingRes.ribbonVao);
              gl.drawArrays(gl.TRIANGLE_STRIP, 0, sampleCount * 2);
              stats.drawCalls++;
              gl.bindVertexArray(null);

              // Populate floating golden firefly-motes scaled proportionally to trail length (8..48 -> zero crowding on short 5m paths!)
              const mData = guidingRes.moteInstData;
              const mCount = Math.min(guidingRes.maxMotes, Math.max(8, Math.round(totalArc * 1.35)));
              for (let mi = 0; mi < mCount; mi++) {
                const seed = ((mi * 0.6180339887) % 1.0);
                const frac = ((mi / mCount) + time * (0.11 + 0.05 * seed)) % 1.0;
                const fIdx = frac * (sampleCount - 1);
                const i0 = Math.min(sampleCount - 2, fIdx | 0);
                const ft = fIdx - i0;
                const s0 = i0 * 4;
                const s1 = (i0 + 1) * 4;
                const bx = spine[s0] + (spine[s1] - spine[s0]) * ft;
                const by = spine[s0 + 1] + (spine[s1 + 1] - spine[s0 + 1]) * ft;
                const bz = spine[s0 + 2] + (spine[s1 + 2] - spine[s0 + 2]) * ft;
                const swirlAng = time * (1.8 + seed * 1.4) + mi * 2.39996;
                const swirlRad = 0.14 + 0.34 * seed;
                const mo = mi * 8;
                mData[mo]     = bx + Math.cos(swirlAng) * swirlRad;
                mData[mo + 1] = by + Math.sin(swirlAng * 0.8 + mi) * 0.22 + 0.10;
                mData[mo + 2] = bz + Math.sin(swirlAng) * swirlRad;
                mData[mo + 3] = 0.065 + 0.075 * seed;
                const endEnv = Math.sin(frac * Math.PI);
                mData[mo + 4] = endEnv * (0.65 + 0.35 * seed);
                mData[mo + 5] = mi * 1.73;
                mData[mo + 6] = frac;
                mData[mo + 7] = seed;
              }
              gl.bindBuffer(gl.ARRAY_BUFFER, guidingRes.moteInstBuf);
              gl.bufferSubData(gl.ARRAY_BUFFER, 0, mData);
              gl.useProgram(guidingMoteProg.prog);
              const gmu = guidingMoteProg.u;
              gl.uniformMatrix4fv(gmu.uViewProj, false, vpUnjitMat);
              gl.uniform3fv(gmu.uCamRight, camBasis.right);
              gl.uniform3fv(gmu.uCamUp, camBasis.up);
              gl.uniform1f(gmu.uTime, time);
              gl.uniform2f(gmu.uInvScreen, 1.0 / width, 1.0 / height);
              gl.uniform2f(gmu.uNearFar, nearPlane, farPlane);
              gl.uniform3fv(gmu.uTrailColor, trailColScratch);
              gl.uniform1f(gmu.uAlpha, trailAlpha);
              gl.uniform1f(gmu.uPulse, trailPulse);
              gl.uniform1f(gmu.uDaylight, todState.daylight);
              gl.uniform1f(gmu.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
              gl.bindVertexArray(guidingRes.moteVao);
              drawInstancedTris(6, mCount);
              gl.bindVertexArray(null);
            }
          }

          if (beaconAlpha > 0.005) {
            if (beaconColorSrc && beaconColorSrc.length >= 3) {
              beaconColScratch[0] = beaconColorSrc[0];
              beaconColScratch[1] = beaconColorSrc[1];
              beaconColScratch[2] = beaconColorSrc[2];
            } else {
              beaconColScratch[0] = 1.52;
              beaconColScratch[1] = 1.10;
              beaconColScratch[2] = 0.44;
            }
            gl.useProgram(questBeaconProg.prog);
            const qbu = questBeaconProg.u;
            gl.uniformMatrix4fv(qbu.uViewProj, false, vpUnjitMat);
            gl.uniform3fv(qbu.uBeaconPos, beaconPosScratch);
            gl.uniform1f(qbu.uBeaconHeight, beaconHeight);
            gl.uniform1f(qbu.uTime, time);
            gl.uniform2f(qbu.uInvScreen, 1.0 / width, 1.0 / height);
            gl.uniform2f(qbu.uNearFar, nearPlane, farPlane);
            gl.uniform3fv(qbu.uCamPos, camPos);
            gl.uniform3fv(qbu.uBeaconColor, beaconColScratch);
            gl.uniform1f(qbu.uAlpha, beaconAlpha);
            gl.uniform1f(qbu.uPulse, beaconPulse);
            gl.uniform1f(qbu.uDaylight, todState.daylight);
            gl.uniform1f(qbu.uHasSoftDepth, hasPostSoftDepth ? 1.0 : 0.0);
            gl.bindVertexArray(guidingRes.beaconVao);
            drawTris(guidingRes.beaconVertCount);
            gl.bindVertexArray(null);
          }
        }
      }

      aaOutTex = resolvedTarget.tex;
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);

      // Save unjittered VP & camera pose for next frame's TAA velocity reprojection
      prevViewProjUnjittered.set(vpUnjitMat);
      prevCamPos[0] = camPos[0]; prevCamPos[1] = camPos[1]; prevCamPos[2] = camPos[2];
      prevCamFwd[0] = camBasis.fwd[0]; prevCamFwd[1] = camBasis.fwd[1]; prevCamFwd[2] = camBasis.fwd[2];
      frameIndex++;

      // =====================================================================
      // PASS 7B — GPU Smooth Auto-Exposure / Eye Adaptation
      // =====================================================================
      let adaptTex = adaptRead.tex;
      if (options.autoExposure) {
        adaptTex = runAutoExposure(aaOutTex, dt, resetHistory);
      }

      // =====================================================================
      // PASS 7C — Multi-Mip Karis HDR Bloom + Horizontal Anamorphic Cinema Streaks
      // =====================================================================
      let bloomOut = bloomOutScratch;
      bloomOutScratch.bloomTex = bloomMips[0].a.tex;
      bloomOutScratch.anamorphicTex = anamorphicA.tex;
      if (options.bloom) {
        bloomOut = runBloomAndAnamorphic(aaOutTex);
      }

      // =====================================================================
      // PASS 8 — Perceptual CAS Upscaling to Native Retina Canvas + Auto-Exposure + ACES + Raindrops + Grading
      // =====================================================================
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, displayW, displayH);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.depthMask(false);

      gl.useProgram(compositeProg.prog);
      const compU = compositeProg.u;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, aaOutTex);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloomOut.bloomTex);

      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, bloomOut.anamorphicTex);

      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, safeTex.rainNormalTex);

      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, adaptTex);

      const upscaleRatio = displayW / Math.max(width, 1);
      const casStrength = clamp((useTaa ? 0.95 : 0.60) + Math.max(0.0, upscaleRatio - 1.0) * 0.24, 0.56, 1.04);
      gl.uniform2f(compU.uTexelSize, 1.0 / width, 1.0 / height);
      gl.uniform2f(compU.uOutTexelSize, 1.0 / Math.max(displayW, 1), 1.0 / Math.max(displayH, 1));
      gl.uniform1f(compU.uTime, time);
      gl.uniform1f(compU.uWeather, weather);
      gl.uniform1f(compU.uLensRain, wState.lensRain);
      gl.uniform1f(compU.uBass, bass);
      gl.uniform1f(compU.uExposure, hdrFmt.useHDR ? 1.04 : 0.98);
      gl.uniform1f(compU.uBloomStrength, hdrFmt.useHDR ? 0.16 : 0.13);
      gl.uniform1f(compU.uEnableBloom, options.bloom ? 1.0 : 0.0);
      gl.uniform1f(compU.uEnableLensRain, options.lensRain ? 1.0 : 0.0);
      gl.uniform1f(compU.uEnableCas, casStrength);
      gl.uniform1f(compU.uEnableAutoExp, options.autoExposure ? 1.0 : 0.0);
      gl.uniform1f(compU.uAspect, displayW / Math.max(displayH, 1));
      gl.uniform1f(compU.uIndoor, camIndoorVal);
      const spyglassActiveVal = clamp(
        typeof params.spyglassActive === 'number' ? params.spyglassActive : (params.spyglassActive ? 1.0 : 0.0),
        0.0,
        1.0
      );
      const spyglassZoomVal = clamp(typeof params.spyglassZoom === 'number' ? params.spyglassZoom : 0.5, 0.0, 1.0);
      gl.uniform2f(compU.uSpyglass, spyglassActiveVal, spyglassZoomVal);
      gl.uniform1f(compU.uAdrenalinePulse, clamp(params.adrenalinePulse || 0.0, 0.0, 1.5));
      const killerProx = clamp(typeof params.killerProximity === 'number' ? params.killerProximity : 0.0, 0.0, 1.0);
      const killerInj = clamp(
        typeof params.killerInjured === 'number' ? params.killerInjured : (params.killerInjured ? 1.0 : 0.0),
        0.0, 1.0
      );
      gl.uniform1f(compU.uStealthFactor, stealthSmooth);
      gl.uniform2f(compU.uTerrorFX, killerProx, killerInj);
      gl.uniform1f(compU.uStoryDark, wState.storyDark);
      gl.uniform1f(compU.uDread, wState.dread);
      gl.uniform1f(compU.uDreadPulse, wState.dreadPulse);
      gl.uniform1f(compU.uFlare, wState.flare);
      gl.uniform1f(compU.uDaylight, todState.daylight);
      gl.uniform1f(compU.uDusk, todState.dusk);

      gl.bindVertexArray(emptyVao);
      drawTris(3);
      gl.bindVertexArray(null);

      // Cleanly unbind FBO-owned textures across units 0..9 before next frame
      for (let slot = 0; slot <= 9; slot++) {
        gl.activeTexture(gl.TEXTURE0 + slot);
        gl.bindTexture(gl.TEXTURE_2D, null);
      }

      gl.depthMask(true);
      gl.enable(gl.DEPTH_TEST);

      // Single per-frame WebGL error check (zero runtime cost when clean)
      const glErr = gl.getError();
      if (glErr !== gl.NO_ERROR) {
        stats.glErrorCount++;
        if (glErrorRing.length >= 16) glErrorRing.shift();
        glErrorRing.push(glErr);
      }
    }

    // Initial sizing
    resize();

    return {
      resize,
      setQuality,
      getQuality,
      setRenderScale,
      getRenderScale,
      setOptions,
      getOptions,
      setInteriors,
      getStats,
      renderFrame
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);


