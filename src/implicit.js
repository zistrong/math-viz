// 隐式方程：F(x,y)=0 的曲线（marching squares）和 F(x,y,z)=0 的曲面（marching cubes），
// 以及它们的曲率和特征点。

import { triTable } from 'three/addons/objects/MarchingCubes.js';
import { goldenMax, bisect } from './analysis.js';

const median = (arr) => {
  const v = Array.from(arr).filter(Number.isFinite).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
};

// 在线段 a→b 上找 F 的零点；跨过极点造成的假变号返回 null
function edgeRoot(F1, fa, fb) {
  if (fa === 0) return 0;
  if (fb === 0) return 1;
  const u = bisect(F1, 0, 1, 40);
  const v = F1(u);
  if (!Number.isFinite(v) || Math.abs(v) > 1e-3 * Math.max(Math.abs(fa), Math.abs(fb))) return null;
  return u;
}

// ---------- 平面隐式曲线 ----------

// 点 (x,y) 处的梯度、带符号曲率 k（曲率向量 = k·∇F/|∇F|）
export function implicitFrame(F, x, y, hx, hy) {
  const c = F(x, y);
  const xp = F(x + hx, y);
  const xm = F(x - hx, y);
  const yp = F(x, y + hy);
  const ym = F(x, y - hy);
  // 一阶导数用更小的步长，截断误差才不会影响极值点的位置
  const ex = hx * 0.02;
  const ey = hy * 0.02;
  const Fx = (F(x + ex, y) - F(x - ex, y)) / (2 * ex);
  const Fy = (F(x, y + ey) - F(x, y - ey)) / (2 * ey);
  const Fxx = (xp - 2 * c + xm) / (hx * hx);
  const Fyy = (yp - 2 * c + ym) / (hy * hy);
  const Fxy = (F(x + hx, y + hy) - F(x + hx, y - hy) - F(x - hx, y + hy) + F(x - hx, y - hy)) / (4 * hx * hy);
  const g2 = Fx * Fx + Fy * Fy;
  const gn = Math.sqrt(g2);
  const k = -(Fxx * Fy * Fy - 2 * Fxy * Fx * Fy + Fyy * Fx * Fx) / (g2 * gn);
  return { p: [x, y], F: c, Fx, Fy, Fxx, Fxy, Fyy, gn, k };
}

// 把点沿梯度方向拉回到曲线上
export function project(F, x, y, hx, hy) {
  for (let it = 0; it < 4; it++) {
    const c = F(x, y);
    const Fx = (F(x + hx, y) - F(x - hx, y)) / (2 * hx);
    const Fy = (F(x, y + hy) - F(x, y - hy)) / (2 * hy);
    const g2 = Fx * Fx + Fy * Fy;
    if (!(g2 > 0) || !Number.isFinite(c)) break;
    x -= (c * Fx) / g2;
    y -= (c * Fy) / g2;
  }
  return [x, y];
}

