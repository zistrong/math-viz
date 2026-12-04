// 重计算 Worker：主线程只发参数，这里编译公式并算几何。
// 输入 { id, kind, payload }，输出 { id, ok, result } 或 { id, ok, error }；
// 结果里的 TypedArray 全部 transfer 回去，避免大数组再复制一份。

import { computeImplicit2, computeImplicit3, computeSurface } from './compute.js';

const RUN = {
  implicit2: computeImplicit2,
  implicit3: computeImplicit3,
  surface: computeSurface,
};

function transferables(result) {
  const out = new Set();
  const add = (v) => { if (ArrayBuffer.isView(v)) out.add(v.buffer); };
  if (!result || typeof result !== 'object') return [];
  for (const v of Object.values(result)) {
    add(v);
    if (Array.isArray(v)) for (const q of v) if (q && typeof q === 'object') for (const w of Object.values(q)) add(w);
  }
  return [...out];
}

self.onmessage = (event) => {
  const { id, kind, payload } = event.data || {};
  const run = RUN[kind];
  try {
    if (!run) throw new Error(`未知的计算类型 ${kind}`);
    const result = run(payload);
    self.postMessage({ id, ok: true, result }, transferables(result));
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
