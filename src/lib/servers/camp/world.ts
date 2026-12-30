// 营地世界：有人的服务器是地上的篝火，没人的是天上的星星。
// 名次决定远近（延迟低的在前），往前走时每堆火沿着自己的方向滑过来，所以任何一堆都会经过眼前，不用左右找。
import type { Row } from '../rows';
import { isFull, rowKey } from '../rows';
import { reduceMotion } from '../../motion';
import { Lens, unfilm } from './lens';
import { Stage, type Light, type Look } from './stage';
import { BACK_FS, BACK_VS, QUAD_FS, QUAD_VS, STAR_FS, STAR_VS } from './shaders';

export type V3 = [number, number, number];
interface Camp {
  key: string; row: Row; slot: number; seed: number;
  /** 换位动画的起点 */
  fx: number; fz: number; moveAt: number;
  x: number; z: number; r: number;
  heat: number; igniteAt: number; flare: number; gone: boolean;
  /** 星星坠下来点着的 */
  fallen?: { at: number; dir: V3; landed: boolean };
}
interface Pose { x: number; y: number; z: number; yaw: number; pitch: number }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; ttl: number; size: number; col: V3; smoke: boolean; seed: number }
interface Seat { on: boolean; v: number; vv: number; look: number; came: number }
export interface Spot { x: number; y: number; scale: number }
export interface Hooks { onhover: (key: string | null) => void; onlabels: (keys: string[]) => void; onplace: () => void; onland: () => void; onignite: () => void; onready: () => void; onfail: (e: unknown) => void }
export interface RowsOptions { stamp: string; sky: boolean; recent: boolean; streaming: boolean; starred: (r: Row) => boolean }

