import { describe, it, expect } from 'vitest';
import { classifyEquation, curveGeometry, surfaceGeometry, lineOf } from '../src/multi.js';

const kindOf = (s) => classifyEquation(s).kind;

describe('classifyEquation', () => {
  it('识别显式和隐式的平面曲线', () => {
    expect(kindOf('y=x^2-1')).toBe('fx');
    expect(kindOf('x^2=y')).toBe('fx');
    expect(kindOf('y=2')).toBe('fx');
    expect(kindOf('x=y^2')).toBe('xy');
    expect(kindOf('x=1')).toBe('xy');
    expect(kindOf('x^2+y^2=4')).toBe('imp2');
    expect(kindOf('y=x+\\sin y')).toBe('imp2');
  });

  it('含 z 时是曲面', () => {
    expect(kindOf('z=x^2-y^2')).toBe('zxy');
    expect(kindOf('x^2+y^2+z^2=4')).toBe('imp3');
    expect(kindOf('y=z')).toBe('zxy');
    expect(kindOf('y=x+z^2')).toBe('imp3');
    expect(classifyEquation('z=x').needs3d).toBe(true);
    expect(classifyEquation('y=x').needs3d).toBe(false);
  });

  it('没有等号时按用到的变量补全', () => {
    expect(classifyEquation('x^2')).toMatchObject({ kind: 'fx', display: 'y=x^2' });
    expect(classifyEquation('x^2+y^2')).toMatchObject({ kind: 'zxy', display: 'z=x^2+y^2' });
    expect(classifyEquation('x+y+z')).toMatchObject({ kind: 'imp3', display: 'x+y+z=0' });
  });

  it('其余字母是参数；不含 x、y、z 的方程报错', () => {
    expect(classifyEquation('y=a\\sin\\left(bx\\right)').params.sort()).toEqual(['a', 'b']);
    expect(() => classifyEquation('a=1')).toThrow();
    expect(() => classifyEquation('x=y=z=1')).toThrow();
  });

  it('F 是左边减右边，fn 是显式那一边', () => {
    const c = classifyEquation('y=x^2');
    expect(c.fn(3, 0, 0, {})).toBe(9);
    expect(c.F(3, 9, 0, {})).toBe(0);
  });
});

describe('连等式：空间直线', () => {
  const onLine = (l, q) => {
    const v = q.map((c, k) => c - l.p[k]);
    const cr = [v[1] * l.d[2] - v[2] * l.d[1], v[2] * l.d[0] - v[0] * l.d[2], v[0] * l.d[1] - v[1] * l.d[0]];
    return Math.hypot(...cr) / Math.hypot(...l.d);
  };

  it('x-5=y-6=z+9 过 (5, 6, -9)，方向 (1, 1, 1)', () => {
    const c = classifyEquation('x-5=y-6=z+9');
    expect(c).toMatchObject({ kind: 'line', needs3d: true });
    const l = lineOf(c, {});
    expect(onLine(l, [5, 6, -9])).toBeLessThan(1e-9);
    expect(onLine(l, [6, 7, -8])).toBeLessThan(1e-9);
    // p 是线上离原点最近的点
    expect(Math.abs(l.p[0] * l.d[0] + l.p[1] * l.d[1] + l.p[2] * l.d[2])).toBeLessThan(1e-9);
  });

  it('带分母和参数的对称式', () => {
    const c = classifyEquation('\\frac{x-1}{2}=\\frac{y}{a}=\\frac{z+1}{4}');
    expect(c.params).toEqual(['a']);
    const l = lineOf(c, { a: 3 });
    expect(onLine(l, [1, 0, -1])).toBeLessThan(1e-9);
    expect(onLine(l, [3, 3, 3])).toBeLessThan(1e-9);
  });

  it('不是一次式或两个平面平行时没有直线', () => {
    expect(lineOf(classifyEquation('x^2=y=z'), {})).toBeNull();
    expect(lineOf(classifyEquation('x=x+1=z'), {})).toBeNull();
  });

  it('只画坐标框里的那一段；框外的直线不画', () => {
    const c = classifyEquation('x=y=z');
    const { pts } = surfaceGeometry(c, {}, [[-3, 3], [-2, 2], [-3, 3]]).curve;
    expect([pts[0], pts[1], pts[2]]).toEqual([-2, -2, -2]);
    expect([...pts.slice(-3)]).toEqual([2, 2, 2]);
    const far = surfaceGeometry(classifyEquation('x-5=y-6=z+9'), {}, [[-5, 5], [-5, 5], [-5, 5]]).curve;
    expect(far.pts.length).toBe(0);
  });
});

describe('几何数据', () => {
  const box = [[-3, 3], [-3, 3], [-3, 3]];

  it('平面曲线的点落在方程上', () => {
    for (const s of ['y=x^2-1', 'x=y^2-1', 'x^2+y^2=4']) {
      const c = classifyEquation(s);
      const { pts, broken } = curveGeometry(c, {}, box);
      expect(pts.length).toBeGreaterThan(30);
      expect(broken.length).toBe(pts.length / 3 - 1);
      for (let i = 0; i < pts.length; i += 3) expect(Math.abs(c.F(pts[i], pts[i + 1], 0, {}))).toBeLessThan(1e-3);
    }
  });

  it('z = f(x, y) 给出网格，其余给出三角网格', () => {
    const s = surfaceGeometry(classifyEquation('z=x+y'), {}, box).surface;
    expect(s.pts.length).toBe((s.nu + 1) * (s.nv + 1) * 3);
    expect(s.pts[2]).toBe(-6);
    // 只含 x、y 的方程在空间里是柱面
    const c = classifyEquation('x^2+y^2=4');
    const m = surfaceGeometry(c, {}, box).mesh;
    expect(m.index.length).toBeGreaterThan(300);
    expect(m.normals.length).toBe(m.positions.length);
    for (let i = 0; i < m.positions.length; i += 3) expect(Math.abs(c.F(m.positions[i], m.positions[i + 1], 0, {}))).toBeLessThan(0.05);
  });
});
