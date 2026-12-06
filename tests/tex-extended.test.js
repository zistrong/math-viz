import { describe, it, expect } from 'vitest';
import { compileTex, evalConstant, parseTex, usedVars } from '../src/tex.js';

const evaluate = (src, vars = [], P = {}) => compileTex(src, vars).fn(...vars.map((v) => P[v]), P);

describe('TeX 扩展语法', () => {
  it('支持反双曲函数', () => {
    expect(evaluate('\\asinh(0)')).toBe(0);
    expect(evaluate('\\operatorname{sech}(0)')).toBe(1);
    expect(evaluate('\\operatorname{coth}(1)')).toBeCloseTo(1 / Math.tanh(1), 10);
  });

  it('operatorname{sech} 不会误当成 sec·h', () => {
    expect(compileTex('\\operatorname{sech}(x)', ['x']).params).toEqual([]);
  });

  it('支持整数阶乘', () => {
    expect(evaluate('5!')).toBe(120);
    expect(evaluate('(n+1)!', ['n'], { n: 3 })).toBe(24);
    expect(evalConstant('4!')).toBe(24);
  });

  it('支持有限求和，索引变量不进入参数列表', () => {
    const c = compileTex('\\sum_{i=1}^{n} i^2', []);
    expect(c.params).toEqual(['n']);
    expect(c.fn({ n: 4 })).toBe(30);
    expect([...usedVars(parseTex('\\sum_{i=1}^{n} i^2'))]).toEqual(['n']);
  });

  it('支持定积分，积分变量不进入参数列表', () => {
    const c = compileTex('\\int_0^1 x^2\\,dx', []);
    expect(c.params).toEqual([]);
    expect(c.fn({})).toBeCloseTo(1 / 3, 6);
  });

  it('积分上限含绘图变量时求值正确', () => {
    const c = compileTex('\\int_0^x 2t\\,dt', ['x']);
    expect(c.params).toEqual([]);
    expect([...usedVars(parseTex('\\int_0^x 2t\\,dt'))]).toEqual(['x']);
    expect(c.fn(3, { x: 3 })).toBeCloseTo(9, 6);
  });

  it('支持 cases 分段函数与比较运算', () => {
    const c = compileTex('\\begin{cases} x^2 & x<0 \\\\ x & x\\ge 0 \\end{cases}', ['x']);
    expect(c.fn(-2, { x: -2 })).toBe(4);
    expect(c.fn(2, { x: 2 })).toBe(2);
  });

  it('cases 条件里的等号不被当成赋值', () => {
    const c = compileTex('y=\\begin{cases}1&x=0\\\\0&x\\ne0\\end{cases}', ['x']);
    expect(c.fn(0, { x: 0 })).toBe(1);
    expect(c.fn(1, { x: 1 })).toBe(0);
  });
});
