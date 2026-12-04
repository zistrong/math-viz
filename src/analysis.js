// 数值分析：导数、曲率、极值点、拐点、零点、曲面临界点。
// 全部用采样 + 细化的数值方法，结果是近似值。

const GOLD = (Math.sqrt(5) - 1) / 2;

// 黄金分割法求 [a,b] 上的极大值点
export function goldenMax(f, a, b, iters = 60) {
  let c = b - GOLD * (b - a);
  let d = a + GOLD * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < iters; i++) {
    if (fc > fd) { b = d; d = c; fd = fc; c = b - GOLD * (b - a); fc = f(c); }
    else { a = c; c = d; fc = fd; d = a + GOLD * (b - a); fd = f(d); }
  }
  return (a + b) / 2;
}

export function bisect(g, a, b, iters = 60) {
  let ga = g(a);
  for (let i = 0; i < iters; i++) {
    const m = (a + b) / 2;
    const gm = g(m);
    if (!Number.isFinite(gm)) return m;
    if ((gm > 0) === (ga > 0)) { a = m; ga = gm; } else b = m;
  }
  return (a + b) / 2;
}

// 向量函数 r(t) 在 t 处的一、二、三阶导数（五点差分）
export function jet(r, t, h) {
  const f0 = r(t);
  const f1 = r(t + h);
  const b1 = r(t - h);
  const f2 = r(t + 2 * h);
  const b2 = r(t - 2 * h);
  const n = f0.length;
  const d1 = new Array(n);
  const d2 = new Array(n);
  const d3 = new Array(n);
  for (let k = 0; k < n; k++) {
    d1[k] = (-f2[k] + 8 * f1[k] - 8 * b1[k] + b2[k]) / (12 * h);
    d2[k] = (-f2[k] + 16 * f1[k] - 30 * f0[k] + 16 * b1[k] - b2[k]) / (12 * h * h);
    d3[k] = (f2[k] - 2 * f1[k] + 2 * b1[k] - b2[k]) / (2 * h * h * h);
  }
  return { p: f0, d1, d2, d3 };
}

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => Math.hypot(a[0], a[1], a[2]);
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

// 平面曲线在 t 处：点、导数、带符号曲率 k
export function planeFrame(r, t, h) {
  const j = jet(r, t, h);
  const [dx, dy] = j.d1;
  const [ddx, ddy] = j.d2;
  const s2 = dx * dx + dy * dy;
  const g = dx * ddy - dy * ddx;
  return { t, p: j.p, d1: j.d1, d2: j.d2, g, k: g / Math.pow(s2, 1.5), speed: Math.sqrt(s2) };
}

// 空间曲线在 t 处：曲率 k、挠率 tau、Frenet 标架 T/N/B
export function spaceFrame(r, t, h) {
  const j = jet(r, t, h);
  const c = cross(j.d1, j.d2);
  const s = norm(j.d1);
  const cn = norm(c);
  const k = cn / (s * s * s);
  const tau = dot(c, j.d3) / (cn * cn);
  const T = scale(j.d1, 1 / s);
  const B = scale(c, 1 / cn);
  const N = cross(B, T);
  return { t, p: j.p, d1: j.d1, k, tau, T, N, B, speed: s };
}

// 参数曲面 S(u,v) 在一点处：法向量、高斯曲率 K、平均曲率 H、主曲率 k1/k2
export function surfaceFrame(S, u, v, hu, hv) {
  const p = S(u, v);
  const pu1 = S(u + hu, v);
  const pu0 = S(u - hu, v);
  const pv1 = S(u, v + hv);
  const pv0 = S(u, v - hv);
  const p11 = S(u + hu, v + hv);
  const p10 = S(u + hu, v - hv);
  const p01 = S(u - hu, v + hv);
  const p00 = S(u - hu, v - hv);
  const ru = [0, 0, 0];
  const rv = [0, 0, 0];
  const ruu = [0, 0, 0];
  const rvv = [0, 0, 0];
  const ruv = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    ru[k] = (pu1[k] - pu0[k]) / (2 * hu);
    rv[k] = (pv1[k] - pv0[k]) / (2 * hv);
    ruu[k] = (pu1[k] - 2 * p[k] + pu0[k]) / (hu * hu);
    rvv[k] = (pv1[k] - 2 * p[k] + pv0[k]) / (hv * hv);
    ruv[k] = (p11[k] - p10[k] - p01[k] + p00[k]) / (4 * hu * hv);
  }
  const c = cross(ru, rv);
  const cn = norm(c);
  const n = scale(c, 1 / cn);
  const E = dot(ru, ru);
  const F = dot(ru, rv);
  const G = dot(rv, rv);
  const L = dot(ruu, n);
  const M = dot(ruv, n);
  const N = dot(rvv, n);
  const den = E * G - F * F;
  const K = (L * N - M * M) / den;
  const Hm = (E * N - 2 * F * M + G * L) / (2 * den);
  const disc = Math.sqrt(Math.max(0, Hm * Hm - K));
  return { p, ru, rv, n, K, H: Hm, k1: Hm + disc, k2: Hm - disc };
}

