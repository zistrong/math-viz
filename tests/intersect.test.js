import { describe, it, expect } from 'vitest';
import { classifyEquation, curveGeometry } from '../src/multi.js';
import { intersectCurves } from '../src/intersect.js';

const R = [[-5, 5], [-5, 5]];
const curve = (tex, P = {}, ranges = R) => {
  const it = classifyEquation(tex);
  return { F: (x, y) => it.F(x, y, 0, P), ...curveGeometry(it, P, ranges) };
};
const meet = (a, b, P = {}, ranges = R) => intersectCurves(curve(a, P, ranges), curve(b, P, ranges), ranges);
const pts = (r) => r.points.map((q) => q.p);

describe('intersectCurves', () => {
  it('抛物线和直线', () => {
    const r = meet('y=x^2', 'y=x+2');
    expect(r.points).toHaveLength(2);
    expect(pts(r)[0][0]).toBeCloseTo(-1, 9);
    expect(pts(r)[0][1]).toBeCloseTo(1, 9);
    expect(pts(r)[1][0]).toBeCloseTo(2, 9);
    expect(pts(r)[1][1]).toBeCloseTo(4, 9);
    expect(r.points.every((q) => !q.tangent)).toBe(true);
  });

  it('圆和直线（隐式方程）', () => {
    const r = meet('x^2+y^2=4', 'y=x');
    expect(r.points).toHaveLength(2);
    const s = Math.SQRT2;
    expect(pts(r)[0][0]).toBeCloseTo(-s, 9);
    expect(pts(r)[0][1]).toBeCloseTo(-s, 9);
    expect(pts(r)[1][0]).toBeCloseTo(s, 9);
  });

  it('两个隐式方程：圆和双曲线', () => {
    const r = meet('x^2+y^2=4', 'x^2-y^2=1');
    expect(r.points).toHaveLength(4);
    for (const [x, y] of pts(r)) {
      expect(Math.abs(x)).toBeCloseTo(Math.sqrt(2.5), 8);
      expect(Math.abs(y)).toBeCloseTo(Math.sqrt(1.5), 8);
    }
  });

  it('x = g(y) 和 y = f(x)', () => {
    const r = meet('x=y^2', 'y=x-2');
    expect(r.points).toHaveLength(2);
    expect(pts(r)[0][0]).toBeCloseTo(1, 9);
    expect(pts(r)[0][1]).toBeCloseTo(-1, 9);
    expect(pts(r)[1][0]).toBeCloseTo(4, 9);
    expect(pts(r)[1][1]).toBeCloseTo(2, 9);
  });

  it('相切也能找到，并标为相切', () => {
    const r = meet('y=x^2', 'y=0');
    expect(r.points).toHaveLength(1);
    expect(r.points[0].tangent).toBe(true);
    expect(Math.abs(pts(r)[0][0])).toBeLessThan(1e-5);
    expect(Math.abs(pts(r)[0][1])).toBeLessThan(1e-9);
    // 圆的切线
    const c = meet('x^2+y^2=1', 'y=1');
    expect(c.points).toHaveLength(1);
    expect(c.points[0].tangent).toBe(true);
    expect(pts(c)[0][1]).toBeCloseTo(1, 8);
  });

  it('尖角处不算相切', () => {
    const r = meet('y=|x|', 'y=0');
    expect(r.points).toHaveLength(1);
    expect(r.points[0].tangent).toBe(false);
  });

  it('差一点没碰到时没有交点', () => {
    expect(meet('y=x^2+0.01', 'y=0').points).toHaveLength(0);
    expect(meet('x^2+y^2=1', 'y=1.001').points).toHaveLength(0);
  });

  it('极点处的变号不算交点', () => {
    expect(meet('y=\\frac{1}{x}', 'y=0').points).toHaveLength(0);
    expect(meet('y=\\tan x', 'y=0', {}, [[-1, 4], [-5, 5]]).points.map((q) => q.p[0])).toEqual([
      expect.closeTo(0, 9), expect.closeTo(Math.PI, 9),
    ]);
  });

  it('振荡函数的多个交点', () => {
    const r = meet('y=\\sin x', 'y=\\frac{x}{4}');
    expect(r.points).toHaveLength(3);
    expect(pts(r)[1][0]).toBeCloseTo(0, 9);
  });

  it('带参数', () => {
    const r = meet('y=ax^2', 'y=1', { a: 4 });
    expect(pts(r).map((p) => p[0])).toEqual([expect.closeTo(-0.5, 9), expect.closeTo(0.5, 9)]);
  });

  it('重合的曲线不找交点', () => {
    expect(meet('y=x', '2y=2x').coincident).toBe(true);
    // 部分重合：上半圆和整个圆
    expect(meet('y=\\sqrt{4-x^2}', 'x^2+y^2=4').coincident).toBe(true);
  });

  it('只算范围里的交点', () => {
    const r = meet('y=x^2', 'y=x+2', {}, [[0, 5], [0, 5]]);
    expect(pts(r)).toEqual([[expect.closeTo(2, 9), expect.closeTo(4, 9)]]);
  });
});
