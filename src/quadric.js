// 二次曲面识别：从隐式 F(x,y,z)=0 出发，用网格采样把它拟合到一般二次式
//   Ax²+By²+Cz²+2Dxy+2Eyz+2Fxz+2Gx+2Hy+2Iz+J = 0，
// 再按二次型的特征值符号分类（椭球面、单叶/双叶双曲面、椭圆/双曲抛物面、锥面、柱面…）。
// 不是二次曲面时返回 null。

import { jacobiEigen } from './conic.js';

// 采样点：在单位立方体附近取一批不共面的点
function samplePoints() {
  const pts = [];
  const r = [-1, -0.5, 0, 0.5, 1];
  for (const x of r) for (const y of r) for (const z of r) pts.push([x, y, z]);
  // 再加一些偏置点，避免共面
  for (let i = 0; i < 24; i++) {
    const a = i * 2.399963;
    pts.push([1.4 * Math.cos(a), 1.4 * Math.sin(a), ((i % 7) - 3) * 0.4]);
  }
  return pts;
}

// 用最小二乘拟合二次式系数。返回 10 个系数 [A,B,C,D,E,F,G,H,I,J]，或 null（F 明显不是二次式）
export function fitQuadric(F, P) {
  const pts = samplePoints();
  // 回归量 [x²,y²,z²,xy,yz,xz,x,y,z,1]
  const phi = (p) => [
    p[0] * p[0], p[1] * p[1], p[2] * p[2],
    p[0] * p[1], p[1] * p[2], p[0] * p[2],
    p[0], p[1], p[2], 1,
  ];
  const m = 10;
  const M = Array.from({ length: m }, () => new Array(m).fill(0));
  const y = new Array(m).fill(0);
  let scale = 0;
  for (const p of pts) {
    const v = F(p[0], p[1], p[2], P);
    if (!Number.isFinite(v)) return null;
    scale = Math.max(scale, Math.abs(v));
    const q = phi(p);
    for (let i = 0; i < m; i++) {
      y[i] += q[i] * v;
      for (let j = 0; j < m; j++) M[i][j] += q[i] * q[j];
    }
  }
  if (!(scale > 1e-12)) return null;
  // 高斯消元解正规方程
  const a = M.map((r, i) => [...r, y[i]]);
  for (let col = 0; col < m; col++) {
    let piv = col;
    for (let r = col + 1; r < m; r++) if (Math.abs(a[r][col]) > Math.abs(a[piv][col])) piv = r;
    if (Math.abs(a[piv][col]) < 1e-14) return null;
    [a[col], a[piv]] = [a[piv], a[col]];
    for (let r = 0; r < m; r++) {
      if (r === col) continue;
      const f = a[r][col] / a[col][col];
      for (let k = col; k <= m; k++) a[r][k] -= f * a[col][k];
    }
  }
  const coef = a.map((r, i) => r[m] / a[i][i]);
  // 残差：拟合得到的二次式在采样点上的偏差
  let resid = 0;
  let ref = 0;
  for (const p of pts) {
    const q = phi(p);
    const est = coef.reduce((s, c, k) => s + c * q[k], 0);
    resid += Math.abs(est - F(p[0], p[1], p[2], P));
    ref += Math.abs(F(p[0], p[1], p[2], P));
  }
  if (ref > 0 && resid / ref > 0.08) return null;
  // 二次项整体量级
  const quadMag = Math.hypot(coef[0], coef[1], coef[2], coef[3], coef[4], coef[5]);
  if (!(quadMag > 1e-9)) return null;
  return coef;
}

const clean = (v, ref) => (Math.abs(v) < 1e-9 * ref ? 0 : v);

