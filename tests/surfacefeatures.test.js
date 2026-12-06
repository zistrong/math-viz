import { describe, it, expect } from 'vitest';
import { parametricSurfaceFeatures, implicitSurfaceFeatures } from '../src/compute.js';

describe('曲面特征点', () => {
  it('环面标出高斯曲率为零的抛物点', () => {
    const R = 2;
    const r = 1;
    const S = (u, v) => [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)];
    const fs = parametricSurfaceFeatures(S, 0, 2 * Math.PI, 0, 2 * Math.PI, 1e-3, 1e-3, 48, 48);
    const parabolic = fs.filter((f) => f.type === 'parabolic');
    expect(parabolic.length).toBeGreaterThan(0);
    expect(parabolic.every((f) => Math.abs(Math.abs(f.p[2]) - r) < 0.1)).toBe(true);
  });

  it('球面参数化在两极标出退化点', () => {
    const S = (u, v) => [Math.sin(v) * Math.cos(u), Math.sin(v) * Math.sin(u), Math.cos(v)];
    const fs = parametricSurfaceFeatures(S, 0, 2 * Math.PI, 0, Math.PI, 1e-3, 1e-3, 48, 48);
    const degenerate = fs.filter((f) => f.type === 'degenerate');
    expect(degenerate.length).toBeGreaterThan(0);
    expect(degenerate.some((f) => Math.abs(f.p[2] - 1) < 0.05)).toBe(true);
    expect(degenerate.some((f) => Math.abs(f.p[2] + 1) < 0.05)).toBe(true);
  });

  it('光滑曲面没有退化点', () => {
    const S = (u, v) => [u, v, u * u - v * v];
    const fs = parametricSurfaceFeatures(S, -2, 2, -2, 2, 1e-3, 1e-3, 40, 40);
    expect(fs.filter((f) => f.type === 'degenerate')).toHaveLength(0);
  });

  it('隐式圆锥在顶点标出奇点', () => {
    const F = (x, y, z) => x * x + y * y - z * z;
    const fs = implicitSurfaceFeatures(F, [-1, -1, -1], [1, 1, 1], [1e-3, 1e-3, 1e-3], 32);
    expect(fs.some((f) => f.type === 'surfaceSingular' && Math.hypot(...f.p) < 0.05)).toBe(true);
  });

  it('隐式球面没有奇点', () => {
    const F = (x, y, z) => x * x + y * y + z * z - 4;
    const fs = implicitSurfaceFeatures(F, [-3, -3, -3], [3, 3, 3], [1e-3, 1e-3, 1e-3], 32);
    expect(fs).toHaveLength(0);
  });
});