// 在采样数组里找局部极值。sign=+1 找极大，-1 找极小。
// 要求该点是 ±w 窗口内的最值，并且比窗口两端高出 tol，以滤掉数值噪声。
function findExtrema(vals, N, closed, w, sign, tolOf) {
  const out = [];
  const at = (i) => {
    if (closed) return vals[((i % N) + N) % N];
    return i < 0 || i > N ? NaN : vals[i];
  };
  const lo = closed ? 0 : w;
  const hi = closed ? N - 1 : N - w;
  for (let i = lo; i <= hi; i++) {
    const v = sign * at(i);
    if (!Number.isFinite(v)) continue;
    let ok = true;
    for (let d = -w; d <= w && ok; d++) {
      if (d === 0) continue;
      const u = sign * at(i + d);
      if (!Number.isFinite(u) || u > v) ok = false;
    }
    if (!ok) continue;
    if (!(v > sign * at(i - 1))) continue; // 相等的并列点只取第一个
    const tol = tolOf(v);
    if (v - sign * at(i - w) > tol && v - sign * at(i + w) > tol) out.push(i);
  }
  return out;
}

// 找符号变化的区间；绝对值不超过 tol 的采样点当作 0 跳过
function findSignChanges(vals, N, tol, maxGap = 8) {
  const out = [];
  let last = -1;
  let lastSign = 0;
  for (let i = 0; i <= N; i++) {
    const v = vals[i];
    if (!Number.isFinite(v)) { last = -1; lastSign = 0; continue; }
    if (Math.abs(v) <= tol) continue;
    const s = Math.sign(v);
    if (lastSign && s !== lastSign && i - last <= maxGap) out.push([last, i]);
    last = i;
    lastSign = s;
  }
  return out;
}

const maxAbs = (arr) => {
  let m = 0;
  for (let i = 0; i < arr.length; i++) if (Number.isFinite(arr[i]) && Math.abs(arr[i]) > m) m = Math.abs(arr[i]);
  return m;
};

const median = (arr) => {
  const v = Array.from(arr).filter(Number.isFinite).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
};

// 用“一阶导数变号”把极值点的位置再精修一遍（黄金分割法在平坦的峰顶只能准到 1e-6 左右）
function polish(f, t, dt, h) {
  const e = h * 0.02;
  const d = (u) => (f(u + e) - f(u - e)) / (2 * e);
  const da = d(t - dt);
  const db = d(t + dt);
  if (Number.isFinite(da) && Number.isFinite(db) && da * db < 0) {
    const r = bisect(d, t - dt, t + dt);
    if (Number.isFinite(f(r))) return r;
  }
  return t;
}

// 真正的极值点附近，离开 2 步的落差明显大于离开 1 步的落差（光滑时约 4 倍，尖角约 2 倍）；
// 而 1/x² 这种极点处两者几乎相等，借此把极点排除掉。
function looksLikeExtremum(f, t, dt) {
  const v = f(t);
  if (!Number.isFinite(v)) return false;
  for (const s of [1, -1]) {
    const d1 = v - f(t + s * dt);
    const d2 = v - f(t + 2 * s * dt);
    if (!Number.isFinite(d1) || !Number.isFinite(d2) || !(d2 > 1.2 * d1)) return false;
  }
  return true;
}

