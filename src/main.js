import './style.css';
import 'mathlive';
import { MathfieldElement } from 'mathlive';
import { compileTex, compileEquation, evalConstant } from './tex.js';
import { analyzePlane, analyzeSpace, planeFrame, spaceFrame, surfaceFrame } from './analysis.js';
import { implicitFrame, implicitSurfaceFrame, project, projectToSurface } from './implicit.js';
import { detectConic, findAsymptotes } from './conic.js';
import { detectQuadric } from './quadric.js';
import { Viewer, ramp, themeCss } from './scene.js';
import { classifyEquation, curveGeometry, surfaceGeometry, regionGeometry, lineOf } from './multi.js';
import { pack, unpack, encodeShare, decodeShare } from './share.js';
import { SLIDER_DEFAULT, PERIODS, isDefaultSlider, resolveSlider, snap, advance } from './sliders.js';
import { snapshot } from './snapshot.js';
import { intersectCurves } from './intersect.js';
import { intersect3D } from './intersect3.js';
import { runCompute } from './heavy.js';
import { derivativeCurve, integralCurve } from './derive.js';
import { riemannRects, areaShadow, integralArea } from './riemann.js';
import { secantVisual } from './secant.js';
import { slopeSegments, fieldIntegralCurve } from './slopeField.js';
import { fmt, zeroish, coord, sizeOf, vec, lineText, planeText } from './format.js';

MathfieldElement.fontsDirectory = `${import.meta.env.BASE_URL}mathlive-fonts`;
MathfieldElement.soundsDirectory = null;

// ---------- 配置 ----------

const MODES = {
  fx: {
    label: 'y = f(x)', group: '平面曲线', dims: 2, vars: ['x'], axis: ['x', 'y', ''],
    fields: [{ label: 'y =' }], ranges: [{ label: 'x' }], uniform: false,
  },
  param2: {
    label: '参数方程', group: '平面曲线', dims: 2, vars: ['t'], axis: ['x', 'y', ''],
    fields: [{ label: 'x(t) =' }, { label: 'y(t) =' }], ranges: [{ label: 't' }], uniform: true,
  },
  polar: {
    label: '极坐标', group: '平面曲线', dims: 2, vars: ['theta'], axis: ['x', 'y', ''],
    fields: [{ label: 'r(θ) =' }], ranges: [{ label: 'θ' }], uniform: true,
  },
  imp2: {
    label: '隐式方程', group: '平面曲线', dims: 2, vars: ['x', 'y'], axis: ['x', 'y', ''], equation: true,
    fields: [{ label: '方程' }], ranges: [{ label: 'x' }, { label: 'y' }], uniform: true,
  },
  param3: {
    label: '空间曲线', group: '空间', dims: 3, vars: ['t'], axis: ['x', 'y', 'z'],
    fields: [{ label: 'x(t) =' }, { label: 'y(t) =' }, { label: 'z(t) =' }], ranges: [{ label: 't' }], uniform: true,
  },
  zxy: {
    label: 'z = f(x, y)', group: '空间', dims: 3, vars: ['x', 'y'], axis: ['x', 'y', 'z'],
    fields: [{ label: 'z =' }], ranges: [{ label: 'x' }, { label: 'y' }], uniform: false,
  },
  surf: {
    label: '参数曲面', group: '空间', dims: 3, vars: ['u', 'v'], axis: ['x', 'y', 'z'],
    fields: [{ label: 'x(u,v) =' }, { label: 'y(u,v) =' }, { label: 'z(u,v) =' }], ranges: [{ label: 'u' }, { label: 'v' }], uniform: true,
  },
  imp3: {
    label: '隐式曲面', group: '空间', dims: 3, vars: ['x', 'y', 'z'], axis: ['x', 'y', 'z'], equation: true,
    fields: [{ label: '方程' }], ranges: [{ label: 'x' }, { label: 'y' }, { label: 'z' }], uniform: true,
  },
  field: {
    label: '斜率场', group: '平面曲线', dims: 2, vars: ['x', 'y'], axis: ['x', 'y', ''],
    fields: [{ label: 'dy/dx =' }], ranges: [{ label: 'x' }, { label: 'y' }], uniform: false,
  },
};

const isSurfaceMode = (m) => m === 'zxy' || m === 'surf' || m === 'imp3';

const PRESETS = {
  fx: [
    { name: '三次函数', exprs: ['x^3-3x'], ranges: [['-2.5', '2.5']] },
    { name: '正弦', exprs: ['\\sin x'], ranges: [['-2pi', '2pi']] },
    { name: '带参数的正弦 a·sin(bx)', exprs: ['a\\sin\\left(bx\\right)'], ranges: [['-2pi', '2pi']], params: { a: 1.5, b: 2 },
      sliders: { a: ['0', '3', '0.05'], b: ['0.5', '4', '0.05'] } },
    { name: '钟形曲线', exprs: ['e^{-x^2}'], ranges: [['-3', '3']] },
    { name: '有理函数', exprs: ['\\frac{x}{1+x^2}'], ranges: [['-5', '5']] },
    { name: '衰减振荡', exprs: ['e^{-\\frac{x}{4}}\\sin\\left(2x\\right)'], ranges: [['0', '10']] },
    { name: '正切（有间断点）', exprs: ['\\tan x'], ranges: [['-4', '4']] },
    { name: '抛物线（焦点与准线）', exprs: ['\\frac{x^2}{4}'], ranges: [['-4', '4']] },
    { name: '反比例函数（双曲线）', exprs: ['\\frac{1}{x}'], ranges: [['-4', '4']] },
    { name: '斜渐近线 x + 1/x', exprs: ['x+\\frac{1}{x}'], ranges: [['-5', '5']] },
    { name: '反正切（两条水平渐近线）', exprs: ['\\arctan x'], ranges: [['-8', '8']] },
  ],
  param2: [
    { name: '椭圆', exprs: ['2\\cos t', '\\sin t'], ranges: [['0', '2pi']] },
    { name: '摆线', exprs: ['t-\\sin t', '1-\\cos t'], ranges: [['0', '4pi']] },
    { name: '星形线', exprs: ['\\cos^3t', '\\sin^3t'], ranges: [['0', '2pi']] },
    { name: '李萨如图形', exprs: ['\\sin\\left(3t\\right)', '\\sin\\left(2t\\right)'], ranges: [['0', '2pi']] },
  ],
  polar: [
    { name: '心形线', exprs: ['1+\\cos\\theta'], ranges: [['0', '2pi']] },
    { name: '四叶玫瑰线', exprs: ['\\cos\\left(2\\theta\\right)'], ranges: [['0', '2pi']] },
    { name: '玫瑰线 r = cos(nθ)（n 取整数）', exprs: ['\\cos\\left(n\\theta\\right)'], ranges: [['0', '2pi']], params: { n: 3 }, sliders: { n: ['1', '8', '1', 8] } },
    { name: '阿基米德螺线', exprs: ['\\frac{\\theta}{2}'], ranges: [['0', '6pi']] },
    { name: '圆锥曲线 r = 2/(1+a·cosθ)', exprs: ['\\frac{2}{1+a\\cos\\theta}'], ranges: [['0', '2pi']], params: { a: 0.6 },
      sliders: { a: ['0', '2', '0.01', 8] } },
    { name: '双纽线型 r = 1+2cosθ', exprs: ['1+2\\cos\\theta'], ranges: [['0', '2pi']] },
  ],
  imp2: [
    { name: '笛卡尔叶形线', exprs: ['x^3+y^3=3xy'], ranges: [['-3', '3'], ['-3', '3']] },
    { name: '圆 x²+y²=a²', exprs: ['x^2+y^2=a^2'], ranges: [['-3', '3'], ['-3', '3']], params: { a: 2 } },
    { name: '椭圆', exprs: ['\\frac{x^2}{4}+y^2=1'], ranges: [['-2.5', '2.5'], ['-1.6', '1.6']] },
    { name: '双曲线', exprs: ['x^2-y^2=1'], ranges: [['-3', '3'], ['-3', '3']] },
    { name: '双纽线', exprs: ['\\left(x^2+y^2\\right)^2=4\\left(x^2-y^2\\right)'], ranges: [['-2.4', '2.4'], ['-1.5', '1.5']] },
    { name: '心形曲线', exprs: ['\\left(x^2+y^2-1\\right)^3=x^2y^3'], ranges: [['-1.5', '1.5'], ['-1.3', '1.5']] },
    { name: '椭圆曲线 y²=x³−2x+1', exprs: ['y^2=x^3-2x+1'], ranges: [['-2.5', '3'], ['-4', '4']] },
  ],
  param3: [
    { name: '圆柱螺旋线', exprs: ['\\cos t', '\\sin t', '\\frac{t}{4}'], ranges: [['0', '6pi']] },
    { name: '三叶结', exprs: ['\\sin t+2\\sin\\left(2t\\right)', '\\cos t-2\\cos\\left(2t\\right)', '-\\sin\\left(3t\\right)'], ranges: [['0', '2pi']] },
    { name: '维维亚尼曲线', exprs: ['1+\\cos t', '\\sin t', '2\\sin\\frac{t}{2}'], ranges: [['0', '4pi']] },
    { name: '圆锥螺旋线', exprs: ['\\frac{t}{6}\\cos t', '\\frac{t}{6}\\sin t', '\\frac{t}{6}'], ranges: [['0', '8pi']] },
  ],
  zxy: [
    { name: '两峰一谷', exprs: ['\\left(x^2+3y^2\\right)e^{-x^2-y^2}'], ranges: [['-2.5', '2.5'], ['-2.5', '2.5']] },
    { name: '马鞍面', exprs: ['x^2-y^2'], ranges: [['-2', '2'], ['-2', '2']] },
    { name: '波浪面', exprs: ['\\sin x\\cos y'], ranges: [['-4', '4'], ['-4', '4']] },
    { name: '旋转抛物面', exprs: ['x^2+y^2'], ranges: [['-2', '2'], ['-2', '2']] },
    { name: '猴鞍面', exprs: ['x^3-3xy^2'], ranges: [['-1.5', '1.5'], ['-1.5', '1.5']] },
  ],
  surf: [
    { name: '环面', exprs: ['\\left(2+\\cos u\\right)\\cos v', '\\left(2+\\cos u\\right)\\sin v', '\\sin u'], ranges: [['0', '2pi'], ['0', '2pi']] },
    { name: '球面', exprs: ['\\sin u\\cos v', '\\sin u\\sin v', '\\cos u'], ranges: [['0', 'pi'], ['0', '2pi']] },
    { name: '莫比乌斯带', exprs: ['\\left(1+\\frac{u}{2}\\cos\\frac{v}{2}\\right)\\cos v', '\\left(1+\\frac{u}{2}\\cos\\frac{v}{2}\\right)\\sin v', '\\frac{u}{2}\\sin\\frac{v}{2}'], ranges: [['-1', '1'], ['0', '2pi']] },
    { name: '螺旋面', exprs: ['u\\cos v', 'u\\sin v', '\\frac{v}{2}'], ranges: [['-2', '2'], ['0', '2pi']] },
    { name: '悬链面', exprs: ['\\cosh u\\cos v', '\\cosh u\\sin v', 'u'], ranges: [['-1.5', '1.5'], ['0', '2pi']] },
  ],
  field: [
    { name: 'dy/dx = y', exprs: ['y'], ranges: [['-3', '3'], ['-3', '3']] },
    { name: 'dy/dx = x+y', exprs: ['x+y'], ranges: [['-3', '3'], ['-3', '3']] },
    { name: 'dy/dx = -x/y', exprs: ['-x/y'], ranges: [['-3', '3'], ['-3', '3']] },
    { name: 'dy/dx = sin(x)', exprs: ['\\sin x'], ranges: [['-3', '3'], ['-3', '3']] },
  ],
  imp3: [
    { name: '球面', exprs: ['x^2+y^2+z^2=4'], ranges: [['-2.4', '2.4'], ['-2.4', '2.4'], ['-2.4', '2.4']] },
    { name: '椭球面', exprs: ['\\frac{x^2}{4}+y^2+\\frac{z^2}{2}=1'], ranges: [['-2.2', '2.2'], ['-2.2', '2.2'], ['-2.2', '2.2']] },
    { name: '单叶双曲面', exprs: ['x^2+y^2-z^2=1'], ranges: [['-3', '3'], ['-3', '3'], ['-2.5', '2.5']] },
    { name: '双叶双曲面', exprs: ['z^2-x^2-y^2=1'], ranges: [['-3', '3'], ['-3', '3'], ['-3', '3']] },
    { name: '环面', exprs: ['\\left(x^2+y^2+z^2+3\\right)^2=16\\left(x^2+y^2\\right)'], ranges: [['-3.3', '3.3'], ['-3.3', '3.3'], ['-3.3', '3.3']] },
    { name: '心形曲面', exprs: ['\\left(x^2+\\frac{9}{4}y^2+z^2-1\\right)^3=x^2z^3+\\frac{9}{80}y^2z^3'], ranges: [['-1.5', '1.5'], ['-1.5', '1.5'], ['-1.5', '1.5']] },
  ],
};