const TAU = Math.PI * 2, FOV = (38 * Math.PI) / 180, GOLD = 0.6180339887;
const R0 = 15.8, AREA = 23, EYE = 6.7, FAR = 250, STRIDE = 18, CAP = 11000;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (v: number) => { const x = clamp(v); return x * x * (3 - 2 * x); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mix3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
function hash(s: string, salt = 0) { let h = 2166136261 ^ salt; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; }

/** 同一个序号永远掷出同一个数 */
function roll(i: number, salt: number) { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 1, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }

/** 火的颜色就是模式，筛选按钮上的小火苗用同一套 */
export const FIRE: Record<string, V3> = {
  战役: [1, 0.56, 0.2], 写实: [1, 0.8, 0.5], 对抗: [1, 0.36, 0.3], 生存: [0.5, 0.86, 0.66], 清道夫: [0.74, 0.6, 1],
};
const fireOf = (r: Row): V3 => FIRE[r.mode] ?? [1, 0.62, 0.3];
/** 照在地上和人身上的光偏暖，免得一片五颜六色 */
const glowOf = (r: Row): V3 => mix3(fireOf(r), [1, 0.62, 0.3], 0.55);
const flameSize = (players: number) => 0.62 + 0.26 * Math.sqrt(Math.min(players, 32));

/** 八个幸存者，猫耳兜帽的那个是你 */
const PEOPLE = ['trucker', 'medic', 'elder', 'student', 'mechanic', 'hiker', 'biker', 'nurse'], ME = 'player';
const SEATS = ['seat_crate', 'seat_log', 'seat_blanket', 'seat_cooler', 'seat_log', 'seat_tires', 'seat_crate'];
const PINES = ['pine_tall', 'pine_broad', 'pine_tall', 'pine_young', 'pine_broad', 'pine_tall', 'pine_lean', 'pine_broad', 'pine_young', 'tree_dead'];
const DYES: V3[] = [[0.36, 0.12, 0.12], [0.2, 0.3, 0.42], [0.5, 0.36, 0.16], [0.22, 0.33, 0.24], [0.42, 0.4, 0.38], [0.34, 0.22, 0.36]];
/** 营地的比例：远看小一圈，走到火边时放大 */
const sizeAt = (k: number) => mix(0.6, 0.9, k);

export interface Place { a: number; ring: number; radius: number }
const plans = new Map<number, { seats: Place[]; order: number[] }>();
/** 座位：0 度在火的后面（面朝你），π 在你这边。正后方不设座，免得被火挡住；人多时坐两圈 */
export const seatsOf = (max: number) => plan(max).seats;
/** 入座顺序：先坐对面，把靠近你的位置留出来 */
export const seatOrder = (max: number) => plan(max).order;
function plan(max: number) {
  const n = clamp(Math.round(max) || 4, 1, 32), old = plans.get(n);
  if (old) return old;
  const out: Place[] = [];
  const put = (count: number, radius: number, ring: number) => { for (let i = 0; i < count; i++) out.push({ a: ((i + (count % 2 ? 0 : 0.5)) / count) * TAU - Math.PI, ring, radius }); };
  if (n <= 14) put(n, Math.max(1.62, (n * 0.98) / TAU), 0);
  else { const inner = Math.min(10, Math.round(n * 0.4)); put(inner, 1.72, 0); put(n - inner, Math.max(2.95, ((n - inner) * 0.98) / TAU), 1); }
  const made = { seats: out, order: out.map((s, i) => ({ i, k: Math.abs(s.a) + s.ring * 0.35 })).sort((a, b) => a.k - b.k).map((s) => s.i) };
  plans.set(n, made); return made;
}

function rgb(css: CSSStyleDeclaration, name: string): V3 {
  const v = css.getPropertyValue(name).trim(), m = /^#([0-9a-f]{6})/i.exec(v);
  if (!m) return [0.2, 0.2, 0.25];
  const n = parseInt(m[1], 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
/** 往灰里收一点，壁纸太艳时夜空也不刺眼 */
const calm = (c: V3, k: number): V3 => { const y = c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; return mix3(c, [y, y, y * 1.12], k); };
const level = (c: V3, l: number): V3 => { const y = Math.max(0.02, c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11); return [clamp((c[0] * l) / y), clamp((c[1] * l) / y), clamp((c[2] * l) / y)]; };

export class CampWorld {
  private gl: WebGL2RenderingContext;
  private back!: WebGLProgram; private quad!: WebGLProgram; private star!: WebGLProgram;
  private vaoBack!: WebGLVertexArrayObject; private vaoQuad!: WebGLVertexArrayObject; private vaoStar!: WebGLVertexArrayObject;
  private bufQuad!: WebGLBuffer; private bufStar!: WebGLBuffer;
  private stage: Stage; private mesh!: WebGLProgram; private shade!: WebGLProgram; private broken = false;
  private loc = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private lens: Lens;
  private data = new Float32Array(CAP * STRIDE); private n = 0; private flat = 0; private solid = 0; private sparks = 0; private beatNo = 0; private shaded = false; private warm = false; private dt = 0.016;
  /** 显卡吃力时一档档降：画面精度和立体细节的范围一起缩 */
  private grade = 1; private drag = 16; private gradeAt = 0; private stalled = false;

  private camps = new Map<string, Camp>();
  private stamp = ''; private recent = false; private listed = new Set<string>();
  private ready = false; private jobs: { p: WebGLProgram; s: WebGLShader[] }[] = []; private later: { COMPLETION_STATUS_KHR: number } | null = null;
  private starred: (r: Row) => boolean = () => false;
  private count = 0;
  private offset = 0; private offsetTo = 0;

  private skyKeys: string[] = []; private skyIndex = new Map<string, number>(); private skyRows = new Map<string, Row>();
  private skyData = new Float32Array(0); private skyDirty = false; private bright: number[] = []; private skyAt = 0;

  private W = 1; private H = 1; private dpr = 1; private span = 0.9; private K = 26;
  private tan: [number, number] = [1, 1];
  private cam: Pose = { x: 0, y: EYE, z: 0, yaw: 0, pitch: 0 }; private poseFrom: Pose | null = null; private poseAt = 0; private poseFor = 1;
  private F: V3 = [0, 0, 1]; private R: V3 = [1, 0, 0]; private U: V3 = [0, 1, 0];
  private mouse = { x: 0, y: 0, sx: 0, sy: 0, in: false, px: 0, py: 0 };

  private hover: string | null = null; private cursor: string | null = null;
  private focusKey: string | null = null; private open = 0; private openTo = 0; private openKey: string | null = null;
  private seats: Seat[] = []; private spots = seatsOf(8);
  private me = { seat: -1, ghost: 0, ghostTo: 0, sit: 0, sitTo: 0 };
  private bits: Bit[] = [];
  private shown = new Set<string>(); private labelAt = 0;

  private raf = 0; private paused = false; private last = 0; private time = 0; private awake = 0; private skip = false; private slow = 1;
  private end = 120; private moon = 1; private moonTo = 1; private lastIgnite = 0;
  private pal = { top: [0, 0, 0] as V3, mid: [0, 0, 0] as V3, horizon: [0, 0, 0] as V3, ground: [0, 0, 0] as V3, turf: [0, 0, 0] as V3, moon: [1, 1, 1] as V3, amb: [0.3, 0.3, 0.35] as V3, accent: [1, 0.76, 0.42] as V3, mine: [0.5, 0.7, 0.3] as V3, sky: [0.05, 0.08, 0.1] as V3, land: [0.02, 0.03, 0.03] as V3, beam: [0.08, 0.12, 0.14] as V3 };
  private ink: CanvasRenderingContext2D; private widths = new WeakMap<Row, number>();
  stats = { quads: 0, camps: 0, cpu: 0, tris: 0 };

  constructor(private canvas: HTMLCanvasElement, private hooks: Hooks) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('webgl2');
    this.gl = gl;
    this.ink = document.createElement('canvas').getContext('2d')!;
    this.stage = new Stage(gl); this.lens = new Lens(gl, (p, n) => this.u(p, n));
    this.setup();
    this.stage.load().then(() => { if (!gl.isContextLost()) this.stage.upload(); }, (e) => { this.broken = true; hooks.onfail(e); });
    this.repaint();
    canvas.addEventListener('webglcontextlost', this.lost); canvas.addEventListener('webglcontextrestored', this.restored);
    this.wake();
    this.raf = requestAnimationFrame(this.frame);
  }
  destroy() { this.paused = true; cancelAnimationFrame(this.raf); this.raf = 0; this.canvas.removeEventListener('webglcontextlost', this.lost); this.canvas.removeEventListener('webglcontextrestored', this.restored); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  /** 窗口隐藏或游戏运行中暂停 WebGL 渲染，切回时无损恢复 */
  setPaused(paused: boolean) {
    if (this.paused === paused) return;
    this.paused = paused;
    if (paused) {
      if (this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
    } else if (!this.broken && !this.raf) {
      this.last = performance.now();
      this.wake();
      this.raf = requestAnimationFrame(this.frame);
    }
  }
  private lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); };
  private restored = () => { this.loc.clear(); this.gl.getExtension('EXT_color_buffer_float'); this.lens.forget(); this.warm = false; this.setup(); if (this.stage.loaded) this.stage.upload(); this.resize(this.W, this.H); this.repaint(); this.skyDirty = true; this.raf = requestAnimationFrame(this.frame); };

  // ---------- 显卡资源 ----------
  private setup() {
    const gl = this.gl;
    const make = (vs: string, fs: string) => {
      const p = gl.createProgram()!, parts: WebGLShader[] = [];
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
        const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); parts.push(s);
      }
      gl.linkProgram(p); this.jobs.push({ p, s: parts });
      return p;
    };
    this.ready = false; this.jobs = []; this.later = gl.getExtension('KHR_parallel_shader_compile');
    this.back = make(BACK_VS, BACK_FS); this.quad = make(QUAD_VS, QUAD_FS); this.star = make(STAR_VS, STAR_FS);
    [this.mesh, this.shade] = Stage.sources.map(([v, f]) => make(v, f)); this.lens.progs = Lens.sources.map(([v, f]) => make(v, f));
    const buffer = (data: Float32Array) => { const b = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
    this.vaoBack = gl.createVertexArray()!; gl.bindVertexArray(this.vaoBack); buffer(new Float32Array([-1, -1, 3, -1, -1, 3])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.vaoQuad = gl.createVertexArray()!; gl.bindVertexArray(this.vaoQuad); buffer(new Float32Array([-0.5, 0, 0.5, 0, -0.5, 1, 0.5, 1])); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bufQuad = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.bufQuad); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    let at = 0; [3, 2, 4, 4, 4].forEach((size, i) => { gl.enableVertexAttribArray(i + 1); gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, STRIDE * 4, at * 4); gl.vertexAttribDivisor(i + 1, 1); at += size; });
    this.vaoStar = gl.createVertexArray()!; gl.bindVertexArray(this.vaoStar); this.bufStar = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.bufStar);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }
  /** 首次编译要一秒左右，放到显卡后台做；这里每帧只问一声好了没，不能直接查结果，一查就卡住界面 */
  private linked() {
    if (!this.stage.loaded) return false;
    const gl = this.gl, k = this.later?.COMPLETION_STATUS_KHR;
    if (k !== undefined && this.jobs.some((j) => !gl.getProgramParameter(j.p, k))) return false;
    if (!gl.isContextLost()) for (const j of this.jobs) if (!gl.getProgramParameter(j.p, gl.LINK_STATUS)) throw new Error(j.s.map((s) => gl.getShaderInfoLog(s) ?? '').join('') || gl.getProgramInfoLog(j.p) || 'link');
    this.jobs = []; return true;
  }
  private u(p: WebGLProgram, name: string) {
    let m = this.loc.get(p); if (!m) this.loc.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  /** 从主题取色：夜空、远山、草地跟着壁纸走；浅色主题是天刚擦黑的时候 */
  repaint() {
    const css = getComputedStyle(document.documentElement), light = document.documentElement.dataset.theme === 'light';
    const primary = rgb(css, light ? '--md-inverse-primary' : '--md-primary'), tint = calm(rgb(css, '--md-primary-container'), 0.36), ter = calm(rgb(css, '--md-tertiary-container'), 0.25);
    const night: V3 = [0.05, 0.075, 0.16], p = this.pal;
    if (light) {
      p.top = mix3(level(tint, 0.24), [0.16, 0.22, 0.42], 0.6); p.mid = mix3(level(tint, 0.46), [0.48, 0.46, 0.66], 0.5); p.horizon = mix3(level(ter, 0.68), [0.98, 0.7, 0.54], 0.66);
      p.ground = mix3(level(tint, 0.12), [0.1, 0.17, 0.17], 0.55); p.turf = mix3(level(tint, 0.34), [0.26, 0.4, 0.28], 0.55); p.amb = [0.5, 0.5, 0.58];
    } else {
      p.top = mix3(level(tint, 0.055), night, 0.5); p.mid = mix3(level(tint, 0.15), [0.11, 0.15, 0.29], 0.42); p.horizon = mix3(level(mix3(tint, ter, 0.35), 0.31), [0.42, 0.34, 0.4], 0.28);
      p.ground = mix3(level(tint, 0.045), [0.03, 0.055, 0.06], 0.5); p.turf = mix3(level(tint, 0.16), [0.1, 0.19, 0.13], 0.5); p.amb = mix3([0.23, 0.26, 0.36], level(tint, 0.27), 0.35);
    }
    p.moon = mix3([1, 0.95, 0.84], primary, 0.12);
    p.mine = mix3(primary, [0.66, 0.7, 0.58], 0.38);
    // 模型在线性空间里打光：天光、地面反光、月光
    const deep = (c: V3, k: number): V3 => { const a: V3 = [c[0] ** 2.2 * k, c[1] ** 2.2 * k, c[2] ** 2.2 * k], g = a[0] * 0.25 + a[1] * 0.6 + a[2] * 0.15; return mix3(a, [g, g, g * 1.08], 0.58); }, cool = mix3(level(tint, 0.5), [0.36, 0.55, 0.66], 0.5);
    p.sky = deep(cool, light ? 0.95 : 0.62); p.land = deep(mix3(cool, p.turf, 0.5), light ? 0.6 : 0.36); p.beam = deep(mix3(cool, p.moon, 0.35), light ? 1 : 0.8);
    this.wake();
  }
  resize(w: number, h: number) {
    if (w < 2 || h < 2) return;
    this.W = w; this.H = h; this.dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (0.4 + 0.6 * this.grade);
    const cw = Math.round(w * this.dpr), ch = Math.round(h * this.dpr); if (this.canvas.width !== cw) this.canvas.width = cw; if (this.canvas.height !== ch) this.canvas.height = ch; this.lens.resize(cw, ch, this.grade);
    this.tan = [Math.tan(FOV / 2) * (w / h), Math.tan(FOV / 2)];
    const half = Math.atan(this.tan[0]) * 0.84;
    if (Math.abs(half * 2 - this.span) > 0.01) { this.span = half * 2; this.K = (2 * AREA) / this.span; if (this.skyRows.size) this.layoutSky([...this.skyRows.values()], true); }
    if (!this.poseFrom && !this.focusKey) this.cam = this.home();
    this.wake();
  }
  wake() { this.awake = performance.now(); }

  // ---------- 数据 ----------
  /** 林间小路的方位，和地面着色器里是同一条 */
  private trail(slot: number) { return this.span * (0.17 * Math.sin(slot * 0.052 + 1.3) + 0.1 * Math.sin(slot * 0.021 + 4)); }
  private place(slot: number): [number, number, number] {
    const h1 = roll(slot, 71), h2 = roll(slot, 73), h3 = roll(slot, 79), at = slot + (h1 - 0.5) * 1.3;
    const r2 = R0 * R0 + this.K * (at - this.offset), r = Math.sqrt(Math.max(r2, 0.01));
    let a = this.span * ((((slot + 1) * GOLD) % 1) - 0.5) + ((h2 - 0.5) * 1.4) / Math.max(r, 12);
    // 三五成群，中间留出空地；最外圈参差不齐，不要排成一条边
    a += this.span * 0.05 * smooth((r - 22) / 30) * Math.sin((a / this.span) * 15 + at * 0.013) + Math.sign(a) * this.span * smooth((r - 30) / 60) * (h3 * h3 * h3 * 0.16 - 0.02);
    const d = a - this.trail(at), w = 4.2 / Math.max(r, 12); a += (d < 0 ? -1 : 1) * (2.1 / Math.max(r, 12)) * Math.exp(-(d * d) / (w * w));
    return [Math.sin(a) * r, Math.cos(a) * r, r2 < 0 ? 0 : r];
  }
  setRows(rows: Row[], o: RowsOptions) {
    const fresh = o.stamp !== this.stamp, now = this.time; this.stamp = o.stamp; this.recent = o.recent; this.starred = o.starred;
    const lit = rows.filter((r) => !o.sky || r.players > 0), sky = o.sky ? rows.filter((r) => r.players <= 0) : [];
    if (fresh) {
      if (!o.streaming) lit.sort(o.recent ? (a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0) : (a, b) => (a.ping ?? 9999) - (b.ping ?? 9999) || b.players - a.players);
      this.count = lit.length; this.offsetTo = this.rest; if (!this.camps.size) this.offset = this.rest;
    }
    const seen = new Set<string>(); let order = fresh ? 0 : this.count;
    for (const r of lit) {
      const key = rowKey(r); seen.add(key);
      const c = this.camps.get(key);
      if (c && !c.gone) { if (c.row !== r) { if (c.row.players !== r.players) c.flare = Math.max(c.flare, 0.5); c.row = r; } if (fresh) this.moveTo(c, order++); continue; }
      const slot = order++;
      if (c) { c.gone = false; c.row = r; c.fallen = undefined; this.moveTo(c, slot); c.igniteAt = now + Math.random() * 0.3; continue; }
      const [x, z] = this.place(slot);
      this.camps.set(key, { key, row: r, slot, seed: hash(key), fx: x, fz: z, moveAt: -9, x, z, r: 99, heat: 0, flare: 0, gone: false, igniteAt: now + (o.streaming ? Math.random() * 0.25 : Math.min(Math.max(0, slot - this.offset), 90) * 0.011 + Math.random() * 0.12) });
    }
    this.count = order; this.listed = seen;
    for (const c of this.camps.values()) if (!c.gone && !seen.has(c.key) && !(c.fallen && c.key === this.focusKey)) this.douse(c);
    if (fresh || sky.length !== this.skyRows.size || !o.streaming) { if (!o.streaming || now - this.skyAt > 0.25 || !this.skyRows.size) { this.skyAt = now; this.layoutSky(sky); } }
    this.wake();
  }
  private moveTo(c: Camp, slot: number) { if (c.slot === slot) return; c.fx = c.x; c.fz = c.z; c.slot = slot; c.moveAt = this.time + c.seed * 0.22; }
  private douse(c: Camp) {
    c.gone = true;
    if (c.r > 0 && c.r < 60 && c.heat > 0.1) for (let i = 0; i < 2; i++) this.bits.push({ x: c.x, y: 0.5, z: c.z, vx: (Math.random() - 0.5) * 0.4, vy: 0.9 + Math.random() * 0.5, vz: 0, age: -i * 0.12, ttl: 1.3, size: 1.1, col: [0.7, 0.7, 0.75], smoke: true, seed: Math.random() });
  }
  /** 天上：延迟低的空服是看得清、点得到的亮星，其余连成银河 */
  private layoutSky(rows: Row[], force = false) {
    const old = new Map<string, number>();
    if (!force) for (const [k, i] of this.skyIndex) old.set(k, this.skySeen(i));
    this.skyRows = new Map(rows.map((r) => [rowKey(r), r]));
    const keys = [...this.skyRows.keys()], half = this.span * 0.6, taken: [number, number][] = [], chosen = new Set<string>();
    const near = rows.filter((r) => r.ping !== null && r.responded).sort((a, b) => a.ping! - b.ping!).slice(0, 420);
    const spot = (k: string, big: boolean): [number, number] => {
      if (big) return [(hash(k, 11) - 0.5) * 2 * half, 0.086 + hash(k, 23) * 0.082];
      // 镜头转向两侧时也要有星星，所以铺得比画面宽
      const a = (hash(k, 11) - 0.5) * 2 * (half * 2.05);
      const g = (hash(k, 5) + hash(k, 7) + hash(k, 9)) / 1.5 - 1;
      return hash(k, 3) < 0.62 ? [a, 0.15 + a * 0.09 + g * 0.05] : [a, 0.07 + hash(k, 29) * 0.21];
    };
    for (const r of near) {
      if (chosen.size >= 130) break;
      const k = rowKey(r), p = spot(k, true);
      if (Math.hypot(p[0] - 0.4, p[1] - 0.118) < 0.05 || taken.some((q) => Math.abs(q[0] - p[0]) < 0.024 && Math.abs(q[1] - p[1]) < 0.022)) continue;
      taken.push(p); chosen.add(k);
    }
    // 熄灭的星星多留一会儿淡出
    const leaving = [...old].filter(([k, v]) => v > 0.05 && !this.skyRows.has(k)).map(([k]) => k);
    const all = [...keys, ...leaving], d = new Float32Array(all.length * 7); this.bright = []; const index = new Map<string, number>(), prev = this.skyData;
    all.forEach((k, i) => {
      const at = i * 7, was = this.skyIndex.get(k);
      if (i >= keys.length && was !== undefined) d.set(prev.subarray(was * 7, was * 7 + 4), at);
      else { const big = chosen.has(k), p = spot(k, big), ping = this.skyRows.get(k)?.ping; d[at] = p[0]; d[at + 1] = p[1]; d[at + 2] = big ? 0.55 + 0.45 * (1 - clamp((ping ?? 80) / 90)) : ping != null && ping < 90 ? 0.22 : 0.05 + hash(k, 41) * 0.13; d[at + 3] = hash(k, 2); if (big) this.bright.push(i); }
      d[at + 4] = old.get(k) ?? 0; d[at + 5] = i < keys.length ? 1 : 0; d[at + 6] = (old.get(k) ?? 0) > 0.98 && i < keys.length ? -9 : this.time;
      if (i < keys.length) index.set(k, i);
    });
    this.skyData = d; this.skyKeys = all; this.skyIndex = index; this.skyDirty = true;
  }
  private skySeen(i: number) { const d = this.skyData, at = i * 7; return mix(d[at + 4], d[at + 5], clamp((this.time - d[at + 6] - 0.25) / 0.45)); }
  setMoon(p: number) { this.moonTo = clamp(p); this.wake(); }

  // ---------- 走动 ----------
  /** 火堆少的时候退后几步，让它们落在画面中间 */
  private get rest() { return -clamp((16 - this.count) * 0.42, 0, 5.5); }
  private bound(v: number) { return clamp(v, this.rest, Math.max(this.rest, this.count - 7)); }
  walk(items: number) { if (this.focusKey) return; this.offsetTo = this.bound(this.offsetTo + items); this.wake(); }
  walkTo(at: number) { this.offsetTo = this.bound(at); this.wake(); }
  get travel() { return { at: Math.max(0, this.offset), max: Math.max(0, this.count - 7) }; }
  /** 眼前这一片，按远近排；补测延迟用 */
  ahead(n: number): Row[] { return [...this.camps.values()].filter((c) => !c.gone && c.r > 0 && c.slot >= this.offset - 6).sort((a, b) => a.slot - b.slot).slice(0, n).map((c) => c.row); }

  // ---------- 镜头 ----------
  private home(): Pose { return { x: 0, y: EYE, z: 0, yaw: 0, pitch: -Math.atan(0.27 * this.tan[1]) }; }
  private closeup(c: Camp): Pose {
    const [tx, tz] = this.target(c), r = Math.hypot(tx, tz) || 1, dx = tx / r, dz = tz / r;
    const ring = Math.max(...this.spots.map((s) => s.radius)), wide = clamp(1.62 / (this.W / this.H), 0.85, 1.5);
    const D = (4.0 + ring * 1.74) * wide, h = 1.12 + ring * 0.45;
    return { x: tx - dx * D, y: h, z: tz - dz * D, yaw: Math.atan2(dx, dz), pitch: -0.128 };
  }
  private target(c: Camp): [number, number] { if (c.fallen) return [c.x, c.z]; const [x, z] = this.place(c.slot); return [x, z]; }
  private fly(seconds: number) { this.poseFrom = { ...this.cam }; this.poseAt = this.time; this.poseFor = reduceMotion() ? 0.001 : seconds; }

  /** 坐到某一堆火边；星星会先坠下来点着 */
  focus(row: Row | null) {
    const key = row ? rowKey(row) : null;
    if (key === this.focusKey) { if (row && key) { const c = this.camps.get(key); if (c) c.row = row; } return; }
    const old = this.focusKey ? this.camps.get(this.focusKey) : null;
    // 坐下时还是空服，走的时候已经有人了：火留着，挪进营地里
    if (old?.fallen) { if (this.listed.has(old.key)) { old.fallen = undefined; old.fx = old.x; old.fz = old.z; if (old.slot < 0) old.slot = this.count++; old.moveAt = this.time; } else this.douse(old); }
    this.focusKey = key; this.hover = null; this.cursor = null; this.wake();
    if (!row || !key) { this.openTo = 0; this.fly(0.85); return; }
    this.spots = seatsOf(row.maxPlayers); this.seats = this.spots.map(() => ({ on: false, v: 0, vv: 0, look: 0, came: -9 })); this.me = { seat: -1, ghost: 0, ghostTo: 0, sit: 0, sitTo: 0 };
    let c = this.camps.get(key);
    if (!c || c.gone) {
      const i = this.skyIndex.get(key), at = (i ?? 0) * 7, az = i === undefined ? 0 : this.skyData[at], el = i === undefined ? 0.2 : this.skyData[at + 1];
      const a = clamp(az * 0.5, -0.3, 0.3), r = 11.5;
      c = { key, row, slot: -99, seed: hash(key), fx: 0, fz: 0, moveAt: -9, x: Math.sin(a) * r, z: Math.cos(a) * r, r, heat: 0, igniteAt: this.time + 1e6, flare: 0, gone: false, fallen: { at: this.time + 0.05, dir: [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)], landed: false } };
      this.camps.set(key, c);
      if (i !== undefined) { this.skyData[at + 4] = this.skySeen(i); this.skyData[at + 5] = 0; this.skyData[at + 6] = this.time - 0.3; this.skyDirty = true; }
    } else if (!c.fallen && (c.r > 48 || c.r < 9)) { this.offsetTo = this.bound(c.slot - 5); this.offset = this.offsetTo; }
    this.open = this.openKey === key ? this.open : 0; this.openKey = key; this.openTo = 1; c.flare = 0.7;
    this.fly(c.fallen ? 1.05 : 0.95);
  }
  /** 谁坐在哪：数量变化时有人跳进来，有人起身离开 */
  setSeats(on: Set<number>, open = true) { this.seats.forEach((s, i) => { if (on.has(i) && !s.on && s.v < 0.1) s.came = this.time; s.on = on.has(i); }); const free = seatOrder(this.spots.length).filter((i) => !on.has(i)); if (!this.me.sitTo) this.me.seat = open && free.length ? free[free.length - 1] : -1; this.wake(); }
  get mySeat() { return this.me.seat; }
  ghost(on: boolean) { this.me.ghostTo = on ? 1 : 0; this.wake(); }
  sit(on: boolean) {
    if (on && this.me.seat >= 0 && !this.me.sitTo) { this.me.sitTo = 1; const c = this.focusKey ? this.camps.get(this.focusKey) : null; if (c) { c.flare = 1; this.burst(c.x, 0.5, c.z, 26, fireOf(c.row)); } }
    else if (!on) this.me.sitTo = 0;
    this.wake();
  }
  private burst(x: number, y: number, z: number, n: number, col: V3) { for (let i = 0; i < n; i++) { const a = Math.random() * TAU, s = 0.4 + Math.random() * 1.5; this.bits.push({ x, y, z, vx: Math.cos(a) * s, vy: 1.6 + Math.random() * 3, vz: Math.sin(a) * s, age: 0, ttl: 0.6 + Math.random() * 0.9, size: 0.07 + Math.random() * 0.09, col: mix3(col, [1, 0.9, 0.6], Math.random() * 0.7), smoke: false, seed: Math.random() }); } }

  // ---------- 指针 ----------
  private project(x: number, y: number, z: number): Spot & { w: number } {
    const a = x - this.cam.x, b = y - this.cam.y, c = z - this.cam.z, { F, R, U } = this;
    const w = a * F[0] + b * F[1] + c * F[2], q = Math.max(w, 0.05);
    return { x: (((a * R[0] + b * R[1] + c * R[2]) / q / this.tan[0]) * 0.5 + 0.5) * this.W, y: (0.5 - ((a * U[0] + b * U[1] + c * U[2]) / q / this.tan[1]) * 0.5) * this.H, scale: this.H / (2 * this.tan[1] * q), w };
  }
  private skySpot(i: number): Spot & { w: number } { const at = i * 7, az = this.skyData[at], el = this.skyData[at + 1]; return this.project(this.cam.x + Math.sin(az) * Math.cos(el) * 500, this.cam.y + Math.sin(el) * 500, this.cam.z + Math.cos(az) * Math.cos(el) * 500); }
  point(x: number, y: number) { const m = this.mouse; m.px = x; m.py = y; m.x = (x / this.W) * 2 - 1; m.y = (y / this.H) * 2 - 1; m.in = true; this.cursor = null; this.wake(); }
  leave() { this.mouse.in = false; this.mouse.x = 0; this.mouse.y = 0; this.setHover(null); }
  private setHover(k: string | null) { if (k === this.hover) return; this.hover = k; if (k) { const c = this.camps.get(k); if (c) c.flare = Math.max(c.flare, 0.55); } this.labelAt = 0; this.hooks.onhover(k); }
  pick(x: number, y: number): string | null {
    let best: string | null = null, score = 1;
    for (const c of this.camps.values()) {
      if (c.gone || c.r <= 0 || c.r > 130) continue;
      const h = flameSize(c.row.players), p = this.project(c.x, h * 0.45, c.z); if (p.w < 1) continue;
      const reach = Math.max(17, p.scale * 1.05), s = Math.hypot(p.x - x, (p.y - y) * 0.92) / reach; if (s < score) { score = s; best = c.key; }
    }
    for (const i of this.bright) { const p = this.skySpot(i), s = Math.hypot(p.x - x, p.y - y) / 19; if (s < score) { score = s; best = this.skyKeys[i]; } }
    return best;
  }
  rowOf(key: string): Row | undefined { return this.camps.get(key)?.row ?? this.skyRows.get(key); }
  /** 键盘：朝一个方向找最近的火 */
  step(dx: number, dy: number): string | null {
    const from = this.cursor ?? this.hover, c0 = from ? this.anchor(from) : { x: this.W / 2, y: this.H * 0.98, scale: 1 };
    if (!c0) return null;
    let best: string | null = null, score = Infinity;
    const all = [...[...this.camps.values()].filter((c) => !c.gone && c.r > 9 && c.r < 60).map((c) => c.key), ...this.bright.map((i) => this.skyKeys[i])];
    for (const k of all) { if (k === from) continue; const p = this.anchor(k); if (!p || p.x < 0 || p.x > this.W || p.y > this.H) continue; const ax = p.x - c0.x, ay = p.y - c0.y, along = ax * dx + ay * dy; if (along < 8) continue; const s = along + Math.abs(ax * dy - ay * dx) * 2.4; if (s < score) { score = s; best = k; } }
    if (best) { this.cursor = best; this.setHover(best); this.wake(); }
    return best;
  }
  anchor(key: string): Spot | null {
    const c = this.camps.get(key);
    if (c) { if (c.r <= 0) return null; const p = this.project(c.x, flameSize(c.row.players) * (c.row.players ? 0.94 : 0.5) + 0.16, c.z); return p.w > 0.5 ? p : null; }
    const i = this.skyIndex.get(key); if (i === undefined) return null; const p = this.skySpot(i); return { ...p, y: p.y - 10, scale: 40 };
  }
  /** 座位在屏幕上的位置，头顶和脚下各一个点 */
  seatAt(i: number): { x: number; top: number; foot: number; scale: number; back: boolean } | null {
    const c = this.focusKey ? this.camps.get(this.focusKey) : null, s = this.spots[i]; if (!c || !s) return null;
    const [x, z] = this.seatPos(c, s, this.open), a = this.project(x, 0, z), h = this.project(x, 1.6 * sizeAt(this.open), z);
    return { x: a.x, top: h.y, foot: a.y, scale: a.scale, back: Math.cos(s.a) < 0 };
  }
  get opened() { return this.open; }
  private seatPos(c: Camp, s: { a: number; radius: number }, open: number): [number, number] {
    const r = Math.hypot(c.x, c.z) || 1, dx = c.x / r, dz = c.z / r, q = s.radius * mix(0.6, 1, open);
    return [c.x + (Math.cos(s.a) * dx + Math.sin(s.a) * dz) * q, c.z + (Math.cos(s.a) * dz - Math.sin(s.a) * dx) * q];
  }

  // ---------- 每帧 ----------
  private frame = (now: number) => {
    if (this.broken || this.paused) { this.raf = 0; return; }
    this.raf = requestAnimationFrame(this.frame);
    if (!this.ready) {
      try { if (!this.linked()) return; } catch (e) { cancelAnimationFrame(this.raf); this.raf = 0; this.hooks.onfail(e); return; }
      this.ready = true; this.last = now; this.gradeAt = now; this.wake(); this.hooks.onready();
    }
    // 高刷屏（144Hz/240Hz）锁在 ~60fps，避免为篝火场景白烧多倍 GPU
    if (now - this.last < 15.5) return;
    const busy = now - this.awake < 4500 || this.focusKey !== null;
    // 没人动鼠标时降到一半帧率，给别的程序让路
    if (!busy && (this.skip = !this.skip)) return;
    const gap = now - this.last, dt = clamp(gap / 1000, 0, 0.05); this.last = now;
    // 跟不上就降画质。单独一次长停顿多半是切走了窗口，不算；连着两次才是真的慢
    const stall = gap > 400; if (busy && !(stall && !this.stalled)) {
      this.drag += (Math.min(gap, 600) - this.drag) * (gap > 120 ? 0.3 : 0.06);
      if (this.drag > 27 && this.grade > 0.5 && now - this.gradeAt > 1800) { this.grade = this.drag > 90 ? 0.4 : this.grade - 0.3; this.gradeAt = now; this.drag = 16; this.resize(this.W, this.H); }
    }
    this.stalled = stall;
    this.slow = reduceMotion() ? 0.25 : 1; this.time += dt;
    const t0 = performance.now();
    this.update(dt); this.draw();
    this.hooks.onplace();
    this.stats.cpu = mix(this.stats.cpu, performance.now() - t0, 0.05);
  };
  private update(dt: number) {
    this.dt = dt;
    const t = this.time, ease = (rate: number) => 1 - Math.exp(-dt * rate), m = this.mouse;
    this.offset += (this.offsetTo - this.offset) * ease(7.5); if (Math.abs(this.offsetTo - this.offset) < 0.002) this.offset = this.offsetTo; else this.awake = performance.now();
    m.sx += (m.x - m.sx) * ease(3.2); m.sy += (m.y - m.sy) * ease(3.2);
    this.moon += (this.moonTo - this.moon) * ease(4);
    // 树林就长在最后一堆火后面，山谷的长短跟着服务器数量走
    this.end += (clamp(Math.sqrt(R0 * R0 + this.K * Math.max(6, this.count - this.offset)) + 14, 62, FAR - 8) - this.end) * ease(2.2);
    this.open += (this.openTo - this.open) * ease(this.openTo ? 4.6 : 7); if (!this.openTo && this.open < 0.004) this.open = 0;

    for (const c of this.camps.values()) {
      if (c.fallen) {
        const k = (t - c.fallen.at) / 0.78;
        if (!c.fallen.landed && !c.gone) {
          if (k >= 1 || reduceMotion()) { c.fallen.landed = true; c.igniteAt = t; c.flare = 1; this.burst(c.x, 0.3, c.z, 46, [1, 0.72, 0.36]); this.hooks.onland(); }
          else for (let i = 0; i < 3; i++) { const e = clamp(k - (i * dt) / 2.4), p = this.meteor(c, e); this.bits.push({ x: p[0], y: p[1], z: p[2], vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5, vz: 0, age: 0, ttl: 0.34 + Math.random() * 0.3, size: mix(1.3, 0.34, e) * (0.6 + Math.random() * 0.6), col: [1, 0.85, 0.6], smoke: false, seed: Math.random() }); }
        }
        c.r = Math.hypot(c.x, c.z);
      } else {
        const [x, z, r] = this.place(c.slot), k = smooth((t - c.moveAt) / 0.78);
        if (!c.gone) { if (k < 1) { c.x = mix(c.fx, x, k); c.z = mix(c.fz, z, k); c.r = r ? Math.hypot(c.x, c.z) : 0; } else { c.x = x; c.z = z; c.r = r; } }
      }
      const alive = !c.gone && t >= c.igniteAt, base = c.row.players > 0 || (c.fallen && !c.gone) ? 1 : c.row.responded ? 0.34 : 0, want = alive ? base * (c.key === this.hover ? 1.22 : 1) : 0;
      if (alive && c.heat < 0.03 && base === 1 && c.r > 0 && c.r < 45) { c.flare = Math.max(c.flare, 0.6); if (t - this.lastIgnite > 0.11 && !c.fallen) { this.lastIgnite = t; this.hooks.onignite(); } c.heat = 0.04; }
      c.heat += (want - c.heat) * ease(c.gone ? 9 : 6.5); c.flare *= Math.exp(-dt * 2.6);
      if (c.gone && c.heat < 0.015) this.camps.delete(c.key);
    }
    for (const s of this.seats) { const want = s.on ? 1 : 0; s.vv += ((want - s.v) * 130 - s.vv * 13) * dt; s.v = clamp(s.v + s.vv * dt, 0, 1.3); }
    this.me.ghost += (this.me.ghostTo - this.me.ghost) * ease(13); this.me.sit += (this.me.sitTo - this.me.sit) * ease(8);
    for (let i = this.bits.length; i--;) { const b = this.bits[i]; b.age += dt; if (b.age > b.ttl) { this.bits[i] = this.bits[this.bits.length - 1]; this.bits.pop(); continue; } if (b.age < 0) continue; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (!b.smoke) { b.vy -= 2.6 * dt; b.vx *= 0.985; b.vz *= 0.985; if (b.y < 0.03) { b.y = 0.03; b.vy *= -0.3; } } }

    // 镜头：从当前位置平滑过去，途中换目标也接得上
    const c = this.focusKey ? this.camps.get(this.focusKey) : null, to = c ? this.closeup(c) : this.home();
    if (this.poseFrom) { const k = clamp((t - this.poseAt) / this.poseFor), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2, f = this.poseFrom; this.cam = { x: mix(f.x, to.x, e), y: mix(f.y, to.y, e) + (c ? 0 : 0), z: mix(f.z, to.z, e), yaw: mix(f.yaw, to.yaw, e), pitch: mix(f.pitch, to.pitch, e) }; if (k >= 1) this.poseFrom = null; }
    else this.cam = to;
    const sway = reduceMotion() ? 0 : 1, near = 1 - this.open * 0.55;
    const cam = this.cam, yaw = cam.yaw + m.sx * 0.02 * near * sway, pitch = cam.pitch - m.sy * 0.008 * near * sway + Math.sin(t * 0.35) * 0.0012 * sway;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    this.F = [sy * cp, sp, cy * cp]; this.R = [cy, 0, -sy]; this.U = [-sy * sp, cp, -cy * sp];
    cam.x += this.R[0] * m.sx * 0.55 * near * sway * (this.poseFrom ? 0 : 1); cam.z += this.R[2] * m.sx * 0.55 * near * sway * (this.poseFrom ? 0 : 1);

    if (!this.focusKey && m.in && !this.cursor) this.setHover(this.pick(m.px, m.py));
    if (t - this.labelAt > 0.13) { this.labelAt = t; this.labels(); }
  }
  private meteor(c: Camp, k: number): V3 { const d = c.fallen!.dir, e = k * k, far = 70; return [mix(d[0] * far, c.x, e), mix(EYE + d[1] * far, 0.2, e), mix(d[2] * far, c.z, e)]; }

  /** 挑看得下的名字：离得近的优先，已经显示的尽量留着，互不遮挡 */
  private labels() {
    const out: string[] = [], boxes: [number, number, number, number][] = [];
    const fit = (key: string, w: number, force = false) => { const p = this.anchor(key); if (!p) return; const x = clamp(p.x, w / 2 + 10, this.W - w / 2 - 10), b: [number, number, number, number] = [x - w / 2 - 5, p.y - 33, x + w / 2 + 5, p.y + 3]; if (!force && (p.x < 20 || p.x > this.W - 20 || p.y > this.H - 6 || p.y < 120 || boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]))) return; boxes.push(b); out.push(key); };
    if (this.focusKey) { this.publish(out); return; }
    if (this.hover) { const r = this.rowOf(this.hover); if (r) fit(this.hover, this.width(r) + 104, true); }
    const list = [...this.camps.values()].filter((c) => !c.gone && c.r > 10 && c.r < 47 && c.key !== this.hover && this.time > c.igniteAt).sort((a, b) => a.r - (this.shown.has(a.key) ? 5 : 0) - (b.r - (this.shown.has(b.key) ? 5 : 0)));
    for (const c of list) { if (out.length >= 11) break; fit(c.key, this.width(c.row)); }
    this.publish(out);
  }
  private publish(out: string[]) { if (out.length === this.shown.size && out.every((k) => this.shown.has(k))) return; this.shown = new Set(out); this.hooks.onlabels(out); }
  private width(r: Row) { let w = this.widths.get(r); if (w === undefined) { this.ink.font = '15px ' + (getComputedStyle(document.body).fontFamily || 'sans-serif'); w = Math.min(210, this.ink.measureText(r.people ? r.people.map((p) => p.name).join('、') : r.name).width) + 24 + (r.maxPlayers ? 42 : 0) + (r.password ? 19 : 0) + (this.starred(r) ? 19 : 0) + (r.people ? 7 + 20 * Math.min(3, r.people.length) : 0); this.widths.set(r, w); } return w; }

  // ---------- 绘制 ----------
  private put(x: number, y: number, z: number, w: number, h: number, uv: readonly number[], col: V3, alpha: number, kind: number, seed: number, heat: number, light: number) {
    if (this.n >= CAP) return; const d = this.data; let i = this.n++ * STRIDE;
    d[i++] = x; d[i++] = y; d[i++] = z; d[i++] = w; d[i++] = h; d[i++] = uv[0]; d[i++] = uv[1]; d[i++] = uv[2]; d[i++] = uv[3]; d[i++] = col[0]; d[i++] = col[1]; d[i++] = col[2]; d[i++] = alpha; d[i++] = kind; d[i++] = seed; d[i++] = heat; d[i++] = light;
  }
  /** 这堆火自己的一组固定随机数：谁坐哪、坐什么、摆什么 */
  private dice = new WeakMap<Camp, Map<number, number>>();
  private luck(c: Camp, salt: number) { let m = this.dice.get(c); if (!m) this.dice.set(c, (m = new Map())); let v = m.get(salt); if (v === undefined) m.set(salt, (v = hash(c.key, salt))); return v; }
  /** 离这儿最近的那堆火，照亮树和大件 */
  private lit(x: number, z: number, near: Camp[]): Light | null {
    let best: Camp | null = null, score = 0.012;
    for (const c of near) { const d = (c.x - x) ** 2 + (c.z - z) ** 2, s = c.heat / (1 + d); if (s > score) { score = s; best = c; } }
    return best ? { x: best.x, z: best.z, power: best.heat * 2.2, seed: best.seed, col: glowOf(best.row) } : null;
  }
  private build() {
    this.n = 0; this.stage.clear(); const NO = [0, 0, 0, 0], st = this.stage, focus = this.focusKey ? this.camps.get(this.focusKey) : null, last = this.openKey ? this.camps.get(this.openKey) : null, hub = focus ?? (this.open > 0.01 ? last : null), o = this.open;
    const ringMax = Math.max(...this.spots.map((s) => s.radius)), clear = ringMax + 6.5, cx = this.cam.x, cz = this.cam.z;
    const dim = (x: number, z: number) => (hub && Math.hypot(x - hub.x, z - hub.z) < clear + 2 ? 1 - o : 1);
    // 画面外的不画；pad 是这东西的大小
    const level = Math.hypot(this.F[0], this.F[2]) || 1, fx = this.F[0] / level, fz = this.F[2] / level, wide = this.tan[0] / level;
    const seen = (x: number, z: number, pad: number) => { const f = (x - cx) * fx + (z - cz) * fz; return f > -pad && Math.abs((x - cx) * this.R[0] + (z - cz) * this.R[2]) < Math.max(f, 0) * wide + pad; };
    const list: { c: Camp; a: number }[] = [], near: Camp[] = [];
    for (const c of this.camps.values()) {
      if (c.r <= 0 || c.r > FAR || (c.r < 7 && !c.fallen)) continue;
      const a = c === hub ? 1 : dim(c.x, c.z) * smooth((c.r - 7) / 3) * smooth((FAR - c.r) / 60); if (a < 0.01) continue;
      if ((c.x - cx) * this.F[0] + (c.z - cz) * this.F[2] < 0.4) continue;
      if (c === hub || seen(c.x, c.z, 9)) list.push({ c, a }); if ((Math.hypot(c.x - cx, c.z - cz) < 48 || c === hub) && c.heat > 0.05) near.push(c);
    }
    // 先铺地面的光和暗影；走近的那堆由地面着色器单独打光，影子才跟得上
    for (const { c, a } of list) {
      if (c.r > 150 || c.heat < 0.02) continue;
      const col = glowOf(c.row), isHub = c === hub, size = (flameSize(c.row.players) * 5.6 + 1.6) * (1 + c.flare * 0.16), many = clamp(c.row.maxPlayers || 4, 1, 32), k = isHub ? 1 - smooth(o * 1.6) : 1;
      const table = seatsOf(many), n = table.filter((s) => !s.ring).length, on = c.r < 44 ? seatOrder(many).slice(0, c.row.players).filter((i) => !table[i].ring).length : 0, reach = (table[0].radius * 0.6 * 2) / size;
      if (k > 0.01) this.put(c.x, 0, c.z, size, size, [a > 0.3 ? on : 0, n, reach, Math.atan2(c.x, c.z)], col, a * k * (isHub ? 1 : 1 - o * 0.3) * mix(1, 0.6, clamp((c.r - 60) / 60)), 0, c.seed, Math.min(1.25, c.heat + c.flare * 0.3), 0);
    }
    if (!this.warm) { st.add('player_lod1', 0, 0, 0, null, {}, true); st.add('mug', cx, -9, cz, null, { alpha: 0.5 }); }
    const dark = (x: number, z: number, s: number, a: number) => this.put(x, 0, z, s, s, NO, [0, 0, 0], a, 2, 0, 0, 0);
    // 两侧的松林和散落的东西，跟着一起往后退
    const half = this.span / 2, first = Math.floor(this.offset / 2.6) - 5;
    for (let j = first; j < first + 210; j++) for (const s of [-1, 1]) {
      const h1 = roll(j, s * 7 + 100), h2 = roll(j, s * 13 + 200), r2 = R0 * R0 + this.K * (j * 2.6 + h2 * 2.6 - this.offset); if (r2 < 60) continue;
      const r = Math.sqrt(r2) * 1.05 + 3, a = s * (half * 1.03 + 0.02 + h1 * h1 * 0.3 + 0.9 / r), x = Math.sin(a) * r, z = Math.cos(a) * r; if (r > Math.min(190, this.end + 6) || !seen(x, z, 4)) continue;
      const d = Math.hypot(x - cx, z - cz), fade = dim(x, z) * smooth((r - 9) / 4); if (fade < 0.02) continue;
      const light = d < 48 ? this.lit(x, z, near) : null, name = PINES[Math.floor(roll(j, s * 17 + 300) * 9.999)], big = d < 21 * this.grade;
      st.add(big ? name : name + '_lod1', x, 0, z, light, { yaw: h2 * TAU, scale: 0.62 + h2 * 0.34, alpha: fade });
      if (r < 60) dark(x, z, 3.4, fade * 0.5);
      // 林子边上的倒木和大石头
      if (r < 58 && j % 5 === 2) { const q = a - s * (1.1 / r + h2 * 0.03), ex = Math.sin(q) * r, ez = Math.cos(q) * r; st.add(h1 < 0.4 ? 'fallen_log' : h2 < 0.5 ? 'boulder_a' : 'boulder_b', ex, 0, ez, this.lit(ex, ez, near), { yaw: h1 * 30, scale: 0.6 + h2 * 0.3, alpha: dim(ex, ez) * smooth((r - 9) / 4) * smooth((58 - r) / 8) }); }
      if (j % 23 === 11 && s === (j % 46 === 11 ? 1 : -1) && r < 90) { const q = a - s * (1.9 / r + 0.02), bx = Math.sin(q) * r, bz = Math.cos(q) * r, what = ['ambulance', 'barricade', 'safedoor'][((j - 11) / 23 % 3 + 3) % 3]; st.add(d < 34 || what === 'barricade' ? what : what + '_lod1', bx, 0, bz, this.lit(bx, bz, near), { yaw: q + Math.PI + s * (0.5 + h2 * 0.5), scale: 0.62, alpha: dim(bx, bz) * smooth((r - 9) / 4) * mix(1, smooth((Math.hypot(bx - cx, bz - cz) - 7) / 3), o) }); dark(bx, bz, 3.6, 0.5 * fade); }
    }
    // 地上的草、石头：一丛丛长，给小路和火堆让开
    const from = Math.floor(this.offset * 7) - 80, reach2 = 1.7 * 1.7;
    for (let j = from; j < from + (this.grade > 0.5 ? 620 : 240); j++) {
      const h1 = roll(j, 5), h2 = roll(j, 9), h3 = roll(j, 15), r2 = R0 * R0 + this.K * (j / 7 - this.offset); if (r2 < 40) continue;
      const r = Math.sqrt(r2), clump = roll(j >> 2, 3), a = (clump - 0.5) * this.span * 1.2 + ((h1 - 0.5) * 2.4) / r, x = Math.sin(a) * r, z = Math.cos(a) * r, d = Math.hypot(x - cx, z - cz), fade = smooth((r - 6) / 3) * smooth((46 - d) / 10); if (fade < 0.02 || !seen(x, z, 0.8)) continue;
      if (Math.abs(a - this.trail(j / 7)) * r < 1.25 && h3 > 0.12) continue;
      if (hub && Math.hypot(x - hub.x, z - hub.z) < mix(0, ringMax + 0.9 + h3 * 1.2, o)) continue;
      let light: Light | null = null, bad = false, score = 0.012;
      for (const c of near) { const q = (c.x - x) ** 2 + (c.z - z) ** 2; if (q < reach2 && c !== hub) { bad = true; break; } const v = c.heat / (1 + q); if (v > score) { score = v; light = { x: c.x, z: c.z, power: c.heat * 2.2, seed: c.seed, col: glowOf(c.row) }; } }
      if (bad) continue;
      const name = h2 < 0.36 ? 'grass_a' : h2 < 0.66 ? 'grass_b' : h2 < 0.84 ? 'grass_c' : h2 < 0.92 ? 'fern' : h2 < 0.975 ? 'pebbles' : 'boulder_c', live = h2 < 0.92;
      st.add(d < 17 ? name : name + '_lod1', x, 0, z, light, { yaw: h1 * 40, scale: (live ? 0.85 + h3 * 0.75 : 0.7 + h3 * 0.5), nod: live ? 1 : 0, alpha: fade });
    }
    const air: { d: number; f: () => void }[] = [], glow = (x: number, z: number, f: () => void, bias = 0) => { air.push({ d: (x - cx) * this.F[0] + (z - cz) * this.F[2] - bias, f }); };
    if (focus && this.me.seat >= 0 && o > 0.3 && !this.me.sitTo) { const [x, z] = this.seatPos(focus, this.spots[this.me.seat], o); glow(x, z, () => this.put(x, 0, z, 1.75, 1.75, NO, this.pal.accent, smooth((o - 0.3) / 0.5) * (1 - this.me.ghost * 0.35), 5, 0.2, this.me.ghost, 0), 2); }
    // 贴着地面飘的薄雾，跟着往后退
    const bank = Math.floor(this.offset / 5) - 3;
    for (let j = bank; j < bank + 60; j++) {
      const h1 = roll(j, 5), h2 = roll(j, 9), r2 = R0 * R0 + this.K * (j * 5 + h2 * 4 - this.offset); if (r2 < 300) continue;
      const r = Math.sqrt(r2), a = (h1 - 0.5) * this.span * 1.35, x = Math.sin(a) * r, z = Math.cos(a) * r, wide = 7 + r * 0.16 + h2 * 6, fade = smooth((r - 18) / 10) * smooth((170 - r) / 60) * (hub ? mix(1, smooth((Math.hypot(x - hub.x, z - hub.z) - ringMax - 5) / 5), o) : 1); if (fade < 0.02) continue;
      glow(x, z, () => this.put(x, -0.1, z, wide, 1.5 + h2 * 1.3 + r * 0.012, NO, [1, 0.62, 0.3], fade * (0.34 + 0.22 * h2), 9, h1, 1, 0));
    }
    let blazing: (() => void) | null = null;
    for (const e of list) this.camp(e.c, e.a, e.c === hub ? o : 0, e.c === hub, dark, glow, (f) => { if (e.c === hub && o > 0.2) blazing = f; else glow(e.c.x, e.c.z, f); });
    this.flat = this.n; air.sort((a, b) => b.d - a.d); for (const e of air) e.f();
    // 眼前这堆火最后画，它要占住深度，免得被背景的虚化糊掉
    this.solid = this.n; if (blazing) (blazing as () => void)();
    const sparks = this.n;
    for (const b of this.bits) { if (b.age < 0) continue; const k = b.age / b.ttl; if (b.smoke) this.put(b.x, b.y, b.z, b.size * (0.6 + k * 1.6), b.size * (0.6 + k * 1.6), NO, b.col, 0.32 * Math.sin(Math.PI * Math.min(1, k * 1.1 + 0.08)), 4, b.seed, 1, 0); else this.put(b.x, b.y, b.z, b.size * 2.6 * (1 - k * 0.6), b.size * 2.6 * (1 - k * 0.6), NO, b.col, 1 - k * k, 3, b.seed, 1, 0); }
    this.sparks = sparks;
    this.stats.quads = this.n; this.stats.camps = list.length;
  }
  /** 一堆火和围着它的一切。k 从 0 到 1：从远看到坐到火边 */
  private camp(c: Camp, a: number, k: number, hub: boolean, dark: (x: number, z: number, s: number, a: number) => void, glow: (x: number, z: number, f: () => void, bias?: number) => void, fire: (f: () => void) => void) {
    const far = Math.hypot(c.x - this.cam.x, c.z - this.cam.z) / this.grade;
    const st = this.stage, col = fireOf(c.row), warm = glowOf(c.row), heat = Math.min(1.3, c.heat * (1 + c.flare * 0.35)), H = flameSize(c.row.players), burning = c.row.players > 0 || !!c.fallen, lands = !c.fallen || c.fallen.landed, S = sizeAt(k);
    const grow = (0.35 + 0.65 * Math.min(1, c.heat)) * (1 + c.flare * 0.18), wide = S * (0.86 + 0.2 * H) * mix(1.2, 1, k), tall = wide * (0.82 + 0.34 * H) * grow;
    const low = hub ? 1 : 1 - this.open * 0.38, flame: V3 = [col[0] * low, col[1] * low, col[2] * low];
    const blaze = (w: number) => () => this.put(c.x, (burning ? 0.05 : 0.02) * wide, c.z, wide * (burning ? 1.75 : 0.8), tall * (burning ? 1.5 : 0.7), [0, 0, 0, 0], flame, w, 7, c.seed, heat, 0);
    if (far >= 62 && !hub) {
      if (heat < 0.02 || !lands) return;
      const sprite = smooth((far - 74) / 14);
      if (sprite < 1) glow(c.x, c.z, blaze(a * (1 - sprite)));
      if (sprite > 0) glow(c.x, c.z, () => this.put(c.x, 0.03, c.z, H * 1.62, H * 1.62, [0, 0, 0, 0], flame, a * sprite, 1, c.seed, heat, 0));
      return;
    }
    const light: Light = { x: c.x, z: c.z, power: lands ? heat * (0.75 + 0.22 * H) * low : 0, seed: c.seed, col: warm }, close = hub || far < 19, tail = close ? '' : '_lod1', thin = hub ? '' : far < 27 ? '_lod1' : '_lod2';
    const r = Math.hypot(c.x, c.z) || 1, dx = c.x / r, dz = c.z / r, detail = hub ? a : smooth((62 - far) / 12) * a, crowd = hub ? a : a * smooth((54 - far) / 10), face = Math.atan2(-dx, -dz);
    if (lands) {
      st.add('firepit' + tail, c.x, 0, c.z, light, { yaw: c.seed * TAU, scale: wide, alpha: detail }); dark(c.x, c.z, wide * 2.3, detail * 0.45);
      if (heat > 0.04) {
        fire(blaze(a)); glow(c.x, c.z, () => this.put(c.x, tall * 0.72, c.z, tall * 4.4, tall * 4.4, [burning && close ? 1 : 0, 0, 0, 0], flame, a, 6, c.seed, heat, 0), 0.4);
        if (burning && far < 58) glow(c.x, c.z, () => this.put(c.x, tall * 0.9, c.z, 3.4 * wide, (3.8 + 1.6 * c.seed) * wide * 1.3, [0, 0, 0, 0], flame, a * (hub ? 0.26 : 0.34) * smooth((58 - far) / 14), 8, c.seed, heat, 0), 0.2);
      }
      if (close && c.row.maxPlayers <= 8 && c.seed > 0.3) { st.add('tripod', c.x, 0, c.z, light, { yaw: face + (c.seed - 0.65) * 0.9, scale: wide * 1.12, alpha: detail }); st.add('kettle', c.x, 0.98 * wide * 1.12, c.z, light, { yaw: c.seed * 7, scale: wide * 1.12, turn: Math.sin(this.time * 0.7 + c.seed * 9) * 0.18, nod: Math.sin(this.time * 1.15 + c.seed * 5) * 0.035, alpha: detail }); }
    }
    const spots = hub ? this.spots : seatsOf(c.row.maxPlayers), outer = spots[spots.length - 1].radius * mix(0.6, 1, k);
    const at = (angle: number, q: number): [number, number] => [c.x + (Math.cos(angle) * dx + Math.sin(angle) * dz) * q, c.z + (Math.cos(angle) * dz - Math.sin(angle) * dx) * q];
    const set = (name: string, angle: number, q: number, yaw: number, scale: number, low = true, blob = 1.2) => { const [x, z] = at(angle, q); st.add(low && !close ? name + '_lod1' : name, x, 0, z, light, { yaw, scale: S * scale, alpha: detail }); dark(x, z, blob * S * scale, detail * 0.4); if (hub && k > 0.3) st.add(name, x, 0, z, null, { yaw, scale: S * scale }, true); };
    const side = c.seed > 0.5 ? 1 : -1;
    if (far < 54 || hub) {
      // 人多支帐篷，有密码的守着安全门，收藏的插旗
      if (c.row.maxPlayers > 4 && c.row.players >= 7) set('tent', side * 0.72, outer + mix(1.15, 1.9, k), face + side * -0.55, 1, true, 3);
      if (c.row.password) set('safedoor', side * -0.62, outer + mix(0.8, 1.4, k), face + side * 0.4, 0.86, true, 2);
      if (this.starred(c.row)) { const [x, z] = at(-side * 1.45, outer + 0.62 * S); st.add('flagpole', x, 0, z, light, { scale: S * 1.05, alpha: detail }); st.add('flag', x, 2.18 * S * 1.05, z, { ...light, power: light.power + 0.25 }, { yaw: Math.PI, scale: S * 1.15, alpha: detail }); }
    }
    if (close) {
      const kit = ['medbag', 'jerrycan', 'lantern', 'backpack', 'mug', 'map'];
      for (let i = 0; i < (hub ? 5 : 2); i++) { const h = this.luck(c, 60 + i), g = this.luck(c, 80 + i); set(kit[Math.floor(this.luck(c, 40) * 6 + i) % 6], (g * 2 - 1) * 2.25, outer + (0.55 + h * 0.5) * S, h * TAU, 1, false, 0.7); }
    }
    if (crowd < 0.01) return;
    const order = hub && this.seats.length ? null : seatOrder(c.row.maxPlayers), lively = Math.min(c.row.players, spots.length), start = Math.floor(this.luck(c, 300) * 8), t = this.time;
    // 有人刚坐下，大家都会看过去；你要坐下时也一样
    let glance: [number, number] | null = null, eager = 0;
    if (hub) { if (this.me.seat >= 0 && this.me.ghost > 0.02) { glance = this.seatPos(c, spots[this.me.seat], k); eager = this.me.ghost; } else for (let i = 0; i < this.seats.length; i++) { const age = t - this.seats[i].came; if (age > 0 && age < 2.2) { glance = this.seatPos(c, spots[i], k); eager = smooth(age * 4) * smooth((2.2 - age) * 2); } } }
    spots.forEach((s, i) => {
      const [x, z] = this.seatPos(c, s, k), yaw = Math.atan2(c.x - x, c.z - z), h = this.luck(c, 500 + i), size = S * (0.96 + h * 0.08), seat = SEATS[Math.floor(this.luck(c, 900 + i) * SEATS.length * 0.9999)], mine = hub && i === this.me.seat;
      if (hub || far < 48) { st.add(seat + thin, x, 0, z, light, { yaw, scale: S, alpha: crowd }); dark(x, z, 1.25 * S, crowd * 0.5); if (hub && k > 0.3) st.add(seat + '_lod1', x, 0, z, null, { yaw, scale: S }, true); }
      let v = hub && this.seats[i] && this.openKey === c.key ? Math.max(this.seats[i].v, 0) : order && order.indexOf(i) < lively ? 1 : 0, alpha = 1, me = false;
      if (mine && (this.me.sit > 0.01 || this.me.ghost > 0.01)) { v = 1; me = true; alpha = Math.max(this.me.ghost * 0.62, smooth(this.me.sit * 1.6)); }
      if (v < 0.02) return;
      const who = me ? ME : PEOPLE[(start + i * 3) % 8], hop = me ? Math.sin(Math.PI * clamp(this.me.sit)) * 0.45 : Math.max(0, Math.sin(Math.PI * clamp(v))) * (v < 0.98 ? 0.5 : 0);
      const tint = me ? this.pal.mine : i >= 8 || (!hub && h > 0.6) ? DYES[Math.floor(h * 97) % 6] : undefined, breath = Math.sin(t * (1.3 + h * 0.5) + i * 2.1);
      const p = { yaw, scale: size * Math.min(1, 0.45 + v * 0.55), stretch: me ? 1 : clamp(1 + (v - 1) * 0.5, 0.6, 1.12), breath, tint, dye: me ? 0.85 : 0.7, alpha: crowd * alpha * Math.min(1, v * 1.6) };
      if (!hub) { st.add(who + thin, x, hop, z, light, p); return; }
      const seatState = hub ? this.seats[i] : null; let want = (Math.sin(t * 0.23 + h * 40) + Math.sin(t * 0.41 + h * 90) * 0.7) * 0.22;
      if (glance && !me) { const g = Math.atan2(glance[0] - x, glance[1] - z) - yaw; want = mix(want, clamp(Math.atan2(Math.sin(g), Math.cos(g)), -0.8, 0.8), eager); }
      if (seatState) { seatState.look += (want - seatState.look) * (1 - Math.exp(-this.dt * 7)); want = seatState.look; }
      st.add(who + '_body', x, hop, z, light, p); st.add(who + '_head', x, hop, z, light, { ...p, turn: want, nod: Math.sin(t * 0.7 + h * 30) * 0.05 });
      if (hub && k > 0.3 && alpha > 0.5) st.add(who + '_lod1', x, hop, z, null, p, true);
    });
  }
  private draw() {
    const gl = this.gl, p = this.pal, t = this.time * this.slow, lens = this.lens; if (gl.isContextLost() || !lens.floor) return;
    this.build();
    const { F, R, U, tan, cam } = this, dot = (v: V3) => -(v[0] * cam.x + v[1] * cam.y + v[2] * cam.z), zn = 0.25, zf = 420, A = (zf + zn) / (zf - zn), B = (-2 * zf * zn) / (zf - zn);
    const open = (c: V3): V3 => [unfilm(c[0]), unfilm(c[1]), unfilm(c[2])], fog = open(mix3(p.ground, p.horizon, 0.4)), busy = clamp(this.count / 900), haze: V3 = [0.02 * busy, 0.0095 * busy, 0.0042 * busy];
    const vp = [R[0] / tan[0], U[0] / tan[1], A * F[0], F[0], R[1] / tan[0], U[1] / tan[1], A * F[1], F[1], R[2] / tan[0], U[2] / tan[1], A * F[2], F[2], dot(R) / tan[0], dot(U) / tan[1], A * dot(F) + B, dot(F)];
    // 走近的那堆火：光源随火苗轻轻晃，影子跟着动
    const hub = this.openKey && this.open > 0.01 ? this.camps.get(this.openKey) : undefined, S = sizeAt(this.open), on = hub ? smooth(this.open * 1.6) : 0;
    const lamp: V3 = hub ? [hub.x + Math.sin(t * 5.1) * 0.035, S * (0.8 + 0.035 * Math.sin(t * 7.3)), hub.z + Math.cos(t * 4.3) * 0.035] : [0, -99, 0], cast = on > 0.02 && this.grade > 0.5 ? on : 0;
    const look: Look = { vp, cam: [cam.x, cam.y, cam.z], time: t, sky: p.sky, ground: p.land, moon: p.beam, fog, haze, lamp, lampOn: cast };
    // 影子隔一帧更新一次，看不出来，省一半；开场先空跑一遍，走近时就不会顿
    if (cast ? !(this.beatNo = (this.beatNo + 1) % 2) || !this.shaded : !this.warm) this.stage.cast(this.shade, look, this.grade > 0.9 ? 768 : 512);
    const first = !this.warm; this.warm = true; this.shaded = !!cast;

    const quads = (from: number, many: number) => {
      if (many <= 0) return;
      gl.useProgram(this.quad); gl.bindVertexArray(this.vaoQuad); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufQuad);
      let at = from * STRIDE * 4; [3, 2, 4, 4, 4].forEach((size, i) => { gl.vertexAttribPointer(i + 1, size, gl.FLOAT, false, STRIDE * 4, at); at += size * 4; });
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, many);
    };
    gl.useProgram(this.quad); gl.uniform1f(this.u(this.quad, 'uSolid'), 0); gl.uniform3fv(this.u(this.quad, 'uCam'), look.cam); gl.uniform3fv(this.u(this.quad, 'uR'), R); gl.uniform1f(this.u(this.quad, 'uTime'), t); gl.uniform3fv(this.u(this.quad, 'uFog'), fog); gl.uniform3fv(this.u(this.quad, 'uHaze'), haze); gl.uniform3fv(this.u(this.quad, 'uAccent'), p.accent); gl.uniformMatrix4fv(this.u(this.quad, 'uVP'), false, vp);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufQuad); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.n * STRIDE));

    // 一、所有火堆落在地上的光和暗影，先合成一张小图
    gl.disable(gl.DEPTH_TEST); lens.aim('floor'); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); quads(0, this.flat); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // 二、夜空和地面
    lens.aim('scene'); const back = this.back, basis = (g: WebGLProgram) => { gl.uniform3fv(this.u(g, 'uF'), F); gl.uniform3fv(this.u(g, 'uR'), R); gl.uniform3fv(this.u(g, 'uU'), U); gl.uniform2fv(this.u(g, 'uTan'), tan); gl.uniform1f(this.u(g, 'uTime'), t); };
    gl.useProgram(back); basis(back);
    gl.uniform1f(this.u(back, 'uOffset'), this.offset); gl.uniform1f(this.u(back, 'uK'), this.K); gl.uniform1f(this.u(back, 'uR0'), R0); gl.uniform1f(this.u(back, 'uSpan'), this.span); gl.uniform1f(this.u(back, 'uOpen'), smooth(this.open)); gl.uniform3fv(this.u(back, 'uCam'), look.cam);
    for (const [n, v] of [['uTop', p.top], ['uMid', p.mid], ['uHorizon', p.horizon], ['uGround', p.ground], ['uTurf', p.turf], ['uMoonCol', p.moon], ['uHaze', haze]] as const) gl.uniform3fv(this.u(back, n), v);
    gl.uniform1f(this.u(back, 'uMoon'), this.moon); gl.uniform1f(this.u(back, 'uEnd'), this.end); gl.uniform1f(this.u(back, 'uGlow'), busy);
    const power = hub ? Math.min(1.3, hub.heat * (1 + hub.flare * 0.35)) * (0.75 + 0.22 * flameSize(hub.row.players)) * (!hub.fallen || hub.fallen.landed ? 1 : 0) * (0.93 + 0.07 * Math.sin(t * 11) * Math.sin(t * 7.7)) : 0, warm = hub ? glowOf(hub.row) : p.accent;
    gl.uniform4f(this.u(back, 'uHub'), hub?.x ?? 0, hub?.z ?? 0, hub ? Math.max(power * on, 0.011) : 0, on); gl.uniform3f(this.u(back, 'uHubCol'), mix(warm[0] ** 2.2, 1, 0.6), mix(warm[1] ** 2.2, 0.47, 0.6), mix(warm[2] ** 2.2, 0.17, 0.6));
    lens.bind(0, lens.floor.tex); gl.uniform1i(this.u(back, 'uFloor'), 0); gl.uniform2f(this.u(back, 'uPix'), 1 / lens.w, 1 / lens.h); this.stage.shine(back, (n) => this.u(back, n), look);
    gl.bindVertexArray(this.vaoBack); gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.BLEND);

    gl.bindVertexArray(this.vaoStar); gl.bindBuffer(gl.ARRAY_BUFFER, this.bufStar);
    if (this.skyDirty) { gl.bufferData(gl.ARRAY_BUFFER, this.skyData, gl.DYNAMIC_DRAW); this.skyDirty = false; }
    gl.useProgram(this.star); basis(this.star); gl.uniform1f(this.u(this.star, 'uTime'), this.time); gl.uniform1f(this.u(this.star, 'uPx'), this.dpr); gl.uniform1f(this.u(this.star, 'uFade'), 1 - this.open * 0.55); gl.uniform1f(this.u(this.star, 'uHover'), this.hover ? (this.skyIndex.get(this.hover) ?? -9) : -9); gl.uniform3fv(this.u(this.star, 'uStar'), p.moon);
    gl.drawArrays(gl.POINTS, 0, this.skyData.length / 7);

    // 三、人和东西，再是火、烟、雾
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    this.stage.render(this.mesh, look); this.stats.tris = Math.round(this.stage.triangles);
    gl.depthMask(false); quads(this.flat, this.n - this.flat);
    if (this.sparks > this.solid || (first && this.n > this.solid)) { gl.useProgram(this.quad); gl.uniform1f(this.u(this.quad, 'uSolid'), 1); gl.colorMask(false, false, false, false); gl.depthMask(true); quads(this.solid, 1); gl.colorMask(true, true, true, true); }
    gl.depthMask(true);

    // 四、镜头：远看像微缩模型，走近后背景化成光斑
    const o = smooth(this.open), away = hub ? Math.hypot(hub.x - cam.x, hub.z - cam.z) : 24, round = Math.max(...this.spots.map((s) => s.radius));
    lens.develop(this.vaoBack, { at: mix(26, away, o), before: mix(13, round + 4.2, o), after: mix(34, round + 1.6, o), ease: mix(130, 26, o), far: mix(3.4, 15, o), near: mix(6, 5, o), sky: mix(0, 1.3, o) }, t, mix(0.034, 0.03, o), p.beam);
  }
  /** 满员的火没有空位 */
  static full = isFull;
}
