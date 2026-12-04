import { describe, expect, it } from 'vitest';
import { computeImplicit2, computeImplicit3, computeSurface } from '../src/compute.js';

const finiteMean = (a) => {
  const v = Array.from(a).filter(Number.isFinite);
  return v.reduce((s, x) => s + x, 0) / v.length;
};

describe('compute（Worker 里的纯计算）', () => {
  it('隐式球面：网格点落在球面上，曲率约为 1/r', () => {
    const { positions, index, normals, K } = computeImplicit3({
      expr: 'x^2+y^2+z^2-4',
      ranges: [[-2.4, 2.4], [-2.4, 2.4], [-2.4, 2.4]],
      params: {},
    });
    const n = positions.length / 3;
    expect(n).toBeGreaterThan(1000);
    expect(index.length % 3).toBe(0);
    expect(index).toBeInstanceOf(Uint32Array);
    for (let i = 0; i < n; i += 97) {
      const r = Math.hypot(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]);
      expect(r).toBeCloseTo(2, 2);
    }
    expect(finiteMean(K)).toBeCloseTo(0.25, 1);
    expect(normals.length).toBe(n * 3);
  });

  it('隐式圆：一条闭合折线，最高最低两个特征点', () => {
    const A = computeImplicit2({
      expr: 'x^2+y^2-4',
      ranges: [[-2.4, 2.4], [-2.4, 2.4]],
      params: {},
    });
    expect(A.lines).toHaveLength(1);
    expect(A.lines[0].closed).toBe(true);
    for (let i = 0; i < A.lines[0].x.length; i += 11) {
      expect(Math.hypot(A.lines[0].x[i], A.lines[0].y[i])).toBeCloseTo(2, 2);
    }
    const types = A.features.map((f) => f.type).sort();
    expect(types).toEqual(['max', 'min']);
  });

  it('z=f(x,y)：网格尺寸正确，临界点识别出鞍点', () => {
    const { pts, K, criticals } = computeSurface({
      mode: 'zxy', exprs: ['x^2-y^2'], ranges: [[-2, 2], [-2, 2]], params: {},
    });
    expect(pts.length).toBe(97 * 97 * 3);
    expect(K.length).toBe(97 * 97);
    expect(criticals).toHaveLength(1);
    expect(criticals[0].type).toBe('saddle');
    expect(criticals[0].x).toBeCloseTo(0, 2);
    expect(criticals[0].y).toBeCloseTo(0, 2);
    const q = 48 * 97 + 48; // 中心附近的网格点
    expect(K[q]).toBeCloseTo(-4, 0);
  });

  it('参数曲面：球面的高斯曲率处处为 1', () => {
    const { pts, K } = computeSurface({
      mode: 'surf',
      exprs: ['sin(u)*cos(v)', 'sin(u)*sin(v)', 'cos(u)'],
      ranges: [[0.01, Math.PI - 0.01], [0, 2*Math.PI]],
      params: {},
    });
    expect(pts.length).toBe(97 * 97 * 3);
    expect(finiteMean(K)).toBeCloseTo(1, 1);
  });
});
