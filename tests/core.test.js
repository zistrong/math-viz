import { describe, it, expect } from 'vitest';
import { compileTex, evalConstant, parseTex } from '../src/tex.js';
import { analyzePlane, analyzeSpace, criticalPoints, surfaceFrame, spaceFrame } from '../src/analysis.js';

const ev = (tex, vars = {}, params = {}) => {
  const names = Object.keys(vars);
  const { fn } = compileTex(tex, names);
  return fn(...names.map((n) => vars[n]), params);
};

describe('TeX 解析', () => {
  it.each([
    ['x^3-3x', { x: 2 }, 2],
    ['\\frac{x}{1+x^2}', { x: 2 }, 0.4],
    ['\\frac12', {}, 0.5],
    ['x^12', { x: 3 }, 6], // TeX：x^1·2
    ['x^{12}', { x: 2 }, 4096],
    ['-x^2', { x: 3 }, -9],
    ['2^{-x}', { x: 1 }, 0.5],
    ['\\sin x', { x: Math.PI / 2 }, 1],
    ['\\sin 2x', { x: Math.PI / 4 }, 1],
    ['\\sin x\\cos x', { x: 1 }, Math.sin(1) * Math.cos(1)],
    ['\\sin^2 x+\\cos^{2}x', { x: 0.7 }, 1],
    ['\\sin\\left(x\\right)^2', { x: 0.7 }, Math.sin(0.7) ** 2],
    ['\\sin^{-1}x', { x: 1 }, Math.PI / 2],
    ['\\sin x^2', { x: 2 }, Math.sin(4)],
    ['x\\sin(x)(x+1)', { x: 2 }, 2 * Math.sin(2) * 3],
    ['\\exponentialE^{-x^2}', { x: 1 }, Math.exp(-1)],
    ['e^{-x^2}', { x: 1 }, Math.exp(-1)],
    ['(x^2+3y^2)e^{-x^2-y^2}', { x: 1, y: 1 }, 4 * Math.exp(-2)],
    ['\\sqrt{x}', { x: 9 }, 3],
    ['\\sqrt[3]{x}', { x: -8 }, -2],
    ['x^{\\frac{2}{3}}', { x: -8 }, 4],
    ['x^{1/3}', { x: -8 }, -2],
    ['\\left|x-3\\right|', { x: 1 }, 2],
    ['|x|+|x-1|', { x: -1 }, 3],
    ['2|x|', { x: -3 }, 6],
    ['\\ln x', { x: Math.E }, 1],
    ['\\log_{2}x', { x: 8 }, 3],
    ['\\log x', { x: 1000 }, 3],
    ['2\\pi', {}, 2 * Math.PI],
    ['1+\\cos\\theta', { theta: 0 }, 2],
    ['\\cos 3\\theta', { theta: Math.PI }, -1],
    ['x\\cdot y\\times 2', { x: 2, y: 3 }, 12],
    ['y=x^2', { x: 3 }, 9],
    ['sin(x)+2pi', { x: 0 }, 2 * Math.PI],
    ['\\operatorname{sech}', null, null],
    ['\\tan\\frac{x}{2}', { x: Math.PI / 2 }, 1],
    ['\\mathrm{e}^x', { x: 1 }, Math.E],
  ])('%s', (tex, vars, want) => {
    if (vars === null) { expect(() => parseTex(tex)).not.toThrow(); return; }
    expect(ev(tex, vars)).toBeCloseTo(want, 10);
  });

  it('其余字母当作参数', () => {
    const { fn, params } = compileTex('a\\sin(bx)+c', ['x']);
    expect(params.sort()).toEqual(['a', 'b', 'c']);
    expect(fn(1, { a: 2, b: Math.PI / 2, c: 1 })).toBeCloseTo(3, 10);
  });

  it('报错', () => {
    expect(() => parseTex('')).toThrow();
    expect(() => parseTex('x+')).toThrow();
    expect(() => parseTex('(x+1')).toThrow();
    expect(() => parseTex('\\frac{\\placeholder{}}{2}')).toThrow();
    expect(() => parseTex('\\int x')).toThrow();
    expect(() => parseTex('\\sin')).toThrow();
  });

  it('常数', () => {
    expect(evalConstant('2pi')).toBeCloseTo(2 * Math.PI, 12);
    expect(evalConstant('-\\pi/2')).toBeCloseTo(-Math.PI / 2, 12);
    expect(() => evalConstant('a')).toThrow();
  });

  it('科学计数法', () => {
    for (const [src, v] of [
      ['1e3', 1000], ['1E3', 1000], ['2e-3', 0.002], ['1e-5', 1e-5],
      ['3.5e2', 350], ['1.5e+2', 150], ['-1e-3', -0.001],
    ]) expect(evalConstant(src)).toBeCloseTo(v, 12);
    expect(ev('1e3x', { x: 2 })).toBeCloseTo(2000, 12);
    // 指数位置的科学计数法要整体解析，不能拆成 x^1·e·1
    expect(ev('x^1e1', { x: 2 })).toBeCloseTo(1024, 9);
    expect(ev('x^{2e1}', { x: 2 })).toBe(2 ** 20);
    // e 后面不是数字时仍是自然常数
    expect(ev('1e', {})).toBeCloseTo(Math.E, 12);
    expect(ev('2e^{-x^2}', { x: 1 })).toBeCloseTo(2 * Math.exp(-1), 12);
    expect(ev('(x^2+3y^2)e^{-x^2-y^2}', { x: 1, y: 1 })).toBeCloseTo(4 * Math.exp(-2), 12);
    // TeX 原有的 x^12 = x^1·2 规则保持不变
    expect(ev('x^12', { x: 3 })).toBe(6);
  });
});