// 特征点的名称、颜色、所属的开关
const FEATURES = {
  gmax: { name: '最大值', color: '#d62839', group: 'extrema' },
  gmin: { name: '最小值', color: '#1e6fd9', group: 'extrema' },
  max: { name: '极大值', color: '#d62839', group: 'extrema' },
  min: { name: '极小值', color: '#1e6fd9', group: 'extrema' },
  saddle: { name: '鞍点', color: '#7a3fc4', group: 'extrema' },
  zmax: { name: '局部最高点', color: '#d62839', group: 'extrema' },
  zmin: { name: '局部最低点', color: '#1e6fd9', group: 'extrema' },
  inflection: { name: '拐点', color: '#178a4c', group: 'inflection' },
  cusp: { name: '尖点', color: '#178a4c', group: 'inflection' },
  node: { name: '自交点', color: '#178a4c', group: 'inflection' },
  isolated: { name: '孤立点', color: '#178a4c', group: 'inflection' },
  parabolic: { name: '抛物点', color: '#0f8f9c', group: 'curvature' },
  degenerate: { name: '参数退化点', color: '#7a3fc4', group: 'inflection' },
  surfaceSingular: { name: '曲面奇点', color: '#d62839', group: 'inflection' },
  zero: { name: '零点', color: '#5b6573', group: 'zero' },
  kmax: { name: '曲率极大', color: '#d9730d', group: 'curvature' },
  kmin: { name: '曲率极小', color: '#0f8f9c', group: 'curvature' },
  focus: { name: '焦点', color: '#c0187a', group: 'conic' },
  center: { name: '中心', color: '#3b4654', group: 'conic' },
  vertex: { name: '顶点', color: '#8a5a00', group: 'conic' },
};

const TOGGLES = [
  { key: 'extrema', label: '极值 / 临界点' },
  { key: 'inflection', label: '拐点 / 尖点' },
  { key: 'zero', label: '零点' },
  { key: 'curvature', label: '曲率极值' },
  { key: 'conic', label: '焦点 / 顶点 / 准线' },
  { key: 'asymptote', label: '渐近线' },
];

const CURVE_STOPS = ['#2563eb', '#7c3aed', '#db2777', '#f97316'];
const HEIGHT_STOPS = ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'];
const DIVERGING_STOPS = ['#2166ac', '#92c5de', '#f7f7f7', '#f4a582', '#b2182b'];
const curveRamp = ramp(CURVE_STOPS);
const heightRamp = ramp(HEIGHT_STOPS);
const divergingRamp = ramp(DIVERGING_STOPS);

// ---------- 小工具 ----------

const $ = (sel) => document.querySelector(sel);
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) el.append(c);
  return el;
};

