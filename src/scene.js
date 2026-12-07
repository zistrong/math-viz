// three.js 场景：坐标轴、曲线、曲面、特征点标注、悬停辅助图形。
// 数学坐标 (x,y,z) → 场景坐标：二维 (x,y,0)；三维 (x,z,-y)，让数学里的 z 轴朝上。

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';

const MULTI_FALLBACK = ['#1d5fd1', '#e8590c', '#2f9e44', '#c2255c', '#7048e8'];

// 颜色渐变：返回 t∈[0,1] → [r,g,b]（线性色彩空间，可直接写进顶点颜色）
export function ramp(stops) {
  const cols = stops.map((s) => new THREE.Color(s));
  return (t) => {
    if (!(t >= 0)) t = 0;
    if (t > 1) t = 1;
    const x = t * (cols.length - 1);
    const i = Math.min(cols.length - 2, Math.floor(x));
    const f = x - i;
    const a = cols[i];
    const b = cols[i + 1];
    return [a.r + (b.r - a.r) * f, a.g + (b.g - a.g) * f, a.b + (b.b - a.b) * f];
  };
}

export function niceTicks(min, max, count) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / mag;
  const step = (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
  const out = [];
  for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) out.push(k * step);
  return out;
}

export function fmtTick(v) {
  if (Math.abs(v) < 1e-12) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) return v.toExponential(1).replace('e+', 'e');
  return String(parseFloat(v.toPrecision(6)));
}

// 浅色 / 深色两套场景配色
const THEMES = {
  light: { bg: 0xffffff, grid: 0xe2e6eb, frame: 0xb6bdc7, axis: 0x39424e },
  dark: { bg: 0x14171b, grid: 0x2a3038, frame: 0x4a5361, axis: 0xc3cad4 },
};
let dark = false;
let theme = THEMES.light;

// 深色背景上，把偏暗的颜色提亮（色相、饱和度不变），浅色主题下原样返回
export function themeColor(c) {
  const col = new THREE.Color(c);
  if (dark) {
    const hsl = col.getHSL({}, THREE.SRGBColorSpace);
    if (hsl.l < 0.5) col.setHSL(hsl.h, hsl.s, 0.5 + (0.5 - hsl.l) * 0.4, THREE.SRGBColorSpace);
  }
  return col;
}
export const themeCss = (c) => `#${themeColor(c).getHexString()}`;
const CURVE_W = 3.6; // 曲线线宽（像素）
const DOT_R = CURVE_W; // 圆点直径是曲线线宽的 2 倍；带 screen 标记的物体，几何尺寸以像素为单位