// 平面曲线分析。kind: 'fx'（y=f(x)，此时 r(t)=[t,f(t)]）或 'param'
// y = f(x) 在采样点 T 上（值 Y）哪些线段要断开：端点无定义，或中点明显不在两端之间（跨过了间断点），
// 或两侧都朝一个方向走、中间这一段却反向大跳（跨过极点，如 tan x、1/x）。f 用来算中点的值。
export function fxBreaks(T, Y, f) {
  const N = T.length - 1;
  const broken = new Uint8Array(Math.max(0, N));
  const yScale = maxAbs(Y);
  for (let i = 0; i < N; i++) {
    const a = Y[i];
    const b = Y[i + 1];
    if (!Number.isFinite(T[i]) || !Number.isFinite(a) || !Number.isFinite(T[i + 1]) || !Number.isFinite(b)) { broken[i] = 1; continue; }
    const m = f((T[i] + T[i + 1]) / 2);
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const pad = 0.5 * (hi - lo) + 1e-6 * (1 + Math.min(yScale, 1e6));
    let jump = !Number.isFinite(m) || m < lo - pad || m > hi + pad;
    if (!jump && i > 0 && i < N - 1) {
      const dl = Y[i] - Y[i - 1];
      const dr = Y[i + 2] - Y[i + 1];
      const dm = b - a;
      if (dl * dr > 0 && dm * dl < 0 && Math.abs(dm) > Math.abs(dl) && Math.abs(dm) > Math.abs(dr)) jump = true;
    }
    if (jump) broken[i] = 1;
  }
  return broken;
}

export function analyzePlane(r, t0, t1, { kind = 'param', N = 1600 } = {}) {
  const span = t1 - t0;
  const dt = span / N;
  const h = span * 5e-4;
  const T = new Float64Array(N + 1);
  const X = new Float64Array(N + 1);
  const Y = new Float64Array(N + 1);
  const K = new Float64Array(N + 1); // 带符号曲率
  const KA = new Float64Array(N + 1); // |曲率|
  const G = new Float64Array(N + 1); // x'y'' - y'x''，变号处是拐点
  const S = new Float64Array(N + 1); // 速率 |r'|
  for (let i = 0; i <= N; i++) {
    const t = t0 + dt * i;
    const f = planeFrame(r, t, h);
    T[i] = t; X[i] = f.p[0]; Y[i] = f.p[1];
    K[i] = f.k; KA[i] = Math.abs(f.k); G[i] = f.g; S[i] = f.speed;
  }

  // 断开的线段：端点无定义，或（对 y=f(x)）跨过了间断点
  const yScale = maxAbs(Y);
  let broken;
  if (kind === 'fx') broken = fxBreaks(T, Y, (t) => r(t)[1]);
  else {
    broken = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      if (!(Number.isFinite(X[i]) && Number.isFinite(Y[i]) && Number.isFinite(X[i + 1]) && Number.isFinite(Y[i + 1]))) broken[i] = 1;
    }
  }
  const discontinuous = broken.some((b) => b === 1);

  let diag = 0;
  {
    let x0 = Infinity; let x1 = -Infinity; let y0 = Infinity; let y1 = -Infinity;
    for (let i = 0; i <= N; i++) {
      if (!Number.isFinite(X[i]) || !Number.isFinite(Y[i])) continue;
      x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]);
    }
    diag = Math.hypot(x1 - x0, y1 - y0) || 1;
  }
  const closed = kind !== 'fx' && Math.hypot(X[0] - X[N], Y[0] - Y[N]) < 1e-6 * diag;
  const wrapT = (t) => (closed ? t0 + ((((t - t0) % span) + span) % span) : Math.min(t1, Math.max(t0, t)));

  const features = [];
  const add = (type, t, extra = {}) => {
    const f = planeFrame(r, t, h);
    if (!Number.isFinite(f.p[0]) || !Number.isFinite(f.p[1])) return null;
    const feat = { type, t: wrapT(t), p: [f.p[0], f.p[1]], k: f.k, ...extra };
    features.push(feat);
    return feat;
  };
  const W = 4;
  const yOf = (t) => r(t)[1];

  // y 的极大、极小
  const yTol = (v) => 1e-10 * (1 + Math.abs(v));
  for (const sign of [1, -1]) {
    for (const i of findExtrema(Y, N, closed, W, sign, yTol)) {
      const t = polish(yOf, goldenMax((u) => sign * yOf(u), T[i] - dt, T[i] + dt), dt, h);
      if (!looksLikeExtremum((u) => sign * yOf(u), t, dt)) continue;
      const feat = add(sign > 0 ? 'max' : 'min', t);
      if (feat && kind === 'fx' && Math.abs(feat.p[1]) < 1e-9 * (1 + yScale)) add('zero', t); // 与 x 轴相切的零点
    }
  }

  // 零点（只对 y=f(x)）
  if (kind === 'fx') {
    for (const [a, b] of findSignChanges(Y, N, 1e-12 * (1 + yScale))) {
      const t = bisect(yOf, T[a], T[b]);
      const v = yOf(t);
      if (Number.isFinite(v) && Math.abs(v) <= 1e-6 * (1 + Math.max(Math.abs(Y[a]), Math.abs(Y[b])))) add('zero', t);
    }
  }

  // 拐点：带符号曲率变号
  const gMax = maxAbs(G);
  if (gMax > 1e-9) {
    const gOf = (t) => planeFrame(r, t, h).g;
    for (const [a, b] of findSignChanges(G, N, 1e-7 * gMax)) {
      const t = bisect(gOf, T[a], T[b]);
      const v = gOf(t);
      if (Number.isFinite(v) && Math.abs(v) <= 1e-3 * Math.max(Math.abs(G[a]), Math.abs(G[b]))) add('inflection', t);
    }
  }

  // 曲率的极大、极小，以及尖点（速率降到 0）
  // 用中位数而不是最大值作参照：曲线伸向无穷远时最大速率没有意义
  const sMax = median(S);
  const kOf = (t) => Math.abs(planeFrame(r, t, h).k);
  const kTol = (v) => 1e-6 * (1 + Math.abs(v));
  for (const i of findExtrema(KA, N, closed, W, 1, kTol)) {
    const t = goldenMax(kOf, T[i] - dt, T[i] + dt);
    if (planeFrame(r, t, h).speed < 1e-3 * sMax) continue; // 尖点附近曲率发散，不算曲率极大
    add('kmax', t);
  }
  const kTypical = median(KA);
  for (const i of findExtrema(KA, N, closed, W, -1, kTol)) {
    const t = goldenMax((u) => -kOf(u), T[i] - dt, T[i] + dt);
    if (kOf(t) < 1e-3 * kTypical) continue; // 曲率为 0 的地方是拐点或直线段，已另行处理
    add('kmin', t);
  }
  if (kind !== 'fx') {
    const sOf = (t) => planeFrame(r, t, h).speed;
    for (const i of findExtrema(S, N, closed, W, -1, (v) => 1e-9 * (1 + Math.abs(v)))) {
      const t = goldenMax((u) => -sOf(u), T[i] - dt, T[i] + dt);
      if (sOf(t) < 1e-4 * sMax) {
        const p = r(t);
        if (Number.isFinite(p[0]) && Number.isFinite(p[1])) features.push({ type: 'cusp', t: wrapT(t), p: [p[0], p[1]], k: NaN });
      }
    }
  }

  // 区间上的最大值、最小值（只对连续的 y=f(x)）
  if (kind === 'fx' && !discontinuous) {
    let iMax = 0;
    let iMin = 0;
    for (let i = 1; i <= N; i++) {
      if (Y[i] > Y[iMax]) iMax = i;
      if (Y[i] < Y[iMin]) iMin = i;
    }
    if (Y[iMax] - Y[iMin] > 1e-9 * (1 + yScale)) {
      for (const [idx, local, global] of [[iMax, 'max', 'gmax'], [iMin, 'min', 'gmin']]) {
        const near = features.find((f) => f.type === local && Math.abs(f.t - T[idx]) <= 2 * dt);
        if (near) near.type = global;
        else if (idx === 0 || idx === N) add(global, T[idx], { atEnd: true });
      }
    }
  }

  features.sort((a, b) => a.t - b.t);
  return { T, X, Y, K, broken, closed, discontinuous, features, h, dt };
}

