// 解析几何：判断一组点是否落在某条圆锥曲线上，并求出它的要素
// （中心、顶点、焦点、准线、渐近线、离心率……）；以及 y=f(x) 的渐近线。

// 对称矩阵的 Jacobi 特征分解。返回 { values, vectors }，vectors[k] 是第 k 个特征向量
export function jacobiEigen(input) {
  const n = input.length;
  const A = input.map((r) => [...r]);
  const V = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] * A[p][q];
    if (off < 1e-300) break;
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1);
        const s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = A[k][p];
          const akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k];
          const aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p];
          const vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a][a] - A[b][b]);
  return { values: order.map((i) => A[i][i]), vectors: order.map((i) => V.map((row) => row[i])) };
}

// 拟合 Ax²+Bxy+Cy²+Dx+Ey+F=0。只有当所有点都（在数值精度内）落在同一条非退化二次曲线上才返回系数
export function fitConic(points) {
  const pts = points.filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));
  if (pts.length < 12) return null;
  const step = Math.max(1, Math.floor(pts.length / 240));
  const use = pts.filter((_, i) => i % step === 0);
  let mx = 0;
  let my = 0;
  for (const p of use) { mx += p[0]; my += p[1]; }
  mx /= use.length; my /= use.length;
  let s = 0;
  for (const p of use) s += (p[0] - mx) ** 2 + (p[1] - my) ** 2;
  s = Math.sqrt(s / use.length);
  if (!(s > 0)) return null;

  // 先平移缩放到单位尺度再拟合，数值上才稳定
  const M = Array.from({ length: 6 }, () => new Array(6).fill(0));
  const rows = use.map((p) => {
    const u = (p[0] - mx) / s;
    const v = (p[1] - my) / s;
    return [u * u, u * v, v * v, u, v, 1];
  });
  for (const r of rows) for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) M[i][j] += r[i] * r[j];
  const { values, vectors } = jacobiEigen(M);
  const top = values[5];
  if (!(Math.abs(values[0]) <= 1e-13 * top)) return null; // 点不在任何二次曲线上
  if (!(values[1] > 1e-9 * top)) return null; // 不止一条二次曲线过这些点（共线等退化情形）
  const [a, b, c, d, e, f] = vectors[0];
  for (const r of rows) {
    const q = a * r[0] + b * r[1] + c * r[2] + d * r[3] + e * r[4] + f;
    const gx = 2 * a * r[3] + b * r[4] + d;
    const gy = b * r[3] + 2 * c * r[4] + e;
    if (!(Math.abs(q) <= 1e-6 * Math.hypot(gx, gy))) return null;
  }
  // 换回原坐标
  const s2 = s * s;
  const co = {
    A: a / s2, B: b / s2, C: c / s2,
    D: d / s - (2 * a * mx + b * my) / s2,
    E: e / s - (b * mx + 2 * c * my) / s2,
    F: (a * mx * mx + b * mx * my + c * my * my) / s2 - (d * mx + e * my) / s + f,
  };
  const m = Math.max(Math.abs(co.A), Math.abs(co.B), Math.abs(co.C));
  if (!(m > 0)) return null;
  for (const k of Object.keys(co)) co[k] /= m;
  return { ...co, scale: s };
}

const clean = (v, ref) => (Math.abs(v) < 1e-9 * ref ? 0 : v);

// 让方向向量的符号固定下来：x 分量为正；x 分量为 0 时 y 分量为正
function canonical(d) {
  const n = Math.hypot(d[0], d[1]);
  let x = clean(d[0] / n, 1);
  let y = clean(d[1] / n, 1);
  if (x < 0 || (x === 0 && y < 0)) { x = -x; y = -y; }
  return [x + 0, y + 0];
}

