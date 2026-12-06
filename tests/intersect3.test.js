import { describe, it, expect } from 'vitest';
import { classifyEquation } from '../src/multi.js';
import { intersect3D } from '../src/intersect3.js';

const item = (tex) => classifyEquation(tex);
const ranges = [[-3, 3], [-3, 3], [-3, 3]];

describe('三维交线', () => {
  it('两张显式曲面交出圆', () => {
    const a = item('z=x^2+y^2');
    const b = item('z=1');
    const res = intersect3D([a, b], {}, ranges);
    expect(res).toHaveLength(1);
    expect(res[0].curves.length).toBeGreaterThan(0);
    const pts = res[0].curves.flatMap((c) => Array.from(c.pts));
    expect(pts.length).toBeGreaterThan(0);
    const onCircle = pts.filter((_, k) => k % 3 === 2).every((z) => Math.abs(z - 1) < 0.05);
    expect(onCircle).toBe(true);
  });

  it('显式曲面与柱面交出圆', () => {
    const a = item('z=x^2+y^2');
    const b = item('x^2+y^2=1');
    const res = intersect3D([a, b], {}, ranges);
    expect(res).toHaveLength(1);
    expect(res[0].curves.length).toBeGreaterThan(0);
  });

  it('显式曲面与隐式曲面也能求交', () => {
    const a = item('z=x^2+y^2');
    const b = item('x^2+y^2+z^2=4');
    const res = intersect3D([a, b], {}, ranges);
    expect(res).toHaveLength(1);
    expect(res[0].curves.length).toBeGreaterThan(0);
  });

  it('没有交线时返回空', () => {
    const a = item('z=x^2+y^2+10');
    const b = item('z=1');
    expect(intersect3D([a, b], {}, ranges)[0].curves).toHaveLength(0);
  });

  it('空间直线与曲面的交点', () => {
    const line = item('x=y=z');
    const surf = item('z=x^2+y^2');
    const res = intersect3D([line, surf], {}, ranges);
    expect(res).toHaveLength(1);
    const near = (p) => res[0].points.some((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1], q.p[2] - p[2]) < 0.02);
    expect(near([0, 0, 0])).toBe(true);
    expect(near([0.5, 0.5, 0.5])).toBe(true);
  });
});