// 空间曲线分析
export function analyzeSpace(r, t0, t1, { N = 1600 } = {}) {
  const span = t1 - t0;
  const dt = span / N;
  const h = span * 5e-4;
  const T = new Float64Array(N + 1);
  const P = new Float64Array(3 * (N + 1));
  const K = new Float64Array(N + 1);
  const Z = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) {
    const t = t0 + dt * i;
    const f = spaceFrame(r, t, h);
    T[i] = t;
    P[3 * i] = f.p[0]; P[3 * i + 1] = f.p[1]; P[3 * i + 2] = f.p[2];
    K[i] = f.k; Z[i] = f.p[2];
  }
  const broken = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    for (let k = 0; k < 6; k++) if (!Number.isFinite(P[3 * i + k])) broken[i] = 1;
  }
  let diag = 0;
  for (let i = 0; i <= N; i++) {
    const d = Math.hypot(P[3 * i] - P[0], P[3 * i + 1] - P[1], P[3 * i + 2] - P[2]);
    if (Number.isFinite(d) && d > diag) diag = d;
  }
  diag = diag || 1;
  const closed = Math.hypot(P[0] - P[3 * N], P[1] - P[3 * N + 1], P[2] - P[3 * N + 2]) < 1e-6 * diag;
  const wrapT = (t) => (closed ? t0 + ((((t - t0) % span) + span) % span) : Math.min(t1, Math.max(t0, t)));

  const features = [];
  const add = (type, t) => {
    const f = spaceFrame(r, t, h);
    if (!f.p.every(Number.isFinite)) return;
    features.push({ type, t: wrapT(t), p: f.p, k: f.k, tau: f.tau });
  };
  const W = 4;
  const kOf = (t) => spaceFrame(r, t, h).k;
  const zOf = (t) => r(t)[2];
  const kTol = (v) => 1e-6 * (1 + Math.abs(v));
  const kTypical = median(K);
  for (const i of findExtrema(K, N, closed, W, 1, kTol)) add('kmax', goldenMax(kOf, T[i] - dt, T[i] + dt));
  for (const i of findExtrema(K, N, closed, W, -1, kTol)) {
    const t = goldenMax((u) => -kOf(u), T[i] - dt, T[i] + dt);
    if (kOf(t) > 1e-3 * kTypical) add('kmin', t);
  }
  const zTol = (v) => 1e-10 * (1 + Math.abs(v));
  for (const i of findExtrema(Z, N, closed, W, 1, zTol)) add('zmax', polish(zOf, goldenMax(zOf, T[i] - dt, T[i] + dt), dt, h));
  for (const i of findExtrema(Z, N, closed, W, -1, zTol)) add('zmin', polish(zOf, goldenMax((u) => -zOf(u), T[i] - dt, T[i] + dt), dt, h));

  features.sort((a, b) => a.t - b.t);
  return { T, P, K, broken, closed, features, h, dt };
}

