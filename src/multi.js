// “连续输入方程”：一个输入框里写任意方程，自动判断怎么画。
// 只负责识别方程的形式和算出要画的点，不涉及界面。

import { parseChain, parseInequality, usedVars, compile, TexError } from './tex.js';
import { analyzePlane } from './analysis.js';
import { analyzeImplicit, implicitSurfaceFrame, polygonize } from './implicit.js';

const VARS = ['x', 'y', 'z'];
const v = (name) => ({ k: 'var', name });
const minus = (a, b) => ({ k: 'bin', op: '-', a, b });

// 识别方程的形式：
//   fx   y = f(x)         xy   x = g(y)         imp2  其他只含 x、y 的方程
//   zxy  z = f(x, y)      imp3 其他含 z 的方程
//   line 连等式 A = B = C，如 x-5=y-6=z+9：空间直线的对称式方程
// 没有等号时：只含 x 当作 y = …，含 x、y 当作 z = …，含 z 当作 … = 0。
// 返回 { kind, needs3d, fn, F, sides, params, display }；fn 是显式那一边的式子，F 是“左边 − 右边”，
// sides 是连等式的三段，都按 (x, y, z, P) 调用。
export function classifyEquation(src) {
  // 不等式：x²+y²<4 这类，把满足条件的区域涂成阴影。
  const ineq = parseInequality(src);
  if (ineq) {
    const all = usedVars(ineq);
    if (!VARS.some((n) => all.has(n))) throw new TexError('不等式里要含有 x、y 或 z');
    const C = compile(ineq, VARS);
    const kind = all.has('z') ? 'imp3' : 'imp2';
    return {
      kind, display: src, needs3d: all.has('z'),
      fn: null, F: null, sides: null,
      test: C.fn, params: C.params, ineq,
    };
  }
  const chain = parseChain(src);
  if (chain.length > 3) throw new TexError('连等式最多写三段，如 x-5=y-6=z+9');
  if (chain.length === 3) {
    if (!VARS.some((n) => usedVars(chain).has(n))) throw new TexError('方程里要含有 x、y 或 z');
    const sides = chain.map((a) => compile(a, VARS));
    return {
      kind: 'line', display: src, needs3d: true, fn: null, F: null,
      sides: sides.map((c) => c.fn),
      params: [...new Set(sides.flatMap((c) => c.params))],
    };
  }
  const [left, right = null] = chain;
  let kind;
  let expr = null;
  let diff;
  let display = src;
  if (!right) {
    const u = usedVars(left);
    if (u.has('z')) { kind = 'imp3'; diff = left; display = `${src}=0`; }
    else if (u.has('y')) { kind = 'zxy'; expr = left; diff = minus(v('z'), left); display = `z=${src}`; }
    else { kind = 'fx'; expr = left; diff = minus(v('y'), left); display = `y=${src}`; }
  } else {
    diff = minus(left, right);
    const all = usedVars(diff);
    if (!VARS.some((n) => all.has(n))) throw new TexError('方程里要含有 x、y 或 z');
    const hasZ = all.has('z');
    for (const [a, b] of [[left, right], [right, left]]) {
      if (kind || a.k !== 'var') continue;
      const ub = usedVars(b);
      if (a.name === 'y' && !hasZ && !ub.has('y')) { kind = 'fx'; expr = b; }
      else if (a.name === 'x' && !hasZ && !ub.has('x')) { kind = 'xy'; expr = b; }
      else if (a.name === 'z' && !ub.has('z')) { kind = 'zxy'; expr = b; }
    }
    if (!kind) kind = hasZ ? 'imp3' : 'imp2';
  }
  const F = compile(diff, VARS);
  return {
    kind, display,
    needs3d: kind === 'zxy' || kind === 'imp3',
    fn: expr ? compile(expr, VARS).fn : null,
    F: F.fn,
    params: F.params,
  };
}