const types = (A, type) => A.features.filter((f) => f.type === type);

describe('平面曲线', () => {
  it('x^3-3x：极值、拐点、零点、最值', () => {
    const A = analyzePlane((t) => [t, t ** 3 - 3 * t], -2.5, 2.5, { kind: 'fx' });
    const mx = types(A, 'max');
    const mn = types(A, 'min');
    expect(mx).toHaveLength(1);
    expect(mx[0].p[0]).toBeCloseTo(-1, 5);
    expect(mx[0].p[1]).toBeCloseTo(2, 8);
    expect(mn).toHaveLength(1);
    expect(mn[0].p[0]).toBeCloseTo(1, 5);
    const infl = types(A, 'inflection');
    expect(infl).toHaveLength(1);
    expect(infl[0].p[0]).toBeCloseTo(0, 5);
    expect(types(A, 'zero').map((f) => f.p[0])).toEqual([
      expect.closeTo(-Math.sqrt(3), 6), expect.closeTo(0, 6), expect.closeTo(Math.sqrt(3), 6),
    ]);
    // 最值落在区间端点
    expect(types(A, 'gmax')[0].p[0]).toBeCloseTo(2.5, 8);
    expect(types(A, 'gmin')[0].p[0]).toBeCloseTo(-2.5, 8);
  });

  it('sin x：最值由局部极值升级而来', () => {
    const A = analyzePlane((t) => [t, Math.sin(t)], -2 * Math.PI, 2 * Math.PI, { kind: 'fx' });
    expect(types(A, 'max').length + types(A, 'gmax').length).toBe(2);
    expect(types(A, 'min').length + types(A, 'gmin').length).toBe(2);
    expect(types(A, 'gmax')).toHaveLength(1);
    expect(types(A, 'inflection')).toHaveLength(3); // -π, 0, π（端点不算）
    expect(types(A, 'kmax')).toHaveLength(4);
    expect(Math.abs(types(A, 'kmax')[0].k)).toBeCloseTo(1, 4); // 波峰波谷处 |κ|=1
  });

  it('x^2：相切的零点、曲率极大；x^4 在 0 处不是拐点', () => {
    const A = analyzePlane((t) => [t, t * t], -2, 2, { kind: 'fx' });
    expect(types(A, 'zero')).toHaveLength(1);
    expect(types(A, 'inflection')).toHaveLength(0);
    const km = types(A, 'kmax');
    expect(km).toHaveLength(1);
    expect(Math.abs(km[0].k)).toBeCloseTo(2, 4);
    const B = analyzePlane((t) => [t, t ** 4], -2, 2, { kind: 'fx' });
    expect(types(B, 'inflection')).toHaveLength(0);
  });

  it('直线和常数没有特征点', () => {
    expect(analyzePlane((t) => [t, 2 * t + 1], -3, 3, { kind: 'fx' }).features.filter((f) => !['zero', 'gmax', 'gmin'].includes(f.type))).toHaveLength(0);
    expect(analyzePlane((t) => [t, 2], -3, 3, { kind: 'fx' }).features).toHaveLength(0);
  });

  it('tan x：极点不当成零点或极值，也不标最值', () => {
    const A = analyzePlane((t) => [t, Math.tan(t)], -4, 4, { kind: 'fx' });
    expect(A.discontinuous).toBe(true);
    expect(types(A, 'zero').map((f) => f.p[0])).toEqual([
      expect.closeTo(-Math.PI, 6), expect.closeTo(0, 6), expect.closeTo(Math.PI, 6),
    ]);
    expect(types(A, 'max')).toHaveLength(0);
    expect(types(A, 'gmax')).toHaveLength(0);
  });

  it('1/x²、|x|、x^{2/3}', () => {
    const A = analyzePlane((t) => [t, 1 / (t * t)], -2, 2, { kind: 'fx' });
    expect(types(A, 'max')).toHaveLength(0);
    expect(types(A, 'gmax')).toHaveLength(0);
    const B = analyzePlane((t) => [t, Math.abs(t)], -2, 3, { kind: 'fx' });
    expect(types(B, 'gmin')).toHaveLength(1);
    expect(types(B, 'gmin')[0].p[0]).toBeCloseTo(0, 6);
    const C = analyzePlane((t) => [t, Math.cbrt(t * t)], -2, 3, { kind: 'fx' });
    expect(types(C, 'gmin')).toHaveLength(1);
    const D = analyzePlane((t) => [t, 1 / t], -2, 2, { kind: 'fx' });
    expect(D.discontinuous).toBe(true);
    expect(types(D, 'zero')).toHaveLength(0);
  });

  it('椭圆：闭曲线，四个顶点', () => {
    const A = analyzePlane((t) => [2 * Math.cos(t), Math.sin(t)], 0, 2 * Math.PI);
    expect(A.closed).toBe(true);
    const km = types(A, 'kmax');
    expect(km).toHaveLength(2);
    expect(Math.abs(km[0].k)).toBeCloseTo(2, 4); // a/b² = 2
    const kn = types(A, 'kmin');
    expect(kn).toHaveLength(2);
    expect(Math.abs(kn[0].k)).toBeCloseTo(0.25, 4); // b/a² = 1/4
    expect(types(A, 'inflection')).toHaveLength(0);
  });

  it('圆：曲率恒定，没有曲率极值', () => {
    const A = analyzePlane((t) => [Math.cos(t), Math.sin(t)], 0, 2 * Math.PI);
    expect(types(A, 'kmax')).toHaveLength(0);
    expect(types(A, 'kmin')).toHaveLength(0);
    expect(types(A, 'max')).toHaveLength(1);
    expect(types(A, 'min')).toHaveLength(1);
  });

  it('摆线：尖点', () => {
    const A = analyzePlane((t) => [t - Math.sin(t), 1 - Math.cos(t)], 0, 4 * Math.PI);
    const cusps = types(A, 'cusp');
    expect(cusps).toHaveLength(1);
    expect(cusps[0].p[0]).toBeCloseTo(2 * Math.PI, 3);
    expect(types(A, 'kmax')).toHaveLength(0);
  });

  it('心形线：尖点处曲率发散，但 θ=0 处的曲率极小仍要找到', () => {
    const A = analyzePlane((t) => [(1 + Math.cos(t)) * Math.cos(t), (1 + Math.cos(t)) * Math.sin(t)], 0, 2 * Math.PI);
    expect(types(A, 'cusp')).toHaveLength(1);
    const kn = types(A, 'kmin');
    expect(kn).toHaveLength(1);
    expect(Math.abs(kn[0].k)).toBeCloseTo(0.75, 4);
    expect(types(A, 'kmax')).toHaveLength(0);
  });
});