// 由二次曲线的系数求类型和各要素；退化（两条直线、一个点、虚椭圆）时返回 null
export function describeConic(co) {
  const { A, B, C, D, E, F } = co;
  const size = co.scale || 1;
  const disc = B * B - 4 * A * C;
  const half = Math.sqrt(((A - C) / 2) ** 2 + (B / 2) ** 2);
  const l1 = (A + C) / 2 + half;
  const l2 = (A + C) / 2 - half;
  const vecFor = (l) => {
    if (Math.abs(B) < 1e-12) return Math.abs(l - A) <= Math.abs(l - C) ? [1, 0] : [0, 1];
    const v1 = [B / 2, l - A];
    const v2 = [l - C, B / 2];
    return Math.hypot(...v1) >= Math.hypot(...v2) ? v1 : v2;
  };
  const pt = (c, d, t) => [clean(c[0] + d[0] * t, size) + 0, clean(c[1] + d[1] * t, size) + 0];

  if (Math.abs(disc) < 1e-9) {
    // 抛物线：只有一个非零特征值
    const l = Math.abs(l1) > Math.abs(l2) ? l1 : l2;
    const w = canonical(vecFor(l)); // 垂直于对称轴的方向
    let d = [-w[1], w[0]]; // 对称轴方向
    const gt = D * w[0] + E * w[1];
    let gs = D * d[0] + E * d[1];
    if (Math.abs(gs) < 1e-10 * Math.abs(l) * size) return null; // 两条平行线
    const t0 = -gt / (2 * l);
    let s0 = (gt * gt / (4 * l) - F) / gs;
    // (t - t0)² = -(gs/λ)(s - s0)；让对称轴方向 d 指向开口一侧
    if (-gs / l < 0) { d = [-d[0], -d[1]]; gs = -gs; s0 = -s0; }
    const q = -gs / (4 * l); // 顶点到焦点的距离
    const vertex = [clean(s0 * d[0] + t0 * w[0], size) + 0, clean(s0 * d[1] + t0 * w[1], size) + 0];
    return {
      type: 'parabola', vertex, axisDir: [clean(d[0], 1) + 0, clean(d[1], 1) + 0], e: 1, p: 2 * q,
      foci: [pt(vertex, d, q)], vertices: [vertex],
      directrices: [{ p: pt(vertex, d, -q), d: [-d[1], d[0]] }], asymptotes: [],
    };
  }

  const det = 4 * A * C - B * B;
  const center = [clean((B * E - 2 * C * D) / det, size) + 0, clean((B * D - 2 * A * E) / det, size) + 0];
  const Fc = A * center[0] ** 2 + B * center[0] * center[1] + C * center[1] ** 2 + D * center[0] + E * center[1] + F;
  if (Math.abs(Fc) < 1e-10 * Math.max(Math.abs(l1), Math.abs(l2)) * size * size) return null; // 相交直线或一个点
  const r1 = -Fc / l1;
  const r2 = -Fc / l2;

  if (disc < 0) {
    if (!(r1 > 0 && r2 > 0)) return null; // 虚椭圆
    const major = r1 >= r2 ? l1 : l2;
    const a = Math.sqrt(Math.max(r1, r2));
    const b = Math.sqrt(Math.min(r1, r2));
    if (a - b < 1e-7 * a) {
      return { type: 'circle', center, a, b: a, c: 0, e: 0, axisDir: [1, 0], foci: [], vertices: [], directrices: [], asymptotes: [] };
    }
    const dir = canonical(vecFor(major));
    const c = Math.sqrt(a * a - b * b);
    const perp = [-dir[1], dir[0]];
    return {
      type: 'ellipse', center, a, b, c, e: c / a, p: (b * b) / c, axisDir: dir,
      foci: [pt(center, dir, -c), pt(center, dir, c)],
      vertices: [pt(center, dir, -a), pt(center, dir, a), pt(center, perp, -b), pt(center, perp, b)],
      directrices: [{ p: pt(center, dir, -(a * a) / c), d: perp }, { p: pt(center, dir, (a * a) / c), d: perp }],
      asymptotes: [],
    };
  }

  // 双曲线：r 为正的那个方向是实轴
  const real = r1 > 0 ? l1 : l2;
  const a = Math.sqrt(Math.max(r1, r2));
  const b = Math.sqrt(-Math.min(r1, r2));
  const dir = canonical(vecFor(real));
  const perp = [-dir[1], dir[0]];
  const c = Math.sqrt(a * a + b * b);
  return {
    type: 'hyperbola', center, a, b, c, e: c / a, p: (b * b) / c, axisDir: dir,
    foci: [pt(center, dir, -c), pt(center, dir, c)],
    vertices: [pt(center, dir, -a), pt(center, dir, a)],
    directrices: [{ p: pt(center, dir, -(a * a) / c), d: perp }, { p: pt(center, dir, (a * a) / c), d: perp }],
    asymptotes: [
      { p: center, d: canonical([a * dir[0] + b * perp[0], a * dir[1] + b * perp[1]]) },
      { p: center, d: canonical([a * dir[0] - b * perp[0], a * dir[1] - b * perp[1]]) },
    ],
  };
}

