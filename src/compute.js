// 重计算：隐式曲线、隐式曲面、参数曲面的几何与曲率。
// 这里只做数学，不碰 DOM 和 three.js 的渲染对象，结果都是可结构化克隆、
// 能 transfer 的 TypedArray，供 Web Worker 调用（不在主线程跑）。

import { compileEquation, compileTex } from './tex.js';
import { analyzeImplicit, polygonize, implicitSurfaceFrame } from './implicit.js';
import { criticalPoints, surfaceFrame } from './analysis.js';

const cross3 = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
const medianOf = (arr) => {
  const v = Array.from(arr).filter(Number.isFinite).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
};

// 参数曲面的特征点：K=0 的抛物点（椭圆/双曲区域的分界），以及 |r_u×r_v|≈0 的参数化退化点
export function parametricSurfaceFeatures(S, u0, u1, v0, v1, hu, hv, nu = 96, nv = 96) {
  const W = nu + 1;
  const K = new Float64Array(W * (nv + 1));
  const CN = new Float64Array(W * (nv + 1));
  const param = (i, j) => [u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv];
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const [u, v] = param(i, j);
      const f = surfaceFrame(S, u, v, hu, hv);
      K[j * W + i] = f.K;
      CN[j * W + i] = norm3(cross3(f.ru, f.rv));
    }
  }
  const cnTypical = medianOf(Array.from(CN).filter((v) => v > 0));
  const kTypical = medianOf(Array.from(K, Math.abs));
  const cnMin = cnTypical > 0 ? 1e-3 * cnTypical : 0;
  const features = [];
  const tol = 0.03 * Math.max(u1 - u0, v1 - v0);
  const add = (type, u, v) => {
    if (features.some((f) => f.type === type && Math.hypot(f.uv[0] - u, f.uv[1] - v) < tol)) return;
    const f = surfaceFrame(S, u, v, hu, hv);
    if (!f.p.every(Number.isFinite)) return;
    features.push({ type, p: Array.from(f.p), uv: [u, v] });
  };
  if (cnMin > 0) {
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        if (!(CN[j * W + i] < cnMin)) continue;
        const [u, v] = param(i, j);
        add('degenerate', u, v);
      }
    }
  }

  const kAt = (u, v) => surfaceFrame(S, u, v, hu, hv).K;
  const kEps = 1e-7 * kTypical;
  const crossing = (ia, ja, ib, jb) => {
    const ka = K[ja * W + ia];
    const kb = K[jb * W + ib];
    if (!Number.isFinite(ka) || !Number.isFinite(kb)) return;
    if (CN[ja * W + ia] < cnMin || CN[jb * W + ib] < cnMin) return;
    const [ua, va] = param(ia, ja);
    const [ub, vb] = param(ib, jb);
    const sample = (t) => kAt(ua + (ub - ua) * t, va + (vb - va) * t);
    // 零点恰好落在网格点上时，取稍偏一点的值判断符号
    const sa = Math.abs(ka) < kEps ? sample(0.02) : ka;
    const sb = Math.abs(kb) < kEps ? sample(0.98) : kb;
    // 零点正好是网格端点：相邻两点已经异号（或一端为零），直接在端点取点
    if (Math.abs(ka) < kEps && Math.abs(kb) >= kEps) { add('parabolic', ua, va); return; }
    if (Math.abs(kb) < kEps && Math.abs(ka) >= kEps) { add('parabolic', ub, vb); return; }
    if (!Number.isFinite(sa) || !Number.isFinite(sb) || Math.abs(sa) < kEps || Math.abs(sb) < kEps || sa * sb >= 0) return;
    let lo = 0;
    let hi = 1;
    for (let it = 0; it < 28; it++) {
      const m = (lo + hi) / 2;
      const km = sample(m);
      if (!Number.isFinite(km)) break;
      if ((sa < 0) === (km < 0)) lo = m;
      else hi = m;
    }
    const m = (lo + hi) / 2;
    add('parabolic', ua + (ub - ua) * m, va + (vb - va) * m);
  };
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      if (i < nu) crossing(i, j, i + 1, j);
      if (j < nv) crossing(i, j, i, j + 1);
    }
  }
  return features;
}

