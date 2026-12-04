// 两条平面曲线的交点（数值方法）。
// 曲线 A、B 各给出方程 F(x, y) = 0 和画图用的折线。做法：
//   1. 沿 A 的折线算 B 的方程值 G：变号的地方、|G| 局部最小的地方（相切时不变号）作为候选；
//      再沿 B 的折线算 F，做一遍同样的事。
//   2. 候选点用阻尼牛顿法（Levenberg–Marquardt）同时解 F = 0、G = 0。残差用 F/|∇F|、G/|∇G|，
//      近似是到两条曲线的距离，和方程的写法、系数大小无关。
//   3. 留下两边距离都足够小、在范围里、而且确实挨着两条折线的点（排除 y = 1/x 极点附近那种假解），去掉重复。
// 两条曲线大段重合时不找交点，返回 coincident: true。

const MAX_POINTS = 60;

// 点到折线（按 broken 断开）的最短距离
function distToPolyline(px, py, pts, broken) {
  const n = pts.length / 3;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    const ax = pts[3 * i];
    const ay = pts[3 * i + 1];
    if (!Number.isFinite(ax) || !Number.isFinite(ay)) continue;
    best = Math.min(best, Math.hypot(px - ax, py - ay));
    if (i + 1 >= n || broken[i]) continue;
    const bx = pts[3 * i + 3];
    const by = pts[3 * i + 4];
    if (!Number.isFinite(bx) || !Number.isFinite(by)) continue;
    const dx = bx - ax;
    const dy = by - ay;
    const L = dx * dx + dy * dy;
    if (!(L > 0)) continue;
    const t = ((px - ax) * dx + (py - ay) * dy) / L;
    if (t > 0 && t < 1) best = Math.min(best, Math.hypot(px - ax - t * dx, py - ay - t * dy));
  }
  return best;
}

// 沿折线 pts 找方程 G 的候选零点
function candidates(G, pts, broken) {
  const n = pts.length / 3;
  const g = new Float64Array(n);
  for (let i = 0; i < n; i++) g[i] = G(pts[3 * i], pts[3 * i + 1]);
  const out = [];
  const ok = (i) => Number.isFinite(g[i]) && Number.isFinite(pts[3 * i]) && Number.isFinite(pts[3 * i + 1]);
  const linked = (i) => i >= 0 && i + 1 < n && !broken[i] && ok(i) && ok(i + 1);
  for (let i = 0; i < n; i++) {
    if (!ok(i)) continue;
    const x = pts[3 * i];
    const y = pts[3 * i + 1];
    if (g[i] === 0) { out.push([x, y]); continue; }
    if (linked(i) && g[i] * g[i + 1] < 0) {
      const t = g[i] / (g[i] - g[i + 1]);
      out.push([x + t * (pts[3 * i + 3] - x), y + t * (pts[3 * i + 4] - y)]);
    }
    // |G| 的局部最小（两侧都连着）：可能是相切的交点
    if (linked(i - 1) && linked(i) && Math.abs(g[i]) <= Math.abs(g[i - 1]) && Math.abs(g[i]) < Math.abs(g[i + 1])
      && g[i] * g[i - 1] > 0 && g[i] * g[i + 1] > 0) out.push([x, y]);
  }
  return out;
}

// 同时解 F = 0、G = 0；返回 { x, y, dist, uf, ug }，dist 是到两条曲线的近似距离（取较大的），uf、ug 是单位法向
function refine(F, G, x, y, h) {
  const unit = (f, x0, y0) => {
    const v = f(x0, y0);
    const gx = (f(x0 + h, y0) - f(x0 - h, y0)) / (2 * h);
    const gy = (f(x0, y0 + h) - f(x0, y0 - h)) / (2 * h);
    const n = Math.hypot(gx, gy);
    if (!Number.isFinite(v) || !(n > 0) || !Number.isFinite(n)) return null;
    return { r: v / n, u: [gx / n, gy / n] };
  };
  const at = (x0, y0) => {
    const a = unit(F, x0, y0);
    const b = unit(G, x0, y0);
    if (!a || !b) return null;
    return { x: x0, y: y0, a, b, cost: a.r * a.r + b.r * b.r };
  };
  let cur = at(x, y);
  if (!cur) return null;
  let lambda = 1e-6;
  for (let it = 0; it < 80 && cur.cost > 1e-30; it++) {
    // J 的两行是两条曲线的单位法向，残差 r = (a.r, b.r)；解 (JᵀJ + λI) δ = −Jᵀr
    const [p, q] = cur.a.u;
    const [s, t] = cur.b.u;
    const m11 = p * p + s * s + lambda;
    const m12 = p * q + s * t;
    const m22 = q * q + t * t + lambda;
    const r1 = -(p * cur.a.r + s * cur.b.r);
    const r2 = -(q * cur.a.r + t * cur.b.r);
    const det = m11 * m22 - m12 * m12;
    if (!(Math.abs(det) > 0)) { lambda *= 10; continue; }
    const dx = (r1 * m22 - r2 * m12) / det;
    const dy = (m11 * r2 - m12 * r1) / det;
    const next = at(cur.x + dx, cur.y + dy);
    if (next && next.cost < cur.cost) { cur = next; lambda = Math.max(1e-12, lambda / 4); }
    else { lambda *= 8; if (lambda > 1e8) break; }
  }
  return { x: cur.x, y: cur.y, dist: Math.max(Math.abs(cur.a.r), Math.abs(cur.b.r)), uf: cur.a.u, ug: cur.b.u };
}

