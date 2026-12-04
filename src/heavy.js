// 主线程这边的 Worker 客户端。
// 同一个 kind 最多只有一个任务在跑；跑的时候新来的请求只保留最新一份，
// 避免拖动滑块时把几十个中间状态排进队列，越算越落后。

import { computeImplicit2, computeImplicit3, computeSurface } from './compute.js';

const SYNC = {
  implicit2: computeImplicit2,
  implicit3: computeImplicit3,
  surface: computeSurface,
};

let worker = null;
let unavailable = false;
let nextId = 1;
const pending = new Map(); // id -> { kind, resolvers }
const slots = new Map(); // kind -> { busy, queued }

function slotOf(kind) {
  let s = slots.get(kind);
  if (!s) { s = { busy: false, queued: null }; slots.set(kind, s); }
  return s;
}

function settle(resolvers, ok, value) {
  for (const r of resolvers) (ok ? r.resolve(value) : r.reject(value));
}

function onMessage(event) {
  const { id, ok, result, error } = event.data || {};
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  const slot = slotOf(entry.kind);
  slot.busy = false;
  settle(entry.resolvers, ok, ok ? result : new Error(error || '后台计算失败'));
  if (slot.queued) {
    const q = slot.queued;
    slot.queued = null;
    dispatch(entry.kind, q.payload, q.resolvers);
  }
}

function failWorker() {
  worker = null;
  unavailable = true;
  for (const entry of pending.values()) settle(entry.resolvers, false, new Error('后台计算失败'));
  pending.clear();
  for (const s of slots.values()) {
    if (s.queued) settle(s.queued.resolvers, false, new Error('后台计算失败'));
    s.busy = false;
    s.queued = null;
  }
}

function ensureWorker() {
  if (unavailable) return null;
  if (worker) return worker;
  if (typeof Worker === 'undefined') { unavailable = true; return null; }
  try {
    worker = new Worker(new URL('./compute.worker.js', import.meta.url), { type: 'module' });
    worker.addEventListener('message', onMessage);
    worker.addEventListener('error', failWorker);
    worker.addEventListener('messageerror', failWorker);
  } catch {
    unavailable = true;
    worker = null;
  }
  return worker;
}

function dispatch(kind, payload, resolvers) {
  const id = nextId++;
  slotOf(kind).busy = true;
  pending.set(id, { kind, resolvers });
  worker.postMessage({ id, kind, payload });
}

// 返回 Promise；Worker 不可用时退回同步计算（例如单测或极老的浏览器）。
export function runCompute(kind, payload) {
  const w = ensureWorker();
  const sync = () => Promise.resolve(SYNC[kind](payload));
  if (!w) return sync();
  const slot = slotOf(kind);
  return new Promise((resolve, reject) => {
    const resolvers = [{ resolve, reject }];
    if (slot.busy) {
      // 只保留最新参数；先前排队的调用等最新结果一起返回。
      const previous = slot.queued && slot.queued.resolvers;
      slot.queued = { payload, resolvers: [...(previous || []), ...resolvers] };
    } else {
      dispatch(kind, payload, resolvers);
    }
  });
}