function percentile(sorted, q) {
  if (!sorted.length) return NaN;
  const x = q * (sorted.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  return sorted[i] + (sorted[Math.min(i + 1, sorted.length - 1)] - sorted[i]) * f;
}

// 显示范围：少数离群的巨大值（极点附近）不应该把整张图压扁
function robustRange(values) {
  const v = Array.from(values).filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return { lo: -1, hi: 1, clipped: false };
  let lo = v[0];
  let hi = v[v.length - 1];
  const p5 = percentile(v, 0.05);
  const p95 = percentile(v, 0.95);
  const core = p95 - p5;
  let clipped = false;
  if (core > 0 && hi - lo > 8 * core) {
    const nlo = Math.max(lo, p5 - 1.5 * core);
    const nhi = Math.min(hi, p95 + 1.5 * core);
    clipped = nlo > lo || nhi < hi;
    lo = nlo; hi = nhi;
  }
  if (!(hi - lo > 1e-12 * (1 + Math.abs(hi)))) { lo -= 1; hi += 1; }
  return { lo, hi, clipped };
}

const padRange = (lo, hi, f) => [lo - (hi - lo) * f, hi + (hi - lo) * f];

// ---------- 解析几何：方程的文字写法 ----------

const CONIC_NAMES = { ellipse: '椭圆', circle: '圆', hyperbola: '双曲线', parabola: '抛物线' };
const DIRECTRIX_COLOR = '#7a3fc4';
const ASYMPTOTE_COLOR = '#0f8f9c';
const FOCAL_COLOR = 0xc0187a;

// 由曲线上的点识别圆锥曲线，并整理出要标注的点、辅助线、左侧面板的内容和悬停时的附加信息。
// asymOf(conic) 给出 y=f(x) 的渐近线（可省略）。
function planeGeometry(points, asymOf) {
  const c = detectConic(points);
  const features = [];
  const guides = [];
  const rows = [];
  const keyPoints = [];
  const pt = (p) => `(${fmt(p[0])}, ${fmt(p[1])})`;
  const showConic = state.toggles.conic;
  const showAsym = state.toggles.asymptote;

  if (c) {
    rows.push(['类型', CONIC_NAMES[c.type]]);
    const tilted = c.axisDir[0] !== 0 && c.axisDir[1] !== 0;
    if (c.type === 'circle') {
      rows.push(['圆心', pt(c.center)], ['半径 r', fmt(c.a)]);
      features.push({ type: 'center', p: c.center, label: '圆心', fixed: true });
    } else if (c.type === 'parabola') {
      rows.push(['顶点', pt(c.vertex)], ['焦点 F', pt(c.foci[0])], ['准线', lineText(c.directrices[0].p, c.directrices[0].d)],
        ['对称轴', lineText(c.vertex, c.axisDir)], ['焦准距 p', fmt(c.p)], ['离心率 e', '1']);
      features.push({ type: 'vertex', p: c.vertex, fixed: true }, { type: 'focus', p: c.foci[0], label: '焦点 F', fixed: true });
    } else {
      const ell = c.type === 'ellipse';
      rows.push(['中心', pt(c.center)], [ell ? '长半轴 a' : '实半轴 a', fmt(c.a)], [ell ? '短半轴 b' : '虚半轴 b', fmt(c.b)],
        ['半焦距 c', fmt(c.c)], ['离心率 e', fmt(c.e)], ['焦点 F₁', pt(c.foci[0])], ['焦点 F₂', pt(c.foci[1])]);
      if (tilted) rows.push([ell ? '长轴倾角' : '实轴倾角', `${fmt((Math.atan2(c.axisDir[1], c.axisDir[0]) * 180) / Math.PI, 4)}°`]);
      c.asymptotes.forEach((l) => rows.push(['渐近线', lineText(l.p, l.d)]));
      c.directrices.forEach((l) => rows.push(['准线', lineText(l.p, l.d)]));
      rows.push(['焦准距 p', fmt(c.p)]);
      features.push({ type: 'center', p: c.center, fixed: true },
        { type: 'focus', p: c.foci[0], label: '焦点 F₁', fixed: true }, { type: 'focus', p: c.foci[1], label: '焦点 F₂', fixed: true });
      c.vertices.forEach((v) => features.push({ type: 'vertex', p: v, fixed: true }));
    }
    if (showConic) {
      c.directrices.forEach((l) => { guides.push({ ...l, color: DIRECTRIX_COLOR, label: '准线' }); keyPoints.push(l.p); });
      keyPoints.push(...c.foci, ...(c.center ? [c.center] : []), ...c.vertices);
    }
    if (showAsym) c.asymptotes.forEach((l) => guides.push({ ...l, color: ASYMPTOTE_COLOR, label: '渐近线' }));
  }

  for (const a of asymOf ? asymOf(c) : []) {
    if (a.kind === 'vertical') {
      rows.push(['竖直渐近线', `x = ${fmt(a.x)}`]);
      if (showAsym) guides.push({ p: [a.x, 0], d: [0, 1], color: ASYMPTOTE_COLOR, label: '渐近线' });
    } else {
      rows.push([a.kind === 'horizontal' ? '水平渐近线' : '斜渐近线', `${lineText([0, a.b], [1, a.k])}（x→${a.side}）`]);
      if (showAsym) guides.push({ p: [0, a.b], d: [1, a.k], color: ASYMPTOTE_COLOR, label: '渐近线' });
    }
  }

  // 悬停时：到焦点的距离（椭圆的和、双曲线的差、抛物线到准线的距离）
  const hover = (p) => {
    const out = { rows: [], polylines: [] };
    if (!c || !showConic) return out;
    const dist = (q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const seg = (q) => out.polylines.push({ pts: [[p[0], p[1], 0], [q[0], q[1], 0]], color: FOCAL_COLOR });
    if (c.type === 'circle') {
      out.rows.push(['到圆心的距离', fmt(dist(c.center))]);
      seg(c.center);
    } else if (c.type === 'parabola') {
      const l = c.directrices[0];
      const t = (p[0] - l.p[0]) * l.d[0] + (p[1] - l.p[1]) * l.d[1];
      const foot = [l.p[0] + l.d[0] * t, l.p[1] + l.d[1] * t];
      out.rows.push(['|PF|', fmt(dist(c.foci[0]))], ['到准线的距离', fmt(dist(foot))]);
      seg(c.foci[0]);
      seg(foot);
    } else {
      const d1 = dist(c.foci[0]);
      const d2 = dist(c.foci[1]);
      out.rows.push(['|PF₁|', fmt(d1)], ['|PF₂|', fmt(d2)]);
      out.rows.push(c.type === 'ellipse' ? ['|PF₁| + |PF₂|', fmt(d1 + d2)] : ['| |PF₁| − |PF₂| |', fmt(Math.abs(d1 - d2))]);
      seg(c.foci[0]);
      seg(c.foci[1]);
    }
    return out;
  };

  return { conic: c, features, guides, rows, keyPoints, hover };
}

// 割线逼近读数：两点、斜率；h→0 时给出切线斜率
function secantRows(built) {
  const s = built.secant;
  if (!s || !state.secant.on) return [];
  const rows = [
    ['定点 A', `(${fmt(s.a)}, ${fmt(s.fa)})`],
    ['动点 B', `(${fmt(s.b)}, ${fmt(s.fb)})`],
    [s.tangent ? '切线斜率' : '割线斜率', fmt(s.slope, 5)],
  ];
  return rows;
}

// 黎曼和读数：矩形面积之和、精确积分、误差
function riemannRows(built) {
  const r = built.riemann;
  if (!r || !state.riemann.on) return [];
  const rows = [['矩形个数 n', String(r.n)]];
  if (Number.isFinite(r.sum)) rows.push(['矩形面积之和', fmt(r.sum, 5)]);
  if (Number.isFinite(r.exact)) {
    rows.push(['精确积分', fmt(r.exact, 5)]);
    if (Number.isFinite(r.sum)) rows.push(['误差', fmt(r.sum - r.exact, 5)]);
  }
  return rows;
}

// 把显示范围扩大到包含焦点、准线这些关键点（离得太远的不管）
function expandToInclude(ranges, pts) {
  return ranges.map(([lo, hi], k) => {
    const span = hi - lo;
    let a = lo;
    let b = hi;
    for (const p of pts) {
      const v = p[k];
      if (!Number.isFinite(v) || v < lo - span || v > hi + span) continue;
      a = Math.min(a, v - 0.06 * span);
      b = Math.max(b, v + 0.06 * span);
    }
    return [a, b];
  });
}

// 平面曲线上一点的切线、法线：补充读数和 T、N 两个箭头
function addTangentNormal(detail, p, t, n) {
  detail.rows.push(['切线', lineText(p, t)], ['法线', lineText(p, n)], ['单位法向量', vec(n, 2)]);
  detail.hover.arrows = [{ dir: [t[0], t[1], 0], color: 0xd62839, name: 'T' }, { dir: [n[0], n[1], 0], color: 0x178a4c, name: 'N' }];
}

// ---------- 状态 ----------

const state = {
  mode: 'fx',
  exprs: [],
  ranges: [],
  params: {}, // 名称 → 数值
  sliders: {}, // 名称 → 滑块设置 { min, max, step, period }，没有的用默认设置
  toggles: { extrema: true, inflection: true, zero: true, curvature: true, conic: true, asymptote: true },
  showCoords: true,
  color: { curve: 'plain', surface: 'height' },
  // 绘制动画：系统设置了“减少动态效果”时默认关闭
  animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  uniform: {}, // 每种类型各自记住
  // “连续输入方程”菜单：已提交的方程、共用的坐标范围、参数值
  // y = f(x) 时同时画的导函数、原函数；a 是原函数 F(x) = ∫ₐˣ f(t)dt 的下限，空着就是区间左端点
  derive: { d1: false, d2: false, int: false, a: '' },
  // 黎曼和与面积：n 是矩形个数，mode 是取样方式，shadow 控制曲线下面积阴影
  riemann: { on: false, n: 8, mode: 'mid', shadow: false },
  // 割线逼近切线：a 是定点横坐标，h 是两点间距（逼近 0）
  secant: { on: false, a: 0, h: 1 },
  // 斜率场：drops 是已点击的初值点（表达式本身在 state.exprs 里）
  field: { drops: [] },
  multi: { items: [], ranges: [['-5', '5'], ['-5', '5'], ['-5', '5']], params: {}, sliders: {}, showLabels: true, showIntersections: true },
};

const MULTI_COLORS = ['#1d5fd1', '#e8590c', '#2f9e44', '#c2255c', '#7048e8', '#0c8599', '#a0721a', '#5b6573'];

let viewer;
let current = null; // 当前图形的求值函数，供悬停用
let pinned = false;
let lastGood = null;
const fieldEls = [];
const rangeEls = [];

// ---------- 建模 ----------

function buildCurveColors(K, mode) {
  if (mode !== 'curvature') return { colors: null, legend: null };
  const abs = Array.from(K, Math.abs).filter(Number.isFinite).sort((a, b) => a - b);
  const top = percentile(abs, 0.97) || 1;
  const colors = new Float32Array(K.length * 3);
  for (let i = 0; i < K.length; i++) {
    const c = curveRamp(Math.abs(K[i]) / top);
    colors.set(c, 3 * i);
  }
  return { colors, legend: { title: '曲率 κ', stops: CURVE_STOPS, min: '0', max: `≥ ${fmt(top, 3)}` } };
}

function markersFrom(features, dims, size) {
  return features
    .filter((f) => state.toggles[FEATURES[f.type].group])
    .slice(0, 80)
    .map((f) => ({
      p: dims === 2 ? [f.p[0], f.p[1], 0] : f.p,
      name: (f.label ?? FEATURES[f.type].name) + (f.atEnd ? '（端点）' : f.onEdge ? '（边界）' : ''),
      color: FEATURES[f.type].color,
      priority: Object.keys(FEATURES).indexOf(f.type),
      coord: coord(f.p, dims, size),
      feature: f,
    }));
}

// ---------- 导函数、原函数（只对 y = f(x)） ----------

const MAIN_COLOR = '#1d5fd1';
const DERIVE = [
  { key: 'd1', tex: "f'(x)", color: '#e8590c', labelAt: 0.86 },
  { key: 'd2', tex: "f''(x)", color: '#2f9e44', labelAt: 0.64 },
  { key: 'int', tex: '', color: '#7048e8', labelAt: 0.4 },
];
const GUIDE_FAINT = { opacity: 0.45, width: 1.5 };

// 图上的公式标注（边框用曲线的颜色）；同一个公式只建一次
const texLabels = new Map();
function texLabel(tex, color) {
  let el = texLabels.get(tex);
  if (!el) {
    const mf = new MathfieldElement();
    mf.readOnly = true;
    mf.value = tex;
    el = h('div', { class: 'eq-label' }, mf);
    texLabels.set(tex, el);
  }
  el.firstChild.style.borderColor = themeCss(color);
  return el;
}

// 要画的导函数、原函数曲线：[{ key, tex, color, labelAt, X, Y, broken, at }]，以及给“特征点”区的说明
function deriveCurves(f, t0, t1, A) {
  const D = state.derive;
  const out = [];
  let note = '';
  const errEl = $('#derive-err');
  errEl.textContent = '';
  for (const d of DERIVE) {
    if (!D[d.key]) continue;
    if (d.key !== 'int') { out.push({ ...d, ...derivativeCurve(f, t0, t1, d.key === 'd1' ? 1 : 2) }); continue; }
    let a = t0;
    try {
      if (D.a.trim()) a = evalConstant(D.a);
      const F = integralCurve(f, A.T, A.broken, a);
      const lim = D.a.trim() ? fmtTex(a) : fmtTex(t0);
      out.push({ ...d, ...F, tex: `F(x)=\\int_{${lim}}^{x}f(t)\\,dt` });
      if (F.cut) note = '原函数只画在和积分下限连通的那一段上：中间有间断点，跨过它的定积分没有意义。';
    } catch (e) {
      errEl.textContent = e.message;
    }
  }
  return { curves: out, note };
}

// 给几条曲线的公式标注找位置：标注挂在曲线上一点的右上方，挑一个盖住别的曲线和特征点标注最少的点。
// curves：[{ X, Y, size: [宽, 高] }]（同一组 x 采样；宽、高是占坐标框的比例）；返回每条曲线的标注点 [x, y]。
function placeLabels(curves, markers, [x0, x1], [y0, y1]) {
  const boxes = markers.map((m) => [m.p[0] - 0.12 * (x1 - x0), m.p[0] + 0.12 * (x1 - x0), m.p[1], m.p[1] + 0.07 * (y1 - y0)]);
  const hit = (b, x, y) => x >= b[0] && x <= b[1] && y >= b[2] && y <= b[3];
  return curves.map((c, ci) => {
    const n = c.X.length;
    const W = c.size[0] * (x1 - x0);
    const H = c.size[1] * (y1 - y0);
    let best = null;
    let bestScore = Infinity;
    for (let s = 0; s < 40; s++) {
      const i = Math.round((0.06 + (0.8 * s) / 39) * (n - 1));
      const x = c.X[i];
      const y = c.Y[i];
      if (!Number.isFinite(y) || y < y0 || y + H > y1 || x + W > x1) continue;
      const box = [x, x + W, y, y + H];
      let score = 0;
      for (const b of boxes) if (box[0] < b[1] && box[1] > b[0] && box[2] < b[3] && box[3] > b[2]) score += 400;
      // x 轴的刻度数字在轴下方一条窄带里
      if (y0 < 0 && y1 > 0 && box[2] < 0.01 * (y1 - y0) && box[3] > -0.06 * (y1 - y0)) score += 200;
      for (let k = 0; k < curves.length; k++) {
        const o = curves[k];
        for (let j = 0; j < n; j += 4) {
          if (k === ci && Math.abs(j - i) < 0.02 * n) continue; // 自己挂的那一点附近不算
          if (hit(box, o.X[j], o.Y[j])) score += k === ci ? 1 : 3;
        }
      }
      // 同样好时偏向中间，离边框远一点
      score += Math.abs(s - 19.5) * 0.05;
      if (score < bestScore) { bestScore = score; best = [x, y, 0]; }
    }
    if (best) boxes.push([best[0], best[0] + W, best[1], best[1] + H]);
    return best;
  });
}

// 数值写成 TeX（负号、科学计数法）
const fmtTex = (v) => fmt(v).replace('−', '-').replace(/e(-?\d+)$/, '\\times10^{$1}');

function buildPlane(mode, fns, [[t0, t1]], P) {
  let r;
  if (mode === 'fx') r = (t) => [t, fns[0](t, P)];
  else if (mode === 'param2') r = (t) => [fns[0](t, P), fns[1](t, P)];
  else r = (t) => { const rr = fns[0](t, P); return [rr * Math.cos(t), rr * Math.sin(t)]; };
  const A = analyzePlane(r, t0, t1, { kind: mode === 'fx' ? 'fx' : 'param' });
  const extra = mode === 'fx' ? deriveCurves((x) => fns[0](x, P), t0, t1, A) : { curves: [], note: '' };

  // 黎曼和矩形 + 曲线下面积阴影（只对 y=f(x)）
  const R = state.riemann;
  const riemann = mode === 'fx' && R.on
    ? riemannRects((x) => fns[0](x, P), t0, t1, Math.max(1, Math.round(R.n)), R.mode)
    : { rects: [], sum: NaN };
  const shadows = mode === 'fx' && R.shadow ? areaShadow((x) => fns[0](x, P), t0, t1) : [];
  const exactArea = mode === 'fx' ? integralArea((x) => fns[0](x, P), t0, t1) : NaN;

  // 割线逼近切线：固定一点 a，另一点 b = a+h，h 由滑块逼近 0；画割线和两个点
  const S = state.secant;
  const secant = mode === 'fx' && S.on ? secantVisual((x) => fns[0](x, P), t0, t1, S.a, S.h) : null;

  // 显示范围要把同时画的导函数、原函数也包括进去
  const ry = robustRange(extra.curves.length ? [...A.Y, ...extra.curves.flatMap((c) => Array.from(c.Y))] : A.Y);
  let xr;
  let yr = padRange(ry.lo, ry.hi, 0.07);
  if (mode === 'fx') xr = [t0, t1];
  else { const rx = robustRange(A.X); xr = padRange(rx.lo, rx.hi, 0.07); }

  // 参数曲线跨过无穷远（如极坐标下的双曲线）时，相邻采样点会跳到对面，这种线段不连
  if (mode !== 'fx') {
    const jump = 0.5 * Math.hypot(xr[1] - xr[0], yr[1] - yr[0]);
    for (let i = 0; i + 1 < A.T.length; i++) {
      if (Math.hypot(A.X[i + 1] - A.X[i], A.Y[i + 1] - A.Y[i]) > jump) A.broken[i] = 1;
    }
  }

  const inView = [];
  for (let i = 0; i < A.T.length; i++) {
    if (A.X[i] >= xr[0] && A.X[i] <= xr[1] && A.Y[i] >= yr[0] && A.Y[i] <= yr[1]) inView.push([A.X[i], A.Y[i]]);
  }
  const fOnly = (x) => fns[0](x, P);
  // 双曲线的渐近线已经由圆锥曲线那边给出，不重复找
  const geo = planeGeometry(inView, mode === 'fx' ? (c) => (c && c.type === 'hyperbola' ? [] : findAsymptotes(fOnly, A.T, A.Y, A.broken)) : null);
  // 伸向无穷远的参数曲线（如极坐标下的双曲线、抛物线）：把视野收到焦点和顶点附近
  const cn = geo.conic;
  if (mode !== 'fx' && cn && (cn.type === 'hyperbola' || cn.type === 'parabola')) {
    const mid = cn.type === 'hyperbola' ? cn.center : cn.foci[0];
    const half = cn.type === 'hyperbola' ? 3.2 * cn.c : 3.5 * cn.p;
    if (Math.max(xr[1] - xr[0], yr[1] - yr[0]) > 3 * half) {
      xr = [mid[0] - half, mid[0] + half];
      yr = [mid[1] - half, mid[1] + half];
    }
  }
  [xr, yr] = expandToInclude([xr, yr], geo.keyPoints);
  const allFeatures = [...A.features, ...geo.features];

  // 画了 f′ 时，过 f 的极值点画竖直虚线（f′ 在那里为 0）；画了 f″ 时过拐点画
  const derivGuides = [];
  const seenX = [];
  const vline = (x, color) => {
    if (seenX.some((q) => Math.abs(q - x) < 1e-9 * (1 + Math.abs(x)))) return;
    seenX.push(x);
    derivGuides.push({ p: [x, 0], d: [0, 1], color, ...GUIDE_FAINT });
  };
  if (state.derive.d1 && state.toggles.extrema) {
    for (const f of A.features) if (['max', 'min', 'gmax', 'gmin'].includes(f.type) && !f.atEnd) vline(f.p[0], FEATURES[f.type].color);
  }
  if (state.derive.d2 && state.toggles.inflection) {
    for (const f of A.features) if (f.type === 'inflection') vline(f.p[0], FEATURES.inflection.color);
  }
  const shownMarkers = allFeatures.filter((f) => state.toggles[FEATURES[f.type].group]);
  // 标注大小（占坐标框的比例，估计值）：积分式比 f′(x) 这类宽、高得多
  const labelSizeOf = (c) => (c.key === 'int' ? [0.21, 0.11] : [0.09, 0.07]);
  const spots = extra.curves.length
    ? placeLabels([{ X: A.T, Y: A.Y, size: [0.08, 0.07] }, ...extra.curves.map((c) => ({ X: c.X, Y: c.Y, size: labelSizeOf(c) }))], shownMarkers, xr, yr)
    : [];
  const layers = extra.curves.map((c, k) => {
    const n = c.X.length;
    const pts = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { pts[3 * i] = c.X[i]; pts[3 * i + 1] = c.Y[i]; }
    return { color: c.color, tag: c.key, label: texLabel(c.tex, c.color), labelAt: c.labelAt, labelPoint: spots[k + 1], curve: { pts, broken: c.broken } };
  });

  const n = A.T.length;
  const pts = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { pts[3 * i] = A.X[i]; pts[3 * i + 1] = A.Y[i]; }
  const { colors, legend } = buildCurveColors(A.K, state.color.curve);

  const paramName = mode === 'polar' ? 'θ' : 't';
  const detail = (t) => {
    const f = planeFrame(r, t, A.h);
    if (!Number.isFinite(f.p[0]) || !Number.isFinite(f.p[1])) return null;
    const k = Math.abs(f.k);
    const rows = [];
    if (mode === 'fx') {
      rows.push(['x', fmt(f.p[0])], ['y', fmt(f.p[1])], ['y′', fmt(f.d1[1])], ['y″', fmt(f.d2[1])]);
    } else {
      rows.push([paramName, fmt(t)]);
      if (mode === 'polar') rows.push(['r', fmt(fns[0](t, P))]);
      rows.push(['x', fmt(f.p[0])], ['y', fmt(f.p[1])]);
      rows.push(['切线斜率', Math.abs(f.d1[0]) > 1e-12 * (1 + Math.abs(f.d1[1])) ? fmt(f.d1[1] / f.d1[0]) : '竖直']);
    }
    rows.push(['曲率 κ', fmt(k)], ['曲率半径 R', k > 1e-12 ? fmt(1 / k) : '∞']);
    const hover = { p: [f.p[0], f.p[1], 0], polylines: [] };
    if (f.speed > 0 && Number.isFinite(f.speed)) hover.tangent = [f.d1[0], f.d1[1], 0];
    const diag = Math.hypot(xr[1] - xr[0], yr[1] - yr[0]);
    if (Number.isFinite(k) && k > 1e-12 && 1 / k < 30 * diag) {
      const R = 1 / k;
      const s = Math.sign(f.k);
      const nx = (-f.d1[1] / f.speed) * s;
      const ny = (f.d1[0] / f.speed) * s;
      const cx = f.p[0] + nx * R;
      const cy = f.p[1] + ny * R;
      const circle = [];
      for (let i = 0; i <= 160; i++) { const a = (i / 160) * 2 * Math.PI; circle.push([cx + R * Math.cos(a), cy + R * Math.sin(a), 0]); }
      hover.polylines.push({ pts: circle, color: 0xf59e0b, dashed: true });
      hover.polylines.push({ pts: [[f.p[0], f.p[1], 0], [cx, cy, 0]], color: 0xf59e0b });
    }
    const out = { rows, hover };
    if (f.speed > 0 && Number.isFinite(f.speed)) {
      const tx = f.d1[0] / f.speed;
      const ty = f.d1[1] / f.speed;
      const s = Math.sign(f.k) || 1; // 法向量指向曲线弯曲的一侧
      addTangentNormal(out, f.p, [tx, ty], [-ty * s, tx * s]);
    }
    const more = geo.hover(f.p);
    rows.push(...more.rows);
    hover.polylines.push(...more.polylines);
    // 导函数、原函数在同一个 x 处的值：圆点，并用竖直虚线连起来
    if (extra.curves.length) {
      const ys = [f.p[1]];
      hover.dots = [];
      for (const c of extra.curves) {
        const v = c.at(t);
        if (c.key === 'int') rows.push(['F(x)', fmt(v)]);
        if (!Number.isFinite(v) || v < yr[0] || v > yr[1]) continue;
        hover.dots.push({ p: [t, v, 0], color: c.color });
        ys.push(v);
      }
      const lo = Math.max(yr[0], Math.min(...ys));
      const hi = Math.min(yr[1], Math.max(...ys));
      if (hi > lo) hover.polylines.push({ pts: [[t, lo, 0], [t, hi, 0]], color: 0x98a2b3, dashed: true });
    }
    return out;
  };

  return {
    model: {
      dims: 2, axisNames: MODES[mode].axis,
      bounds: { min: [xr[0], yr[0], 0], max: [xr[1], yr[1], 0] },
      curve: { pts, broken: A.broken, colors, ...(layers.length ? { label: texLabel('f(x)', MAIN_COLOR), labelAt: 0.14, labelPoint: spots[0] } : {}) },
      layers,
      rectangles: riemann.rects,
      shadows,
      secant,
      guides: [...geo.guides, ...derivGuides],
      markers: markersFrom(allFeatures, 2, sizeOf([xr, yr])),
    },
    size: sizeOf([xr, yr]),
    legend,
    geometry: geo.rows,
    features: allFeatures,
    riemann: { sum: riemann.sum, exact: exactArea, n: Math.max(1, Math.round(R.n)) },
    secant,
    detailAt: detail,
    pickToParam: (pick) => A.T[pick.index],
    featureParam: (f) => f.t,
    note: [A.discontinuous && mode === 'fx' ? '函数在此区间内有间断点或无定义的地方，不标注最大值和最小值。' : '', extra.note].filter(Boolean).join(''),
  };
}

function buildSpace(fns, [[t0, t1]], P) {
  const r = (t) => [fns[0](t, P), fns[1](t, P), fns[2](t, P)];
  const A = analyzeSpace(r, t0, t1);
  const n = A.T.length;
  const comp = (k) => { const a = new Float64Array(n); for (let i = 0; i < n; i++) a[i] = A.P[3 * i + k]; return a; };
  const b = [0, 1, 2].map((k) => { const q = robustRange(comp(k)); return padRange(q.lo, q.hi, 0.06); });
  const { colors, legend } = buildCurveColors(A.K, state.color.curve);

  const detail = (t) => {
    const f = spaceFrame(r, t, A.h);
    if (!f.p.every(Number.isFinite)) return null;
    const rows = [['t', fmt(t)], ['x', fmt(f.p[0])], ['y', fmt(f.p[1])], ['z', fmt(f.p[2])],
      ['曲率 κ', fmt(f.k)], ['挠率 τ', fmt(f.tau)], ['曲率半径 R', f.k > 1e-12 ? fmt(1 / f.k) : '∞']];
    const hover = { p: f.p, arrows: [], polylines: [] };
    if (f.T.every(Number.isFinite)) { hover.arrows.push({ dir: f.T, color: 0xd62839, name: 'T' }); rows.push(['切向量 T', vec(f.T, 3)]); }
    if (f.N.every(Number.isFinite) && f.k > 1e-9) {
      rows.push(['主法向量 N', vec(f.N, 3)], ['副法向量 B', vec(f.B, 3)]);
      hover.arrows.push({ dir: f.N, color: 0x178a4c, name: 'N' }, { dir: f.B, color: 0x1e6fd9, name: 'B' });
      const R = 1 / f.k;
      const diag = Math.hypot(b[0][1] - b[0][0], b[1][1] - b[1][0], b[2][1] - b[2][0]);
      if (R < 30 * diag) {
        const c = [0, 1, 2].map((k) => f.p[k] + f.N[k] * R);
        const circle = [];
        for (let i = 0; i <= 160; i++) {
          const a = (i / 160) * 2 * Math.PI;
          circle.push([0, 1, 2].map((k) => c[k] - R * Math.cos(a) * f.N[k] + R * Math.sin(a) * f.T[k]));
        }
        hover.polylines.push({ pts: circle, color: 0xf59e0b, dashed: true });
      }
    }
    return { rows, hover };
  };

  return {
    model: {
      dims: 3, axisNames: MODES.param3.axis,
      bounds: { min: b.map((q) => q[0]), max: b.map((q) => q[1]) },
      curve: { pts: A.P, broken: A.broken, colors },
      markers: markersFrom(A.features, 3, sizeOf(b)),
    },
    size: sizeOf(b),
    legend,
    features: A.features,
    detailAt: detail,
    pickToParam: (pick) => A.T[pick.index],
    featureParam: (f) => f.t,
    note: '',
  };
}

async function buildSurface(mode, fns, exprs, [[u0, u1], [v0, v1]], P) {
  const S = mode === 'zxy'
    ? (u, v) => [u, v, fns[0](u, v, P)]
    : (u, v) => [fns[0](u, v, P), fns[1](u, v, P), fns[2](u, v, P)];
  const nu = 96;
  const nv = 96;
  const hu = (u1 - u0) * 1e-3;
  const hv = (v1 - v0) * 1e-3;
  const count = (nu + 1) * (nv + 1);
  // 网格点和曲率在 Worker 里算；这里只负责范围、着色、特征点和悬停读数
  const { pts, K: Kv, H: Hv, Z: Zv, features: computedFeatures } = await runCompute('surface', {
    mode, exprs, ranges: [[u0, u1], [v0, v1]], params: P, nu, nv,
  });
  const comp = (k) => { const a = new Float64Array(count); for (let i = 0; i < count; i++) a[i] = pts[3 * i + k]; return a; };
  const rz = robustRange(Zv);
  let b;
  if (mode === 'zxy') b = [[u0, u1], [v0, v1], padRange(rz.lo, rz.hi, rz.clipped ? 0 : 0.04)];
  else b = [0, 1, 2].map((k) => { const q = robustRange(comp(k)); return padRange(q.lo, q.hi, 0.04); });

  // 着色
  const colors = new Float32Array(count * 3);
  let legend;
  const cm = state.color.surface;
  if (cm === 'height') {
    const [lo, hi] = [rz.lo, rz.hi];
    for (let q = 0; q < count; q++) colors.set(heightRamp((Zv[q] - lo) / (hi - lo)), 3 * q);
    legend = { title: '高度 z', stops: HEIGHT_STOPS, min: fmt(lo, 3), max: fmt(hi, 3) };
  } else {
    const arr = cm === 'K' ? Kv : Hv;
    const abs = Array.from(arr, Math.abs).filter(Number.isFinite).sort((x, y) => x - y);
    const top = percentile(abs, 0.96) || 1;
    for (let q = 0; q < count; q++) {
      const c = Number.isFinite(arr[q]) ? divergingRamp(0.5 + (0.5 * arr[q]) / top) : [0.6, 0.6, 0.6];
      colors.set(c, 3 * q);
    }
    legend = { title: cm === 'K' ? '高斯曲率 K' : '平均曲率 H', stops: DIVERGING_STOPS, min: `≤ ${fmt(-top, 3)}`, max: `≥ ${fmt(top, 3)}` };
  }

  // 特征点：z=f(x,y) 的临界点与最值；参数曲面的抛物点、参数退化点
  const features = [];
  let note = '';
  if (mode === 'zxy') {
    for (const c of computedFeatures) features.push({ type: c.type, p: [c.x, c.y, c.z], uv: [c.x, c.y] });
    let allFinite = true;
    let iMax = 0;
    let iMin = 0;
    for (let q = 0; q < count; q++) {
      if (!Number.isFinite(Zv[q])) { allFinite = false; break; }
      if (Zv[q] > Zv[iMax]) iMax = q;
      if (Zv[q] < Zv[iMin]) iMin = q;
    }
    if (allFinite && !rz.clipped && Zv[iMax] - Zv[iMin] > 1e-9 * (1 + Math.abs(Zv[iMax]))) {
      const du = (u1 - u0) / nu;
      const dv = (v1 - v0) / nv;
      for (const [q, local, global] of [[iMax, 'max', 'gmax'], [iMin, 'min', 'gmin']]) {
        const p = [pts[3 * q], pts[3 * q + 1], pts[3 * q + 2]];
        // 多个点同高（如周期函数）时，都算作最值
        const near = features.find((f) => f.type === local && Math.abs(f.p[0] - p[0]) <= 1.5 * du && Math.abs(f.p[1] - p[1]) <= 1.5 * dv);
        if (near) {
          const zRef = near.p[2];
          features.forEach((f) => { if (f.type === local && Math.abs(f.p[2] - zRef) <= 1e-6 * (1 + Math.abs(zRef))) f.type = global; });
        }
        else {
          const i = q % (nu + 1);
          const j = Math.floor(q / (nu + 1));
          const onEdge = i === 0 || i === nu || j === 0 || j === nv;
          if (onEdge) features.push({ type: global, p, uv: [p[0], p[1]], onEdge: true });
        }
      }
    } else if (!allFinite || rz.clipped) note = '函数在此区域内有无定义或趋于无穷的地方，不标注最大值和最小值。';
  } else {
    for (const f of computedFeatures) features.push({ type: f.type, p: f.p, uv: f.uv });
  }

  const detail = (u, v) => {
    const f = surfaceFrame(S, u, v, hu, hv);
    if (!f.p.every(Number.isFinite)) return null;
    const rows = [];
    if (mode === 'zxy') {
      rows.push(['x', fmt(u)], ['y', fmt(v)], ['z', fmt(f.p[2])], ['∂z/∂x', fmt(f.ru[2])], ['∂z/∂y', fmt(f.rv[2])]);
    } else rows.push(['u', fmt(u)], ['v', fmt(v)], ['x', fmt(f.p[0])], ['y', fmt(f.p[1])], ['z', fmt(f.p[2])]);
    rows.push(['高斯曲率 K', fmt(f.K)], ['平均曲率 H', fmt(f.H)], ['主曲率 κ₁', fmt(f.k1)], ['主曲率 κ₂', fmt(f.k2)]);
    const hover = { p: f.p, arrows: [] };
    if (f.n.every(Number.isFinite)) {
      hover.arrows.push({ dir: f.n, color: 0x111827, name: 'n' });
      hover.plane = { n: f.n };
      rows.push(['单位法向量 n', vec(f.n, 3)], ['切平面', planeText(f.n, f.p)]);
    }
    return { rows, hover };
  };

  return {
    model: {
      dims: 3, axisNames: MODES[mode].axis,
      bounds: { min: b.map((q) => q[0]), max: b.map((q) => q[1]) },
      surface: { nu, nv, pts, colors, clip: mode === 'zxy' && rz.clipped },
      markers: markersFrom(features, 3, sizeOf(b)),
    },
    size: sizeOf(b),
    legend,
    features,
    detailAt: (uv) => detail(uv[0], uv[1]),
    pickToParam: (pick) => [u0 + (u1 - u0) * pick.u, v0 + (v1 - v0) * pick.v],
    featureParam: (f) => f.uv,
    note,
  };
}

async function buildImplicit2(fns, exprs, [[x0, x1], [y0, y1]], P) {
  const F = (x, y) => fns[0](x, y, P);
  const hx = (x1 - x0) * 1e-3;
  const hy = (y1 - y0) * 1e-3;
  // 折线追踪和特征点在 Worker 里算；悬停用的 project/frame 留在主线程，按需调用
  const A = await runCompute('implicit2', {
    expr: exprs[0], ranges: [[x0, x1], [y0, y1]], params: P,
  });
  // 把各条折线接成一个数组，折线之间用 broken 断开
  const total = A.lines.reduce((s, l) => s + l.x.length, 0);
  const pts = new Float64Array(total * 3);
  const K = new Float64Array(total);
  const broken = new Uint8Array(Math.max(0, total - 1));
  let o = 0;
  for (const l of A.lines) {
    for (let i = 0; i < l.x.length; i++) { pts[3 * (o + i)] = l.x[i]; pts[3 * (o + i) + 1] = l.y[i]; K[o + i] = l.k[i]; }
    o += l.x.length;
    if (o < total) broken[o - 1] = 1;
  }
  const { colors, legend } = buildCurveColors(K, state.color.curve);
  const diag = Math.hypot(x1 - x0, y1 - y0);
  const onCurve = [];
  for (let i = 0; i < total; i++) onCurve.push([pts[3 * i], pts[3 * i + 1]]);
  const geo = planeGeometry(onCurve, null);
  const allFeatures = [...A.features, ...geo.features];

  const detail = ([px, py]) => {
    const [x, y] = project(F, px, py, hx, hy);
    const f = implicitFrame(F, x, y, hx, hy);
    if (!Number.isFinite(f.gn) || !(f.gn > 0)) return null;
    const k = Math.abs(f.k);
    const rows = [['x', fmt(x)], ['y', fmt(y)],
      ['切线斜率', Math.abs(f.Fy) > 1e-12 * (1 + Math.abs(f.Fx)) ? fmt(-f.Fx / f.Fy) : '竖直'],
      ['曲率 κ', fmt(k)], ['曲率半径 R', k > 1e-12 ? fmt(1 / k) : '∞']];
    const hover = { p: [x, y, 0], tangent: [-f.Fy, f.Fx, 0], polylines: [] };
    if (Number.isFinite(k) && k > 1e-12 && 1 / k < 30 * diag) {
      const R = 1 / k;
      const s = Math.sign(f.k);
      const cx = x + (s * f.Fx / f.gn) * R;
      const cy = y + (s * f.Fy / f.gn) * R;
      const circle = [];
      for (let i = 0; i <= 160; i++) { const a = (i / 160) * 2 * Math.PI; circle.push([cx + R * Math.cos(a), cy + R * Math.sin(a), 0]); }
      hover.polylines.push({ pts: circle, color: 0xf59e0b, dashed: true }, { pts: [[x, y, 0], [cx, cy, 0]], color: 0xf59e0b });
    }
    const out = { rows, hover };
    const s = Math.sign(f.k) || 1;
    addTangentNormal(out, [x, y], [-f.Fy / f.gn, f.Fx / f.gn], [(s * f.Fx) / f.gn, (s * f.Fy) / f.gn]);
    const extra = geo.hover([x, y]);
    rows.push(...extra.rows);
    hover.polylines.push(...extra.polylines);
    return out;
  };

  const b = [[x0, x1], [y0, y1]];
  return {
    model: {
      dims: 2, axisNames: MODES.imp2.axis,
      bounds: { min: [x0, y0, 0], max: [x1, y1, 0] },
      curve: { pts, broken, colors },
      guides: geo.guides,
      markers: markersFrom(allFeatures, 2, sizeOf(b)),
    },
    size: sizeOf(b),
    legend,
    geometry: geo.rows,
    features: allFeatures,
    detailAt: detail,
    pickToParam: (pick) => [pts[3 * pick.index], pts[3 * pick.index + 1]],
    featureParam: (f) => f.p,
    note: total ? '' : '在这个范围内没有找到满足方程的点，试试调整 x、y 的范围。',
  };
}

// 斜率场 dy/dx = f(x,y)：方向场 + 点击初值画出的积分曲线
function buildField(fns, [[x0, x1], [y0, y1]], P) {
  const df = (x, y) => fns[0](x, y, 0, P);
  const { segments } = slopeSegments(df, x0, x1, y0, y1);
  const drops = state.field.drops.map(([px, py]) => fieldIntegralCurve(df, px, py, [[x0, x1], [y0, y1]]));
  const bounds = [[x0, x1], [y0, y1]];
  return {
    model: {
      dims: 2, axisNames: MODES.field.axis,
      bounds: { min: [x0, y0, 0], max: [x1, y1, 0] },
      field: { segments },
      integral: drops.map((d) => ({ pts: d.pts })),
    },
    size: sizeOf(bounds),
    legend: null,
    features: [],
    fieldDrops: state.field.drops,
    detailAt: null,
    pickToParam: (pick) => pick,
    featureParam: (f) => f,
    note: '在图上点一下，画出过该点的积分曲线；再点一下同一个点可以去掉。',
  };
}

async function buildImplicit3(fns, exprs, ranges, P) {
  const F = (x, y, z) => fns[0](x, y, z, P);
  const min = ranges.map((r) => r[0]);
  const max = ranges.map((r) => r[1]);
  const hh = ranges.map((r) => (r[1] - r[0]) * 1e-3);
  // 56³ 的网格和逐点曲率在 Worker 里算，主线程只装配颜色和模型
  const { positions, index, normals, K: Kv, H: Hv, features: computedFeatures } = await runCompute('implicit3', {
    expr: exprs[0], ranges, params: P,
  });
  const n = positions.length / 3;
  const colors = new Float32Array(n * 3);
  let legend;
  const cm = state.color.surface;
  if (cm === 'height') {
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < n; i++) { lo = Math.min(lo, positions[3 * i + 2]); hi = Math.max(hi, positions[3 * i + 2]); }
    if (!(hi > lo)) { lo = min[2]; hi = max[2]; }
    for (let i = 0; i < n; i++) colors.set(heightRamp((positions[3 * i + 2] - lo) / (hi - lo)), 3 * i);
    legend = { title: '高度 z', stops: HEIGHT_STOPS, min: fmt(lo, 3), max: fmt(hi, 3) };
  } else {
    const arr = cm === 'K' ? Kv : Hv;
    const abs = Array.from(arr, Math.abs).filter(Number.isFinite).sort((x, y) => x - y);
    const top = percentile(abs, 0.96) || 1;
    for (let i = 0; i < n; i++) colors.set(Number.isFinite(arr[i]) ? divergingRamp(0.5 + (0.5 * arr[i]) / top) : [0.6, 0.6, 0.6], 3 * i);
    legend = { title: cm === 'K' ? '高斯曲率 K' : '平均曲率 H', stops: DIVERGING_STOPS, min: `≤ ${fmt(-top, 3)}`, max: `≥ ${fmt(top, 3)}` };
  }

  const features = computedFeatures.map((f) => ({ type: f.type, p: f.p }));

  // 二次曲面识别：类型、中心、半轴
  const qRows = [];
  let quadric = null;
  try {
    quadric = detectQuadric(F, P);
  } catch { quadric = null; }
  if (quadric) {
    qRows.push(['类型', quadric.name]);
    if (quadric.center) qRows.push(['中心', `(${quadric.center.map((v) => fmt(v)).join(', ')})`]);
    if (quadric.semiaxes) {
      const [a, b, c] = quadric.semiaxes;
      qRows.push(['半轴', `a=${fmt(a)}, b=${fmt(b)}, c=${fmt(c)}`]);
    }
  }

  const detail = (p0) => {
    const p = projectToSurface(F, p0, hh);
    const f = implicitSurfaceFrame(F, p, hh);
    if (!f.n.every(Number.isFinite)) return null;
    const rows = [['x', fmt(p[0])], ['y', fmt(p[1])], ['z', fmt(p[2])],
      ['高斯曲率 K', fmt(f.K)], ['平均曲率 H', fmt(f.H)], ['主曲率 κ₁', fmt(f.k1)], ['主曲率 κ₂', fmt(f.k2)]];
    rows.push(['单位法向量 n', vec(f.n, 3)], ['切平面', planeText(f.n, p)]);
    return { rows, hover: { p, arrows: [{ dir: f.n, color: 0x111827, name: 'n' }], plane: { n: f.n } } };
  };

  return {
    model: {
      dims: 3, axisNames: MODES.imp3.axis,
      bounds: { min, max },
      mesh: { positions, normals, index, colors },
      markers: markersFrom(features, 3, sizeOf([min, max])),
    },
    size: sizeOf(ranges),
    legend,
    features,
    geometry: qRows,
    detailAt: detail,
    pickToParam: (pick) => pick.p,
    featureParam: (f) => f.p,
    note: n ? '' : '在这个范围内没有找到满足方程的点，试试调整 x、y、z 的范围。',
  };
}

// ---------- 更新流程 ----------

let buildSeq = 0;

// only：只给这几条曲线（tag）播放绘制动画
async function update({ resetCamera = false, animate = false, only = null } = {}) {
  if (state.mode === 'multi') {
    buildSeq++; // 作废还在算的单图任务，避免旧结果盖掉多方程视图
    return updateMulti({ resetCamera });
  }
  const seq = ++buildSeq;
  scheduleSave();
  const mode = MODES[state.mode];
  let failed = false;

  // 1. 公式
  const compiled = state.exprs.map((tex, i) => {
    const errEl = fieldEls[i].err;
    try {
      const c = mode.equation ? compileEquation(tex, mode.vars) : compileTex(tex, mode.vars);
      errEl.textContent = '';
      return c;
    } catch (e) {
      errEl.textContent = e.message;
      failed = true;
      return null;
    }
  });

  // 2. 区间
  const ranges = state.ranges.map(([a, b], i) => {
    const errEl = rangeEls[i].err;
    try {
      const lo = evalConstant(a);
      const hi = evalConstant(b);
      if (!(lo < hi)) throw new Error('左端点要小于右端点');
      errEl.textContent = '';
      return [lo, hi];
    } catch (e) {
      errEl.textContent = e.message;
      failed = true;
      return null;
    }
  });
  if (failed) return;

  // 3. 参数滑块
  const names = [...new Set(compiled.flatMap((c) => c.params))].sort();
  for (const n of names) if (!(n in state.params)) state.params[n] = 1;
  renderParams(names);
  const P = {};
  for (const n of names) P[n] = state.params[n];

  // 4. 建模并显示
  const modeKey = state.mode;
  const texs = [...state.exprs];
  const fns = compiled.map((c) => c.fn);
  let built;
  try {
    if (modeKey === 'imp2') built = await buildImplicit2(fns, texs, ranges, P);
    else if (modeKey === 'imp3') built = await buildImplicit3(fns, texs, ranges, P);
    else if (modeKey === 'field') built = buildField(fns, ranges, P);
    else if (mode.dims === 2) built = buildPlane(modeKey, fns, ranges, P);
    else if (modeKey === 'param3') built = buildSpace(fns, ranges, P);
    else built = await buildSurface(modeKey, fns, texs, ranges, P);
  } catch (e) {
    if (seq === buildSeq) toast(`计算失败：${e.message}`);
    return;
  }
  // 等待 Worker 期间如果参数又变了，这一次的结果直接丢掉
  if (seq !== buildSeq) return;

  built.model.uniform = state.uniform[modeKey] ?? mode.uniform;
  built.model.showCoords = state.showCoords;
  current = built;
  pinned = false;
  viewer.show(built.model, { resetCamera: resetCamera || lastGood !== modeKey, animate: animate && state.animate, only });
  lastGood = modeKey;
  renderLegend(built.legend);
  renderFeatureList(built);
  renderGeometry([...(built.geometry || []), ...riemannRows(built), ...secantRows(built)]);
  renderReadout(null);
}

let timer = null;
const scheduleUpdate = () => { syncPresetSelect(); clearTimeout(timer); timer = setTimeout(() => update({ animate: true }), 160); };

// ---------- 网址里的状态（刷新不丢、复制链接分享） ----------

const LAYOUT = Object.fromEntries([
  ...Object.entries(MODES).map(([k, m]) => [k, { fields: m.fields.length, ranges: m.ranges.length }]),
  ['multi', { ranges: 3 }],
]);
let saveTimer = null;
let savedHash = null; // 最近一次由本页写进网址的 hash；hashchange 时用来区分是不是别人改的
let restoring = false;

function currentShare() {
  const multi = state.mode === 'multi';
  const s = {
    mode: state.mode,
    params: { ...state.params },
    sliders: { ...state.sliders },
    uniform: state.uniform[state.mode],
    camera: viewer.getView(),
  };
  if (multi) {
    Object.assign(s, {
      equations: state.multi.items.map((it) => it.tex), ranges: state.multi.ranges,
      showLabels: state.multi.showLabels, showIntersections: state.multi.showIntersections,
    });
  } else {
    Object.assign(s, {
      exprs: state.exprs, ranges: state.ranges, toggles: state.toggles, showCoords: state.showCoords, derive: state.derive, riemann: state.riemann, secant: state.secant, field: state.field,
      color: state.color[isSurfaceMode(state.mode) ? 'surface' : 'curve'],
    });
  }
  return s;
}

async function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (restoring) return;
  const hash = `#s=${await encodeShare(pack(currentShare()))}`;
  if (hash !== location.hash) history.replaceState(null, '', hash);
  savedHash = location.hash;
}
// 播放参数、拖动视角时会频繁调用，攒一下再写
function scheduleSave() {
  if (restoring) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 400);
}

