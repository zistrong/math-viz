import { describe, it, expect } from 'vitest';
import { compileEquation } from '../src/tex.js';
import { detectQuadric, QUADRIC_NAMES } from '../src/quadric.js';

const detect = (src) => {
  const c = compileEquation(src, ['x', 'y', 'z']);
  return detectQuadric(c.fn, {});
};

describe('二次曲面识别', () => {
  it('球面给出半径', () => {
    const q = detect('x^2+y^2+z^2=4');
    expect(q.type).toBe('sphere');
    expect(q.semiaxes[0]).toBeCloseTo(2, 6);
    expect(q.center).toEqual([0, 0, 0]);
  });

  it('椭球面给出半轴和中心', () => {
    const q = detect('\\frac{x^2}{4}+y^2+\\frac{z^2}{2}=1');
    expect(q.type).toBe('ellipsoid');
    expect(q.semiaxes[0]).toBeCloseTo(2, 5);
    expect(q.semiaxes[1]).toBeCloseTo(1, 5);
    expect(q.semiaxes[2]).toBeCloseTo(Math.SQRT2, 5);
  });

  it('单叶双曲面', () => {
    const q = detect('x^2+y^2-z^2=1');
    expect(q.type).toBe('hyperboloid-one-sheet');
  });

  it('双叶双曲面', () => {
    const q = detect('z^2-x^2-y^2=1');
    expect(q.type).toBe('hyperboloid-two-sheets');
  });

  it('椭圆抛物面与双曲抛物面', () => {
    expect(detect('z=x^2+y^2').type).toBe('elliptic-paraboloid');
    expect(detect('z=x^2-y^2').type).toBe('hyperbolic-paraboloid');
  });

  it('柱面', () => {
    expect(detect('x^2+y^2=1').type).toBe('elliptic-cylinder');
    expect(detect('x^2-y^2=1').type).toBe('hyperbolic-cylinder');
    expect(detect('z=x^2').type).toBe('parabolic-cylinder');
  });

  it('平移过的椭球面给出非零中心', () => {
    const q = detect('(x-1)^2+\\frac{(y+2)^2}{4}+z^2=1');
    expect(q.type).toBe('ellipsoid');
    expect(q.center[0]).toBeCloseTo(1, 4);
    expect(q.center[1]).toBeCloseTo(-2, 4);
  });

  it('非二次曲面返回 null', () => {
    expect(detect('x^3+y^3=3xy')).toBeNull();
  });

  it('类型名称都有中文说明', () => {
    for (const v of Object.values(QUADRIC_NAMES)) expect(typeof v).toBe('string');
  });
});
