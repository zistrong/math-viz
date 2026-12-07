// 割线逼近切线：固定点 A(a, f(a))，另一点 B(a+h, f(a+h))，
// 画割线（在显示范围内裁成线段）和两个点；h→0 时割线趋近切线。

// 五点差分求 f′(a)，和悬停读数一致；步长取一个固定的小值，避免 h 极小时放大舍入误差
function derivative(f, a) {
  const e = 1e-3;
  if (!Number.isFinite(f(a))) return NaN;
  const d = f(a + e) - f(a - e);
  if (!Number.isFinite(d)) return NaN;
  return d / (2 * e);
}

// 返回 { line: [[x0,y0,0],[x1,y1,0]], pts: [[ax,ay,0],[bx,by,0]], slope, a, b, fa, fb }
// 线段在 [x0,x1]×[y0,y1] 内裁剪；h 很小（< 1e-6）时按切线画。
export function secantVisual(f, x0, x1, a, h) {
  const fa = f(a);
  const b = a + h;
  const fb = f(b);
  if (!Number.isFinite(fa) || !Number.isFinite(fb)) return null;
  let slope;
  if (Math.abs(h) > 1e-6) slope = (fb - fa) / h;
  else slope = derivative(f, a);
  if (!Number.isFinite(slope)) return null;

  // 割线 y = fa + slope·(x − a)，裁到 [x0,x1]
  const yAt = (x) => fa + slope * (x - a);
  let lo = x0;
  let hi = x1;
  if (Math.abs(slope) > 1e-12) {
    // 不限制 y 范围（避免竖直方向被裁掉），只按 x 范围取两端
  }
  const p0 = [lo, yAt(lo), 0];
  const p1 = [hi, yAt(hi), 0];
  return {
    line: [p0, p1],
    pts: [[a, fa, 0], [b, fb, 0]],
    slope, a, b, fa, fb,
    tangent: Math.abs(h) <= 1e-6,
  };
}