// marching squares：返回若干条折线 { X, Y, closed }；闭合折线的首尾点重复
export function traceImplicit(F, x0, x1, y0, y1, n = 220) {
  const nx = n;
  const ny = n;
  const dx = (x1 - x0) / nx;
  const dy = (y1 - y0) / ny;
  const W = nx + 1;
  const f = new Float64Array(W * (ny + 1));
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) f[j * W + i] = F(x0 + i * dx, y0 + j * dy);

  const NH = W * (ny + 1);
  const verts = new Map(); // 边编号 → [x,y]；null 表示这条边上没有真正的交点
  const crossing = (id, ax, ay, bx, by, fa, fb) => {
    if (verts.has(id)) return verts.get(id);
    let p = null;
    if (Number.isFinite(fa) && Number.isFinite(fb) && (fa >= 0) !== (fb >= 0)) {
      const u = edgeRoot((t) => F(ax + (bx - ax) * t, ay + (by - ay) * t), fa, fb);
      if (u !== null) p = [ax + (bx - ax) * u, ay + (by - ay) * u];
    }
    verts.set(id, p);
    return p;
  };

  const adj = new Map();
  const link = (a, b) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  };

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const f00 = f[j * W + i];
      const f10 = f[j * W + i + 1];
      const f01 = f[(j + 1) * W + i];
      const f11 = f[(j + 1) * W + i + 1];
      if (!Number.isFinite(f00) || !Number.isFinite(f10) || !Number.isFinite(f01) || !Number.isFinite(f11)) continue;
      const xa = x0 + i * dx;
      const xb = x0 + (i + 1) * dx; // 必须和上面算网格值时用同一个式子，否则末位舍入不同会断线
      const ya = y0 + j * dy;
      const yb = y0 + (j + 1) * dy;
      const B = j * W + i;
      const T = (j + 1) * W + i;
      const L = NH + j * W + i;
      const R = NH + j * W + i + 1;
      const hit = [];
      if (crossing(B, xa, ya, xb, ya, f00, f10)) hit.push(B);
      if (crossing(R, xb, ya, xb, yb, f10, f11)) hit.push(R);
      if (crossing(T, xa, yb, xb, yb, f01, f11)) hit.push(T);
      if (crossing(L, xa, ya, xa, yb, f00, f01)) hit.push(L);
      if (hit.length === 2) link(hit[0], hit[1]);
      else if (hit.length === 4) {
        // 鞍形格子：用中心点的符号决定怎么配对
        const c = F(xa + dx / 2, ya + dy / 2);
        if ((c >= 0) === (f00 >= 0)) { link(B, R); link(T, L); } else { link(B, L); link(T, R); }
      }
    }
  }

  const used = new Set();
  const lines = [];
  const walk = (start) => {
    const ids = [start];
    used.add(start);
    let cur = start;
    for (;;) {
      const next = adj.get(cur).find((q) => !used.has(q));
      if (next === undefined) break;
      used.add(next);
      ids.push(next);
      cur = next;
    }
    const closed = ids.length > 2 && adj.get(cur).includes(start) && adj.get(start).length === 2;
    if (closed) ids.push(start);
    const X = new Float64Array(ids.length);
    const Y = new Float64Array(ids.length);
    ids.forEach((id, k) => { const p = verts.get(id); X[k] = p[0]; Y[k] = p[1]; });
    lines.push({ X, Y, closed });
  };
  for (const [id, nb] of adj) if (nb.length === 1 && !used.has(id)) walk(id);
  for (const id of adj.keys()) if (!used.has(id)) walk(id);
  return { lines, dx, dy };
}