// 把 f(x, y, z) 写成 c + g·(x, y, z)；不是一次式时返回 null
function affine(f, P) {
  const c = f(0, 0, 0, P);
  const g = [f(1, 0, 0, P) - c, f(0, 1, 0, P) - c, f(0, 0, 1, P) - c];
  if (![c, ...g].every(Number.isFinite)) return null;
  const tol = 1e-8 * (1 + Math.abs(c) + Math.abs(g[0]) + Math.abs(g[1]) + Math.abs(g[2]));
  for (const [x, y, z] of [[1.3, -0.7, 2.1], [-2.4, 3.2, 0.6], [0.5, 0.5, -3.7]]) {
    if (!(Math.abs(f(x, y, z, P) - (c + g[0] * x + g[1] * y + g[2] * z)) < tol)) return null;
  }
  return { c, g };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

// 连等式 A = B = C 表示的直线：平面 A = B 和 B = C 的交线，返回 { p, d }（线上离原点最近的点、方向）。
// 三段不全是一次式，或者两个平面平行时返回 null。
export function lineOf(item, P) {
  const a = item.sides.map((f) => affine(f, P));
  if (a.some((q) => !q)) return null;
  // 平面 n·r = h
  const n1 = a[0].g.map((q, k) => q - a[1].g[k]);
  const n2 = a[1].g.map((q, k) => q - a[2].g[k]);
  const h1 = a[1].c - a[0].c;
  const h2 = a[2].c - a[1].c;
  const d = cross(n1, n2);
  const dd = dot(d, d);
  if (!(dd > 1e-18 * dot(n1, n1) * dot(n2, n2))) return null;
  const u = cross(n2, d);
  const w = cross(d, n1);
  return { p: [0, 1, 2].map((k) => (h1 * u[k] + h2 * w[k]) / dd), d };
}

// 直线落在坐标框里的那一段，分成若干小段（绘制动画要逐段画出）
function lineGeometry(item, P, ranges) {
  const none = { pts: new Float64Array(0), broken: new Uint8Array(0) };
  const l = lineOf(item, P);
  if (!l) return none;
  let lo = -Infinity;
  let hi = Infinity;
  for (let k = 0; k < 3; k++) {
    if (Math.abs(l.d[k]) < 1e-14) { if (l.p[k] < ranges[k][0] || l.p[k] > ranges[k][1]) return none; continue; }
    const t1 = (ranges[k][0] - l.p[k]) / l.d[k];
    const t2 = (ranges[k][1] - l.p[k]) / l.d[k];
    lo = Math.max(lo, Math.min(t1, t2));
    hi = Math.min(hi, Math.max(t1, t2));
  }
  if (!(lo < hi)) return none;
  const n = 64;
  const pts = new Float64Array((n + 1) * 3);
  for (let i = 0; i <= n; i++) {
    const t = lo + ((hi - lo) * i) / n;
    for (let k = 0; k < 3; k++) pts[3 * i + k] = l.p[k] + l.d[k] * t;
  }
  return { pts, broken: new Uint8Array(n) };
}

// 平面不等式区域：在网格上标出满足 test(x,y,P) 的格子，填成半透明阴影多边形。
// 返回 { region: { pts, index, nx, ny } }：pts 是网格顶点（数学坐标 z=0），index 是三角面片。
export function regionGeometry(item, P, [[x0, x1], [y0, y1]], n = 60) {
  const nx = n;
  const ny = n;
  const ok = new Uint8Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    const y = y0 + ((y1 - y0) * j) / ny;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      ok[j * (nx + 1) + i] = item.test(x, y, 0, P) ? 1 : 0;
    }
  }
  const pts = new Float64Array((nx + 1) * (ny + 1) * 3);
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      const q = 3 * (j * (nx + 1) + i);
      pts[q] = x0 + ((x1 - x0) * i) / nx;
      pts[q + 1] = y0 + ((y1 - y0) * j) / ny;
      pts[q + 2] = 0;
    }
  }
  const index = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      if (ok[a] && ok[b] && ok[d]) index.push(a, b, d);
      if (ok[a] && ok[d] && ok[c]) index.push(a, d, c);
    }
  }
  return { region: { pts, index, nx, ny } };
}

// 平面上的曲线：返回 { pts, broken }，和单个图形的曲线数据同一格式
export function curveGeometry(item, P, [[x0, x1], [y0, y1]]) {
  if (item.test) return regionGeometry(item, P, [[x0, x1], [y0, y1]]);
  if (item.kind === 'fx' || item.kind === 'xy') {
    const fx = item.kind === 'fx';
    const r = fx ? (t) => [t, item.fn(t, 0, 0, P)] : (t) => [item.fn(0, t, 0, P), t];
    const A = fx ? analyzePlane(r, x0, x1, { kind: 'fx' }) : analyzePlane(r, y0, y1);
    const n = A.T.length;
    const pts = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { pts[3 * i] = A.X[i]; pts[3 * i + 1] = A.Y[i]; }
    if (!fx) {
      // x = g(y) 跨过间断点时，相邻采样点会跳到很远的地方，这种线段不连
      const jump = 0.5 * (x1 - x0);
      for (let i = 0; i + 1 < n; i++) if (Math.abs(A.X[i + 1] - A.X[i]) > jump) A.broken[i] = 1;
    }
    return { pts, broken: A.broken };
  }
  const A = analyzeImplicit((x, y) => item.F(x, y, 0, P), x0, x1, y0, y1);
  const total = A.lines.reduce((s, l) => s + l.X.length, 0);
  const pts = new Float64Array(total * 3);
  const broken = new Uint8Array(Math.max(0, total - 1));
  let o = 0;
  for (const l of A.lines) {
    for (let i = 0; i < l.X.length; i++) { pts[3 * (o + i)] = l.X[i]; pts[3 * (o + i) + 1] = l.Y[i]; }
    o += l.X.length;
    if (o < total) broken[o - 1] = 1;
  }
  return { pts, broken };
}

// 空间里的曲面：z = f(x, y) 按网格取点，返回 { surface }；其余方程（包括只含 x、y 的，这时是柱面）
// 用等值面提取，返回 { mesh }；连等式是空间直线，返回 { curve }
export function surfaceGeometry(item, P, ranges) {
  if (item.kind === 'line') return { curve: lineGeometry(item, P, ranges) };
  // 含 z 的不等式：三维里不做体积填充，退回空几何（平面不等式在 curveGeometry 里画阴影）
  if (item.test) return {};
  const [[x0, x1], [y0, y1]] = ranges;
  if (item.kind === 'zxy') {
    const nu = 96;
    const nv = 96;
    const pts = new Float64Array((nu + 1) * (nv + 1) * 3);
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const q = 3 * (j * (nu + 1) + i);
        const x = x0 + ((x1 - x0) * i) / nu;
        const y = y0 + ((y1 - y0) * j) / nv;
        pts[q] = x; pts[q + 1] = y; pts[q + 2] = item.fn(x, y, 0, P);
      }
    }
    return { surface: { nu, nv, pts, clip: true } };
  }
  const F = (x, y, z) => item.F(x, y, z, P);
  const min = ranges.map((r) => r[0]);
  const max = ranges.map((r) => r[1]);
  const hh = ranges.map((r) => (r[1] - r[0]) * 1e-3);
  const { positions, index } = polygonize(F, min, max);
  const n = positions.length / 3;
  const normals = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const g = implicitSurfaceFrame(F, [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]], hh).grad;
    normals.set(g.every(Number.isFinite) ? g : [0, 0, 1], 3 * i);
  }
  return { mesh: { positions, normals, index } };
}
