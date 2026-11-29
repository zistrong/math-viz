import { describe, it, expect } from 'vitest';
import { fmt, zeroish, vec, lineText, planeText, BIG, SMALL } from '../src/format.js';

describe('数值判读', () => {
  it('绝对值很大的结果判为无穷大', () => {
    expect(fmt(4e8)).toBe('∞');
    expect(fmt(-1e12)).toBe('−∞');
    expect(fmt(BIG + 1)).toBe('∞');
    expect(fmt(-(BIG + 1))).toBe('−∞');
  });

  it('绝对值很小的结果判为 0', () => {
    expect(fmt(2.5e-9)).toBe('0');
    expect(fmt(-2.5e-9)).toBe('0');
    expect(fmt(SMALL / 2)).toBe('0');
    expect(fmt(-SMALL / 2)).toBe('0');
  });

  it('临界值与正常值', () => {
    expect(fmt(0)).toBe('0');
    expect(fmt(6)).toBe('6');
    expect(fmt(2.5)).toBe('2.5');
    expect(fmt(1e-3)).toBe('0.001');
    expect(fmt(12.3456)).toBe('12.35');
    expect(fmt(BIG)).toBe('100000'); // 边界：等于 BIG 不算无穷
    expect(fmt(NaN)).toBe('—');
    expect(fmt(Infinity)).toBe('∞');
    expect(fmt(-Infinity)).toBe('−∞');
  });

  it('zeroish 用同一量级判零', () => {
    expect(zeroish(2.5e-9)).toBe(0);
    expect(zeroish(-2.5e-9)).toBe(0);
    expect(zeroish(0.5)).toBe(0.5);
  });
});

describe('方程文字中的判读', () => {
  it('极大斜率的方向判为竖直线，不再出现 4e8', () => {
    // 复刻 x³−3x 在 x=1 处法线方向 [2.5e-9, 1]（真实斜率 4e8）
    expect(lineText([1, -2], [2.5e-9, 1])).toBe('x = 1');
    expect(lineText([3, 5], [-1e-8, 2])).toBe('x = 3');
  });

  it('含噪分量在向量里显示为 0', () => {
    expect(vec([2.5e-9, 1], 2)).toBe('(0, 1)');
  });

  it('正常的斜线、水平线仍正确', () => {
    expect(lineText([0, 0], [1, 1])).toBe('y = x');
    expect(lineText([1, -2], [1, -2.5e-9])).toBe('y = −2');
    expect(lineText([0, 3], [1, 0])).toBe('y = 3');
  });

  it('平面方程中的微小系数判零', () => {
    expect(planeText([2.5e-9, 0, 1], [1, 2, 3])).toBe('z = 3');
  });
});