// F=0 且 ∇F=0 的奇点：Hessian 行列式 <0 为自交，>0 为孤立点，≈0 为尖点。
// marching squares 会跳过梯度为零的格子，这里单独扫描并细化。
export function singularPoints(F, x0, x1, y0, y1, n = 120) {
  const diag = Math.hypot(x1 - x0, y1 - y0);
  const dx = (x1 - x0) / n;
  const dy = (y1 - y0) / n;
  const ex = Math.max(dx * 0.02, diag * 1e-5);
  const ey = Math.max(dy * 0.02, diag * 1e-5);
  const hx = Math.max(dx * 0.3, diag * 1e-4);
  const hy = Math.max(dy * 0.3, diag * 1e-4);
  const at = (x, y) => {
    const c = F(x, y);
    return {
      F: c,
      Fx: (F(x + ex, y) - F(x - ex, y)) / (2 * ex),
      Fy: (F(x, y + ey) - F(x, y - ey)) / (2 * ey),
      Fxx: (F(x + hx, y) - 2 * c + F(x - hx, y)) / (hx * hx),
      Fyy: (F(x, y + hy) - 2 * c + F(x, y - hy)) / (hy * hy),
      Fxy: (F(x + hx, y + hy) - F(x + hx, y - hy) - F(x - hx, y + hy) + F(x - hx, y - hy)) / (4 * hx * hy),
    };
  };

  let maxF = 0;
  let maxG = 0;
  for (let j = 0; j <= n; j += 2) {
    for (let i = 0; i <= n; i += 2) {
      const d = at(x0 + i * dx, y0 + j * dy);
      if (!Number.isFinite(d.F) || !Number.isFinite(d.Fx) || !Number.isFinite(d.Fy)) continue;
      maxF = Math.max(maxF, Math.abs(d.F));
      maxG = Math.max(maxG, Math.hypot(d.Fx, d.Fy));
    }
  }
  if (!(maxF > 0) || !(maxG > 0)) return [];

  const seeds = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * dx;
      const y = y0 + j * dy;
      const d = at(x, y);
      if (!Number.isFinite(d.F) || !Number.isFinite(d.Fx) || !Number.isFinite(d.Fy)) continue;
      if (Math.abs(d.F) > 1e-2 * maxF || Math.hypot(d.Fx, d.Fy) > 5e-2 * maxG) continue;
      if (seeds.some((p) => Math.hypot(p[0] - x, p[1] - y) < 3 * dx)) continue;
      seeds.push([x, y]);
    }
  }

  const out = [];
  for (const [sx, sy] of seeds) {
    let x = sx;
    let y = sy;
    // 最小二乘解 F=0、Fx=0、Fy=0（三个方程两个未知数）
    for (let it = 0; it < 80; it++) {
      const d = at(x, y);
      const a11 = d.Fx * d.Fx + d.Fxx * d.Fxx + d.Fxy * d.Fxy;
      const a12 = d.Fx * d.Fy + d.Fxx * d.Fxy + d.Fxy * d.Fyy;
      const a22 = d.Fy * d.Fy + d.Fxy * d.Fxy + d.Fyy * d.Fyy;
      const b1 = -(d.Fx * d.F + d.Fxx * d.Fx + d.Fxy * d.Fy);
      const b2 = -(d.Fy * d.F + d.Fxy * d.Fx + d.Fyy * d.Fy);
      const det = a11 * a22 - a12 * a12;
      if (!(Math.abs(det) > 1e-20)) break;
      const ux = (b1 * a22 - b2 * a12) / det;
      const uy = (a11 * b2 - a12 * b1) / det;
      if (!Number.isFinite(ux) || !Number.isFinite(uy) || Math.hypot(ux, uy) > 0.2 * diag) break;
      x += ux;
      y += uy;
      if (Math.hypot(ux, uy) < 1e-12 * diag) break;
    }
    if (x < x0 - dx || x > x1 + dx || y < y0 - dy || y > y1 + dy) continue;
    const d = at(x, y);
    if (!Number.isFinite(d.F) || Math.abs(d.F) > 1e-4 * maxF || Math.hypot(d.Fx, d.Fy) > 1e-4 * maxG) continue;
    const D = d.Fxx * d.Fyy - d.Fxy * d.Fxy;
    const scaleH = Math.max(Math.abs(d.Fxx), Math.abs(d.Fyy), Math.abs(d.Fxy));
    const eps = 1e-3 * scaleH * scaleH;
    const type = D < -eps ? 'node' : D > eps ? 'isolated' : 'cusp';
    if (out.some((q) => Math.hypot(q.p[0] - x, q.p[1] - y) < 1e-3 * diag)) continue;
    out.push({ type, p: [x, y] });
  }
  return out;
}