// 曲线在这一点光滑吗：前向、后向差分得到的法向一致。y = |x| 在 0 处的尖角不光滑，不能说相切
function smoothAt(F, x, y, h) {
  const v = F(x, y);
  const f = [(F(x + h, y) - v) / h, (F(x, y + h) - v) / h];
  const b = [(v - F(x - h, y)) / h, (v - F(x, y - h)) / h];
  const nf = Math.hypot(...f);
  const nb = Math.hypot(...b);
  if (!(nf > 0) || !(nb > 0)) return false;
  return Math.abs(f[0] / nf - b[0] / nb) + Math.abs(f[1] / nf - b[1] / nb) < 0.05;
}

// 曲线大段重合：从 A 的折线上均匀取点，看有多少落在 B 上
function onCurveFraction(G, pts, h, tol) {
  const n = pts.length / 3;
  if (!n) return 0;
  const step = Math.max(1, Math.floor(n / 200));
  let hit = 0;
  let total = 0;
  for (let i = 0; i < n; i += step) {
    const x = pts[3 * i];
    const y = pts[3 * i + 1];
    const v = G(x, y);
    const gx = (G(x + h, y) - G(x - h, y)) / (2 * h);
    const gy = (G(x, y + h) - G(x, y - h)) / (2 * h);
    const g = Math.hypot(gx, gy);
    if (!Number.isFinite(v) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    total++;
    if (v === 0 || (g > 0 && Math.abs(v) / g < tol)) hit++;
  }
  return total ? hit / total : 0;
}

// A、B：{ F(x, y), pts, broken }；ranges：[[x0, x1], [y0, y1]]
// 返回 { points: [{ p: [x, y], tangent }], coincident, truncated }
export function intersectCurves(A, B, [[x0, x1], [y0, y1]]) {
  const diag = Math.hypot(x1 - x0, y1 - y0);
  const h = 1e-6 * diag;
  const none = { points: [], coincident: false, truncated: false };
  if (!A.pts.length || !B.pts.length) return none;

  if (onCurveFraction(B.F, A.pts, h, 1e-5 * diag) > 0.2 || onCurveFraction(A.F, B.pts, h, 1e-5 * diag) > 0.2) {
    return { ...none, coincident: true };
  }

  const cands = [...candidates(B.F, A.pts, A.broken), ...candidates(A.F, B.pts, B.broken)];
  const found = [];
  const tol = 1e-7 * diag;
  const margin = 1e-9 * diag;
  const merge = 2e-5 * diag;
  for (const [cx, cy] of cands) {
    const r = refine(A.F, B.F, cx, cy, h);
    if (!r || !(r.dist < tol)) continue;
    if (r.x < x0 - margin || r.x > x1 + margin || r.y < y0 - margin || r.y > y1 + margin) continue;
    if (found.some((f) => Math.hypot(f.p[0] - r.x, f.p[1] - r.y) < merge)) continue;
    // 必须确实挨着两条画出来的曲线（折线的误差远小于 1% 的对角线）
    if (distToPolyline(r.x, r.y, A.pts, A.broken) > 0.01 * diag || distToPolyline(r.x, r.y, B.pts, B.broken) > 0.01 * diag) continue;
    const cross = Math.abs(r.uf[0] * r.ug[1] - r.uf[1] * r.ug[0]);
    const tangent = cross < 2e-3 && smoothAt(A.F, r.x, r.y, 1e-4 * diag) && smoothAt(B.F, r.x, r.y, 1e-4 * diag);
    found.push({ p: [r.x, r.y], tangent });
  }
  found.sort((a, b) => a.p[0] - b.p[0] || a.p[1] - b.p[1]);
  return { points: found.slice(0, MAX_POINTS), coincident: false, truncated: found.length > MAX_POINTS };
}