// z=f(x,y) 的临界点：在网格上找 |∇f|² 的局部极小，用牛顿法细化，再按 Hessian 分类。
// Hessian 退化时（如猴鞍面）牛顿法与二阶判别都失效，改用 |∇f|² 下降细化 + 邻域符号采样分类。
export function criticalPoints(f, x0, x1, y0, y1, { n = 64 } = {}) {
  const dx = (x1 - x0) / n;
  const dy = (y1 - y0) / n;
  const hx = (x1 - x0) * 1e-4;
  const hy = (y1 - y0) * 1e-4;
  const grad = (x, y) => [
    (f(x + hx, y) - f(x - hx, y)) / (2 * hx),
    (f(x, y + hy) - f(x, y - hy)) / (2 * hy),
  ];
  const g2At = (x, y) => { const [gx, gy] = grad(x, y); return gx * gx + gy * gy; };
  const Hx = (x1 - x0) * 1e-3;
  const Hy = (y1 - y0) * 1e-3;
  const hess = (x, y) => {
    const c = f(x, y);
    return [
      (f(x + Hx, y) - 2 * c + f(x - Hx, y)) / (Hx * Hx),
      (f(x, y + Hy) - 2 * c + f(x, y - Hy)) / (Hy * Hy),
      (f(x + Hx, y + Hy) - f(x + Hx, y - Hy) - f(x - Hx, y + Hy) + f(x - Hx, y - Hy)) / (4 * Hx * Hy),
    ];
  };

  const g2 = new Float64Array((n + 1) * (n + 1));
  let gMax = 0;
  let zMin = Infinity;
  let zMax = -Infinity;
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = x0 + i * dx;
      const y = y0 + j * dy;
      const [gx, gy] = grad(x, y);
      const v = gx * gx + gy * gy;
      g2[j * (n + 1) + i] = v;
      if (Number.isFinite(v) && v > gMax) gMax = v;
      const z = f(x, y);
      if (Number.isFinite(z)) { zMin = Math.min(zMin, z); zMax = Math.max(zMax, z); }
    }
  }
  gMax = Math.sqrt(gMax);
  const diag2 = (x1 - x0) ** 2 + (y1 - y0) ** 2;
  const curvScale = (zMax - zMin) / diag2; // 二阶导数的典型量级
  if (!(gMax > 0) || !(curvScale > 0)) return [];

  const found = [];
  for (let j = 1; j < n; j++) {
    for (let i = 1; i < n; i++) {
      const v = g2[j * (n + 1) + i];
      if (!Number.isFinite(v)) continue;
      let isMin = true;
      for (let b = -1; b <= 1 && isMin; b++) {
        for (let a = -1; a <= 1; a++) {
          if (a === 0 && b === 0) continue;
          const u = g2[(j + b) * (n + 1) + i + a];
          if (!Number.isFinite(u) || u < v) { isMin = false; break; }
        }
      }
      if (!isMin) continue;

      let x = x0 + i * dx;
      let y = y0 + j * dy;
      let ok = true;
      let degenerate = false;
      for (let it = 0; it < 40; it++) {
        const [gx, gy] = grad(x, y);
        const [a, b, c] = hess(x, y);
        const hn = Math.sqrt(a * a + b * b + 2 * c * c);
        const det = a * b - c * c;
        if (!(hn > 1e-12) || Math.abs(det) < 1e-8 * hn * hn) { degenerate = true; break; }
        let sx = -(b * gx - c * gy) / det;
        let sy = -(a * gy - c * gx) / det;
        const len = Math.hypot(sx / dx, sy / dy);
        if (len > 2) { sx *= 2 / len; sy *= 2 / len; }
        x += sx; y += sy;
        if (x < x0 || x > x1 || y < y0 || y > y1) { ok = false; break; }
        if (len < 1e-9) break;
      }
      if (!ok) continue;

      if (degenerate) {
        // 牛顿法在退化点不可用：沿 |∇f|² 做带回退的下降，把网格点细化到临界点附近
        let cur = g2At(x, y);
        const e = 1e-5 * Math.min(dx, dy);
        for (let it = 0; it < 40; it++) {
          const px = (g2At(x + e, y) - g2At(x - e, y)) / (2 * e);
          const py = (g2At(x, y + e) - g2At(x, y - e)) / (2 * e);
          const plen = Math.hypot(px, py);
          if (!(plen > 0)) break;
          let step = 0.25 * Math.min(dx, dy);
          let nx = x, ny = y, nv = cur;
          for (let halve = 0; halve < 12; halve++) {
            nx = x - step * px / plen;
            ny = y - step * py / plen;
            nv = g2At(nx, ny);
            if (nv < cur) break;
            step *= 0.5;
          }
          if (!(nv < cur)) break;
          x = nx; y = ny; cur = nv;
          if (step < 1e-10 * Math.min(dx, dy)) break;
        }
      }

      const [gx, gy] = grad(x, y);
      if (!(Math.hypot(gx, gy) < 1e-7 * (1 + gMax))) continue;
      const [a, b, c] = hess(x, y);
      const hn = Math.sqrt(a * a + b * b + 2 * c * c);
      const det = a * b - c * c;
      const z = f(x, y);
      if (!Number.isFinite(z)) continue;
      let type;
      if (!degenerate && hn > 1e-4 * curvScale && Math.abs(det) >= 1e-6 * hn * hn) {
        type = det < 0 ? 'saddle' : a > 0 ? 'min' : 'max';
      } else {
        // 退化临界点：在小圆上采样 f−f(p) 的符号。同时要求各方向 |∇f|² 都明显非零，
        // 否则是临界线（如 x²、x³ 的整条直线）而不是孤立临界点。
        const r = 0.5 * Math.min(dx, dy);
        const M = 24;
        const diffs = [];
        const gs = [];
        for (let k = 0; k < M; k++) {
          const ang = 2 * Math.PI * k / M;
          const px = x + r * Math.cos(ang);
          const py = y + r * Math.sin(ang);
          const fv = f(px, py);
          const gv = g2At(px, py);
          if (!Number.isFinite(fv) || !Number.isFinite(gv)) { diffs.length = 0; break; }
          diffs.push(fv - z);
          gs.push(gv);
        }
        if (diffs.length !== M) continue;
        const meanG = gs.reduce((s, q) => s + q, 0) / M;
        if (!(meanG > 0) || !(Math.min(...gs) > 1e-3 * meanG)) continue;
        const amp = Math.max(...diffs.map(Math.abs));
        if (!(amp > 1e-12 * (1 + Math.abs(z)))) continue;
        const tol = 1e-3 * amp;
        let pos = 0, neg = 0;
        for (const d of diffs) { if (d > tol) pos++; else if (d < -tol) neg++; }
        if (pos === 0 && neg === 0) continue;
        type = pos > 0 && neg > 0 ? 'saddle' : pos > 0 ? 'min' : 'max';
      }
      if (found.some((q) => Math.hypot((q.x - x) / dx, (q.y - y) / dy) < 0.05)) continue;
      found.push({ type, x, y, z, det, fxx: a, fyy: b, fxy: c });
    }
  }
  return found;
}
