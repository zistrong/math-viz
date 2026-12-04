import { describe, it, expect } from 'vitest';
import { pack, unpack, encodeShare, decodeShare } from '../src/share.js';
import { SLIDER_DEFAULT, isDefaultSlider, resolveSlider, snap, advance } from '../src/sliders.js';

const LAYOUT = { fx: { fields: 1, ranges: 1 }, param3: { fields: 3, ranges: 1 }, imp2: { fields: 1, ranges: 2 }, multi: { ranges: 3 } };
const ALL_ON = { extrema: true, inflection: true, zero: true, curvature: true, conic: true, asymptote: true };

describe('pack / unpack', () => {
  it('单个图形往返不变', () => {
    const s = {
      mode: 'fx', exprs: ['a\\sin\\left(bx\\right)'], ranges: [['-2pi', '2pi']],
      params: { a: 1.5, b: 2 }, sliders: { a: { min: '0', max: '3', step: '0.1', period: 8 } },
      toggles: { ...ALL_ON, zero: false }, showCoords: false, color: 'curvature', uniform: true,
      derive: { d1: true, d2: false, int: true, a: '-pi' },
      camera: [0, 0, 12.345678, 0, 0, 0],
    };
    const back = unpack(JSON.parse(JSON.stringify(pack(s))), LAYOUT);
    expect(back).toEqual({ ...s, camera: [0, 0, 12.3457, 0, 0, 0] });
  });

  it('连续输入方程往返不变', () => {
    const s = { mode: 'multi', equations: ['y=x^2', 'x^2+y^2=4'], ranges: [['-5', '5'], ['-5', '5'], ['-5', '5']], showLabels: false, showIntersections: false, params: {}, sliders: {} };
    expect(unpack(pack(s), LAYOUT)).toEqual(s);
  });

  it('默认值不写进网址', () => {
    const o = pack({ mode: 'fx', exprs: ['x'], ranges: [['0', '1']], params: {}, sliders: {}, toggles: ALL_ON, showCoords: true });
    expect(Object.keys(o).sort()).toEqual(['e', 'm', 'r']);
    expect(Object.keys(pack({ mode: 'fx', exprs: ['x'], ranges: [['0', '1']], derive: { d1: false, d2: false, int: false, a: '' } })).sort()).toEqual(['e', 'm', 'r']);
  });

  it('主要部分不合法时返回 null', () => {
    expect(unpack(null, LAYOUT)).toBeNull();
    expect(unpack({ m: 'nope', e: ['x'], r: [['0', '1']] }, LAYOUT)).toBeNull();
    expect(unpack({ m: 'fx', e: ['x', 'y'], r: [['0', '1']] }, LAYOUT)).toBeNull(); // 公式个数不对
    expect(unpack({ m: 'fx', e: [1], r: [['0', '1']] }, LAYOUT)).toBeNull();
    expect(unpack({ m: 'imp2', e: ['x=y'], r: [['0', '1']] }, LAYOUT)).toBeNull(); // 区间个数不对
    expect(unpack({ m: 'multi', q: 'y=x', r: [['0', '1'], ['0', '1'], ['0', '1']] }, LAYOUT)).toBeNull();
    expect(unpack({ m: 'fx', e: ['x'.repeat(3000)], r: [['0', '1']] }, LAYOUT)).toBeNull();
  });

  it('次要部分不合法时丢掉那一项', () => {
    const s = unpack({
      m: 'fx', e: ['x'], r: [['0', '1']],
      p: { a: 1, 'bad name': 2, b: 'x', c: null }, s: { a: ['0', '1', '0.1', 4], b: ['0', '1'], c: ['0', '1', '0.1', -1] },
      u: 5, v: [1, 2, 3], t: 'zero',
    }, LAYOUT);
    expect(s.params).toEqual({ a: 1 });
    expect(Object.keys(s.sliders)).toEqual(['a']);
    expect(s.uniform).toBeUndefined();
    expect(s.camera).toBeUndefined();
    expect(s.toggles).toEqual(ALL_ON);
  });
});

describe('encodeShare / decodeShare', () => {
  it('往返不变，结果只含网址安全的字符', async () => {
    const obj = { m: 'fx', e: ['\\frac{2}{1+a\\cos\\theta}'], r: [['0', '2pi']], p: { a: 0.6 }, note: '中文 ✓' };
    const code = await encodeShare(obj);
    expect(code).toMatch(/^[zj][A-Za-z0-9_-]+$/);
    expect(await decodeShare(code)).toEqual(obj);
  });

  it('重复的 TeX 会被压缩', async () => {
    const tex = '\\left(1+\\frac{u}{2}\\cos\\frac{v}{2}\\right)\\cos v';
    const obj = { e: [tex, tex, tex] };
    const code = await encodeShare(obj);
    expect(code.length).toBeLessThan(JSON.stringify(obj).length);
  });

  it('坏数据返回 null', async () => {
    expect(await decodeShare('zzzz')).toBeNull();
    expect(await decodeShare('x123')).toBeNull();
    expect(await decodeShare('j!!!')).toBeNull();
    expect(await decodeShare('')).toBeNull();
  });
});

describe('滑块', () => {
  it('默认设置', () => {
    expect(isDefaultSlider(SLIDER_DEFAULT)).toBe(true);
    expect(isDefaultSlider({ ...SLIDER_DEFAULT, max: '2' })).toBe(false);
    expect(resolveSlider({})).toEqual({ min: -5, max: 5, step: 0.05, period: 4 });
  });

  it('范围可以写式子，不合法时报错', () => {
    expect(resolveSlider({ min: '0', max: '2pi', step: 'pi/4' }).max).toBeCloseTo(2 * Math.PI);
    expect(() => resolveSlider({ min: '1', max: '1' })).toThrow('最小值要小于最大值');
    expect(() => resolveSlider({ step: '0' })).toThrow('步长要大于 0');
    expect(() => resolveSlider({ step: '1e-9' })).toThrow('步长太小');
    expect(() => resolveSlider({ min: 'a' })).toThrow();
  });

  it('snap 对齐到步长并限制在范围里', () => {
    const r = { min: 1, max: 7, step: 1 };
    expect(snap(3.4, r)).toBe(3);
    expect(snap(3.6, r)).toBe(4);
    expect(snap(-10, r)).toBe(1);
    expect(snap(99, r)).toBe(7);
    expect(snap(0.30000000000000004, { min: 0, max: 1, step: 0.1 })).toBe(0.3);
    expect(snap(NaN, r)).toBe(1);
    // 步长不整除范围时，最右边取 max
    expect(snap(9.9, { min: 0, max: 10, step: 3 })).toBe(9);
  });

  it('advance 在两端之间来回走', () => {
    const r = { min: 0, max: 2, period: 4 }; // 每秒走 0.5
    const p = { raw: 1, dir: 1 };
    advance(p, 1, r);
    expect(p).toEqual({ raw: 1.5, dir: 1 });
    advance(p, 2, r); // 走到 2.5 → 折回 1.5
    expect(p.raw).toBeCloseTo(1.5);
    expect(p.dir).toBe(-1);
    advance(p, 4, r); // 走 2 → −0.5 → 折回 0.5
    expect(p.raw).toBeCloseTo(0.5);
    expect(p.dir).toBe(1);
  });
});