// 按网址里的状态还原；网址里没有或读不出来时返回 false
async function restoreFromHash() {
  const m = /^#s=(.+)$/.exec(location.hash);
  if (!m) return false;
  const s = unpack(await decodeShare(m[1]), LAYOUT);
  if (!s) { toast('链接里的图形数据读不出来（可能复制得不完整），先显示默认示例。'); return false; }
  restoring = true;
  try { applyShare(s); } finally { restoring = false; }
  savedHash = location.hash;
  return true;
}

function applyShare(s) {
  stopPlay();
  if (typeof s.uniform === 'boolean') state.uniform[s.mode] = s.uniform;
  if (s.mode === 'multi') {
    const M = state.multi;
    M.ranges = s.ranges.map((r) => [...r]);
    multiRangeEls.forEach((el, i) => { el.inputs[0].value = M.ranges[i][0]; el.inputs[1].value = M.ranges[i][1]; });
    M.params = s.params;
    M.sliders = s.sliders;
    M.showLabels = s.showLabels;
    $('#multi-labels').checked = s.showLabels;
    M.showIntersections = s.showIntersections;
    $('#multi-cross').checked = s.showIntersections;
    M.items = [];
    const bad = [];
    for (const tex of s.equations) {
      try { addMultiItem(tex); } catch { bad.push(tex); }
    }
    renderMultiList();
    if (bad.length) toast(`链接里有 ${bad.length} 个方程无法识别，已跳过。`);
    setMode('multi');
  } else {
    Object.assign(state.toggles, s.toggles);
    state.showCoords = s.showCoords;
    syncToggles();
    Object.assign(state.derive, s.derive);
    syncDerive();
    if (s.riemann) Object.assign(state.riemann, s.riemann);
    syncRiemann();
    if (s.secant) Object.assign(state.secant, s.secant);
    syncSecant();
    if (s.field) Object.assign(state.field, s.field);
    syncField();
    const kind = isSurfaceMode(s.mode) ? 'surface' : 'curve';
    if (s.color && COLOR_OPTIONS[kind].some(([v]) => v === s.color)) state.color[kind] = s.color;
    setMode(s.mode, { exprs: s.exprs, ranges: s.ranges, params: s.params, sliders: s.sliders });
  }
  if (s.camera) viewer.setView(s.camera);
}