export function analyzeImplicit(F, x0, x1, y0, y1, { n = 220 } = {}) {
  const { lines, dx, dy } = traceImplicit(F, x0, x1, y0, y1, n);
  const hx = (x1 - x0) * 1e-3;
  const hy = (y1 - y0) * 1e-3;
  const diag = Math.hypot(x1 - x0, y1 - y0);
  const frame = (x, y) => implicitFrame(F, x, y, hx, hy);

  // 每个顶点的曲率、梯度模
  for (const ln of lines) {
    const m = ln.X.length;
    ln.K = new Float64Array(m);
    ln.GN = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const fr = frame(ln.X[i], ln.Y[i]);
      ln.K[i] = fr.k;
      ln.GN[i] = fr.gn;
    }
  }
  const gnTypical = median(lines.flatMap((ln) => Array.from(ln.GN)));
  const kTypical = median(lines.flatMap((ln) => Array.from(ln.K, Math.abs)));
  const regular = (fr) => fr.gn > 1e-2 * gnTypical; // 远离奇点（自交点、尖点）

  const features = [];
  const add = (type, x, y) => {
    const fr = frame(x, y);
    if (!Number.isFinite(fr.k) || !regular(fr)) return;
    if (features.some((q) => q.type === type && Math.hypot(q.p[0] - x, q.p[1] - y) < 1e-4 * diag)) return;
    features.push({ type, p: [x, y], k: fr.k });
  };

  const W = 4;
  for (const ln of lines) {
    const m = ln.X.length;
    if (m < 4 * W) continue;
    const N = m - 1;
    const idx = (i) => (ln.closed ? ((i % N) + N) % N : i);
    const valid = (i) => ln.closed || (i >= 0 && i <= N);
    // 顶点 i 附近的局部参数 s∈[-1,1]：在相邻顶点间线性插值后拉回曲线
    const local = (i, s) => {
      const j = idx(i + (s < 0 ? -1 : 1));
      const t = Math.abs(s);
      return project(F, ln.X[idx(i)] + (ln.X[j] - ln.X[idx(i)]) * t, ln.Y[idx(i)] + (ln.Y[j] - ln.Y[idx(i)]) * t, hx, hy);
    };
    const extrema = (vals, sign, tolOf) => {
      const out = [];
      const lo = ln.closed ? 0 : W;
      const hi = ln.closed ? N - 1 : N - W;
      for (let i = lo; i <= hi; i++) {
        const v = sign * vals[idx(i)];
        if (!Number.isFinite(v)) continue;
        let ok = true;
        for (let d = -W; d <= W && ok; d++) {
          if (d === 0 || !valid(i + d)) continue;
          const u = sign * vals[idx(i + d)];
          if (!Number.isFinite(u) || u > v) ok = false;
        }
        if (!ok || !(v > sign * vals[idx(i - 1)])) continue;
        const tol = tolOf(v);
        if (v - sign * vals[idx(i - W)] > tol && v - sign * vals[idx(i + W)] > tol) out.push(i);
      }
      return out;
    };

    // y 的极大、极小：先用黄金分割定位，再用牛顿法解 F=0, Fx=0
    for (const sign of [1, -1]) {
      for (const i of extrema(ln.Y, sign, (v) => 1e-10 * (1 + Math.abs(v)))) {
        const s = goldenMax((u) => sign * local(i, u)[1], -1, 1, 40);
        let [x, y] = local(i, s);
        for (let it = 0; it < 8; it++) {
          const fr = frame(x, y);
          const det = fr.Fx * fr.Fxy - fr.Fy * fr.Fxx;
          if (!(Math.abs(det) > 0)) break;
          const sx = -(fr.F * fr.Fxy - fr.Fy * fr.Fx) / det;
          const sy = -(fr.Fx * fr.Fx - fr.F * fr.Fxx) / det;
          if (!Number.isFinite(sx) || !Number.isFinite(sy) || Math.hypot(sx / dx, sy / dy) > 1) break;
          x += sx; y += sy;
        }
        add(sign > 0 ? 'max' : 'min', x, y);
      }
    }

    // 拐点：曲率变号
    const tol = 1e-5 / diag;
    const count = ln.closed ? N + W : N + 1;
    let last = -1;
    let lastSign = 0;
    for (let i = 0; i < count; i++) {
      const v = ln.K[idx(i)];
      const ok = Number.isFinite(v) && ln.GN[idx(i)] > 1e-2 * gnTypical;
      if (!ok) { last = -1; lastSign = 0; continue; }
      if (Math.abs(v) <= tol) continue;
      const sg = Math.sign(v);
      if (lastSign && sg !== lastSign && i - last <= 8) {
        const a = idx(last);
        const b = idx(i);
        const at = (u) => project(F, ln.X[a] + (ln.X[b] - ln.X[a]) * u, ln.Y[a] + (ln.Y[b] - ln.Y[a]) * u, hx, hy);
        const kAt = (u) => { const p = at(u); return frame(p[0], p[1]).k; };
        const u = bisect(kAt, 0, 1, 40);
        if (Math.abs(kAt(u)) <= 1e-3 * Math.max(Math.abs(ln.K[a]), Math.abs(ln.K[b]))) { const p = at(u); add('inflection', p[0], p[1]); }
      }
      last = i;
      lastSign = sg;
    }

    // 曲率极大、极小
    const KA = Float64Array.from(ln.K, Math.abs);
    const kAbs = (i, u) => { const p = local(i, u); return Math.abs(frame(p[0], p[1]).k); };
    const kTol = (v) => 1e-6 * (1 + Math.abs(v));
    for (const i of extrema(KA, 1, kTol)) {
      const p = local(i, goldenMax((u) => kAbs(i, u), -1, 1, 40));
      add('kmax', p[0], p[1]);
    }
    for (const i of extrema(KA, -1, kTol)) {
      const p = local(i, goldenMax((u) => -kAbs(i, u), -1, 1, 40));
      if (Math.abs(frame(p[0], p[1]).k) > 1e-3 * kTypical) add('kmin', p[0], p[1]);
    }
  }

  features.push(...singularPoints(F, x0, x1, y0, y1, Math.max(60, Math.round(n / 2))));
  features.sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  return { lines, features, frame, project: (x, y) => project(F, x, y, hx, hy) };
}