// 隐式曲面的奇点：F=0 且 ∇F=0 的点（锥顶、自交线等）
export function implicitSurfaceFeatures(F, min, max, hh, n = 32) {
  const dx = (max[0] - min[0]) / n;
  const dy = (max[1] - min[1]) / n;
  const dz = (max[2] - min[2]) / n;
  const H = hh.map((q) => q * 8);
  const at = (x, y, z) => {
    const c = F(x, y, z);
    const Fx = (F(x + hh[0], y, z) - F(x - hh[0], y, z)) / (2 * hh[0]);
    const Fy = (F(x, y + hh[1], z) - F(x, y - hh[1], z)) / (2 * hh[1]);
    const Fz = (F(x, y, z + hh[2]) - F(x, y, z - hh[2])) / (2 * hh[2]);
    return {
      F: c, Fx, Fy, Fz,
      Fxx: (F(x + H[0], y, z) - 2 * c + F(x - H[0], y, z)) / (H[0] * H[0]),
      Fyy: (F(x, y + H[1], z) - 2 * c + F(x, y - H[1], z)) / (H[1] * H[1]),
      Fzz: (F(x, y, z + H[2]) - 2 * c + F(x, y, z - H[2])) / (H[2] * H[2]),
      Fxy: (F(x + H[0], y + H[1], z) - F(x + H[0], y - H[1], z) - F(x - H[0], y + H[1], z) + F(x - H[0], y - H[1], z)) / (4 * H[0] * H[1]),
      Fxz: (F(x + H[0], y, z + H[2]) - F(x + H[0], y, z - H[2]) - F(x - H[0], y, z + H[2]) + F(x - H[0], y, z - H[2])) / (4 * H[0] * H[2]),
      Fyz: (F(x, y + H[1], z + H[2]) - F(x, y + H[1], z - H[2]) - F(x, y - H[1], z + H[2]) + F(x, y - H[1], z - H[2])) / (4 * H[1] * H[2]),
    };
  };
  let maxF = 0;
  let maxG = 0;
  for (let k = 0; k <= n; k += 2) {
    for (let j = 0; j <= n; j += 2) {
      for (let i = 0; i <= n; i += 2) {
        const d = at(min[0] + i * dx, min[1] + j * dy, min[2] + k * dz);
        if (!Number.isFinite(d.F) || !Number.isFinite(d.Fx)) continue;
        maxF = Math.max(maxF, Math.abs(d.F));
        maxG = Math.max(maxG, norm3([d.Fx, d.Fy, d.Fz]));
      }
    }
  }
  if (!(maxF > 0) || !(maxG > 0)) return [];
  const seeds = [];
  for (let k = 0; k <= n; k++) {
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const p = [min[0] + i * dx, min[1] + j * dy, min[2] + k * dz];
        const d = at(...p);
        if (!Number.isFinite(d.F) || Math.abs(d.F) > 1e-2 * maxF || norm3([d.Fx, d.Fy, d.Fz]) > 5e-2 * maxG) continue;
        if (seeds.some((q) => norm3([p[0] - q[0], p[1] - q[1], p[2] - q[2]]) < 3 * Math.max(dx, dy, dz))) continue;
        seeds.push(p);
      }
    }
  }
  const span = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  const out = [];
  for (const seed of seeds) {
    let p = Array.from(seed);
    for (let it = 0; it < 80; it++) {
      const d = at(...p);
      const J = [
        [d.Fx, d.Fy, d.Fz],
        [d.Fxx, d.Fxy, d.Fxz],
        [d.Fxy, d.Fyy, d.Fyz],
        [d.Fxz, d.Fyz, d.Fzz],
      ];
      const r = [d.F, d.Fx, d.Fy, d.Fz];
      const A = Array.from({ length: 3 }, (_, a) => Array.from({ length: 3 }, (_, b) => J.reduce((s, row) => s + row[a] * row[b], 0)));
      const rhs = Array.from({ length: 3 }, (_, a) => -J.reduce((s, row, k) => s + row[a] * r[k], 0));
      // 高斯消元解 3×3 正规方程
      const M = A.map((row, a) => [...row, rhs[a]]);
      let ok = true;
      for (let c = 0; c < 3; c++) {
        let piv = c;
        for (let q = c + 1; q < 3; q++) if (Math.abs(M[q][c]) > Math.abs(M[piv][c])) piv = q;
        if (Math.abs(M[piv][c]) < 1e-20) { ok = false; break; }
        [M[c], M[piv]] = [M[piv], M[c]];
        for (let q = c + 1; q < 3; q++) {
          const f = M[q][c] / M[c][c];
          for (let t = c; t < 4; t++) M[q][t] -= f * M[c][t];
        }
      }
      if (!ok) break;
      const step = [0, 0, 0];
      for (let c = 2; c >= 0; c--) step[c] = (M[c][3] - M[c].slice(c + 1, 3).reduce((s, v, k) => s + v * step[c + 1 + k], 0)) / M[c][c];
      if (!step.every(Number.isFinite) || norm3(step) > 0.2 * span) break;
      p = p.map((v, k) => v + step[k]);
      if (norm3(step) < 1e-12 * span) break;
    }
    if (p.some((v, k) => v < min[k] - dx || v > max[k] + dx)) continue;
    const d = at(...p);
    if (!Number.isFinite(d.F) || Math.abs(d.F) > 1e-4 * maxF || norm3([d.Fx, d.Fy, d.Fz]) > 1e-4 * maxG) continue;
    if (out.some((q) => norm3([q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]]) < 1e-3 * span)) continue;
    out.push({ type: 'surfaceSingular', p });
  }
  return out;
}

