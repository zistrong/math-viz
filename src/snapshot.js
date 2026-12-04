// 导出图片：WebGL 画面 + 图上的 HTML 标注（刻度、特征点、方程等）合成一张 PNG。
// HTML 标注的画法：复制一份，把计算后的样式逐个写到复制品上，放进 SVG 的 foreignObject 里，
// 再把这个 SVG 当图片画到画布上。方程标注（MathLive 的 math-field）换成静态排版，并内嵌 KaTeX 字体。
import { convertLatexToMarkup } from 'mathlive';
import mathCss from 'mathlive/static.css?raw';

const FONT_DIR = `${import.meta.env.BASE_URL}mathlive-fonts/`;
const MAX_SIDE = 8192; // 画布边长上限，太大浏览器会画不出来

let fontCss = null;
// mathlive 的静态样式表里字体是相对路径，换成内嵌的 data URL（SVG 当图片用时不能加载外部文件）
function mathStyles() {
  if (!fontCss) {
    const names = [...new Set([...mathCss.matchAll(/url\(["']?(?:[^)"']*\/)?([^/)"']+\.woff2)["']?\)/g)].map((m) => m[1]))];
    fontCss = Promise.all(names.map(async (n) => {
      const res = await fetch(FONT_DIR + n);
      if (!res.ok) throw new Error(`字体 ${n} 加载失败`);
      const buf = new Uint8Array(await res.arrayBuffer());
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return [n, `data:font/woff2;base64,${btoa(bin)}`];
    })).then((pairs) => {
      const map = new Map(pairs);
      return mathCss.replace(/url\(["']?(?:[^)"']*\/)?([^/)"']+\.woff2)["']?\)/g, (m, n) => (map.has(n) ? `url(${map.get(n)})` : m));
    }).catch((e) => { fontCss = null; throw e; });
  }
  return fontCss;
}

const SIZE_PROPS = new Set(['width', 'height', 'inline-size', 'block-size', 'min-width', 'min-height']);

function copyStyle(from, to, skip = null) {
  const cs = getComputedStyle(from);
  let text = '';
  for (let i = 0; i < cs.length; i++) {
    const p = cs[i];
    if (skip && skip.has(p)) continue;
    text += `${p}:${cs.getPropertyValue(p)};`;
  }
  to.setAttribute('style', text);
  return cs;
}

// 带样式地复制一个节点；math-field 换成静态排版。found.math：是否用到了公式
function cloneStyled(node, found) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue);
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  if (getComputedStyle(node).display === 'none') return null;
  if (node.localName === 'math-field') {
    found.math = true;
    const out = document.createElement('span');
    copyStyle(node, out, SIZE_PROPS); // 大小由静态排版自己决定
    out.innerHTML = convertLatexToMarkup(node.value);
    return out;
  }
  const out = document.createElement(node.localName);
  copyStyle(node, out);
  for (const c of node.childNodes) {
    const k = cloneStyled(c, found);
    if (k) out.append(k);
  }
  return out;
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('标注图层生成失败'));
    img.src = src;
  });
}

// 把 overlays（与 viewer.el 同大小、同位置的容器里的元素）画成一张图
async function renderOverlays(overlays, w, h, scale) {
  const found = { math: false };
  const box = document.createElement('div');
  box.setAttribute('style', `position:relative;width:${w}px;height:${h}px;overflow:hidden;margin:0;`);
  for (const el of overlays) {
    const k = el && cloneStyled(el, found);
    if (k) box.append(k);
  }
  if (!box.childNodes.length) return null;
  if (found.math) {
    const style = document.createElement('style');
    style.textContent = await mathStyles();
    box.prepend(style);
  }
  const html = new XMLSerializer().serializeToString(box);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}">`
    + `<foreignObject x="0" y="0" width="${w}" height="${h}">${html}</foreignObject></svg>`;
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

// 生成 PNG。scale：相对屏幕的倍数；transparent：背景透明。
// 返回 { blob, labelsMissing }：标注图层画不出来时只导出图形本身，labelsMissing 为 true。
export async function snapshot(viewer, overlays, { scale = 2, transparent = false } = {}) {
  const w = viewer.el.clientWidth || 1;
  const h = viewer.el.clientHeight || 1;
  const s = Math.max(0.5, Math.min(scale, MAX_SIDE / Math.max(w, h)));
  const gl = viewer.capture(s, transparent);
  const out = document.createElement('canvas');
  out.width = gl.width;
  out.height = gl.height;
  const ctx = out.getContext('2d');
  ctx.drawImage(gl, 0, 0);
  let labelsMissing = false;
  try {
    const img = await renderOverlays(overlays, w, h, s);
    if (img) ctx.drawImage(img, 0, 0, out.width, out.height);
  } catch (e) {
    console.warn(e);
    labelsMissing = true;
  }
  let blob;
  try {
    blob = await new Promise((resolve) => out.toBlob(resolve, 'image/png'));
  } catch (e) {
    // 少数浏览器把 foreignObject 当成跨域内容，画上去以后画布不能再导出；这时退回只导出图形
    console.warn(e);
    blob = await new Promise((resolve) => gl.toBlob(resolve, 'image/png'));
    labelsMissing = true;
  }
  if (!blob) throw new Error('图片生成失败');
  return { blob, labelsMissing };
}
