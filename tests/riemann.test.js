import { describe, it, expect } from 'vitest';
import { riemannRects, areaShadow, integralArea } from '../src/riemann.js';

describe('黎曼和与面积', () => {
  it('中点矩形面积随 n 增大逼近精确积分', () => {
    const f = (x) => x * x;
    const exact = integralArea(f, 0, 2);
    expect(exact).toBeCloseTo(8 / 3, 8);
    const coarse = riemannRects(f, 0, 2, 4, 'mid');
    const fine = riemannRects(f, 0, 2, 100, 'mid');
    expect(Math.abs(fine.sum - exact)).toBeLessThan(Math.abs(coarse.sum - exact));
    expect(coarse.rects).toHaveLength(4);
    expect(fine.rects).toHaveLength(100);
  });

  it('左/右端点矩形数量与高度正确', () => {
    const f = (x) => x;
    const left = riemannRects(f, 0, 1, 2, 'left');
    const right = riemannRects(f, 0, 1, 2, 'right');
    expect(left.rects[0].y).toBeCloseTo(0, 10);
    expect(right.rects[1].y).toBeCloseTo(1, 10);
  });

  it('曲线下阴影按正负分段', () => {
    const polys = areaShadow((x) => Math.sin(x), -Math.PI, Math.PI);
    expect(polys).toHaveLength(2);
    for (const p of polys) expect(p.pts.length).toBeGreaterThan(3);
  });

  it('间断处不产生阴影多边形', () => {
    const polys = areaShadow((x) => 1 / x, -1, 1);
    // x=0 附近无定义，分段应被切开
    expect(polys.length).toBeGreaterThan(0);
  });
});
