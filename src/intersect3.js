// 连续输入方程模式下的三维交线与交点。
// 显式曲面 z=f(x,y) 与另一张曲面求交时，在 xy 平面上追 H(x,y)=0 的等值线，
// 再把 z 代回去；空间直线则沿线段扫参数找零点。

import { traceImplicit } from './implicit.js';
import { lineOf } from './multi.js';

const bisect = (f, a, b, steps = 40) => {
  let fa = f(a);
  for (let i = 0; i < steps; i++) {
    const m = (a + b) / 2;
    const fm = f(m);
    if (!Number.isFinite(fm)) break;
    if ((fa < 0) === (fm < 0)) { a = m; fa = fm; } else b = m;
  }
  return (a + b) / 2;
};

function lineSegment(item, P, ranges) {
  const l = lineOf(item, P);
  if (!l) return null;
  let lo = -Infinity;
  let hi = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(l.d[k]) < 1e-14) {
      if (l.p[k] < ranges[k][0] || l.p[k] > ranges[k][1]) return null;
      continue;
    }
    const t1 = (ranges[k][0] - l.p[k]) / l.d[k];
    const t2 = (ranges[k][1] - l.p[k]) / l.d[k];
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  return lo < hi ? { l, lo, hi } : null;
}

function lineIntersections(line, other, P, ranges) {
  const seg = lineSegment(line, P, ranges);
  if (!seg) return [];
  const { l, lo, hi } = seg;
  const at = (t) => [0, 1, 2].map((k) => l.p[k] + l.d[k] * t);
  const g = (t) => {
    const [x, y, z] = at(t);
    return other.kind === 'zxy' ? other.fn(x, y, 0, P) - z : other.F(x, y, z, P);
  };
  const N = 600;
  const vals = new Float64Array(N + 1);
  let scale = 0;
  for (let i = 0; i <= N; i++) {
    vals[i] = g(lo + ((hi - lo) * i) / N);
    if (Number.isFinite(vals[i])) scale = Math.max(scale, Math.abs(vals[i]));
  }
  const out = [];
  const add = (t) => {
    if (!Number.isFinite(t)) return;
    const p = at(t);
    if (p.some((q, k) => q < ranges[k][0] - 1e-6 || q > ranges[k][1] + 1e-6)) return;
    if (out.some((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]) < 1e-4 * (1 + scale))) return;
    out.push({ p });
  };
  const tol = 1e-6 * (1 + scale);
  for (let i = 0; i < N; i++) {
    const a = lo + ((hi - lo) * i) / N;
    const b = lo + ((hi - lo) * (i + 1)) / N;
    if (Math.abs(vals[i]) <= tol) add(a);
    if ((vals[i] < 0) !== (vals[i + 1] < 0)) add(bisect(g, a, b));
  }
  if (Math.abs(vals[N]) <= tol) add(hi);
  return out;
}

function polylines(H, zAt, ranges, n) {
  const [[x0, x1], [y0, y1]] = ranges;
  const A = traceImplicit(H, x0, x1, y0, y1, n);
  return A.lines.map((ln) => {
    const m = ln.X.length;
    const pts = new Float64Array(m * 3);
    const broken = new Uint8Array(Math.max(0, m - 1));
    let prev = null;
    for (let i = 0; i < m; i++) {
      const z = zAt(ln.X[i], ln.Y[i]);
      pts[3 * i] = ln.X[i];
      pts[3 * i + 1] = ln.Y[i];
      pts[3 * i + 2] = z;
      if (prev !== null && (!Number.isFinite(prev) || !Number.isFinite(z))) broken[i - 1] = 1;
      prev = z;
    }
    return { pts, broken };
  });
}

// 返回 [{ a, b, curves, points, unsupported }]；curves 每项 { pts, broken }
export function intersect3D(items, P, ranges, { n = 140 } = {}) {
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      const result = { a, b, curves: [], points: [], unsupported: false };
      if (a.kind === 'line' || b.kind === 'line') {
        const line = a.kind === 'line' ? a : b;
        const other = a.kind === 'line' ? b : a;
        if (other.kind === 'zxy' || other.kind === 'imp3') result.points = lineIntersections(line, other, P, ranges);
        else result.unsupported = true;
      } else if (a.kind === 'imp3' && b.kind === 'imp3') {
        result.unsupported = true;
      } else {
        let zxy = a.kind === 'zxy' ? a : b.kind === 'zxy' ? b : null;
        let other = zxy === a ? b : zxy === b ? a : null;
        if (zxy && other && (other.kind === 'imp2' || other.kind === 'imp3' || other.kind === 'zxy')) {
          const f = (x, y) => zxy.fn(x, y, 0, P);
          const zAt = (x, y) => f(x, y);
          const H = other.kind === 'zxy'
            ? (x, y) => f(x, y) - other.fn(x, y, 0, P)
            : (x, y) => other.F(x, y, f(x, y), P);
          result.curves = polylines(H, zAt, ranges, n);
        } else if (!zxy && (a.kind === 'imp2' || b.kind === 'imp2')) {
          // 两张柱面只在特殊情况下相交为线，这里不计算
          result.unsupported = true;
        }
      }
      out.push(result);
    }
  }
  return out;
}
