// 斜率场（方向场）dy/dx = f(x, y)：在网格上画短小的方向线段；
// 以及从给定初值出发、用四阶 Runge–Kutta 推进的积分曲线。

// 在 [x0,x1]×[y0,y1] 的网格上生成方向线段。
// 返回 { segments: [[x,y,0, dx,dy,0], ...] }，方向已归一化，长度为格距的一半。
export function slopeSegments(df, x0, x1, y0, y1, cols = 18, rows = 12) {
  const dx = (x1 - x0) / cols;
  const dy = (y1 - y0) / rows;
  const len = 0.35 * Math.min(dx, dy);
  const segments = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const x = x0 + i * dx;
      const y = y0 + j * dy;
      const m = df(x, y);
      if (!Number.isFinite(m)) continue;
      // 方向 (1, m)，归一化
      const n = Math.hypot(1, m);
      const ux = (1 / n) * len;
      const uy = (m / n) * len;
      segments.push([x - ux, y - uy, 0, x + ux, y + uy, 0]);
    }
  }
  return { segments, dx, dy };
}

// RK4 积分：从初值 (x0,y0) 出发，沿 x 正、负两个方向推进，直到出界。
// 返回 { pts: [[x,y,0], ...] }；df(x,y) 返回 dy/dx。
export function fieldIntegralCurve(df, x0, y0, bounds, h = 0.05, maxSteps = 2000) {
  const [bx0, bx1] = bounds[0];
  const [by0, by1] = bounds[1];
  const inBounds = (x, y) => x >= bx0 && x <= bx1 && y >= by0 && y <= by1;
  const step = (x, y, dir) => {
    const k1 = df(x, y);
    const k2 = df(x + dir * h / 2, y + dir * h * k1 / 2);
    const k3 = df(x + dir * h / 2, y + dir * h * k2 / 2);
    const k4 = df(x + dir * h, y + dir * h * k3);
    return y + (dir * h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
  };
  const forward = [[x0, y0, 0]];
  let x = x0;
  let y = y0;
  for (let i = 0; i < maxSteps; i++) {
    const ny = step(x, y, 1);
    const nx = x + h;
    if (!inBounds(nx, ny)) break;
    x = nx; y = ny;
    forward.push([x, y, 0]);
  }
  const backward = [];
  x = x0; y = y0;
  for (let i = 0; i < maxSteps; i++) {
    const ny = step(x, y, -1);
    const nx = x - h;
    if (!inBounds(nx, ny)) break;
    x = nx; y = ny;
    backward.push([x, y, 0]);
  }
  return { pts: [...backward.reverse(), ...forward] };
}
