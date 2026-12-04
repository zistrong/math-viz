// 重计算：隐式曲线、隐式曲面、参数曲面的几何与曲率。
// 这里只做数学，不碰 DOM 和 three.js 的渲染对象，结果都是可结构化克隆、
// 能 transfer 的 TypedArray，供 Web Worker 调用（不在主线程跑）。

import { compileEquation, compileTex } from './tex.js';
import { analyzeImplicit, polygonize, implicitSurfaceFrame } from './implicit.js';
import { criticalPoints, surfaceFrame } from './analysis.js';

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
  return { positions, index: Uint32Array.from(index), normals, K, H };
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
  return { pts, K, H, Z, criticals };
}