async function copyLink() {
  await saveNow();
  const url = location.href;
  try {
    await navigator.clipboard.writeText(url);
    toast('链接已复制。打开它会看到和现在一样的图形、参数和视角。');
  } catch {
    window.prompt('复制下面的链接：', url);
  }
}

// ---------- 提示条 ----------

let toastTimer = null;
function toast(text, ms = 3200) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}

// ---------- 连续输入方程 ----------

let multiField;
let multiSeq = 0;
let multiTimer = null;
const multiRangeEls = [];

// 把已提交的方程全部画在同一张图里。只要有一个方程是曲面，整张图就是三维的，
// 这时只含 x、y 的方程画成柱面。only：只给这几个方程播放绘制动画。
function updateMulti({ resetCamera = false, animate = false, only = null } = {}) {
  scheduleSave();
  const M = state.multi;
  const dims = M.items.some((it) => it.needs3d) ? 3 : 2;
  multiRangeEls[2].row.hidden = dims === 2;
  let failed = false;
  const ranges = M.ranges.slice(0, dims).map(([a, b], i) => {
    const errEl = multiRangeEls[i].err;
    try {
      const lo = evalConstant(a);
      const hi = evalConstant(b);
      if (!(lo < hi)) throw new Error('左端点要小于右端点');
      errEl.textContent = '';
      return [lo, hi];
    } catch (e) {
      errEl.textContent = e.message;
      failed = true;
      return null;
    }
  });
  if (failed) return false;

  const names = [...new Set(M.items.flatMap((it) => it.params))].sort();
  for (const n of names) if (!(n in state.params)) state.params[n] = 1;
  renderParams(names);

  // 直线不经过填写的范围时（如 x-5=y-6=z+9 离原点较远），把范围扩大到能看见它
  let widened = false;
  if (dims === 3) {
    const mid = ranges.map((r) => (r[0] + r[1]) / 2);
    const pad = ranges.map((r) => 0.25 * (r[1] - r[0]));
    for (const it of M.items) {
      const l = it.kind === 'line' && lineOf(it, state.params);
      if (!l) continue;
      // 线上离坐标框中心最近的点
      const t = l.d.reduce((s, q, k) => s + q * (mid[k] - l.p[k]), 0) / l.d.reduce((s, q) => s + q * q, 0);
      l.p.forEach((q, k) => {
        const a = q + l.d[k] * t;
        if (a - pad[k] < ranges[k][0]) { ranges[k][0] = a - pad[k]; widened = true; }
        if (a + pad[k] > ranges[k][1]) { ranges[k][1] = a + pad[k]; widened = true; }
      });
    }
  }
  $('#multi-range-note').textContent = widened
    ? `为了能看到直线，显示范围已自动扩大到 ${['x', 'y', 'z'].map((n, k) => `${n} ∈ [${fmt(ranges[k][0], 3)}, ${fmt(ranges[k][1], 3)}]`).join('，')}。`
    : '';

  const layers = M.items.map((it, i) => {
    // 范围和用到的参数都没变时，不重新计算
    const key = JSON.stringify([dims, ranges, it.params.map((n) => state.params[n])]);
    if (!it.cache || it.cache.key !== key) {
      it.cache = { key, geom: it.test
        ? { region: regionGeometry(it, state.params, ranges) }
        : dims === 2 ? { curve: curveGeometry(it, state.params, ranges) } : surfaceGeometry(it, state.params, ranges) };
    }
    return { color: it.color, tag: it.id, label: M.showLabels ? labelOf(it) : null, labelAt: LABEL_AT[i % LABEL_AT.length], ...it.cache.geom };
  });

  const cross = dims === 2 && M.showIntersections ? multiIntersections(ranges) : [];
  const cross3 = dims === 3 && M.showIntersections ? multiIntersections3(ranges) : [];
  renderIntersections(dims === 3 ? cross3 : cross, dims);
  const size = sizeOf(ranges);
  const markers = dims === 2
    ? cross.flatMap((c) => c.points.map((q) => ({
      p: [q.p[0], q.p[1], 0], name: q.tangent ? '交点（相切）' : '交点', color: CROSS_COLOR, priority: 0, coord: coord(q.p, 2, size),
    })))
    : cross3.flatMap((c) => c.points.map((q) => ({
      p: q.p, name: '交点', color: CROSS_COLOR, priority: 0, coord: coord(q.p, 3, size),
    })));
  const crossLayers = cross3.flatMap((c, k) => c.curves.map((curve, m) => ({
    color: CROSS_COLOR, tag: `cross3-${c.a.id}-${c.b.id}-${m}`, curve,
  })));

  current = null;
  pinned = false;
  viewer.show({
    dims, axisNames: ['x', 'y', dims === 3 ? 'z' : ''],
    bounds: { min: [0, 1, 2].map((k) => (k < dims ? ranges[k][0] : 0)), max: [0, 1, 2].map((k) => (k < dims ? ranges[k][1] : 0)) },
    layers: [...layers, ...crossLayers], markers,
    uniform: state.uniform.multi ?? true, showCoords: state.showCoords,
  }, { resetCamera: resetCamera || lastGood !== 'multi', animate: animate && state.animate, only });
  lastGood = 'multi';
  renderLegend(null);
  return true;
}