// 由系数识别类型和要素。coef = [A,B,C,D,E,F,G,H,I,J]（D/E/F 是交叉项系数的 2 倍）
export function describeQuadric(coef) {
  const [A, B, C, D, E, F, G, H, I, J] = coef;
  // 二次型矩阵
  const Q = [
    [A, D, F],
    [D, B, E],
    [F, E, C],
  ];
  const { values: lam, vectors } = jacobiEigen(Q);
  const ref = Math.max(...lam.map(Math.abs), Math.hypot(A, B, C), 1e-12);
  // 回归式：Q·u + g·u + J = 0（g 是原始一次项系数，不是标准形式的 2G）。
  // 平移 u = c + v 消去一次项：(2Q)c = -g，下面的 Q 用二次型矩阵。
  const g = [G, H, I];
  let center = null;
  let Fc = J;
  const detQ = lam[0] * lam[1] * lam[2];
  if (Math.abs(detQ) > 1e-10 * ref * ref * ref) {
    // 解 2Q c = -g
    const Mat = Q.map((r, i) => [...r.map((v) => 2 * v), -g[i]]);
    for (let col = 0; col < 3; col++) {
      let piv = col;
      for (let r = col + 1; r < 3; r++) if (Math.abs(Mat[r][col]) > Math.abs(Mat[piv][col])) piv = r;
      [Mat[col], Mat[piv]] = [Mat[piv], Mat[col]];
      for (let r = 0; r < 3; r++) {
        if (r === col) continue;
        const f = Mat[r][col] / Mat[col][col];
        for (let k = col; k <= 3; k++) Mat[r][k] -= f * Mat[col][k];
      }
    }
    center = [0, 1, 2].map((k) => Mat[k][3] / Mat[k][k]);
    Fc = J + g[0] * center[0] + g[1] * center[1] + g[2] * center[2];
  }
  const signs = lam.map((l) => (l > 1e-8 * ref ? 1 : l < -1e-8 * ref ? -1 : 0));
  const nz = signs.filter((s) => s !== 0).length;
  const pos = signs.filter((s) => s > 0).length;
  const neg = signs.filter((s) => s < 0).length;

  const info = { eigenvalues: lam.map((l) => clean(l, ref)), center: center ? center.map((v) => clean(v, ref)) : null };

  // 非退化（Q 满秩）
  if (nz === 3) {
    const k = -Fc; // 平移后方程 λ₁x'²+λ₂y'²+λ₃z'² = k
    // 方程整体乘 −1 不改变曲面；把二次型翻转成正系数多的一侧，再按常数项符号判断
    const sgn = neg > pos ? -1 : 1;
    const L = lam.map((l) => l * sgn);
    const K = k * sgn;
    const p = L.filter((l) => l > 0).length;
    // 原始坐标系下的半轴：沿 x/y/z 方向的二次项系数 A,B,C（平移后常数项不变）
    const Orig = [A, B, C].map((v) => v * sgn);
    if (p === 3) {
      // 椭球面：K>0 等式两边同正才有实图形；K<0 是虚椭球面
      const real = K > 0;
      const ax = Orig.map((v) => Math.sqrt(K / v));
      info.type = real ? (Math.abs(ax[0] - ax[1]) < 1e-6 * ax[0] && Math.abs(ax[1] - ax[2]) < 1e-6 * ax[0] ? 'sphere' : 'ellipsoid') : 'imaginary-ellipsoid';
      info.semiaxes = real ? ax.map((v) => clean(v, ax[0])) : null;
    } else {
      // 双曲面：K>0 正特征方向是实轴 → 单叶；K<0 负特征方向是实轴 → 双叶
      info.type = K > 0 ? 'hyperboloid-one-sheet' : 'hyperboloid-two-sheets';
      const ax = Orig.map((v) => Math.sqrt(Math.abs(K / v)));
      info.semiaxes = ax.map((v) => clean(v, ax[0]));
    }
    return info;
  }

  // 退化：含零特征值
  if (nz === 2) {
    const zeroIdx = signs.indexOf(0);
    const zeroDir = vectors[zeroIdx];
    const linearAlongZero = g[0] * zeroDir[0] + g[1] * zeroDir[1] + g[2] * zeroDir[2];
    if (Math.abs(linearAlongZero) > 1e-7 * ref) {
      // 零特征方向上有一次项：沿该方向开口的抛物面；满秩两特征同号为椭圆抛物面，异号为双曲抛物面
      info.type = pos === 2 || neg === 2 ? 'elliptic-paraboloid' : 'hyperbolic-paraboloid';
      info.center = center;
    } else {
      info.type = pos === 2 ? 'elliptic-cylinder' : 'hyperbolic-cylinder';
      info.center = center;
    }
    return info;
  }
  if (nz === 1) { info.type = 'parabolic-cylinder'; return info; }
  info.type = 'plane-or-degenerate';
  return info;
}

export const QUADRIC_NAMES = {
  sphere: '球面',
  ellipsoid: '椭球面',
  'hyperboloid-one-sheet': '单叶双曲面',
  'hyperboloid-two-sheets': '双叶双曲面',
  'elliptic-paraboloid': '椭圆抛物面',
  'hyperbolic-paraboloid': '双曲抛物面（马鞍面）',
  'elliptic-cylinder': '椭圆柱面',
  'hyperbolic-cylinder': '双曲柱面',
  'parabolic-cylinder': '抛物柱面',
  'imaginary-ellipsoid': '虚椭球面（无实图形）',
  'plane-or-degenerate': '退化二次曲面',
};

// 入口：给定隐式函数 F(x,y,z,P)，返回识别结果或 null
export function detectQuadric(F, P) {
  const coef = fitQuadric(F, P);
  if (!coef) return null;
  try {
    const info = describeQuadric(coef);
    return info && info.type ? { ...info, name: QUADRIC_NAMES[info.type] ?? info.type, coef } : null;
  } catch {
    return null;
  }
}
