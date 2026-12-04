import { describe, it, expect } from 'vitest';
import { derivativeCurve, integralCurve } from '../src/derive.js';
import { analyzePlane } from '../src/analysis.js';

const maxErr = (X, Y, g) => {
  let e = 0;
  for (let i = 0; i < X.length; i++) if (Number.isFinite(Y[i])) e = Math.max(e, Math.abs(Y[i] - g(X[i])));
  return e;
};
const fCurve = (f, x0, x1) => analyzePlane((t) => [t, f(t)], x0, x1, { kind: 'fx' });

describe('derivativeCurve', () => {
  it('多项式的一阶、二阶导数', () => {
    const f = (x) => x ** 3 - 3 * x;
    const d1 = derivativeCurve(f, -2, 2, 1);
    const d2 = derivativeCurve(f, -2, 2, 2);
    expect(maxErr(d1.X, d1.Y, (x) => 3 * x * x - 3)).toBeLessThan(1e-8);
    expect(maxErr(d2.X, d2.Y, (x) => 6 * x)).toBeLessThan(1e-6);
    expect(d1.broken.every((b) => b === 0)).toBe(true);
    expect(d1.at(1)).toBeCloseTo(0, 8);
  });

  it('三角函数', () => {
    const d1 = derivativeCurve(Math.sin, -2 * Math.PI, 2 * Math.PI, 1);
    expect(maxErr(d1.X, d1.Y, Math.cos)).toBeLessThan(1e-8);
  });

  it('尖角处导数跳变，曲线断开', () => {
    const d1 = derivativeCurve(Math.abs, -1, 1, 1);
    expect(d1.broken.some((b) => b === 1)).toBe(true);
    expect(d1.at(-0.5)).toBeCloseTo(-1, 9);
    expect(d1.at(0.5)).toBeCloseTo(1, 9);
  });

  it('f 跨过极点时导数也断开', () => {
    const d1 = derivativeCurve((x) => 1 / x, -2, 2, 1);
    expect(d1.broken.some((b) => b === 1)).toBe(true);
    expect(d1.at(1)).toBeCloseTo(-1, 7);
    // 极点本身无定义，两侧的线段都断开，不会画出一条竖线
    const i0 = d1.X.findIndex((x) => Math.abs(x) < 1e-12);
    expect(d1.Y[i0]).toBeNaN();
    expect(d1.broken[i0 - 1]).toBe(1);
    expect(d1.broken[i0]).toBe(1);
  });
});

describe('integralCurve', () => {
  it('从左端点积分', () => {
    const f = (x) => 2 * x;
    const A = fCurve(f, -1, 2);
    const F = integralCurve(f, A.T, A.broken, -1);
    expect(maxErr(F.X, F.Y, (x) => x * x - 1)).toBeLessThan(1e-12);
    expect(F.cut).toBe(false);
  });

  it('下限在中间：左边为负、右边为正', () => {
    const A = fCurve(Math.cos, -Math.PI, Math.PI);
    const F = integralCurve(Math.cos, A.T, A.broken, 0);
    expect(maxErr(F.X, F.Y, Math.sin)).toBeLessThan(1e-12);
    expect(F.at(Math.PI / 2)).toBeCloseTo(1, 12);
    expect(F.at(0.123)).toBeCloseTo(Math.sin(0.123), 12);
  });

  it('间断点另一侧不画', () => {
    const f = (x) => 1 / x;
    const A = fCurve(f, -2, 2);
    const F = integralCurve(f, A.T, A.broken, 1);
    expect(F.cut).toBe(true);
    expect(F.at(2)).toBeCloseTo(Math.log(2), 10);
    expect(F.at(-1)).toBeNaN();
    for (let i = 0; i < F.X.length; i++) if (F.X[i] < -0.01) expect(F.Y[i]).toBeNaN();
    // NaN 两侧的线段都断开
    for (let i = 0; i + 1 < F.X.length; i++) if (!Number.isFinite(F.Y[i]) || !Number.isFinite(F.Y[i + 1])) expect(F.broken[i]).toBe(1);
  });

  it('下限不合法时报错', () => {
    const f = (x) => 1 / x;
    const A = fCurve(f, -2, 2);
    expect(() => integralCurve(f, A.T, A.broken, 3)).toThrow('积分下限要在 x 的范围里');
    expect(() => integralCurve(f, A.T, A.broken, 0)).toThrow('没有定义');
  });
});
