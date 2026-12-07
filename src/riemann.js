// 黎曼和：把区间 [a,b] 分成 n 个矩形（左端点 / 右端点 / 中点），
// 并把曲线 y=f(x) 下方的面积涂成阴影。矩形个数 n 由滑块控制。

// 数值积分（Simpson），用来在读数里给出面积和矩形面积之和
const simpson = (f, a, b) => ((b - a) / 6) * (f(a) + 4 * f((a + b) / 2) + f(b));

// 自适应 Simpson，和 tex.js 里的 H.integral 一致
export function integralArea(f, a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  if (a > b) return -integralArea(f, b, a);
  if (a === b) return 0;
  const tol = 1e-10;
  const rec = (l, r, fl, fm, fr, whole, depth) => {
    const m = (l + r) / 2;
    const flm = f((l + m) / 2);
    const frm = f((m + r) / 2);
    const left = simpson(f, l, m);
    const right = simpson(f, m, r);
    const delta = left + right - whole;
    if (depth <= 0 || Math.abs(delta) <= 15 * tol) return left + right + delta / 15;
    return rec(l, m, fl, flm, fm, left, depth - 1) + rec(m, r, fm, frm, fr, right, depth - 1);
  };
  const m = (a + b) / 2;
  return rec(a, b, f(a), f(m), f(b), simpson(f, a, b), 16);
}

// 取样位置：left / right / mid
function sampleAt(f, x, mode) {
  if (mode === 'right') return f(x);
  if (mode === 'mid') return f(x);
  return f(x); // left
}

// 返回矩形几何：rects 是 [{x0, x1, y0, y1}]，以及曲线下阴影用的多边形顶点。
// signed：f(x) 有正有负时，阴影画在曲线与 x 轴之间；矩形按 f(x) 的正负分别向上下画。
export function riemannRects(f, a, b, n, mode = 'mid') {
  const dx = (b - a) / n;
  const rects = [];
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const x0 = a + i * dx;
    const x1 = x0 + dx;
    const xs = mode === 'right' ? x1 : mode === 'mid' ? (x0 + x1) / 2 : x0;
    const y = sampleAt(f, xs, mode);
    if (!Number.isFinite(y)) continue;
    const y0 = Math.min(0, y);
    const y1 = Math.max(0, y);
    rects.push({ x0, x1, y0, y1, y });
    sum += y * dx;
  }
  return { rects, sum, dx };
}

// 曲线下（与 x 轴之间）的阴影多边形：沿曲线采样，上下接到 y=0。
// 返回 [{ pts: [[x,y,0], ...] }]，按 f 正负分段（正段朝上，负段朝下）。
export function areaShadow(f, a, b, N = 240) {
  const pts = [];
  for (let i = 0; i <= N; i++) {
    const x = a + ((b - a) * i) / N;
    const y = f(x);
    pts.push([x, Number.isFinite(y) ? y : NaN, 0]);
  }
  const polygons = [];
  let start = -1;
  for (let i = 0; i <= N; i++) {
    const ok = Number.isFinite(pts[i][1]);
    if (ok && start < 0) start = i;
    if ((!ok || i === N) && start >= 0) {
      const end = !ok ? i - 1 : i;
      if (end > start) pushPolygon(pts, start, end, polygons);
      start = -1;
    }
  }
  return polygons;
}

function pushPolygon(pts, start, end, out) {
  const seg = pts.slice(start, end + 1);
  // 找与 y=0 相交的段，把正、负部分分开画，避免上下阴影串成一片
  const crossings = [];
  for (let i = start; i < end; i++) {
    const y0 = pts[i][1];
    const y1 = pts[i + 1][1];
    if (y0 === 0) crossings.push(i);
    else if (y0 * y1 < 0) {
      const t = y0 / (y0 - y1);
      crossings.push([i, t]);
    }
  }
  const ranges = [];
  let last = start;
  for (const c of crossings) {
    if (Array.isArray(c)) {
      const [i, t] = c;
      const x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t;
      ranges.push([last, i, null]);
      // 在交叉处插入一个 y=0 的点
      pts.splice(i + 1, 0, [x, 0, 0]);
      last = i + 1;
    }
  }
  ranges.push([last, pts.length - 1, null]);
  for (const [s, e] of ranges) {
    const part = pts.slice(s, e + 1);
    if (part.length < 2) continue;
    const allPos = part.every((p) => p[1] >= -1e-12);
    const allNeg = part.every((p) => p[1] <= 1e-12);
    if (!allPos && !allNeg) continue;
    const poly = [...part, [part[part.length - 1][0], 0, 0], [part[0][0], 0, 0]];
    out.push({ pts: poly });
  }
  void seg;
}