// 隐式曲面 F(x,y,z)=0：三角网格 + 梯度法向量 + 高斯/平均曲率
export function computeImplicit3({ expr, ranges, params, n = 56 }) {
  const { fn } = compileEquation(expr, ['x', 'y', 'z']);
  const F = (x, y, z) => fn(x, y, z, params);
  const min = ranges.map((r) => r[0]);
  const max = ranges.map((r) => r[1]);
  const hh = ranges.map((r) => (r[1] - r[0]) * 1e-3);
  const { positions, index } = polygonize(F, min, max, n);
  const count = positions.length / 3;
  const normals = new Float64Array(count * 3);
  const K = new Float64Array(count);
  const H = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const f = implicitSurfaceFrame(F, [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]], hh);
    normals.set(f.grad.every(Number.isFinite) ? f.grad : [0, 0, 1], 3 * i);
    K[i] = f.K;
    H[i] = f.H;
  }
  return { positions, index: Uint32Array.from(index), normals, K, H, features: implicitSurfaceFeatures(F, min, max, hh) };
}

// 隐式曲线 F(x,y)=0：折线 + 曲率 + 特征点
export function computeImplicit2({ expr, ranges, params, n = 220 }) {
  const { fn } = compileEquation(expr, ['x', 'y']);
  const F = (x, y) => fn(x, y, 0, params);
  const [[x0, x1], [y0, y1]] = ranges;
  const A = analyzeImplicit(F, x0, x1, y0, y1, { n });
  return {
    lines: A.lines.map((l) => ({ x: l.X, y: l.Y, k: l.K, closed: l.closed })),
    features: A.features,
  };
}

// 参数曲面 / z=f(x,y)：网格点、高斯/平均曲率、z=f 的临界点
export function computeSurface({ mode, exprs, ranges, params, nu = 96, nv = 96 }) {
  const [[u0, u1], [v0, v1]] = ranges;
  const vars = mode === 'zxy' ? ['x', 'y'] : ['u', 'v'];
  const fs = exprs.map((t) => compileTex(t, vars).fn);
  const S = mode === 'zxy'
    ? (u, v) => [u, v, fs[0](u, v, params)]
    : (u, v) => [fs[0](u, v, params), fs[1](u, v, params), fs[2](u, v, params)];
  const hu = (u1 - u0) * 1e-3;
  const hv = (v1 - v0) * 1e-3;
  const count = (nu + 1) * (nv + 1);
  const pts = new Float64Array(count * 3);
  const K = new Float64Array(count);
  const H = new Float64Array(count);
  const Z = new Float64Array(count);
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const q = j * (nu + 1) + i;
      const f = surfaceFrame(S, u0 + ((u1 - u0) * i) / nu, v0 + ((v1 - v0) * j) / nv, hu, hv);
      pts.set(f.p, 3 * q);
      K[q] = f.K;
      H[q] = f.H;
      Z[q] = f.p[2];
    }
  }
  const criticals = mode === 'zxy'
    ? criticalPoints((x, y) => fs[0](x, y, params), u0, u1, v0, v1)
    : [];
  const features = mode === 'zxy'
    ? criticals
    : parametricSurfaceFeatures(S, u0, u1, v0, v1, hu, hv, nu, nv);
  return { pts, K, H, Z, criticals, features };
}
