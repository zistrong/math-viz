import { describe, it, expect } from 'vitest';
import { detectConic, findAsymptotes } from '../src/conic.js';
import { analyzePlane } from '../src/analysis.js';

const sample = (r, t0, t1, n = 400) => Array.from({ length: n + 1 }, (_, i) => r(t0 + ((t1 - t0) * i) / n));
const near = (p, q, d = 6) => { expect(p[0]).toBeCloseTo(q[0], d); expect(p[1]).toBeCloseTo(q[1], d); };

describe('圆锥曲线识别', () => {
  it('椭圆 x²/4 + y² = 1', () => {
    const c = detectConic(sample((t) => [2 * Math.cos(t), Math.sin(t)], 0, 2 * Math.PI));
    expect(c.type).toBe('ellipse');
    near(c.center, [0, 0]);
    expect(c.a).toBeCloseTo(2, 8);
    expect(c.b).toBeCloseTo(1, 8);
    expect(c.c).toBeCloseTo(Math.sqrt(3), 8);
    expect(c.e).toBeCloseTo(Math.sqrt(3) / 2, 8);
    near(c.foci[0], [-Math.sqrt(3), 0]);
    near(c.foci[1], [Math.sqrt(3), 0]);
    expect(c.directrices[1].p[0]).toBeCloseTo(4 / Math.sqrt(3), 8);
    expect(c.directrices[1].d[0]).toBeCloseTo(0, 8);
  });

  it('竖放、平移过的椭圆', () => {
    const c = detectConic(sample((t) => [1 + Math.cos(t), -2 + 3 * Math.sin(t)], 0, 2 * Math.PI));
    expect(c.type).toBe('ellipse');
    near(c.center, [1, -2]);
    expect(c.a).toBeCloseTo(3, 8);
    expect(c.axisDir).toEqual([0, 1]);
    near(c.foci[1], [1, -2 + Math.sqrt(8)]);
  });

  it('圆', () => {
    const c = detectConic(sample((t) => [1 + 2 * Math.cos(t), 2 * Math.sin(t)], 0, 2 * Math.PI));
    expect(c.type).toBe('circle');
    near(c.center, [1, 0]);
    expect(c.a).toBeCloseTo(2, 8);
  });

  it('双曲线 x² - y²/4 = 1（两支）', () => {
    const pts = [...sample((t) => [Math.cosh(t), 2 * Math.sinh(t)], -1.5, 1.5), ...sample((t) => [-Math.cosh(t), 2 * Math.sinh(t)], -1.5, 1.5)];
    const c = detectConic(pts);
    expect(c.type).toBe('hyperbola');
    expect(c.a).toBeCloseTo(1, 7);
    expect(c.b).toBeCloseTo(2, 7);
    expect(c.e).toBeCloseTo(Math.sqrt(5), 7);
    near(c.foci[1], [Math.sqrt(5), 0]);
    const slopes = c.asymptotes.map((l) => l.d[1] / l.d[0]).sort((a, b) => a - b);
    expect(slopes[0]).toBeCloseTo(-2, 7);
    expect(slopes[1]).toBeCloseTo(2, 7);
    expect(c.directrices[1].p[0]).toBeCloseTo(1 / Math.sqrt(5), 7);
  });

  it('等轴双曲线 xy = 1：实轴沿 y = x', () => {
    const pts = [...sample((t) => [t, 1 / t], 0.2, 5), ...sample((t) => [-t, -1 / t], 0.2, 5)];
    const c = detectConic(pts);
    expect(c.type).toBe('hyperbola');
    expect(c.a).toBeCloseTo(Math.SQRT2, 7);
    expect(c.e).toBeCloseTo(Math.SQRT2, 7);
    near(c.foci[1], [Math.SQRT2, Math.SQRT2]);
    const dirs = c.asymptotes.map((l) => l.d);
    expect(dirs).toContainEqual([1, 0]);
    expect(dirs).toContainEqual([0, 1]);
  });

  it('抛物线 y = x²/4 + 1：焦点 (0,2)，准线 y = 0', () => {
    const c = detectConic(sample((t) => [t, t * t / 4 + 1], -3, 3));
    expect(c.type).toBe('parabola');
    near(c.vertex, [0, 1]);
    near(c.foci[0], [0, 2]);
    expect(c.p).toBeCloseTo(2, 8);
    expect(c.directrices[0].p[1]).toBeCloseTo(0, 8);
    expect(Math.abs(c.directrices[0].d[0])).toBeCloseTo(1, 8);
    expect(c.axisDir).toEqual([0, 1]);
  });

  it('开口向左的抛物线 y² = -8x', () => {
    const c = detectConic(sample((t) => [-t * t / 8, t], -4, 4));
    expect(c.type).toBe('parabola');
    near(c.foci[0], [-2, 0]);
    expect(c.directrices[0].p[0]).toBeCloseTo(2, 8);
    expect(c.axisDir).toEqual([-1, 0]);
  });

  it('旋转 30° 的椭圆', () => {
    const co = Math.cos(Math.PI / 6);
    const si = Math.sin(Math.PI / 6);
    const c = detectConic(sample((t) => [3 * Math.cos(t) * co - Math.sin(t) * si, 3 * Math.cos(t) * si + Math.sin(t) * co], 0, 2 * Math.PI));
    expect(c.type).toBe('ellipse');
    expect(c.a).toBeCloseTo(3, 7);
    expect(c.axisDir[0]).toBeCloseTo(co, 7);
    expect(c.axisDir[1]).toBeCloseTo(si, 7);
  });

  it('不是圆锥曲线的不要误判', () => {
    expect(detectConic(sample((t) => [t, Math.sin(t)], -3, 3))).toBeNull();
    expect(detectConic(sample((t) => [t, t ** 3 - 3 * t], -2, 2))).toBeNull();
    expect(detectConic(sample((t) => [t, 2 * t + 1], -2, 2))).toBeNull(); // 直线
    expect(detectConic(sample((t) => [(1 + Math.cos(t)) * Math.cos(t), (1 + Math.cos(t)) * Math.sin(t)], 0, 2 * Math.PI))).toBeNull(); // 心形线
    expect(detectConic(sample((t) => [t, Math.exp(-t * t)], -3, 3))).toBeNull();
  });
});