// ---- 交点（只对平面曲线） ----

const CROSS_COLOR = '#3b4654';
const crossCache = new Map(); // "idA|idB" → { key, res }；两条曲线都没重算时直接用上次的结果

// 两两求交点。返回 [{ a, b, points, coincident, truncated }]，a、b 是两个方程
function multiIntersections(ranges) {
  const items = state.multi.items;
  const out = [];
  const live = new Set();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a.test || b.test) continue; // 不等式区域不参与求交
      const id = `${a.id}|${b.id}`;
      const key = `${a.cache.key}|${b.cache.key}`;
      live.add(id);
      let hit = crossCache.get(id);
      if (!hit || hit.key !== key) {
        const curve = (it) => ({ F: (x, y) => it.F(x, y, 0, state.params), ...it.cache.geom.curve });
        hit = { key, res: intersectCurves(curve(a), curve(b), ranges) };
        crossCache.set(id, hit);
      }
      out.push({ a, b, ...hit.res });
    }
  }
  for (const id of crossCache.keys()) if (!live.has(id)) crossCache.delete(id);
  return out;
}

const cross3Cache = new Map();

// 三维交线也按方程对缓存，范围或参数变了才重算
function multiIntersections3(ranges) {
  const items = state.multi.items;
  const out = [];
  const live = new Set();
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a.test || b.test) continue;
      const id = `${a.id}|${b.id}`;
      const key = `${a.cache.key}|${b.cache.key}|${JSON.stringify(ranges)}`;
      live.add(id);
      let hit = cross3Cache.get(id);
      if (!hit || hit.key !== key) {
        hit = { key, res: intersect3D([a, b], state.params, ranges)[0] };
        cross3Cache.set(id, hit);
      }
      out.push(hit.res);
    }
  }
  for (const id of cross3Cache.keys()) if (!live.has(id)) cross3Cache.delete(id);
  return out;
}

function renderIntersections(cross, dims) {
  const M = state.multi;
  const box = $('#multi-cross-list');
  box.replaceChildren();
  if (!M.showIntersections) return;
  const note = (t) => box.append(h('p', { class: 'muted small' }, t));
  if (dims === 3) {
    if (M.items.length < 2) { note('至少要有两个方程才有交线。'); return; }
    const dots = (c) => [h('i', { style: `background:${themeCss(c.a.color)}` }), h('i', { style: `background:${themeCss(c.b.color)}` })];
    const list = h('ul', { class: 'cross-list' });
    let any = false;
    for (const c of cross) {
      if (c.unsupported) {
        list.append(h('li', { class: 'cross-note' }, ...dots(c), h('span', {}, '这类方程之间的交线暂不计算')));
        any = true;
        continue;
      }
      if (!c.curves.length && !c.points.length) continue;
      if (c.curves.length) list.append(h('li', {}, ...dots(c), h('span', {}, `${c.curves.length} 条交线`)));
      for (const q of c.points) list.append(h('li', {}, ...dots(c), h('span', {}, `(${q.p.map((v) => fmt(v, 5)).join(', ')})`)));
      any = true;
    }
    if (any) box.append(list);
    else note('在当前范围里没有找到交线或交点。');
    return;
  }
  if (M.items.length < 2) { note('至少要有两个方程才有交点。'); return; }
  const dots = (c) => [h('i', { style: `background:${themeCss(c.a.color)}` }), h('i', { style: `background:${themeCss(c.b.color)}` })];
  const list = h('ul', { class: 'cross-list' });
  let any = false;
  for (const c of cross) {
    if (c.coincident) {
      list.append(h('li', { class: 'cross-note' }, ...dots(c), h('span', {}, '两条曲线（部分）重合，不标交点')));
      any = true;
      continue;
    }
    for (const q of c.points) {
      list.append(h('li', {}, ...dots(c), h('span', {}, `(${fmt(q.p[0], 5)}, ${fmt(q.p[1], 5)})`), h('em', {}, q.tangent ? '相切' : '')));
      any = true;
    }
    if (c.truncated) list.append(h('li', { class: 'cross-note' }, ...dots(c), h('span', {}, '交点太多，只列出前 60 个')));
  }
  if (any) box.append(list);
  else note('在当前范围里没有找到交点。');
}

// 各个方程的标注沿图形错开放
const LABEL_AT = [0.72, 0.3, 0.55, 0.16, 0.86, 0.42, 0.64, 0.24];

// 图上的方程标注（排好版的公式，边框用该方程的颜色）；每个方程只建一次，重画时复用
function labelOf(it) {
  if (!it.labelEl) {
    const mf = new MathfieldElement();
    mf.readOnly = true;
    mf.value = it.display;
    it.labelEl = h('div', { class: 'eq-label' }, mf);
  }
  it.labelEl.firstChild.style.borderColor = themeCss(it.color); // 颜色随主题变
  return it.labelEl;
}

// 识别方程并加到列表里（不重画）；识别不了时抛出带说明的错误
function addMultiItem(tex) {
  const M = state.multi;
  const item = { id: ++multiSeq, tex, ...classifyEquation(tex) };
  if (item.kind === 'line') {
    const P = { ...M.params };
    for (const n of item.params) if (!(n in P)) P[n] = 1;
    if (!lineOf(item, P)) throw new Error('连等式只能表示直线：每一段都要是 x、y、z 的一次式，而且不能互相平行，例如 x-5=y-6=z+9');
  }
  const used = new Set(M.items.map((it) => it.color));
  item.color = MULTI_COLORS.find((c) => !used.has(c)) ?? MULTI_COLORS[M.items.length % MULTI_COLORS.length];
  M.items.push(item);
  return item;
}

function submitMulti() {
  let item;
  try {
    item = addMultiItem(multiField.value.trim());
  } catch (e) {
    $('#multi-err').textContent = e.message;
    return;
  }
  $('#multi-err').textContent = '';
  multiField.value = '';
  renderMultiList();
  updateMulti({ animate: true, only: [item.id] });
}

function removeMulti(list) {
  state.multi.items = state.multi.items.filter((it) => !list.includes(it));
  renderMultiList();
  updateMulti();
}

function renderMultiList() {
  const M = state.multi;
  const box = $('#multi-list');
  box.replaceChildren();
  $('#multi-clear').hidden = !M.items.length;
  if (!M.items.length) {
    box.append(h('p', { class: 'muted small' }, '还没有方程。在上面输入一个，点「提交」或按回车。'));
    return;
  }
  const is3d = M.items.some((it) => it.needs3d);
  const list = h('ul', { class: 'multi-list' });
  for (const it of M.items) {
    const mf = new MathfieldElement();
    mf.readOnly = true;
    mf.value = it.display;
    list.append(h('li', {},
      h('i', { style: `background:${themeCss(it.color)}` }),
      h('div', { class: 'multi-eq' }, mf,
        ...(it.test ? [h('div', { class: 'multi-tag' }, '不等式区域')] : it.kind === 'line' ? [h('div', { class: 'multi-tag' }, '空间直线')] : is3d && !it.needs3d ? [h('div', { class: 'multi-tag' }, '在空间里是柱面')] : [])),
      h('button', { type: 'button', title: '放回输入框修改', onclick: () => { multiField.value = it.tex; removeMulti([it]); multiField.focus(); } }, '编辑'),
      h('button', { type: 'button', title: '从图中删除', 'aria-label': '删除', onclick: () => removeMulti([it]) }, '×')));
  }
  box.append(list);
}

