import { evalConstant } from './tex.js';

// 参数滑块的设置：范围、步长、播放一个来回的单程用时（秒）。都存成文字，可以写 2pi 这样的式子。
export const SLIDER_DEFAULT = Object.freeze({ min: '-5', max: '5', step: '0.05', period: 4 });
export const PERIODS = [[8, '慢'], [4, '中'], [2, '快']];

export const isDefaultSlider = (s) => Object.keys(SLIDER_DEFAULT).every((k) => String(s[k]) === String(SLIDER_DEFAULT[k]));

// 把设置算成数值；不合法时抛出带说明的错误
export function resolveSlider(spec) {
  const s = { ...SLIDER_DEFAULT, ...spec };
  const min = evalConstant(s.min);
  const max = evalConstant(s.max);
  if (!(min < max)) throw new Error('最小值要小于最大值');
  const step = evalConstant(s.step);
  if (!(step > 0)) throw new Error('步长要大于 0');
  if ((max - min) / step > 1e6) throw new Error('步长太小');
  const period = Number(s.period) > 0 ? Number(s.period) : SLIDER_DEFAULT.period;
  return { min, max, step, period };
}

// 对齐到 min + k·step，并限制在 [min, max] 里；去掉浮点误差（0.1+0.2 这类）
export function snap(v, { min, max, step }) {
  if (!Number.isFinite(v)) return min;
  const k = Math.round((v - min) / step);
  const q = Math.min(max, Math.max(min, min + k * step));
  return Number(q.toPrecision(12));
}

// 播放：raw 在 [min, max] 之间来回走，dir 是方向（+1 / −1），dt 单位为秒
export function advance(play, dt, { min, max, period }) {
  const span = max - min;
  let raw = play.raw + play.dir * (span * dt) / period;
  let dir = play.dir;
  // 走过头就折回来（dt 很大时可能来回好几次）
  for (let i = 0; i < 8 && (raw > max || raw < min); i++) {
    if (raw > max) { raw = 2 * max - raw; dir = -1; }
    else { raw = 2 * min - raw; dir = 1; }
  }
  play.raw = Math.min(max, Math.max(min, raw));
  play.dir = dir;
  return play;
}