// ---------- 隐式曲面 ----------

// 点处的单位法向量（沿 ∇F）、高斯曲率 K、平均曲率 H、主曲率
export function implicitSurfaceFrame(F, p, h) {
  const [x, y, z] = p;
  const [hx, hy, hz] = h;
  const c = F(x, y, z);
  const xp = F(x + hx, y, z); const xm = F(x - hx, y, z);
  const yp = F(x, y + hy, z); const ym = F(x, y - hy, z);
  const zp = F(x, y, z + hz); const zm = F(x, y, z - hz);
  const Fx = (xp - xm) / (2 * hx);
  const Fy = (yp - ym) / (2 * hy);
  const Fz = (zp - zm) / (2 * hz);
  const Fxx = (xp - 2 * c + xm) / (hx * hx);
  const Fyy = (yp - 2 * c + ym) / (hy * hy);
  const Fzz = (zp - 2 * c + zm) / (hz * hz);
  const Fxy = (F(x + hx, y + hy, z) - F(x + hx, y - hy, z) - F(x - hx, y + hy, z) + F(x - hx, y - hy, z)) / (4 * hx * hy);
  const Fxz = (F(x + hx, y, z + hz) - F(x + hx, y, z - hz) - F(x - hx, y, z + hz) + F(x - hx, y, z - hz)) / (4 * hx * hz);
  const Fyz = (F(x, y + hy, z + hz) - F(x, y + hy, z - hz) - F(x, y - hy, z + hz) + F(x, y - hy, z - hz)) / (4 * hy * hz);
  const g2 = Fx * Fx + Fy * Fy + Fz * Fz;
  const gn = Math.sqrt(g2);
  // -det[[Hess, ∇F],[∇Fᵀ, 0]] = ∇Fᵀ·adj(Hess)·∇F
  const quad = Fx * Fx * (Fyy * Fzz - Fyz * Fyz) + Fy * Fy * (Fxx * Fzz - Fxz * Fxz) + Fz * Fz * (Fxx * Fyy - Fxy * Fxy)
    + 2 * Fx * Fy * (Fxz * Fyz - Fxy * Fzz) + 2 * Fx * Fz * (Fxy * Fyz - Fxz * Fyy) + 2 * Fy * Fz * (Fxy * Fxz - Fyz * Fxx);
  const K = quad / (g2 * g2);
  const gHg = Fx * Fx * Fxx + Fy * Fy * Fyy + Fz * Fz * Fzz + 2 * (Fx * Fy * Fxy + Fx * Fz * Fxz + Fy * Fz * Fyz);
  const H = (gHg - g2 * (Fxx + Fyy + Fzz)) / (2 * g2 * gn);
  const disc = Math.sqrt(Math.max(0, H * H - K));
  return { p, F: c, grad: [Fx, Fy, Fz], n: [Fx / gn, Fy / gn, Fz / gn], gn, K, H, k1: H + disc, k2: H - disc };
}

