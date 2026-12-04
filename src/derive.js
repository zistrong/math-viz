// y = f(x) 的导函数和变上限积分（数值方法），用来和原来的曲线画在一起。

import { jet, fxBreaks } from './analysis.js';

// f′ 或 f″ 的曲线。在 x 处的值用五点差分（和悬停读数里的 y′、y″ 一致）；
// 和 analyzePlane 用同样的等距采样（N 段），断开的判断（f 无定义、跨过极点、导数跳变如 |x| 在 0 处）也一样。
// 返回 { X, Y, broken, at(x) }
export function derivativeCurve(f, x0, x1, order, { N = 1600, h = (x1 - x0) * 5e-4 } = {}) {
  const key = order === 2 ? 'd2' : 'd1';
  // f 在 x 处无定义时导数也无定义（差分公式用不到 f(x) 本身，不检查的话极点处会算出一个很大的有限值）
  const at = (x) => (Number.isFinite(f(x)) ? jet((t) => [f(t)], x, h)[key][0] : NaN);
  const X = new Float64Array(N + 1);
  const Y = new Float64Array(N + 1);
  for (let i = 0; i <= N; i++) { X[i] = x0 + ((x1 - x0) * i) / N; Y[i] = at(X[i]); }
  return { X, Y, broken: fxBreaks(X, Y, at), at };
}

const simpson = (f, a, b) => ((b - a) / 6) * (f(a) + 4 * f((a + b) / 2) + f(b));

// F(x) = ∫ₐˣ f(t) dt，在 f 的采样点 T 上（等距）。broken 是 f 的断开标记。
// 只在和下限 a 连通的那一段上有值（跨过间断点的定积分没有意义），其余是 NaN。
// a 不在区间里，或 f 在 a 处无定义时抛出带说明的错误。
// 返回 { X, Y, broken, at(x), cut }：cut 表示有一部分因为间断点没有画
export function integralCurve(f, T, broken, a) {
  const n = T.length;
  const t0 = T[0];
  const t1 = T[n - 1];
  if (!(a >= t0 && a <= t1)) throw new Error('积分下限要在 x 的范围里');
  if (!Number.isFinite(f(a))) throw new Error('f 在积分下限处没有定义，换一个下限');

  // 从左端点起逐段累加；遇到断开的段从 0 重新开始，并换一个段号
  const C = new Float64Array(n);
  const piece = new Int32Array(n);
  let p = 0;
  const segOk = new Uint8Array(Math.max(0, n - 1));
  for (let i = 0; i + 1 < n; i++) {
    const s = broken[i] ? NaN : simpson(f, T[i], T[i + 1]);
    if (Number.isFinite(s)) { C[i + 1] = C[i] + s; segOk[i] = 1; } else { p++; C[i + 1] = 0; }
    piece[i + 1] = p;
  }

  const dt = (t1 - t0) / (n - 1);
  const segOf = (x) => Math.min(n - 2, Math.max(0, Math.floor((x - t0) / dt)));
  // 累加值在 x 处（x 所在的段要是好的）
  const cumAt = (x) => {
    const k = segOf(x);
    if (!segOk[k]) return { v: NaN, piece: -1 };
    return { v: C[k] + simpson(f, T[k], x), piece: piece[k] };
  };
  const base = cumAt(a);
  if (!Number.isFinite(base.v)) throw new Error('f 在积分下限附近有间断点，换一个下限');

  const Y = new Float64Array(n);
  let cut = false;
  for (let i = 0; i < n; i++) {
    Y[i] = piece[i] === base.piece ? C[i] - base.v : NaN;
    if (!Number.isFinite(Y[i])) cut = true;
  }
  // 段号变化的那个采样点属于右边一段；左边一段的最后一个点要单独看
  const out = new Uint8Array(Math.max(0, n - 1));
  for (let i = 0; i + 1 < n; i++) out[i] = !segOk[i] || !Number.isFinite(Y[i]) || !Number.isFinite(Y[i + 1]) ? 1 : 0;

  const at = (x) => {
    const c = cumAt(x);
    return c.piece === base.piece ? c.v - base.v : NaN;
  };
  return { X: T, Y, broken: out, at, cut };
}
