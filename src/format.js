// 数值判读与文字格式化（无 DOM 依赖，便于单独测试）。
// 判读规则：绝对值大于 BIG 视为无穷，小于 SMALL 视为 0。
// 目的是把数值微分的舍入噪声（如极小点处 y′=-2.5e-9、法线斜率 4e8）
// 在显示层归一，而不是去改数值算法本身。

export const BIG = 1e5;
export const SMALL = 1e-6;

export function fmt(v, digits = 4) {
  if (Number.isNaN(v)) return '—';
  if (!Number.isFinite(v)) return v > 0 ? '∞' : '−∞';
  const a = Math.abs(v);
  if (a > BIG) return v > 0 ? '∞' : '−∞';
  if (a < SMALL) return '0';
  let s;
  if (a < 1e-3) s = v.toExponential(Math.max(1, digits - 2)).replace('e+', 'e');
  else s = String(parseFloat(v.toPrecision(digits)));
  return s.replace('-', '−');
}

// 相对参考尺度判零：|v| 小于 SMALL*ref 时视为 0
export const zeroish = (v, ref = 1) => (Math.abs(v) < SMALL * ref ? 0 : v);

// 坐标文字；相对图形尺寸可以忽略的数值噪声显示成 0
export const coord = (p, n, size = 1) => `(${p.slice(0, n).map((v) => fmt(Math.abs(v) < 2e-6 * size ? 0 : v, 3)).join(', ')})`;

export const sizeOf = (b) => Math.hypot(...b.map((q) => q[1] - q[0]));

export const vec = (v, n) => `(${v.slice(0, n).map((q) => fmt(zeroish(q), 3)).join(', ')})`;

// 过点 p、方向 d 的直线方程
export function lineText(p, d) {
  const n = Math.hypot(d[0], d[1]);
  if (!(n > 0) || !Number.isFinite(n)) return '—';
  if (Math.abs(d[0]) < SMALL * n) return `x = ${fmt(zeroish(p[0]))}`;
  const k = zeroish(d[1] / d[0]);
  const m = zeroish(p[1] - k * p[0], 1 + Math.abs(p[1]));
  if (k === 0) return `y = ${fmt(m)}`;
  const kx = Math.abs(k - 1) < 1e-9 ? 'x' : Math.abs(k + 1) < 1e-9 ? '−x' : `${fmt(k)}x`;
  if (m === 0) return `y = ${kx}`;
  return `y = ${kx} ${m < 0 ? '−' : '+'} ${fmt(Math.abs(m))}`;
}

// 过点 p、法向量 n 的平面方程
export function planeText(n, p) {
  let out = '';
  ['x', 'y', 'z'].forEach((name, k) => {
    const c = zeroish(n[k]);
    if (c === 0) return;
    const a = Math.abs(c);
    const coef = Math.abs(a - 1) < 1e-9 ? '' : fmt(a, 3);
    out += out ? ` ${c < 0 ? '−' : '+'} ${coef}${name}` : `${c < 0 ? '−' : ''}${coef}${name}`;
  });
  return `${out} = ${fmt(zeroish(n[0] * p[0] + n[1] * p[1] + n[2] * p[2]), 3)}`;
}