export function projectToSurface(F, p, h) {
  let [x, y, z] = p;
  for (let it = 0; it < 4; it++) {
    const c = F(x, y, z);
    const Fx = (F(x + h[0], y, z) - F(x - h[0], y, z)) / (2 * h[0]);
    const Fy = (F(x, y + h[1], z) - F(x, y - h[1], z)) / (2 * h[1]);
    const Fz = (F(x, y, z + h[2]) - F(x, y, z - h[2])) / (2 * h[2]);
    const g2 = Fx * Fx + Fy * Fy + Fz * Fz;
    if (!(g2 > 0) || !Number.isFinite(c)) break;
    x -= (c * Fx) / g2; y -= (c * Fy) / g2; z -= (c * Fz) / g2;
  }
  return [x, y, z];
}

const CORNERS = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
const EDGES = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];

// marching cubes：返回 { positions: number[], index: number[] }，顶点按网格边去重
export function polygonize(F, min, max, n = 56) {
  const d = [0, 1, 2].map((k) => (max[k] - min[k]) / n);
  const W = n + 1;
  const f = new Float64Array(W * W * W);
  for (let k = 0; k <= n; k++) {
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) f[(k * W + j) * W + i] = F(min[0] + i * d[0], min[1] + j * d[1], min[2] + k * d[2]);
    }
  }
  const positions = [];
  const index = [];
  const vertOf = new Map();
  const cv = new Float64Array(8);
  const vertex = (i, j, k, e) => {
    const [a, b] = EDGES[e];
    const ca = CORNERS[a];
    const cb = CORNERS[b];
    const axis = ca[0] !== cb[0] ? 0 : ca[1] !== cb[1] ? 1 : 2;
    const bi = i + Math.min(ca[0], cb[0]);
    const bj = j + Math.min(ca[1], cb[1]);
    const bk = k + Math.min(ca[2], cb[2]);
    const id = ((bk * W + bj) * W + bi) * 3 + axis;
    let v = vertOf.get(id);
    if (v !== undefined) return v;
    const pa = [min[0] + (i + ca[0]) * d[0], min[1] + (j + ca[1]) * d[1], min[2] + (k + ca[2]) * d[2]];
    const pb = [min[0] + (i + cb[0]) * d[0], min[1] + (j + cb[1]) * d[1], min[2] + (k + cb[2]) * d[2]];
    const u = edgeRoot((t) => F(pa[0] + (pb[0] - pa[0]) * t, pa[1] + (pb[1] - pa[1]) * t, pa[2] + (pb[2] - pa[2]) * t), cv[a], cv[b]);
    if (u === null) v = -1;
    else {
      v = positions.length / 3;
      positions.push(pa[0] + (pb[0] - pa[0]) * u, pa[1] + (pb[1] - pa[1]) * u, pa[2] + (pb[2] - pa[2]) * u);
    }
    vertOf.set(id, v);
    return v;
  };

  for (let k = 0; k < n; k++) {
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let cube = 0;
        let finite = true;
        for (let c = 0; c < 8; c++) {
          const v = f[((k + CORNERS[c][2]) * W + j + CORNERS[c][1]) * W + i + CORNERS[c][0]];
          if (!Number.isFinite(v)) { finite = false; break; }
          cv[c] = v;
          if (v < 0) cube |= 1 << c;
        }
        if (!finite || cube === 0 || cube === 255) continue;
        for (let t = cube * 16; triTable[t] !== -1; t += 3) {
          const a = vertex(i, j, k, triTable[t]);
          const b = vertex(i, j, k, triTable[t + 1]);
          const c = vertex(i, j, k, triTable[t + 2]);
          if (a >= 0 && b >= 0 && c >= 0 && a !== b && b !== c && a !== c) index.push(a, b, c);
        }
      }
    }
  }
  return { positions, index };
}
