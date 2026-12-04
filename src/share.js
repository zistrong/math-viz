// 把当前图形的状态编进网址（#s=…）：刷新页面不丢，复制链接就能分享。
// 状态 → 短键名的普通对象（pack）→ JSON → deflate 压缩 → base64url（encodeShare）；读回来时反过来，
// 并且逐项检查（unpack），因为网址可能被手改或截断。

const MAX_TEXT = 2000;
const MAX_ITEMS = 60;
const NAME_RE = /^[A-Za-z][A-Za-z0-9]{0,15}$/;
export const TOGGLE_KEYS = ['extrema', 'inflection', 'zero', 'curvature', 'conic', 'asymptote'];
export const DERIVE_KEYS = ['d1', 'd2', 'int'];

const isText = (v) => typeof v === 'string' && v.length <= MAX_TEXT;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v != null && typeof v === 'object' && !Array.isArray(v);

// 应用里的状态 → 写进网址的对象。默认值不写，网址短一些。
export function pack(s) {
  const o = { m: s.mode, r: s.ranges };
  if (s.mode === 'multi') {
    o.q = s.equations;
    if (s.showLabels === false) o.l = 0;
    if (s.showIntersections === false) o.i = 0;
  } else {
    o.e = s.exprs;
    const off = TOGGLE_KEYS.filter((k) => s.toggles && s.toggles[k] === false);
    if (off.length) o.t = off;
    if (s.showCoords === false) o.c = 0;
    if (s.color) o.k = s.color;
    const d = DERIVE_KEYS.filter((k) => s.derive && s.derive[k]);
    if (d.length) o.d = d;
    if (s.derive && s.derive.a) o.da = s.derive.a;
  }
  if (s.params && Object.keys(s.params).length) o.p = s.params;
  const sl = Object.entries(s.sliders || {});
  if (sl.length) o.s = Object.fromEntries(sl.map(([n, x]) => [n, [x.min, x.max, x.step, x.period]]));
  if (typeof s.uniform === 'boolean') o.u = s.uniform ? 1 : 0;
  if (s.camera) o.v = s.camera.map((x) => Number(x.toFixed(4)));
  return o;
}

// 写进网址的对象 → 应用里的状态；不认识或不合法的部分丢掉，主要部分不合法时返回 null。
// layout：每种类型要几个公式、几个区间，如 { fx: { fields: 1, ranges: 1 }, multi: { ranges: 3 } }
export function unpack(o, layout) {
  if (!isObj(o) || typeof o.m !== 'string' || !Object.hasOwn(layout, o.m)) return null;
  const L = layout[o.m];
  const s = { mode: o.m };

  if (!Array.isArray(o.r) || o.r.length !== L.ranges) return null;
  if (!o.r.every((r) => Array.isArray(r) && r.length === 2 && r.every(isText))) return null;
  s.ranges = o.r.map((r) => [...r]);

  if (o.m === 'multi') {
    if (!Array.isArray(o.q) || o.q.length > MAX_ITEMS || !o.q.every(isText)) return null;
    s.equations = [...o.q];
    s.showLabels = o.l !== 0;
    s.showIntersections = o.i !== 0;
  } else {
    if (!Array.isArray(o.e) || o.e.length !== L.fields || !o.e.every(isText)) return null;
    s.exprs = [...o.e];
    const off = Array.isArray(o.t) ? o.t : [];
    s.toggles = Object.fromEntries(TOGGLE_KEYS.map((k) => [k, !off.includes(k)]));
    s.showCoords = o.c !== 0;
    if (isText(o.k)) s.color = o.k;
    const d = Array.isArray(o.d) ? o.d : [];
    s.derive = { ...Object.fromEntries(DERIVE_KEYS.map((k) => [k, d.includes(k)])), a: isText(o.da) ? o.da : '' };
  }

  s.params = {};
  if (isObj(o.p)) {
    for (const [n, v] of Object.entries(o.p).slice(0, MAX_ITEMS)) if (NAME_RE.test(n) && isNum(v)) s.params[n] = v;
  }
  s.sliders = {};
  if (isObj(o.s)) {
    for (const [n, v] of Object.entries(o.s).slice(0, MAX_ITEMS)) {
      if (!NAME_RE.test(n) || !Array.isArray(v) || v.length !== 4) continue;
      const [min, max, step, period] = v;
      if (isText(min) && isText(max) && isText(step) && isNum(period) && period > 0) s.sliders[n] = { min, max, step, period };
    }
  }
  if (o.u === 0 || o.u === 1) s.uniform = o.u === 1;
  if (Array.isArray(o.v) && o.v.length === 6 && o.v.every(isNum)) s.camera = [...o.v];
  return s;
}

// ---------- 编码 ----------

const toB64url = (bytes) => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64url = (s) => {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const canZip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

// 首字母表示格式：z = 压缩过的 JSON，j = 没压缩的 JSON（浏览器不支持压缩时）
export async function encodeShare(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  if (canZip) return `z${toB64url(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
  return `j${toB64url(bytes)}`;
}

// 读不出来时返回 null
export async function decodeShare(code) {
  try {
    if (typeof code !== 'string' || code.length > 200000) return null;
    let bytes = fromB64url(code.slice(1));
    if (code[0] === 'z') {
      if (!canZip) return null;
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    } else if (code[0] !== 'j') return null;
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}