describe('空间曲线', () => {
  it('螺旋线的曲率和挠率', () => {
    const r = (t) => [Math.cos(t), Math.sin(t), t / 2];
    const f = spaceFrame(r, 1, 1e-3);
    expect(f.k).toBeCloseTo(1 / 1.25, 6);
    expect(f.tau).toBeCloseTo(0.5 / 1.25, 5);
    const A = analyzeSpace(r, 0, 6 * Math.PI);
    expect(A.features).toHaveLength(0);
  });

  it('空间椭圆的曲率极值', () => {
    const A = analyzeSpace((t) => [2 * Math.cos(t), Math.sin(t), 0], 0, 2 * Math.PI);
    expect(A.closed).toBe(true);
    expect(A.features.filter((f) => f.type === 'kmax')).toHaveLength(2);
    expect(A.features.filter((f) => f.type === 'kmin')).toHaveLength(2);
  });
});

describe('曲面', () => {
  it('球面曲率', () => {
    const R = 2;
    const S = (u, v) => [R * Math.sin(u) * Math.cos(v), R * Math.sin(u) * Math.sin(v), R * Math.cos(u)];
    const f = surfaceFrame(S, 1, 0.5, 1e-3, 1e-3);
    expect(f.K).toBeCloseTo(0.25, 5);
    expect(Math.abs(f.H)).toBeCloseTo(0.5, 5);
  });

  it('马鞍面的鞍点', () => {
    const c = criticalPoints((x, y) => x * x - y * y, -2, 2, -2, 2);
    expect(c).toHaveLength(1);
    expect(c[0].type).toBe('saddle');
    expect(c[0].x).toBeCloseTo(0, 6);
    expect(c[0].y).toBeCloseTo(0, 6);
  });

  it('(x²+3y²)e^{-x²-y²}：1 个极小、2 个极大、2 个鞍点', () => {
    const f = (x, y) => (x * x + 3 * y * y) * Math.exp(-x * x - y * y);
    const c = criticalPoints(f, -2.5, 2.5, -2.5, 2.5);
    const count = (t) => c.filter((q) => q.type === t).length;
    expect(count('min')).toBe(1);
    expect(count('max')).toBe(2);
    expect(count('saddle')).toBe(2);
    const mx = c.find((q) => q.type === 'max');
    expect(Math.abs(mx.y)).toBeCloseTo(1, 5);
    expect(mx.z).toBeCloseTo(3 / Math.E, 6);
  });

  it('sin x cos y', () => {
    const c = criticalPoints((x, y) => Math.sin(x) * Math.cos(y), -4, 4, -4, 4);
    expect(c.filter((q) => q.type === 'max').length).toBe(3);
    expect(c.filter((q) => q.type === 'min').length).toBe(3);
    expect(c.filter((q) => q.type === 'saddle').length).toBe(6);
  });

  it('平面和抛物柱面没有孤立临界点', () => {
    expect(criticalPoints((x, y) => x + y, -2, 2, -2, 2)).toHaveLength(0);
    expect(criticalPoints((x) => x * x, -2, 2, -2, 2)).toHaveLength(0);
  });

  it('猴鞍面 x³−3xy²：Hessian 退化仍标出鞍点', () => {
    for (const n of [64, 100]) {
      const c = criticalPoints((x, y) => x ** 3 - 3 * x * y * y, -1.5, 1.5, -1.5, 1.5, { n });
      expect(c).toHaveLength(1);
      expect(c[0].type).toBe('saddle');
      expect(c[0].x).toBeCloseTo(0, 4);
      expect(c[0].y).toBeCloseTo(0, 4);
    }
  });

  it('其他退化临界点：x⁴+y⁴ 极小、x⁴−y⁴ 鞍点', () => {
    const mn = criticalPoints((x, y) => x ** 4 + y ** 4, -1, 1, -1, 1);
    expect(mn.filter((q) => q.type === 'min')).toHaveLength(1);
    const sd = criticalPoints((x, y) => x ** 4 - y ** 4, -1, 1, -1, 1);
    expect(sd.filter((q) => q.type === 'saddle')).toHaveLength(1);
  });

  it('退化的临界线不误标为孤立临界点', () => {
    expect(criticalPoints((x, y) => x ** 3, -2, 2, -2, 2)).toHaveLength(0);
  });
});