describe('渐近线', () => {
  const run = (f, a, b) => {
    const A = analyzePlane((t) => [t, f(t)], a, b, { kind: 'fx' });
    return findAsymptotes(f, A.T, A.Y, A.broken);
  };

  it('x + 1/x：竖直 x=0，斜渐近线 y=x', () => {
    const as = run((x) => x + 1 / x, -4, 4);
    expect(as.filter((q) => q.kind === 'vertical').map((q) => q.x)).toEqual([0]);
    expect(as.filter((q) => q.kind === 'oblique')).toEqual([{ kind: 'oblique', k: 1, b: 0, side: '±∞' }]);
  });

  it('(2x²+1)/(x-1)：x=1，y=2x+2', () => {
    const as = run((x) => (2 * x * x + 1) / (x - 1), -4, 5);
    expect(as.find((q) => q.kind === 'vertical').x).toBeCloseTo(1, 8);
    const ob = as.find((q) => q.kind === 'oblique');
    expect(ob.k).toBeCloseTo(2, 4);
    expect(ob.b).toBeCloseTo(2, 3);
  });

  it('arctan：两侧不同的水平渐近线', () => {
    const as = run(Math.atan, -5, 5);
    expect(as).toHaveLength(2);
    expect(as[0]).toMatchObject({ kind: 'horizontal', side: '−∞' });
    expect(as[0].b).toBeCloseTo(-Math.PI / 2, 4);
    expect(as[1].b).toBeCloseTo(Math.PI / 2, 4);
  });

  it('tan：区间内的两条竖直渐近线，无水平渐近线', () => {
    const as = run(Math.tan, -3, 3);
    expect(as.map((q) => q.kind)).toEqual(['vertical', 'vertical']);
    expect(as[0].x).toBeCloseTo(-Math.PI / 2, 8);
    expect(as[1].x).toBeCloseTo(Math.PI / 2, 8);
  });

  it('ln x：x=0 是竖直渐近线，没有水平渐近线', () => {
    const as = run(Math.log, 0, 5);
    expect(as).toEqual([{ kind: 'vertical', x: 0 }]);
  });

  it('e^{-x}、1/x²、钟形曲线', () => {
    expect(run((x) => Math.exp(-x), -2, 4)).toEqual([{ kind: 'horizontal', k: 0, b: 0, side: '+∞' }]);
    const as = run((x) => 1 / (x * x), -2, 2);
    expect(as).toContainEqual({ kind: 'vertical', x: 0 });
    expect(as).toContainEqual({ kind: 'horizontal', k: 0, b: 0, side: '±∞' });
    expect(run((x) => Math.exp(-x * x), -3, 3)).toEqual([{ kind: 'horizontal', k: 0, b: 0, side: '±∞' }]);
  });

  it('没有渐近线的函数', () => {
    expect(run(Math.sin, -6, 6)).toEqual([]);
    expect(run((x) => x ** 3 - 3 * x, -2, 2)).toEqual([]);
    expect(run(Math.sqrt, 0, 4)).toEqual([]);
    expect(run(Math.floor, -2.5, 2.5)).toEqual([]);
    expect(run((x) => x * x, -2, 2)).toEqual([]);
    expect(run((x) => 2 * x + 1, -2, 2)).toEqual([]);
    expect(run(() => 3, -2, 2)).toEqual([]);
  });
});