function initMulti() {
  multiField = new MathfieldElement();
  multiField.mathVirtualKeyboardPolicy = 'manual';
  multiField.setAttribute('aria-label', '方程');
  multiField.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submitMulti(); } }, true);
  multiField.addEventListener('input', () => { $('#multi-err').textContent = ''; });
  $('#multi-field').append(multiField);
  $('#multi-submit').addEventListener('click', submitMulti);
  $('#multi-clear').addEventListener('click', () => removeMulti(state.multi.items));
  $('#multi-labels').addEventListener('change', (e) => { state.multi.showLabels = e.target.checked; updateMulti(); });
  $('#multi-cross').addEventListener('change', (e) => { state.multi.showIntersections = e.target.checked; updateMulti(); });

  // 不等式快捷插入
  const ineqExamples = ['x^2+y^2<4', 'x^2+y^2>1', 'y\\leq x^2', 'x+y\\leq 3'];
  $('#multi-ineq').replaceChildren(...ineqExamples.map((tex) => h('button', {
    type: 'button', class: 'chip', title: tex,
    onclick: () => { multiField.value = tex; multiField.focus(); },
  }, tex.replace(/\\/g, ''))));


  const rbox = $('#multi-ranges');
  ['x', 'y', 'z'].forEach((name, i) => {
    const err = h('div', { class: 'err' });
    const mk = (j) => h('input', {
      type: 'text', value: state.multi.ranges[i][j], spellcheck: 'false',
      oninput: (e) => {
        state.multi.ranges[i][j] = e.target.value;
        clearTimeout(multiTimer);
        multiTimer = setTimeout(() => updateMulti(), 160);
      },
    });
    const inputs = [mk(0), mk(1)];
    const row = h('div', { class: 'range' }, h('span', {}, `${name} ∈ [`), inputs[0], h('span', {}, ','), inputs[1], h('span', {}, ']'));
    rbox.append(row, err);
    multiRangeEls.push({ row, err, inputs });
  });
  renderMultiList();
}

// ---------- 悬停 ----------

function showDetail(param, pin) {
  if (!current) return;
  const d = param == null ? null : current.detailAt(param);
  if (!d) { viewer.setHover(null); renderReadout(null); return; }
  viewer.setHover(d.hover);
  renderReadout(d.rows, pin);
}

function onPick(pick, click) {
  if (!current) return;
  // 斜率场：点击坐标图上一点，作为初值加/删积分曲线
  if (state.mode === 'field' && click) {
    if (pick && pick.kind === 'point') toggleFieldDrop(pick.point);
    return;
  }
  if (click) {
    if (pinned) { pinned = false; showDetail(pick ? current.pickToParam(pick) : null, false); }
    else if (pick) { pinned = true; showDetail(current.pickToParam(pick), true); }
    return;
  }
  if (pinned) return;
  showDetail(pick ? current.pickToParam(pick) : null, false);
}

// 初值点：离已有 drop 很近就删掉，否则加一个
function toggleFieldDrop(pt) {
  const drops = state.field.drops;
  const near = drops.findIndex(([x, y]) => Math.hypot(x - pt[0], y - pt[1]) < 0.12);
  if (near >= 0) drops.splice(near, 1);
  else drops.push([pt[0], pt[1]]);
  update();
}

// ---------- 导出图片 ----------

const stamp = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

function makeImage() {
  const scale = Number($('#export-scale').value) || 2;
  const transparent = $('#export-transparent').checked;
  return snapshot(viewer, [viewer.labels.domElement, $('#legend')], { scale, transparent });
}