export function detectConic(points) {
  const co = fitConic(points);
  if (!co) return null;
  const info = describeConic(co);
  return info ? { ...info, coef: co } : null;
}

// ---------- y = f(x) 的渐近线 ----------

// 竖直渐近线：在曲线断开的地方找 |f| 的峰，确认越靠近越大
function verticalAsymptotes(f, T, Y, broken) {
  const N = broken.length;
  const span = T[N] - T[0];
  const finite = Array.from(Y, Math.abs).filter(Number.isFinite).sort((a, b) => a - b);
  const typical = finite.length ? finite[Math.floor(finite.length / 2)] : 0;
  const mag = (x) => { const v = f(x); return Number.isNaN(v) ? -1 : Math.abs(v); };
  const out = [];
  for (let i = 0; i < N; i++) {
    if (!broken[i]) continue;
    // 三分法找 |f| 最大的位置
    let a = T[i];
    let b = T[i + 1];
    for (let it = 0; it < 80; it++) {
      const m1 = a + (b - a) / 3;
      const m2 = b - (b - a) / 3;
      if (mag(m1) > mag(m2)) b = m2; else a = m1;
    }
    const xc = (a + b) / 2;
    let blowsUp = false;
    for (const side of [1, -1]) {
      const v = [1e-3, 1e-6, 1e-9, 1e-12].map((dlt) => mag(xc + side * dlt * span));
      if (v.some((q) => q < 0)) continue;
      const growing = v[1] > 1.2 * v[0] && v[2] > 1.2 * v[1] && v[3] > 1.2 * v[2];
      if (growing && v[3] > 5 * (1 + typical)) blowsUp = true;
    }
    if (blowsUp && !out.some((q) => Math.abs(q.x - xc) < 1e-6 * span)) out.push({ kind: 'vertical', x: Math.abs(xc) < 1e-9 * span ? 0 : xc });
  }
  return out;
}

// x→±∞ 时的水平或斜渐近线 y = kx + b
function asymptoteAtInfinity(f, sign, scale) {
  const est = (X) => {
    const x = sign * X;
    const k = (f(2 * x) - f(x)) / x;
    return { k, b: f(x) - k * x };
  };
  const e1 = est(1e5 * scale);
  const e2 = est(1e6 * scale);
  if (![e1.k, e1.b, e2.k, e2.b].every(Number.isFinite)) return null;
  if (Math.abs(e2.k - e1.k) > 1e-4 * (1 + Math.abs(e2.k))) return null;
  if (Math.abs(e2.b - e1.b) > 1e-3 * (1 + Math.abs(e2.b))) return null;
  // 再在几个“不整”的位置核对一下，排除取整函数这类只在特殊点上凑巧吻合的情况
  for (const m of [1.3719283, 2.7130519, 0.6180339]) {
    const x = sign * 1e6 * scale * m;
    if (!(Math.abs(f(x) - (e2.k * x + e2.b)) <= 1e-3 * (1 + Math.abs(e2.b)))) return null;
  }
  const tidy = (v) => (Math.abs(v) < 1e-4 ? 0 : parseFloat(v.toPrecision(5)));
  return { k: tidy(e2.k), b: tidy(e2.b) };
}

export function findAsymptotes(f, T, Y, broken) {
  const out = verticalAsymptotes(f, T, Y, broken);
  const scale = Math.max(1, Math.abs(T[0]), Math.abs(T[T.length - 1]));
  let plus = asymptoteAtInfinity(f, 1, scale);
  let minus = asymptoteAtInfinity(f, -1, scale);
  // 直线本身不算自己的渐近线
  const isLine = (q) => {
    for (let i = 0; i < T.length; i++) if (Number.isFinite(Y[i]) && Math.abs(Y[i] - (q.k * T[i] + q.b)) > 1e-6 * (1 + Math.abs(Y[i]))) return false;
    return true;
  };
  if (plus && isLine(plus)) plus = null;
  if (minus && isLine(minus)) minus = null;
  const kind = (q) => (q.k === 0 ? 'horizontal' : 'oblique');
  if (plus && minus && plus.k === minus.k && plus.b === minus.b) out.push({ kind: kind(plus), ...plus, side: '±∞' });
  else {
    if (minus) out.push({ kind: kind(minus), ...minus, side: '−∞' });
    if (plus) out.push({ kind: kind(plus), ...plus, side: '+∞' });
  }
  return out;
}
