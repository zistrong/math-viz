import { describe, it, expect } from 'vitest';
import { slopeSegments, fieldIntegralCurve } from '../src/slopeField.js';

describe('斜率场', () => {
  it('在网格上生成方向线段', () => {
    const { segments } = slopeSegments((x, y) => y, -3, 3, -3, 3, 6, 4);
    expect(segments.length).toBe((6 + 1) * (4 + 1));
    // 线段两端差为方向向量
    const [x0, y0, , x1, y1] = segments[0];
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(0);
  });

  it('dy/dx=y 从 (0,1) 出发积分曲线近似 e^x', () => {
    const c = fieldIntegralCurve((x, y) => y, 0, 1, [[-3, 3], [-3, 3]], 0.02);
    const last = c.pts[c.pts.length - 1];
    const [x, y] = last;
    expect(x).toBeGreaterThan(0);
    expect(y).toBeCloseTo(Math.exp(x), 1);
  });

  it('积分曲线停在边界内', () => {
    const c = fieldIntegralCurve((x, y) => -x / y, 0.5, 1, [[-3, 3], [-3, 3]], 0.05);
    for (const [x, y] of c.pts) {
      expect(x).toBeGreaterThanOrEqual(-3.001);
      expect(x).toBeLessThanOrEqual(3.001);
      expect(y).toBeGreaterThanOrEqual(-3.001);
      expect(y).toBeLessThanOrEqual(3.001);
    }
  });
});