function initExport() {
  const btn = $('#export');
  const menu = $('#export-menu');
  const open = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', String(on)); };
  btn.addEventListener('click', () => open(menu.hidden));
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { open(false); btn.focus(); } });

  const canCopy = typeof ClipboardItem === 'function' && navigator.clipboard && typeof navigator.clipboard.write === 'function';
  $('#export-copy').hidden = !canCopy;

  const busy = (on) => menu.querySelectorAll('button').forEach((b) => { b.disabled = on; });
  const done = (r, what) => {
    open(false);
    toast(r.labelsMissing ? `${what}，但这个浏览器不支持把文字标注画进图片，图片里只有图形。` : `${what}。`);
  };

  $('#export-download').addEventListener('click', async () => {
    busy(true);
    try {
      const r = await makeImage();
      const url = URL.createObjectURL(r.blob);
      const a = h('a', { href: url, download: `math-viz-${state.mode}-${stamp()}.png` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      done(r, '图片已下载');
    } catch (e) {
      console.error(e);
      toast(`导出失败：${e.message}`);
    } finally { busy(false); }
  });

  $('#export-copy').addEventListener('click', async () => {
    busy(true);
    let r;
    try {
      // 要在点击的同一时刻调用 clipboard.write（Safari 的要求），图片内容随后再给
      const blob = makeImage().then((x) => { r = x; return x.blob; });
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      done(r, '图片已复制，可以直接粘贴到讲义或幻灯片里');
    } catch (e) {
      console.error(e);
      toast(`复制失败：${e.message}。可以改用“下载 PNG”。`);
    } finally { busy(false); }
  });
}

// ---------- 界面 ----------

function renderReadout(rows, pin = false) {
  const el = $('#readout');
  el.replaceChildren();
  if (!rows) {
    el.append(h('div', { class: 'readout-empty' }, current && current.model.curve ? '把鼠标移到曲线上，查看该点的切线、法线、曲率和曲率圆' : '把鼠标移到曲面上，查看该点的法向量、切平面和曲率'));
    return;
  }
  const table = h('table');
  for (const [k, v] of rows) table.append(h('tr', {}, h('th', {}, k), h('td', {}, v)));
  el.append(table, h('div', { class: 'readout-hint' }, pin ? '已固定 · 再点一下取消' : '点击可固定这个点'));
  if (current && !current.model.uniform) el.append(h('div', { class: 'readout-hint' }, '各轴比例不同，垂直关系在图上会变形；勾选“相同比例”可还原'));
}

function renderGeometry(rows) {
  const box = $('#geometry');
  box.replaceChildren();
  $('#geometry-section').hidden = !(rows && rows.length);
  if (!rows || !rows.length) return;
  const table = h('table', { class: 'geo' });
  for (const [k, v] of rows) table.append(h('tr', {}, h('th', {}, k), h('td', {}, v)));
  box.append(table);
}

function renderLegend(legend) {
  const el = $('#legend');
  el.replaceChildren();
  el.hidden = !legend;
  if (!legend) return;
  el.append(
    h('div', { class: 'legend-title' }, legend.title),
    h('div', { class: 'legend-bar', style: `background: linear-gradient(to right, ${legend.stops.join(',')})` }),
    h('div', { class: 'legend-ends' }, h('span', {}, legend.min), h('span', {}, legend.max)),
  );
}

function renderFeatureList(built) {
  const el = $('#features');
  el.replaceChildren();
  const dims = built.model.dims;
  const shown = built.features.filter((f) => state.toggles[FEATURES[f.type].group]);
  if (built.note) el.append(h('p', { class: 'note' }, built.note));
  if (!shown.length) {
    el.append(h('p', { class: 'muted' }, built.model.mesh || state.mode === 'surf'
      ? '这类曲面不标注特征点，可以用曲率着色和鼠标悬停查看各点的曲率。'
      : '当前范围内没有找到要标注的特征点。'));
    return;
  }
  const list = h('ul', { class: 'feat-list' });
  for (const f of shown) {
    const meta = FEATURES[f.type];
    let extra = '';
    if (f.type === 'kmax' || f.type === 'kmin') extra = `κ = ${fmt(Math.abs(f.k), 4)}`;
    list.append(h('li', f.fixed ? { class: 'fixed' } : {
      onclick: () => { pinned = true; showDetail(built.featureParam(f), true); },
      title: '点击在图上定位',
    },
    h('i', { style: `background:${themeCss(meta.color)}` }),
    h('b', {}, (f.label ?? meta.name) + (f.atEnd ? '（端点）' : f.onEdge ? '（边界）' : '')),
    h('span', {}, coord(f.p, dims, built.size)),
    h('em', {}, extra)));
  }
  el.append(list);
}

// ---------- 参数滑块 ----------

let paramNames = '';
const paramEls = new Map(); // 名称 → { slider, value, play }
const playing = new Map(); // 正在播放的参数：名称 → { raw, dir }
let playRaf = 0;
let playLast = 0;

const redraw = () => (state.mode === 'multi' ? updateMulti() : update());
const specOf = (n) => state.sliders[n] ?? SLIDER_DEFAULT;
// 滑块设置算成数值；设置不合法时用默认值
function sliderOf(n) {
  try { return resolveSlider(specOf(n)); } catch { return resolveSlider(SLIDER_DEFAULT); }
}
// 输入框里显示的数值：普通的十进制写法，能被原样读回
const plain = (v) => String(Number(v.toPrecision(6)));

// 把滑块、数值框和播放按钮同步到当前状态
function syncParamEl(n) {
  const el = paramEls.get(n);
  if (!el) return;
  const r = sliderOf(n);
  Object.assign(el.slider, { min: String(r.min), max: String(r.max), step: String(r.step) });
  el.slider.value = String(state.params[n]);
  if (document.activeElement !== el.value) el.value.value = plain(state.params[n]);
  const on = playing.has(n);
  el.play.textContent = on ? '❚❚' : '▶';
  el.play.title = on ? `暂停 ${n}` : `让 ${n} 在范围内来回变化`;
  el.play.setAttribute('aria-label', el.play.title);
  el.play.classList.toggle('on', on);
}

function stopPlay(n = null) {
  if (n == null) playing.clear(); else playing.delete(n);
  for (const k of paramEls.keys()) syncParamEl(k);
  if (!playing.size && playRaf) { cancelAnimationFrame(playRaf); playRaf = 0; }
}

function togglePlay(n) {
  if (playing.has(n)) { stopPlay(n); return; }
  const r = sliderOf(n);
  const v = state.params[n];
  playing.set(n, { raw: v, dir: v >= r.max ? -1 : 1 });
  syncParamEl(n);
  if (!playRaf) { playLast = performance.now(); playRaf = requestAnimationFrame(playTick); }
}

function playTick(now) {
  // 一帧最多按 0.1 秒算：重画很慢时放慢播放，而不是跳过中间的值
  const dt = Math.min(0.1, (now - playLast) / 1000);
  playLast = now;
  let changed = false;
  for (const [n, p] of playing) {
    const r = sliderOf(n);
    advance(p, dt, r);
    const v = snap(p.raw, r);
    if (v !== state.params[n]) { state.params[n] = v; syncParamEl(n); changed = true; }
  }
  if (changed) redraw();
  playRaf = playing.size ? requestAnimationFrame(playTick) : 0;
}

function setParam(n, v) {
  state.params[n] = v;
  syncParamEl(n);
  redraw();
}

// 改滑块设置；当前值不在新范围里时拉回范围内
function setSlider(n, key, value, errEl) {
  const spec = { ...specOf(n), [key]: value };
  try {
    const r = resolveSlider(spec);
    errEl.textContent = '';
    if (isDefaultSlider(spec)) delete state.sliders[n]; else state.sliders[n] = spec;
    const p = playing.get(n);
    if (p) p.raw = Math.min(r.max, Math.max(r.min, p.raw));
    setParam(n, snap(state.params[n], r));
  } catch (e) {
    errEl.textContent = e.message;
  }
}

function renderParams(names) {
  const key = names.join(',');
  const box = $('#params');
  if (key === paramNames) return;
  paramNames = key;
  for (const n of [...playing.keys()]) if (!names.includes(n)) playing.delete(n);
  box.replaceChildren();
  paramEls.clear();
  $('#params-section').hidden = !names.length;
  for (const n of names) {
    // 新出现的参数：值要在滑块范围里
    const r = sliderOf(n);
    if (state.params[n] < r.min || state.params[n] > r.max) state.params[n] = snap(state.params[n], r);
    const err = h('div', { class: 'err' });
    const slider = h('input', {
      type: 'range', 'aria-label': `参数 ${n}`,
      oninput: (e) => { stopPlay(n); setParam(n, Number(e.target.value)); },
    });
    // 直接输入数值（可以写 pi/2 这样的式子）；超出范围时把范围扩大到包含它
    const value = h('input', {
      type: 'text', class: 'param-value', spellcheck: 'false', 'aria-label': `${n} 的值`,
      onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
      onchange: (e) => {
        let v;
        try { v = evalConstant(e.target.value); } catch (ex) { err.textContent = ex.message; return; }
        err.textContent = '';
        stopPlay(n);
        const cur = sliderOf(n);
        if (v < cur.min || v > cur.max) {
          state.sliders[n] = { ...specOf(n), ...(v < cur.min ? { min: plain(v) } : { max: plain(v) }) };
          renderCfg();
        }
        setParam(n, v);
      },
    });
    const play = h('button', { type: 'button', class: 'param-play', onclick: () => togglePlay(n) });

    // 设置：范围、步长、播放速度
    const cfg = h('div', { class: 'param-cfg', hidden: true });
    const cfgInput = (k, label, width) => h('label', {}, label, h('input', {
      type: 'text', spellcheck: 'false', value: specOf(n)[k], style: `width:${width}em`,
      oninput: (e) => setSlider(n, k, e.target.value, err),
    }));
    const renderCfg = () => {
      const speed = h('select', { 'aria-label': '播放速度', onchange: (e) => setSlider(n, 'period', Number(e.target.value), err) },
        ...PERIODS.map(([sec, t]) => h('option', { value: String(sec) }, t)));
      speed.value = String(specOf(n).period);
      cfg.replaceChildren(cfgInput('min', '从', 4.2), cfgInput('max', '到', 4.2), cfgInput('step', '步长', 3.6),
        h('label', {}, '速度', speed));
    };
    renderCfg();
    const gear = h('button', {
      type: 'button', class: 'param-gear', title: `设置 ${n} 的范围、步长和播放速度`, 'aria-label': `设置 ${n}`, 'aria-expanded': 'false',
      onclick: () => { cfg.hidden = !cfg.hidden; gear.setAttribute('aria-expanded', String(!cfg.hidden)); gear.classList.toggle('on', !cfg.hidden); },
    }, '⚙');

    box.append(h('div', { class: 'param' },
      h('div', { class: 'param-main' }, h('span', {}, `${n} =`), slider, value, play, gear), cfg, err));
    paramEls.set(n, { slider, value, play });
    syncParamEl(n);
  }
}

function renderFields() {
  const mode = MODES[state.mode];
  const box = $('#fields');
  box.replaceChildren();
  fieldEls.length = 0;
  mode.fields.forEach((f, i) => {
    const mf = new MathfieldElement();
    mf.mathVirtualKeyboardPolicy = 'manual';
    mf.value = state.exprs[i];
    const raw = h('input', { class: 'tex', type: 'text', spellcheck: 'false', value: state.exprs[i], 'aria-label': `${f.label} 的 TeX 源码` });
    const err = h('div', { class: 'err' });
    mf.addEventListener('input', () => { state.exprs[i] = mf.value; raw.value = mf.value; scheduleUpdate(); });
    raw.addEventListener('input', () => {
      state.exprs[i] = raw.value;
      mf.setValue(raw.value, { silenceNotifications: true });
      scheduleUpdate();
    });
    box.append(h('div', { class: 'field' }, h('div', { class: 'field-row' }, h('span', { class: mode.equation ? 'field-label plain' : 'field-label' }, f.label), mf), raw, err));
    fieldEls.push({ mf, raw, err });
  });

  const rbox = $('#ranges');
  rbox.replaceChildren();
  rangeEls.length = 0;
  mode.ranges.forEach((r, i) => {
    const err = h('div', { class: 'err' });
    const mk = (j) => h('input', {
      type: 'text', value: state.ranges[i][j], spellcheck: 'false',
      oninput: (e) => { state.ranges[i][j] = e.target.value; scheduleUpdate(); },
    });
    rbox.append(h('div', { class: 'range' }, h('span', {}, `${r.label} ∈ [`), mk(0), h('span', {}, ','), mk(1), h('span', {}, ']')), err);
    rangeEls.push({ err });
  });
}

// 示例里的滑块设置写成 [最小值, 最大值, 步长, 单程秒数（可省略）]
const presetSliders = (sl = {}) => Object.fromEntries(Object.entries(sl).map(
  ([n, [min, max, step, period = SLIDER_DEFAULT.period]]) => [n, { min, max, step, period }]));

function loadState({ exprs, ranges, params = {}, sliders = {} }) {
  stopPlay();
  state.exprs = [...exprs];
  state.ranges = ranges.map((r) => [...r]);
  state.params = { ...params };
  state.sliders = { ...sliders };
  paramNames = '\u0000';
  renderFields();
  syncPresetSelect();
  update({ resetCamera: true, animate: true });
}

function loadPreset(index) {
  const p = PRESETS[state.mode][index];
  loadState({ exprs: p.exprs, ranges: p.ranges, params: p.params, sliders: presetSliders(p.sliders) });
}

// “示例”下拉框显示当前公式对应的示例；公式或区间改过了就显示“自定义”
function syncPresetSelect() {
  if (state.mode === 'multi') return;
  const sel = $('#preset');
  const i = PRESETS[state.mode].findIndex((p) => p.exprs.every((e, k) => e === state.exprs[k])
    && p.ranges.every((r, k) => r[0] === state.ranges[k][0] && r[1] === state.ranges[k][1]));
  sel.querySelector('option[value="custom"]').hidden = i >= 0;
  sel.value = i >= 0 ? String(i) : 'custom';
}

const COLOR_OPTIONS = {
  surface: [['height', '按高度'], ['K', '按高斯曲率 K'], ['H', '按平均曲率 H']],
  curve: [['plain', '单色'], ['curvature', '按曲率大小']],
};

// preset：要显示的公式、区间、参数（从链接还原时用）；不传就显示该类型的第一个示例
function setMode(mode, preset = null) {
  stopPlay();
  state.mode = mode;
  document.querySelectorAll('#modes button').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
  $('#app').classList.toggle('multi', mode === 'multi');
  if (mode === 'multi') {
    clearTimeout(timer);
    $('#uniform').checked = state.uniform.multi ?? true;
    state.params = state.multi.params;
    state.sliders = state.multi.sliders;
    paramNames = '\u0000';
    viewer.setHover(null);
    updateMulti({ resetCamera: true, animate: true });
    return;
  }
  const sel = $('#preset');
  sel.replaceChildren(...PRESETS[mode].map((p, i) => h('option', { value: String(i) }, p.name)),
    h('option', { value: 'custom', disabled: true }, '自定义'));
  const isSurface = isSurfaceMode(mode);
  const cs = $('#color');
  cs.replaceChildren(...COLOR_OPTIONS[isSurface ? 'surface' : 'curve'].map(([v, t]) => h('option', { value: v }, t)));
  cs.value = isSurface ? state.color.surface : state.color.curve;
  $('#uniform').checked = state.uniform[mode] ?? MODES[mode].uniform;
  $('#derive').hidden = mode !== 'fx';
  $('#riemann-row').hidden = mode !== 'fx';
  $('#secant-row').hidden = mode !== 'fx';
  $('#field-clear').hidden = mode !== 'field';
  if (preset) loadState(preset); else loadPreset(0);
}

// “同时画”导函数、原函数的复选框和下限输入框
function syncDerive() {
  const D = state.derive;
  $('#derive-d1').checked = D.d1;
  $('#derive-d2').checked = D.d2;
  $('#derive-int').checked = D.int;
  $('#derive-a').value = D.a;
  $('#derive-a-row').hidden = !D.int;
  if (!D.int) $('#derive-err').textContent = '';
}

function initDerive() {
  for (const k of ['d1', 'd2', 'int']) {
    $(`#derive-${k}`).addEventListener('change', (e) => { state.derive[k] = e.target.checked; syncDerive(); update({ animate: e.target.checked, only: [k] }); });
  }
  $('#derive-a').addEventListener('input', (e) => { state.derive.a = e.target.value; clearTimeout(timer); timer = setTimeout(() => update(), 200); });
  syncDerive();

  $('#riemann-on').addEventListener('change', (e) => { state.riemann.on = e.target.checked; syncRiemann(); update(); });
  $('#riemann-shadow').addEventListener('change', (e) => { state.riemann.shadow = e.target.checked; syncRiemann(); update(); });
  $('#riemann-mode').addEventListener('change', (e) => { state.riemann.mode = e.target.value; syncRiemann(); update(); });
  $('#riemann-n').addEventListener('change', (e) => {
    const v = Math.round(evalConstantSafe(e.target.value, state.riemann.n));
    state.riemann.n = Math.max(1, Math.min(200, v));
    syncRiemann(); update();
  });

  $('#secant-on').addEventListener('change', (e) => { state.secant.on = e.target.checked; syncSecant(); update(); });
  $('#secant-a').addEventListener('change', (e) => { state.secant.a = evalConstantSafe(e.target.value, state.secant.a); syncSecant(); update(); });
  $('#secant-h').addEventListener('change', (e) => { state.secant.h = evalConstantSafe(e.target.value, state.secant.h); syncSecant(); update(); });
  syncSecant();
}

function syncSecant() {
  const S = state.secant;
  $('#secant-on').checked = S.on;
  $('#secant-a').value = String(S.a);
  $('#secant-h').value = String(S.h);
  $('#secant-row').style.opacity = S.on ? '' : '0.55';
}

function syncField() {
  // 斜率场的初值点随图保存；表达式本身在 state.exprs 里
  if (!Array.isArray(state.field.drops)) state.field.drops = [];
}

function evalConstantSafe(src, fallback) {
  try { return evalConstant(src); } catch { return fallback; }
}

function syncRiemann() {
  const R = state.riemann;
  $('#riemann-on').checked = R.on;
  $('#riemann-shadow').checked = R.shadow;
  $('#riemann-mode').value = R.mode;
  $('#riemann-n').value = String(R.n);
  $('#riemann-row').style.opacity = R.on ? '' : '0.55';
}

const toggleEls = {}; // 开关名 → 复选框；showCoords 也在里面
function syncToggles() {
  for (const [k, el] of Object.entries(toggleEls)) el.checked = k === 'showCoords' ? state.showCoords : state.toggles[k];
}

async function init() {
  viewer = new Viewer($('#view'), { onPick, onView: scheduleSave });

  const modes = $('#modes');
  let group = '';
  for (const [key, m] of Object.entries(MODES)) {
    if (m.group !== group) { group = m.group; modes.append(h('div', { class: 'mode-group' }, group)); }
    modes.append(h('button', { type: 'button', 'data-mode': key, onclick: () => setMode(key) }, m.label));
  }

  modes.append(h('div', { class: 'mode-group' }, '多个方程'),
    h('button', { type: 'button', class: 'wide', 'data-mode': 'multi', onclick: () => setMode('multi') }, '连续输入方程'));
  initMulti();

  $('#preset').addEventListener('change', (e) => loadPreset(Number(e.target.value)));

  const toggles = $('#toggles');
  for (const t of TOGGLES) {
    toggleEls[t.key] = h('input', { type: 'checkbox', checked: true, onchange: (e) => { state.toggles[t.key] = e.target.checked; update(); } });
    toggles.append(h('label', { class: 'check' }, toggleEls[t.key], t.label));
  }
  toggleEls.showCoords = h('input', { type: 'checkbox', checked: true, onchange: (e) => { state.showCoords = e.target.checked; update(); } });
  toggles.append(h('label', { class: 'check' }, toggleEls.showCoords, '标注里显示坐标'));

  $('#color').addEventListener('change', (e) => {
    const isSurface = isSurfaceMode(state.mode);
    state.color[isSurface ? 'surface' : 'curve'] = e.target.value;
    update();
  });
  $('#animate').checked = state.animate;
  $('#animate').addEventListener('change', (e) => { state.animate = e.target.checked; if (state.animate) viewer.play(); });
  $('#replay').addEventListener('click', () => viewer.play());
  $('#uniform').addEventListener('change', (e) => { state.uniform[state.mode] = e.target.checked; update({ resetCamera: true }); });
  $('#reset').addEventListener('click', () => { viewer.resetCamera(); scheduleSave(); });
  $('#copy-link').addEventListener('click', copyLink);
  initExport();
  initDerive();
  $('#field-clear-btn').addEventListener('click', () => { state.field.drops = []; update(); });
  $('#fullscreen').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else $('#stage').requestFullscreen();
  });

  // 左侧工具栏：点击按钮切换隐藏/显示，状态记在本地
  const app = $('#app');
  const panelBtn = $('#toggle-panel');
  let panelHidden = false;
  try { panelHidden = localStorage.getItem('panel-hidden') === '1'; } catch { /* 存不了就默认显示 */ }
  const setPanel = (hidden) => {
    panelHidden = hidden;
    app.classList.toggle('panel-hidden', hidden);
    panelBtn.setAttribute('aria-expanded', String(!hidden));
    panelBtn.setAttribute('aria-label', hidden ? '显示左侧工具栏' : '隐藏左侧工具栏');
    panelBtn.title = hidden ? '显示左侧工具栏' : '隐藏左侧工具栏';
    try { localStorage.setItem('panel-hidden', hidden ? '1' : '0'); } catch { /* 忽略 */ }
  };
  setPanel(panelHidden);
  panelBtn.addEventListener('click', () => setPanel(!panelHidden));

  // 主题：index.html 里已按上次的选择（没有就跟随系统）设好 data-theme
  const root = document.documentElement;
  const applyTheme = (name) => {
    root.dataset.theme = name;
    viewer.setTheme(name === 'dark');
    $('#theme').textContent = name === 'dark' ? '浅色模式' : '深色模式';
  };
  applyTheme(root.dataset.theme === 'dark' ? 'dark' : 'light');
  $('#theme').addEventListener('click', () => {
    const name = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', name); } catch { /* 存不了就只在本次生效 */ }
    applyTheme(name);
    update();
    renderMultiList();
  });

  // 在同一个标签页里打开了另一个分享链接（只有 # 后面变了，页面不会重新加载）
  window.addEventListener('hashchange', () => { if (location.hash !== savedHash) restoreFromHash(); });
  if (!(await restoreFromHash())) setMode('fx');
}

init();
