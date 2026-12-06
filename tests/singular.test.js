import { describe, it, expect } from 'vitest';
import { analyzeImplicit } from '../src/implicit.js';

const nearOrigin = (f, tol = 0.03) => Math.hypot(f.p[0], f.p[1]) < tol;
const singular = (A) => A.features.filter((f) => ['node', 'cusp', 'isolated'].includes(f.type));

describe('隐式曲线奇点', () => {
  it('双纽线中心标出自交点', () => {
    const F = (x, y) => (x * x + y * y) ** 2 - 2 * (x * x - y * y);
    const A = analyzeImplicit(F, -2, 2, -2, 2, { n: 120 });
    expect(singular(A).some((f) => f.type === 'node' && nearOrigin(f))).toBe(true);
  });

  it('半立方抛物线标出尖点', () => {
    const F = (x, y) => y * y - x * x * x;
    const A = analyzeImplicit(F, -2, 2, -2, 2, { n: 120 });
    expect(singular(A)).toHaveLength(1);
    expect(singular(A)[0].type).toBe('cusp');
    expect(nearOrigin(singular(A)[0])).toBe(true);
  });

  it('孤立点也能标出', () => {
    const F = (x, y) => x * x + y * y;
    const A = analyzeImplicit(F, -2, 2, -2, 2, { n: 120 });
    expect(singular(A).some((f) => f.type === 'isolated' && nearOrigin(f))).toBe(true);
  });

  it('光滑椭圆没有奇点', () => {
    const F = (x, y) => x * x + y * y - 1;
    const A = analyzeImplicit(F, -2, 2, -2, 2, { n: 120 });
    expect(singular(A)).toHaveLength(0);
  });
});