export class Viewer {
  // onView：用户转动、缩放、平移视角后调用（用来把视角写进网址）
  constructor(el, { onPick, onView = () => {} }) {
    this.el = el;
    this.onPick = onPick;

    // alpha：导出透明背景的图片时要用
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(theme.bg);
    this.renderer.localClippingEnabled = true;
    el.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'label-layer';
    el.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.05, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 150;
    this.controls.addEventListener('change', () => { this.dirty = true; if (this.userMoved) onView(); });
    // 用户动过视角后，分享链接里才记下视角；否则打开链接时按对方的窗口大小重新取景
    this.userMoved = false;
    this.controls.addEventListener('start', () => { this.userMoved = true; });
    this.featLabels = [];
    this.dirty = false;
    this.frame = 0;
    this._v = new THREE.Vector3();

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    this.light = new THREE.DirectionalLight(0xffffff, 1.6);
    this.scene.add(this.light);

    this.axesGroup = new THREE.Group();
    this.plotGroup = new THREE.Group();
    this.markerGroup = new THREE.Group();
    this.hoverGroup = new THREE.Group();
    this.scene.add(this.axesGroup, this.plotGroup, this.markerGroup, this.hoverGroup);

    this.model = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = null;
    this.pickQueued = false;
    this.down = null;

    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', (e) => {
      this.pointer = { x: e.offsetX, y: e.offsetY, buttons: e.buttons };
      if (!this.pickQueued) {
        this.pickQueued = true;
        requestAnimationFrame(() => { this.pickQueued = false; this.pick(false); });
      }
    });
    dom.addEventListener('pointerleave', () => { this.pointer = null; this.onPick(null, false); });
    dom.addEventListener('pointerdown', (e) => { this.down = { x: e.offsetX, y: e.offsetY }; });
    dom.addEventListener('pointerup', (e) => {
      const d = this.down;
      this.down = null;
      if (d && Math.hypot(e.offsetX - d.x, e.offsetY - d.y) < 5) {
        this.pointer = { x: e.offsetX, y: e.offsetY, buttons: 0 };
        this.pick(true);
      }
    });

    new ResizeObserver(() => this.resize()).observe(el);
    this.resize();
    const loop = () => {
      requestAnimationFrame(loop);
      this.controls.update();
      if (this.anim) this.stepAnim(performance.now());
      this.fitScreen();
      this.light.position.copy(this.camera.position);
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
      this.frame++;
      if (this.dirty && this.frame % 3 === 0) { this.dirty = false; this.declutter(); }
    };
    loop();
  }

  // 只换配色；已经画出来的图形要由调用方重画一遍
  setTheme(isDark) {
    dark = isDark;
    theme = isDark ? THEMES.dark : THEMES.light;
    this.renderer.setClearColor(theme.bg);
  }

  resize() {
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // 圆点、箭头这类标记的几何尺寸以像素为单位：按到相机的距离换算成场景长度，放大缩小视图时屏幕上大小不变
  fitScreen() {
    const cam = this.camera.position;
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / (this.el.clientHeight || 1);
    const fit = (o) => { if (o.userData.screen) o.scale.setScalar(o.getWorldPosition(this._v).distanceTo(cam) * perPx); };
    this.markerGroup.children.forEach(fit);
    this.hoverGroup.children.forEach(fit);
    this.plotGroup.children.forEach(fit);
  }

  clear(group) {
    group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
      if (o.isCSS2DObject && o.element.parentNode) o.element.parentNode.removeChild(o.element);
    });
    group.clear();
  }

  // ---- 坐标变换 ----

  setFrame(model) {
    const { min, max } = model.bounds;
    const size = [0, 1, 2].map((k) => Math.max(max[k] - min[k], 1e-12));
    const center = [0, 1, 2].map((k) => (max[k] + min[k]) / 2);
    let s;
    if (model.dims === 2) {
      if (model.uniform) { const u = Math.min(10 / size[0], 6.4 / size[1]); s = [u, u, 1]; }
      else s = [10 / size[0], 6.4 / size[1], 1];
    } else if (model.uniform) {
      const u = 10 / Math.max(size[0], size[1], size[2]);
      s = [u, u, u];
    } else s = [10 / size[0], 10 / size[1], 6.5 / size[2]];
    this.tf = { s, center, dims: model.dims, min, max };
  }

  toWorld(p, out = new THREE.Vector3()) {
    const { s, center, dims } = this.tf;
    const x = (p[0] - center[0]) * s[0];
    const y = (p[1] - center[1]) * s[1];
    if (dims === 2) return out.set(x, y, 0);
    return out.set(x, (p[2] - center[2]) * s[2], -y);
  }

  fromWorld(w) {
    const { s, center, dims } = this.tf;
    if (dims === 2) return [w.x / s[0] + center[0], w.y / s[1] + center[1], 0];
    return [w.x / s[0] + center[0], -w.z / s[1] + center[1], w.y / s[2] + center[2]];
  }

  dirToWorld(d, out = new THREE.Vector3()) {
    const { s, dims } = this.tf;
    if (dims === 2) out.set(d[0] * s[0], d[1] * s[1], 0);
    else out.set(d[0] * s[0], d[2] * s[2], -d[1] * s[1]);
    return out.normalize();
  }

  // ---- 基础图元 ----

  thinLines(dataSegments, color, opacity = 1) {
    const pos = new Float32Array(dataSegments.length * 3);
    const v = new THREE.Vector3();
    dataSegments.forEach((p, i) => { this.toWorld(p, v); pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z; });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  }

  fatLines(worldPairs, { color = 0x000000, width = 3, colors = null, dashed = false, opacity = 1 } = {}) {
    const g = new LineSegmentsGeometry();
    g.setPositions(worldPairs);
    if (colors) g.setColors(colors);
    const m = new LineMaterial({
      color: colors ? 0xffffff : themeColor(color), linewidth: width, vertexColors: !!colors,
      dashed, dashSize: 0.25, gapSize: 0.15, transparent: opacity < 1, opacity,
    });
    const line = new LineSegments2(g, m);
    if (dashed) line.computeLineDistances();
    return line;
  }

  polylineWorld(dataPts) {
    const out = [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let i = 0; i + 1 < dataPts.length; i++) {
      this.toWorld(dataPts[i], a);
      this.toWorld(dataPts[i + 1], b);
      out.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    return out;
  }

  label(text, dataPos, cls, offset = null, center = null) {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    const o = new CSS2DObject(el);
    this.toWorld(dataPos, o.position);
    if (offset) o.position.add(offset);
    if (center) o.center.set(center[0], center[1]);
    return o;
  }

  // ---- 坐标轴 ----

  buildAxes(model) {
    this.clear(this.axesGroup);
    const { min, max } = this.tf;
    const names = model.axisNames;
    const g = this.axesGroup;
    if (model.dims === 2) {
      const xt = niceTicks(min[0], max[0], 9);
      const yt = niceTicks(min[1], max[1], 6);
      const grid = [];
      xt.forEach((x) => grid.push([x, min[1], 0], [x, max[1], 0]));
      yt.forEach((y) => grid.push([min[0], y, 0], [max[0], y, 0]));
      g.add(this.thinLines(grid, theme.grid));
      g.add(this.thinLines([
        [min[0], min[1], 0], [max[0], min[1], 0], [max[0], min[1], 0], [max[0], max[1], 0],
        [max[0], max[1], 0], [min[0], max[1], 0], [min[0], max[1], 0], [min[0], min[1], 0],
      ], theme.frame));
      const x0 = min[0] <= 0 && max[0] >= 0 ? 0 : min[0];
      const y0 = min[1] <= 0 && max[1] >= 0 ? 0 : min[1];
      const ax = this.fatLines(this.polylineWorld([[min[0], y0, 0], [max[0], y0, 0]]).concat(this.polylineWorld([[x0, min[1], 0], [x0, max[1], 0]])), { color: theme.axis, width: 1.6 });
      ax.position.z = -0.01;
      g.add(ax);
      const crossing = x0 === 0 && y0 === 0;
      xt.forEach((x) => { if (!(crossing && Math.abs(x) < 1e-12)) g.add(this.label(fmtTick(x), [x, y0, 0], 'tick tick-below', null, [0.5, 0])); });
      yt.forEach((y) => { if (!(crossing && Math.abs(y) < 1e-12)) g.add(this.label(fmtTick(y), [x0, y, 0], 'tick tick-left', null, [1, 0.5])); });
      if (crossing) g.add(this.label('O', [0, 0, 0], 'tick tick-origin', null, [1, 0]));
      g.add(this.label(names[0], [max[0], y0, 0], 'axis-name', new THREE.Vector3(0.35, 0, 0)));
      g.add(this.label(names[1], [x0, max[1], 0], 'axis-name', new THREE.Vector3(0, 0.35, 0)));
      return;
    }

    const xt = niceTicks(min[0], max[0], 6);
    const yt = niceTicks(min[1], max[1], 6);
    const zt = niceTicks(min[2], max[2], 5);
    const grid = [];
    // 底面
    xt.forEach((x) => grid.push([x, min[1], min[2]], [x, max[1], min[2]]));
    yt.forEach((y) => grid.push([min[0], y, min[2]], [max[0], y, min[2]]));
    // 两面后墙：x = xmin 和 y = ymax
    zt.forEach((z) => grid.push([min[0], min[1], z], [min[0], max[1], z], [min[0], max[1], z], [max[0], max[1], z]));
    yt.forEach((y) => grid.push([min[0], y, min[2]], [min[0], y, max[2]]));
    xt.forEach((x) => grid.push([x, max[1], min[2]], [x, max[1], max[2]]));
    g.add(this.thinLines(grid, theme.grid));
    const c = (i, j, k) => [i ? max[0] : min[0], j ? max[1] : min[1], k ? max[2] : min[2]];
    const edges = [];
    for (const [a, b] of [
      [[0, 0, 0], [1, 0, 0]], [[0, 1, 0], [1, 1, 0]], [[0, 0, 1], [1, 0, 1]], [[0, 1, 1], [1, 1, 1]],
      [[0, 0, 0], [0, 1, 0]], [[1, 0, 0], [1, 1, 0]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]],
      [[0, 0, 0], [0, 0, 1]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]],
    ]) edges.push(c(...a), c(...b));
    g.add(this.thinLines(edges, theme.frame));

    const ox = new THREE.Vector3(0, -0.15, 0.55); // x 轴刻度：沿 y=ymin 这条边，往外挪一点
    const oy = new THREE.Vector3(0.55, -0.15, 0);
    const oz = new THREE.Vector3(-0.4, 0, 0.4);
    xt.forEach((x) => g.add(this.label(fmtTick(x), [x, min[1], min[2]], 'tick', ox)));
    yt.forEach((y) => g.add(this.label(fmtTick(y), [max[0], y, min[2]], 'tick', oy)));
    zt.forEach((z) => g.add(this.label(fmtTick(z), [min[0], min[1], z], 'tick', oz)));
    // 三条坐标轴：过原点（原点不在范围内时贴着最小值那一侧），正方向带箭头
    const o = [0, 1, 2].map((k) => (min[k] <= 0 && max[k] >= 0 ? 0 : min[k]));
    const pairs = [];
    for (let k = 0; k < 3; k++) {
      const a = [...o];
      const b = [...o];
      a[k] = min[k];
      b[k] = max[k];
      const unit = [0, 0, 0];
      unit[k] = 1;
      const dir = this.dirToWorld(unit);
      const wa = this.toWorld(a);
      const tip = this.toWorld(b).add(dir.clone().multiplyScalar(0.9));
      pairs.push(wa.x, wa.y, wa.z, tip.x, tip.y, tip.z);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.36, 16), new THREE.MeshBasicMaterial({ color: theme.axis }));
      cone.position.copy(tip);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      g.add(cone);
      const name = this.label(names[k], [0, 0, 0], 'axis-name');
      name.position.copy(tip).add(dir.multiplyScalar(0.45));
      g.add(name);
    }
    g.add(this.fatLines(pairs, { color: theme.axis, width: 2.2 }));
    if (o.every((v) => v === 0)) g.add(this.label('O', o, 'tick tick-origin', null, [1, 0]));
  }

  // ---- 曲线 ----

  // layer：{ color, tag }，“连续输入方程”里的一条；只画出来（带绘制动画），不参与拾取
  buildCurve(curve, layer = null) {
    const { pts, broken } = curve;
    const colors = layer ? null : curve.colors;
    const color = layer ? layer.color : 0x1d5fd1;
    const n = pts.length / 3;
    const { min, max, dims } = this.tf;
    const pos = [];
    const col = colors ? [] : null;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const pa = [0, 0, 0];
    const pb = [0, 0, 0];
    for (let i = 0; i + 1 < n; i++) {
      if (broken[i]) continue;
      // 把线段裁剪到坐标框内（Liang–Barsky）
      let s0 = 0;
      let s1 = 1;
      let visible = true;
      for (let k = 0; k < dims && visible; k++) {
        const p0 = pts[3 * i + k];
        const d = pts[3 * i + 3 + k] - p0;
        if (d === 0) { if (p0 < min[k] || p0 > max[k]) visible = false; continue; }
        let lo = (min[k] - p0) / d;
        let hi = (max[k] - p0) / d;
        if (lo > hi) [lo, hi] = [hi, lo];
        s0 = Math.max(s0, lo);
        s1 = Math.min(s1, hi);
        if (s0 > s1) visible = false;
      }
      if (!visible) continue;
      for (let k = 0; k < 3; k++) {
        const p0 = pts[3 * i + k];
        const d = pts[3 * i + 3 + k] - p0;
        pa[k] = p0 + d * s0;
        pb[k] = p0 + d * s1;
      }
      this.toWorld(pa, a);
      this.toWorld(pb, b);
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      if (col) col.push(colors[3 * i], colors[3 * i + 1], colors[3 * i + 2], colors[3 * i + 3], colors[3 * i + 4], colors[3 * i + 5]);
    }
    if (pos.length) {
      const line = this.fatLines(pos, { color, width: CURVE_W, colors: col });
      this.plotGroup.add(line);
      // 绘制动画：按线段顺序逐段画出，笔尖处跟一个小圆点
      const pen = new THREE.Mesh(new THREE.SphereGeometry(DOT_R, 16, 12), new THREE.MeshBasicMaterial({ color: themeColor(color) }));
      pen.userData.screen = true;
      pen.visible = false;
      this.plotGroup.add(pen);
      const total = pos.length / 6;
      // 方程标注放在可见部分的某一段上（各条曲线取不同的位置，免得叠在一起），画完才显示
      // 没有 layer 的主曲线也可以带标注：curve.label、curve.labelAt
      const tag = layer ?? (curve.label ? { label: curve.label, labelAt: curve.labelAt, labelPoint: curve.labelPoint } : null);
      const at = 6 * Math.min(total - 1, Math.floor(total * (tag?.labelAt ?? 0.5)));
      // labelPoint：直接指定标注挂在哪个点（数学坐标）
      const lp = tag?.labelPoint ? this.toWorld(tag.labelPoint) : null;
      const lab = lp ? this.addLabel(tag, lp.x, lp.y, lp.z) : this.addLabel(tag, pos[at], pos[at + 1], pos[at + 2]);
      this.addReveal(layer, (e) => {
        if (lab) lab.visible = e >= 1;
        const k = Math.round(total * e);
        line.geometry.instanceCount = e >= 1 ? Infinity : k;
        pen.visible = e < 1 && k > 0;
        if (pen.visible) pen.position.set(pos[6 * k - 3], pos[6 * k - 2], pos[6 * k - 1]);
      });
    }

    if (layer) return;
    // 悬停拾取用的场景坐标
    this.pickPts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const ok = Number.isFinite(pts[3 * i]) && Number.isFinite(pts[3 * i + 1]) && Number.isFinite(pts[3 * i + 2]);
      if (!ok) { this.pickPts[3 * i] = NaN; continue; }
      this.toWorld([pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]], a);
      this.pickPts[3 * i] = a.x; this.pickPts[3 * i + 1] = a.y; this.pickPts[3 * i + 2] = a.z;
    }
  }

  // ---- 曲面 ----

  buildSurface(surface, layer = null) {
    const { nu, nv, pts, colors, clip } = surface;
    const count = (nu + 1) * (nv + 1);
    const pos = new Float32Array(count * 3);
    const uv = new Float32Array(count * 2);
    const ok = new Uint8Array(count);
    const v = new THREE.Vector3();
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const q = j * (nu + 1) + i;
        uv[2 * q] = i / nu;
        uv[2 * q + 1] = j / nv;
        const p = [pts[3 * q], pts[3 * q + 1], pts[3 * q + 2]];
        if (p.every(Number.isFinite)) {
          ok[q] = 1;
          this.toWorld(p, v);
          pos[3 * q] = v.x; pos[3 * q + 1] = v.y; pos[3 * q + 2] = v.z;
        }
      }
    }
    const index = [];
    const meshRow = [0]; // 第 j 行网格开始前的索引数，绘制动画按行扫出曲面
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        const b = a + 1;
        const c = a + nu + 1;
        const d = c + 1;
        if (ok[a] && ok[b] && ok[d]) index.push(a, b, d);
        if (ok[a] && ok[d] && ok[c]) index.push(a, d, c);
      }
      meshRow.push(index.length);
    }
    const planes = [];
    if (clip) {
      const top = this.toWorld([0, 0, this.tf.max[2]], v).y;
      const bottom = this.toWorld([0, 0, this.tf.min[2]], v).y;
      planes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), top), new THREE.Plane(new THREE.Vector3(0, 1, 0), -bottom));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (!layer) g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({
      vertexColors: !layer, color: layer ? themeColor(layer.color) : 0xffffff, side: THREE.DoubleSide, clippingPlanes: planes,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
    this.plotGroup.add(mesh);
    if (!layer) {
      this.surfaceMesh = mesh;
      this.clipRange = clip ? [planes[1].constant * -1, planes[0].constant] : null;
    }

    // 参数网格线
    const lines = [];
    const stepU = Math.max(1, Math.round(nu / 18));
    const stepV = Math.max(1, Math.round(nv / 18));
    const seg = (a, b) => { if (ok[a] && ok[b]) lines.push(pos[3 * a], pos[3 * a + 1], pos[3 * a + 2], pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]); };
    // 按行的顺序排列线段，这样网格线能跟着曲面一起扫出来
    const lineRow = [];
    for (let j = 0; j <= nv; j++) {
      if (j % stepV === 0) for (let i = 0; i < nu; i++) seg(j * (nu + 1) + i, j * (nu + 1) + i + 1);
      lineRow.push(lines.length / 3);
      if (j < nv) for (let i = 0; i <= nu; i += stepU) seg(j * (nu + 1) + i, (j + 1) * (nu + 1) + i);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lines), 3));
    this.plotGroup.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1b2430, transparent: true, opacity: 0.28, clippingPlanes: planes })));

    const at = (rows, r, unit) => {
      const j = Math.min(nv - 1, Math.floor(r));
      return Math.floor((rows[j] + (rows[j + 1] - rows[j]) * (r - j)) / unit) * unit;
    };
    // 方程标注：取离指定网格位置最近的一个有效顶点（被上下裁掉的不算）
    let lab = null;
    if (layer && layer.label) {
      const f = layer.labelAt ?? 0.5;
      const ti = f * nu;
      const tj = (1 - f) * nv;
      let best = -1;
      let bestD = Infinity;
      for (let q = 0; q < count; q++) {
        if (!ok[q] || (clip && (pos[3 * q + 1] > planes[0].constant || pos[3 * q + 1] < -planes[1].constant))) continue;
        const d = (q % (nu + 1) - ti) ** 2 + (Math.floor(q / (nu + 1)) - tj) ** 2;
        if (d < bestD) { bestD = d; best = q; }
      }
      if (best >= 0) lab = this.addLabel(layer, pos[3 * best], pos[3 * best + 1], pos[3 * best + 2]);
    }
    this.addReveal(layer, (e) => {
      if (lab) lab.visible = e >= 1;
      if (e >= 1) { g.setDrawRange(0, Infinity); lg.setDrawRange(0, Infinity); return; }
      g.setDrawRange(0, at(meshRow, e * nv, 3));
      lg.setDrawRange(0, at(lineRow, e * nv, 2));
    });
  }

  // 隐式曲面：三角网格 + 梯度方向的法向量（数学坐标）
  buildMesh(mesh, layer = null) {
    const { positions, normals, index, colors } = mesh;
    const n = positions.length / 3;
    const { s } = this.tf;
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      this.toWorld([positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]], v);
      pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z;
      // 各轴缩放不同时，法向量要按缩放的倒数变换
      v.set(normals[3 * i] / s[0], normals[3 * i + 2] / s[2], -normals[3 * i + 1] / s[1]).normalize();
      nor[3 * i] = v.x; nor[3 * i + 1] = v.y; nor[3 * i + 2] = v.z;
    }
    // 让三角形的绕向和法向量一致，双面光照才正确
    const idx = Uint32Array.from(index);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    for (let t = 0; t < idx.length; t += 3) {
      a.fromArray(pos, 3 * idx[t]);
      b.fromArray(pos, 3 * idx[t + 1]).sub(a);
      c.fromArray(pos, 3 * idx[t + 2]).sub(a);
      b.cross(c);
      const q = 3 * idx[t];
      if (b.x * nor[q] + b.y * nor[q + 1] + b.z * nor[q + 2] < 0) { const tmp = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = tmp; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (!layer) g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: !layer, color: layer ? themeColor(layer.color) : 0xffffff, side: THREE.DoubleSide }));
    this.plotGroup.add(m);
    if (!layer) this.implicitMesh = m;
    // 绘制动画：一个水平裁剪面从坐标框底部升到顶部
    const half = ((this.tf.max[2] - this.tf.min[2]) * s[2]) / 2 + 0.01;
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), half);
    // 方程标注：各个曲面朝不同的水平方向找最靠外的顶点，标注就分散在图的四周
    let lab = null;
    if (n && layer && layer.label) {
      const th = 2 * Math.PI * (layer.labelAt ?? 0.5);
      const dx = Math.cos(th);
      const dz = Math.sin(th);
      let li = 0;
      let top = -Infinity;
      for (let i = 0; i < n; i++) {
        const q = pos[3 * i] * dx + pos[3 * i + 2] * dz + 0.35 * pos[3 * i + 1];
        if (q > top) { top = q; li = i; }
      }
      lab = this.addLabel(layer, pos[3 * li], pos[3 * li + 1], pos[3 * li + 2]);
    }
    this.addReveal(layer, (e) => {
      if (lab) lab.visible = e >= 1;
      const clipped = e < 1;
      if (clipped !== !!m.material.clippingPlanes) {
        m.material.clippingPlanes = clipped ? [plane] : null;
        m.material.needsUpdate = true;
      }
      plane.constant = -half + 2 * half * e;
    });
  }

  // 黎曼和矩形：半透明填充 + 边框；rects: [{x0,x1,y0,y1}]
  buildRectangles(rects, { color = 0xe8590c, opacity = 0.3 } = {}) {
    if (!rects.length) return;
    const v = new THREE.Vector3();
    const fillPos = [];
    const edgePos = [];
    const corners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const r of rects) {
      const quad = [
        [r.x0, r.y0, 0], [r.x1, r.y0, 0], [r.x1, r.y1, 0], [r.x0, r.y1, 0],
      ];
      const w = quad.map((p) => this.toWorld(p, v).clone());
      // 两个三角形
      fillPos.push(w[0].x, w[0].y, w[0].z, w[1].x, w[1].y, w[1].z, w[2].x, w[2].y, w[2].z);
      fillPos.push(w[0].x, w[0].y, w[0].z, w[2].x, w[2].y, w[2].z, w[3].x, w[3].y, w[3].z);
      for (let k = 0; k < 4; k++) {
        const a = w[k];
        const b = w[(k + 1) % 4];
        edgePos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
      void corners;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(fillPos), 3));
    g.setIndex(Array.from({ length: fillPos.length / 3 }, (_, i) => i));
    const fill = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: themeColor(color), transparent: true, opacity, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    fill.position.z = -0.015;
    this.plotGroup.add(fill);
    const eg = new THREE.BufferGeometry();
    eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgePos), 3));
    this.plotGroup.add(new THREE.LineSegments(eg, new THREE.LineBasicMaterial({
      color: themeColor(color), transparent: true, opacity: 0.75,
    })));
  }

  // 斜率场方向线段：segments: [[x,y,0, x',y',0], ...]
  buildField(field) {
    if (!field || !field.segments.length) return;
    const v = new THREE.Vector3();
    const pos = new Float32Array(field.segments.length * 6);
    field.segments.forEach((s, i) => {
      this.toWorld([s[0], s[1], 0], v);
      pos[6 * i] = v.x; pos[6 * i + 1] = v.y; pos[6 * i + 2] = v.z;
      this.toWorld([s[3], s[4], 0], v);
      pos[6 * i + 3] = v.x; pos[6 * i + 4] = v.y; pos[6 * i + 5] = v.z;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.plotGroup.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({
      color: themeColor(0x5b6573), transparent: true, opacity: 0.7,
    })));
  }

  // 积分曲线：polys: [{ pts: [[x,y,0], ...] }]
  buildIntegralCurves(curves) {
    if (!curves || !curves.length) return;
    curves.forEach((c, i) => {
      const color = MULTI_FALLBACK[i % MULTI_FALLBACK.length];
      const line = this.fatLines(this.polylineWorld(c.pts), { color, width: 3 });
      this.plotGroup.add(line);
      const v = new THREE.Vector3();
      const start = c.pts[0];
      const dot = new THREE.Mesh(new THREE.SphereGeometry(DOT_R * 1.1, 18, 12),
        new THREE.MeshBasicMaterial({ color: themeColor(color) }));
      this.toWorld(start, v);
      dot.position.copy(v);
      dot.userData.screen = true;
      this.plotGroup.add(dot);
    });
  }

  // 割线（逼近切线）：一条连线 + 两个端点圆点
  buildSecant(sec) {
    if (!sec) return;
    const line = this.fatLines(this.polylineWorld(sec.line), {
      color: sec.tangent ? 0xd62839 : 0xf59e0b, width: 2.4, dashed: !sec.tangent,
    });
    this.plotGroup.add(line);
    const v = new THREE.Vector3();
    sec.pts.forEach((p, i) => {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(DOT_R * 1.1, 18, 12),
        new THREE.MeshBasicMaterial({ color: i === 0 ? 0x178a4c : 0xf59e0b }));
      this.toWorld(p, v);
      dot.position.copy(v);
      dot.userData.screen = true;
      this.plotGroup.add(dot);
    });
  }

  // 曲线下面积阴影：polygons: [{ pts: [[x,y,0], ...] }]
  buildShadows(polygons, { color = 0x7048e8, opacity = 0.2 } = {}) {
    if (!polygons.length) return;
    const v = new THREE.Vector3();
    for (const poly of polygons) {
      if (poly.pts.length < 3) continue;
      const w = poly.pts.map((p) => this.toWorld(p, v).clone());
      const pos = new Float32Array(w.length * 3);
      w.forEach((p, i) => { pos[3 * i] = p.x; pos[3 * i + 1] = p.y; pos[3 * i + 2] = p.z; });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(Array.from({ length: w.length - 2 }, (_, i) => [0, i + 1, i + 2]));
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
        color: themeColor(color), transparent: true, opacity, side: THREE.DoubleSide,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
      }));
      m.position.z = -0.02;
      this.plotGroup.add(m);
    }
  }

  // 半透明阴影区域（平面不等式）：三角面片网格，叠在坐标轴上方一点避免 z-fighting
  buildRegion(region, layer = null) {
    const { pts, index } = region;
    const n = pts.length / 3;
    const pos = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      this.toWorld([pts[3 * i], pts[3 * i + 1], pts[3 * i + 2]], v);
      pos[3 * i] = v.x; pos[3 * i + 1] = v.y; pos[3 * i + 2] = v.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(index);
    const color = layer ? themeColor(layer.color) : themeColor(0x1d5fd1);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.22, side: THREE.DoubleSide,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    mesh.position.z = -0.02;
    this.plotGroup.add(mesh);
    if (layer && layer.label) {
      // 标注放在网格中心附近
      const cx = (Math.min(...Array.from(pos, (_, i) => i % 3 === 0 ? pos[i] : Infinity)) +
        Math.max(...Array.from(pos, (_, i) => i % 3 === 0 ? pos[i] : -Infinity))) / 2;
      const cy = (Math.min(...Array.from(pos, (_, i) => i % 3 === 1 ? pos[i] : Infinity)) +
        Math.max(...Array.from(pos, (_, i) => i % 3 === 1 ? pos[i] : -Infinity))) / 2;
      this.addLabel(layer, cx, cy, mesh.position.z);
    }
  }

  // 辅助直线（准线、渐近线）：过点 p、方向 d 的无限长直线，裁到坐标框内画成虚线
  buildGuides(guides) {
    const { min, max } = this.tf;
    for (const gd of guides) {
      let lo = -Infinity;
      let hi = Infinity;
      let visible = true;
      for (let k = 0; k < 2 && visible; k++) {
        if (Math.abs(gd.d[k]) < 1e-14) { if (gd.p[k] < min[k] || gd.p[k] > max[k]) visible = false; continue; }
        const t1 = (min[k] - gd.p[k]) / gd.d[k];
        const t2 = (max[k] - gd.p[k]) / gd.d[k];
        lo = Math.max(lo, Math.min(t1, t2));
        hi = Math.min(hi, Math.max(t1, t2));
      }
      if (!visible || !(lo < hi) || !Number.isFinite(lo) || !Number.isFinite(hi)) continue;
      const at = (t) => [gd.p[0] + gd.d[0] * t, gd.p[1] + gd.d[1] * t, 0];
      const line = this.fatLines(this.polylineWorld([at(lo), at(hi)]), {
        color: new THREE.Color(gd.color).getHex(), width: gd.width ?? 2, dashed: true, opacity: gd.opacity ?? 1,
      });
      line.position.z = -0.005;
      this.plotGroup.add(line);
      if (gd.label) {
        const o = this.label(gd.label, at(hi - 0.06 * (hi - lo)), 'guide-label');
        o.element.style.color = themeCss(gd.color);
        this.plotGroup.add(o);
      }
    }
  }

  // ---- 特征点 ----

  buildMarkers(markers, showCoords) {
    this.clear(this.markerGroup);
    this.featLabels = [];
    this.dirty = true;
    // 位置几乎重合的特征点合并成一个标注
    const groups = [];
    const v = new THREE.Vector3();
    for (const m of [...markers].sort((a, b) => a.priority - b.priority)) {
      const w = this.toWorld(m.p, v).clone();
      const g = groups.find((q) => q.w.distanceTo(w) < 0.22);
      if (g) { if (!g.names.includes(m.name)) g.names.push(m.name); } else groups.push({ w, names: [m.name], color: m.color, coord: m.coord });
    }
    const geo = new THREE.SphereGeometry(DOT_R, 20, 14);
    for (const g of groups) {
      const dot = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ color: themeColor(g.color) }));
      dot.position.copy(g.w);
      dot.userData.screen = true;
      this.markerGroup.add(dot);
      const el = document.createElement('div');
      el.className = 'feat';
      const inner = document.createElement('span');
      inner.style.borderColor = themeCss(g.color);
      const short = g.names.join(' · ');
      const full = short + (showCoords ? `  ${g.coord}` : '');
      inner.textContent = full;
      el.appendChild(inner);
      this.featLabels.push({ span: inner, full, short });
      const o = new CSS2DObject(el);
      o.center.set(0.5, 1);
      o.position.copy(g.w);
      this.markerGroup.add(o);
    }
    geo.dispose();
  }

  // 标注互相遮挡时：先去掉坐标只留名称，还挡就隐藏（圆点保留，左侧列表里仍能查到）。
  // featLabels 已按重要程度排序，重要的先占位置。
  declutter() {
    const kept = [];
    const hits = (r) => r.width > 0 && kept.some((k) => r.left < k.right + 3 && r.right > k.left - 3 && r.top < k.bottom + 2 && r.bottom > k.top - 2);
    for (const L of this.featLabels) {
      L.span.style.visibility = 'visible';
      if (L.span.textContent !== L.full) L.span.textContent = L.full;
      let r = L.span.getBoundingClientRect();
      if (hits(r) && L.short !== L.full) {
        L.span.textContent = L.short;
        r = L.span.getBoundingClientRect();
      }
      if (hits(r)) { L.span.style.visibility = 'hidden'; continue; }
      if (r.width > 0) kept.push(r);
    }
  }

  // ---- 整体更新 ----

  // only：只给这些 tag 的图形播放绘制动画（其余直接显示），不传就是全部
  show(model, { resetCamera, animate = false, only = null }) {
    const dimsChanged = !this.model || this.model.dims !== model.dims;
    this.model = model;
    this.setFrame(model);
    this.buildAxes(model);
    this.clear(this.plotGroup);
    this.pickPts = null;
    this.surfaceMesh = null;
    this.implicitMesh = null;
    this.reveals = [];
    for (const L of model.layers || []) {
      if (L.mesh) this.buildMesh(L.mesh, L);
      if (L.region) this.buildRegion(L.region, L);
      if (L.curve) this.buildCurve(L.curve, L);
      if (L.surface) this.buildSurface(L.surface, L);
    }
    if (model.mesh) this.buildMesh(model.mesh);
    if (model.curve) this.buildCurve(model.curve);
    if (model.rectangles) this.buildRectangles(model.rectangles);
    if (model.shadows) this.buildShadows(model.shadows);
    if (model.secant) this.buildSecant(model.secant);
    if (model.field) this.buildField(model.field);
    if (model.integral) this.buildIntegralCurves(model.integral);
    if (model.guides) this.buildGuides(model.guides);
    if (model.surface) this.buildSurface(model.surface);
    this.buildMarkers(model.markers, model.showCoords);
    this.setHover(null);
    if (resetCamera || dimsChanged) this.resetCamera();
    if (animate) this.play(only);
    else this.finishAnim();
  }

  // 在图形上的一点标注方程：layer.label 是要显示的元素，挂在该点的右上方
  addLabel(layer, x, y, z) {
    if (!layer || !layer.label) return null;
    const o = new CSS2DObject(layer.label);
    o.position.set(x, y, z);
    o.center.set(0, 1);
    this.plotGroup.add(o);
    return o;
  }

  addReveal(layer, fn) {
    fn.tag = layer ? layer.tag : undefined;
    this.reveals.push(fn);
  }

  // ---- 绘制动画 ----

  // 从头播放一遍：曲线逐段画出，曲面逐行扫出；特征点等画完再显示
  play(only = null) {
    const set = (this.reveals || []).filter((r) => !only || only.includes(r.tag));
    this.finishAnim();
    if (!this.model || !set.length) return;
    this.setHover(null);
    this.markerGroup.visible = false;
    this.anim = { t0: performance.now(), dur: this.model.curve || this.model.dims === 2 ? 1400 : 1200, set };
    for (const r of set) r(0);
  }

  stepAnim(now) {
    const t = (now - this.anim.t0) / this.anim.dur;
    if (t >= 1) { this.finishAnim(); return; }
    const e = t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
    for (const r of this.anim.set) r(e);
  }

  finishAnim() {
    this.anim = null;
    for (const r of this.reveals || []) r(1);
    this.markerGroup.visible = true;
    this.dirty = true;
  }

  resetCamera() {
    const { s, min, max, dims } = this.tf;
    const half = [0, 1, 2].map((k) => ((max[k] - min[k]) * s[k]) / 2);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const aspect = this.camera.aspect;
    this.controls.target.set(0, 0, 0);
    if (dims === 2) {
      const d = Math.max((half[1] + 0.9) / tan, (half[0] + 1.9) / (tan * aspect));
      this.camera.position.set(0, 0, d);
    } else {
      const r = Math.hypot(half[0], half[1], half[2]) + 1;
      const d = (r / Math.sin(Math.atan(tan * Math.min(1, aspect)))) * 0.98;
      this.camera.position.set(0.9, 0.62, 1.25).normalize().multiplyScalar(d);
    }
    this.camera.up.set(0, 1, 0);
    this.controls.update();
    this.userMoved = false;
  }

  // 当前视角：相机位置和观察中心（场景坐标）；用户没动过视角时返回 null
  getView() {
    if (!this.userMoved) return null;
    const c = this.camera.position;
    const t = this.controls.target;
    return [c.x, c.y, c.z, t.x, t.y, t.z];
  }

  setView(v) {
    this.camera.position.set(v[0], v[1], v[2]);
    this.controls.target.set(v[3], v[4], v[5]);
    this.camera.up.set(0, 1, 0);
    this.controls.update();
    this.userMoved = true;
    this.dirty = true;
  }

  // 按 scale 倍的分辨率重新画一帧，返回画好的 2D 画布（只有 WebGL 部分，不含 HTML 标注）
  capture(scale, transparent) {
    const r = this.renderer;
    const w = this.el.clientWidth || 1;
    const h = this.el.clientHeight || 1;
    const old = r.getPixelRatio();
    if (this.anim) this.finishAnim();
    r.setPixelRatio(scale);
    if (transparent) r.setClearColor(theme.bg, 0);
    try {
      this.fitScreen();
      r.render(this.scene, this.camera);
      const out = document.createElement('canvas');
      out.width = r.domElement.width;
      out.height = r.domElement.height;
      out.getContext('2d').drawImage(r.domElement, 0, 0);
      return out;
    } finally {
      r.setClearColor(theme.bg, 1);
      r.setPixelRatio(old);
      r.render(this.scene, this.camera);
    }
  }

  // ---- 悬停 ----

  // h: { p, tangent?, polylines?: [{pts, color, dashed}], arrows?: [{dir, color, name}] }，全部是数学坐标
  setHover(h) {
    this.clear(this.hoverGroup);
    if (!h) return;
    const w = this.toWorld(h.p);
    // 圆点、切线、切平面、箭头都放在以该点为原点的一个组里，整组按屏幕大小缩放
    const grp = new THREE.Group();
    grp.position.copy(w);
    grp.userData.screen = true;
    this.hoverGroup.add(grp);
    grp.add(new THREE.Mesh(new THREE.SphereGeometry(DOT_R * 1.15, 20, 14), new THREE.MeshBasicMaterial({ color: 0xf59e0b })));
    if (h.tangent) {
      const d = this.dirToWorld(h.tangent).multiplyScalar(130);
      grp.add(this.fatLines([-d.x, -d.y, -d.z, d.x, d.y, d.z], { color: 0xf59e0b, width: 2 }));
    }
    if (h.plane) {
      // 切平面：法向量按缩放的倒数变换后，在场景里画一小块半透明的方片
      const { s } = this.tf;
      const n = new THREE.Vector3(h.plane.n[0] / s[0], h.plane.n[2] / s[2], -h.plane.n[1] / s[1]).normalize();
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({
        color: 0xf59e0b, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false,
      }));
      quad.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      grp.add(quad);
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(quad.geometry), new THREE.LineBasicMaterial({ color: 0xd97706 }));
      edge.quaternion.copy(quad.quaternion);
      grp.add(edge);
    }
    // 其他曲线上的对应点（如导函数在同一个 x 处的值）
    for (const d of h.dots || []) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(DOT_R * 1.05, 20, 14), new THREE.MeshBasicMaterial({ color: themeColor(d.color) }));
      dot.position.copy(this.toWorld(d.p));
      dot.userData.screen = true;
      this.hoverGroup.add(dot);
    }
    for (const pl of h.polylines || []) {
      this.hoverGroup.add(this.fatLines(this.polylineWorld(pl.pts), { color: pl.color, width: 2, dashed: !!pl.dashed, opacity: 0.9 }));
    }
    for (const ar of h.arrows || []) {
      const dir = this.dirToWorld(ar.dir);
      const len = 64;
      const coneLen = 13;
      const shaft = dir.clone().multiplyScalar(len - coneLen);
      grp.add(this.fatLines([0, 0, 0, shaft.x, shaft.y, shaft.z], { color: ar.color, width: 2 }));
      const cone = new THREE.Mesh(new THREE.ConeGeometry(4.5, coneLen, 16), new THREE.MeshBasicMaterial({ color: themeColor(ar.color) }));
      cone.position.copy(dir).multiplyScalar(len - coneLen / 2);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      grp.add(cone);
      if (ar.name) {
        const el = document.createElement('div');
        el.className = 'arrow-name';
        el.style.color = themeCss(ar.color);
        el.textContent = ar.name;
        const o = new CSS2DObject(el);
        o.position.copy(dir).multiplyScalar(len + 12);
        grp.add(o);
      }
    }
    this.fitScreen();
  }

  pick(click) {
    if (!this.model || !this.pointer || this.anim) return; // 还没画完时不拾取
    if (!click && this.pointer.buttons) return; // 拖动旋转时不拾取
    const { x, y } = this.pointer;
    const w = this.el.clientWidth;
    const h = this.el.clientHeight;
    if (this.pickPts) {
      const v = new THREE.Vector3();
      let best = -1;
      let bestD = 18 * 18;
      const n = this.pickPts.length / 3;
      this.camera.updateMatrixWorld();
      for (let i = 0; i < n; i++) {
        if (Number.isNaN(this.pickPts[3 * i])) continue;
        v.set(this.pickPts[3 * i], this.pickPts[3 * i + 1], this.pickPts[3 * i + 2]).project(this.camera);
        if (v.z > 1) continue;
        const dx = (v.x * 0.5 + 0.5) * w - x;
        const dy = (-v.y * 0.5 + 0.5) * h - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      this.onPick(best >= 0 ? { kind: 'curve', index: best } : null, click);
      return;
    }
    if (this.implicitMesh) {
      this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
      const hit = this.raycaster.intersectObject(this.implicitMesh)[0];
      this.onPick(hit ? { kind: 'mesh', p: this.fromWorld(hit.point) } : null, click);
      return;
    }
    if (this.surfaceMesh) {
      this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
      const hits = this.raycaster.intersectObject(this.surfaceMesh);
      const hit = hits.find((q) => !this.clipRange || (q.point.y >= this.clipRange[0] && q.point.y <= this.clipRange[1]));
      this.onPick(hit && hit.uv ? { kind: 'surface', u: hit.uv.x, v: hit.uv.y } : null, click);
      return;
    }
    // 斜率场：与 z=0 平面求交，得到初值点
    if (this.model && this.model.field) {
      this.raycaster.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, -(y / h) * 2 + 1), this.camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(plane, hit)) {
        this.onPick({ kind: 'point', point: this.fromWorld(hit) }, click);
      } else this.onPick(null, click);
    }
  }
}
