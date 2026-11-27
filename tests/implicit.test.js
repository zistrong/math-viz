import { describe, it, expect } from 'vitest';
import { compileEquation } from '../src/tex.js';
import { analyzeImplicit, traceImplicit, implicitSurfaceFrame, polygonize } from '../src/implicit.js';

const types = (A, t) => A.features.filter((f) => f.type === t);

describe('隐式方程解析', () => {
  it('左边减右边', () => {
    const { fn } = compileEquation('x^2+y^2=4', ['x', 'y']);
    expect(fn(2, 0, {})).toBeCloseTo(0, 12);
    expect(fn(0, 0, {})).toBeCloseTo(-4, 12);
    expect(compileEquation('x^2+y^2-1', ['x', 'y']).fn(1, 0, {})).toBeCloseTo(0, 12);
    expect(compileEquation('x^2+y^2=a', ['x', 'y']).params).toEqual(['a']);
    expect(() => compileEquation('x=y=1', ['x', 'y'])).toThrow();
    expect(() => compileEquation('x^2=', ['x', 'y'])).toThrow();
  });
});

describe('隐式曲线', () => {
  it('圆：一条闭合折线，最高最低点，没有曲率极值', () => {
    const F = (x, y) => x * x + y * y - 1;
    const A = analyzeImplicit(F, -2, 2, -2, 2);
    expect(A.lines).toHaveLength(1);
    expect(A.lines[0].closed).toBe(true);
    for (let i = 0; i < A.lines[0].X.length; i++) expect(Math.abs(F(A.lines[0].X[i], A.lines[0].Y[i]))).toBeLessThan(1e-8);
    expect(types(A, 'max')).toHaveLength(1);
    expect(types(A, 'max')[0].p[0]).toBeCloseTo(0, 6);
    expect(types(A, 'max')[0].p[1]).toBeCloseTo(1, 8);
    expect(types(A, 'min')[0].p[1]).toBeCloseTo(-1, 8);
    expect(Math.abs(types(A, 'max')[0].k)).toBeCloseTo(1, 5);
    expect(types(A, 'kmax')).toHaveLength(0);
    expect(types(A, 'kmin')).toHaveLength(0);
    expect(types(A, 'inflection')).toHaveLength(0);
  });

  it('椭圆：四个顶点', () => {
    const A = analyzeImplicit((x, y) => x * x / 4 + y * y - 1, -2.5, 2.5, -1.7, 1.7);
    expect(types(A, 'kmax')).toHaveLength(2);
    expect(Math.abs(types(A, 'kmax')[0].k)).toBeCloseTo(2, 4);
    expect(types(A, 'kmin')).toHaveLength(2);
    expect(Math.abs(types(A, 'kmin')[0].k)).toBeCloseTo(0.25, 4);
  });

  it('y = x^3 - 3x 写成隐式：极值和拐点', () => {
    const A = analyzeImplicit((x, y) => y - x ** 3 + 3 * x, -2.3, 2.3, -4, 4);
    expect(types(A, 'max')[0].p).toEqual([expect.closeTo(-1, 6), expect.closeTo(2, 6)]);
    expect(types(A, 'min')[0].p).toEqual([expect.closeTo(1, 6), expect.closeTo(-2, 6)]);
    expect(types(A, 'inflection')).toHaveLength(1);
    expect(types(A, 'inflection')[0].p[0]).toBeCloseTo(0, 5);
  });

  it('直线没有特征点；双曲线有两支', () => {
    expect(analyzeImplicit((x, y) => x + 2 * y - 0.3, -2, 2, -2, 2).features).toHaveLength(0);
    const { lines } = traceImplicit((x, y) => x * x - y * y - 1, -3, 3, -3, 3);
    expect(lines).toHaveLength(2);
    expect(lines.every((l) => !l.closed)).toBe(true);
  });

  it('1/x - y = 0：极点处不连线', () => {
    const { lines } = traceImplicit((x, y) => 1 / x - y, -3.01, 3, -3, 3);
    for (const l of lines) for (let i = 0; i < l.X.length; i++) expect(Math.abs(l.X[i])).toBeGreaterThan(0.2);
  });
});

describe('隐式曲面', () => {
  it('球面曲率', () => {
    const F = (x, y, z) => x * x + y * y + z * z - 4;
    const f = implicitSurfaceFrame(F, [2 / Math.sqrt(3), 2 / Math.sqrt(3), 2 / Math.sqrt(3)], [1e-3, 1e-3, 1e-3]);
    expect(f.K).toBeCloseTo(0.25, 5);
    expect(Math.abs(f.H)).toBeCloseTo(0.5, 5);
  });

  it('马鞍面的高斯曲率为负', () => {
    const f = implicitSurfaceFrame((x, y, z) => z - x * x + y * y, [0, 0, 0], [1e-3, 1e-3, 1e-3]);
    expect(f.K).toBeCloseTo(-4, 4);
    expect(f.H).toBeCloseTo(0, 6);
  });

  it('marching cubes：顶点都在曲面上，网格封闭', () => {
    const F = (x, y, z) => x * x + y * y + z * z - 1;
    const { positions, index } = polygonize(F, [-1.3, -1.3, -1.3], [1.3, 1.3, 1.3], 24);
    expect(index.length).toBeGreaterThan(1000);
    for (let i = 0; i < positions.length; i += 3) expect(Math.abs(F(positions[i], positions[i + 1], positions[i + 2]))).toBeLessThan(1e-8);
    // 封闭网格：每条边恰好被两个三角形共用
    const edges = new Map();
    for (let t = 0; t < index.length; t += 3) {
      for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
        const u = index[t + a];
        const v = index[t + b];
        const key = u < v ? `${u},${v}` : `${v},${u}`;
        edges.set(key, (edges.get(key) || 0) + 1);
      }
    }
    expect([...edges.values()].every((c) => c === 2)).toBe(true);
  });
});
