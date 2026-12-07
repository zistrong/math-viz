import { describe, it, expect } from 'vitest';
import { secantVisual } from '../src/secant.js';

describe('割线逼近切线', () => {
  it('h→0 时割线斜率趋近 f′(a)=2', () => {
    const f = (x) => x * x;
    const coarse = secantVisual(f, -2, 2, 1, 1);
    const fine = secantVisual(f, -2, 2, 1, 1e-3);
    expect(coarse.slope).toBeCloseTo(3, 8);
    expect(fine.slope).toBeCloseTo(2, 2);
  });

  it('h 足够小时按切线标记', () => {
    const f = (x) => Math.sin(x);
    const t = secantVisual(f, -3, 3, 0, 1e-8);
    expect(t.tangent).toBe(true);
    expect(t.slope).toBeCloseTo(1, 6);
  });

  it('两点坐标正确', () => {
    const f = (x) => x * x;
    const s = secantVisual(f, -2, 2, 1, 0.5);
    expect(s.pts[0][0]).toBeCloseTo(1, 10);
    expect(s.pts[0][1]).toBeCloseTo(1, 10);
    expect(s.pts[1][0]).toBeCloseTo(1.5, 10);
  });

  it('函数无定义时返回 null', () => {
    expect(secantVisual(() => NaN, -2, 2, 1, 0.5)).toBeNull();
  });
});
