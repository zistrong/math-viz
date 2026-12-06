import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { coord, sizeOf } from '../src/format.js';

// main.js 依赖 DOM 与 WebGL，无法在 Node 环境直接导入；
// 用源码断言防止 buildPlane 再次遮蔽导入的 sizeOf（坐标框尺度函数）。
const source = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

describe('平面曲线标注的坐标框尺度', () => {
  it('buildPlane 不遮蔽导入的 sizeOf', () => {
    expect(source).not.toMatch(/\bconst\s+sizeOf\s*=/);
  });

  it('按坐标框尺度把坐标里的数值噪声显示为 0', () => {
    const size = sizeOf([[-3, 3], [-2, 2]]);
    expect(coord([2.5e-9, -1.2e-9], 2, size)).toBe('(0, 0)');
    expect(coord([1.23456, -0.0000023], 2, size)).toBe('(1.23, 0)');
  });
});
