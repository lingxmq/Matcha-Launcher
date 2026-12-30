// 营地里的立体模型：同一种模型一次画完，火光、月光、影子都在这里算。
// 模型文件由 scripts/build-camp-models.py 从 Blender 导出。
import url from './camp-models.bin?url';
import type { V3 } from './world';
import { TONE } from './lens';

interface Model { base: number; first: number; count: number; pivot: V3; top: number }
export interface Light { x: number; z: number; power: number; seed: number; col: V3 }
export interface Prop { yaw?: number; scale?: number; stretch?: number; breath?: number; turn?: number; nod?: number; alpha?: number; tint?: V3; dye?: number }
export interface Look { vp: Float32Array | number[]; cam: V3; time: number; sky: V3; ground: V3; moon: V3; fog: V3; haze: V3; lamp: V3; lampOn: number }

const FLOATS = 22, UNLIT: Light = { x: 0, z: 0, power: 0, seed: 0, col: [0, 0, 0] };

const PLACE = `
layout(location=0) in vec4 aQ; layout(location=1) in vec4 aC; layout(location=2) in vec2 aN;
layout(location=4) in vec4 iA;   // 位置、朝向
layout(location=5) in vec4 iB;   // 大小、高矮、转头、点头
layout(location=6) in vec4 iC;   // 火的位置 xz、亮度、种子
layout(location=7) in vec4 iD;   // 火光颜色、不透明度
layout(location=8) in vec4 iE;   // 染色、染多少
layout(location=9) in vec2 iF;   // 呼吸、备用
uniform mat4 uVP; uniform vec3 uPivot; uniform float uTime,uUnit;
#define aP aQ.xyz
#define aQi floor(aQ.w*32767.+.5)
#define aK floor(aQi/256.)
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float wob(float x,float s){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i+s*57.),h1(i+1.+s*57.),f); }
mat2 rot(float a){ float s=sin(a), c=cos(a); return mat2(c,s,-s,c); }
vec3 place(out vec3 n){
  vec3 p=aP*uUnit; n=vec3(aN,1.-abs(aN.x)-abs(aN.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); n=normalize(n);
  float t=uTime, s=iC.w;
  if(aK>9.5&&aK<10.5){ float x=abs(p.x); p.z+=(sin(x*8.-t*5.2)*.10+sin(x*3.-t*2.1)*.08)*x; p.y-=x*x*.12; }
  else if(aK>8.5&&aK<9.5){ float g=p.y*p.y; p.x+=sin(t*1.05+iA.x*.5+p.y*.4+s*9.)*g*(iB.w>.5?.10:.0022); p.z+=cos(t*.8+iA.z*.5+s*5.)*g*(iB.w>.5?.06:.0016); }
  if(iB.w<.5){ p.yz=rot(-iB.w)*p.yz; n.yz=rot(-iB.w)*n.yz; }
  p.xz=rot(-iB.z)*p.xz; n.xz=rot(-iB.z)*n.xz; p+=uPivot;
  float chest=smoothstep(.55,1.05,p.y)*iF.x; p.y+=chest*.012; p.z+=chest*.010;
  p*=iB.x; p.y*=iB.y; p.xz*=1.+(1.-iB.y)*.5;
  p.xz=rot(-iA.w)*p.xz; n.xz=rot(-iA.w)*n.xz;
  return p+iA.xyz;
}`;

const MESH_VS = `#version 300 es
precision highp float;
${PLACE}
centroid out vec3 vW; centroid out vec3 vN; centroid out vec4 vC; flat out float vK; centroid out float vG; flat out vec4 vL; flat out vec4 vF; flat out vec4 vT; flat out float vS;
void main(){ vec3 n; vec3 w=place(n); vW=w; vN=n; vC=aC; vK=aK; vG=mod(aQi,256.)/255.; vL=iC; vF=iD; vT=iE; vS=iB.x; gl_Position=uVP*vec4(w,1.); }`;

/** 从火那边看过去有没有东西挡着；火有大小，离得越远影子边缘越软 */
export const CAST = `
uniform highp samplerCubeShadow uCast; uniform vec4 uLamp;
float veil(vec3 p,vec3 n,int taps){
  if(uLamp.w<.01) return 1.;
  vec3 d=p+n*.035-uLamp.xyz; float len=length(d); vec3 w=d/len, x=normalize(cross(w,vec3(.31,.93,.17))), y=cross(w,x);
  float spin=6.28318*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), s=0.;
  for(int i=0;i<taps;i++){ float r=sqrt((float(i)+.5)/float(taps))*.062, a=float(i)*2.39996+spin; vec3 q=w+(x*cos(a)+y*sin(a))*r; vec3 b=abs(q*len); float m=max(b.x,max(b.y,b.z))-.05; s+=texture(uCast,vec4(q,.5+.5*(14.1/13.9-2.8/(13.9*m)))); }
  return mix(1.,s/float(taps),uLamp.w*smoothstep(13.,8.,len));
}`;

const MESH_FS = `#version 300 es
precision highp float;
centroid in vec3 vW; centroid in vec3 vN; centroid in vec4 vC; flat in float vK; centroid in float vG; flat in vec4 vL; flat in vec4 vF; flat in vec4 vT; flat in float vS; out vec4 o;
uniform vec3 uCam,uSky,uLand,uMoon,uFog,uHaze; uniform float uTime;
${TONE}${CAST}
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float wob(float x,float s){ float i=floor(x), f=fract(x); f=f*f*(3.-2.*f); return mix(h1(i+s*57.),h1(i+1.+s*57.),f); }
void main(){
  if(vW.y<-.012) discard;
  vec3 V=uCam-vW; float dist=length(V); V/=dist; vec3 N=normalize(vN); if(dot(N,V)<0.) N=-N; float seen=dot(N,V), alpha=vF.a;
  float fl=.84+.24*wob(uTime*5.3,vL.w)+.08*sin(uTime*12.+vL.w*90.);
  vec3 alb=lin(vC.rgb); if(vK>.5&&vK<1.5){ float y=dot(alb,vec3(.3,.59,.11)); vec3 t=lin(vT.rgb); alb=mix(alb,t*clamp(y/max(dot(t,vec3(.3,.59,.11)),.02),.35,2.4)*1.05,vT.a); }
  bool skin=vK>1.5&&vK<2.5, leaf=vK>8.5&&vK<9.5; if(leaf) alb*=1.25;
  float ao=vC.a, near=1./max(vS,.2);
  // 火光绕着形体慢慢暗下去，被挡住的地方留给反光和月光
  vec3 lamp=vec3(vL.x,.78*vS,vL.y), L=lamp-vW; float d=length(L); L/=max(d,.001); vec3 warm=mix(lin(vF.rgb),vec3(1.,.47,.17),.60);
  float fall=vL.z*fl/(.34+d*d*near*near*.40), nl=dot(N,L), wrap=leaf?.55:skin?.38:.26, lam=pow(clamp((nl+wrap)/(1.+wrap),0.,1.),1.35);
  float sh=1.; if(uLamp.w>.01&&distance(vL.xy,uLamp.xz)<.4) sh=veil(vW,N,10);
  vec3 fire=warm*lam*fall*2.5*mix(1.,ao,.45)*sh;
  if(skin) fire+=warm*vec3(1.,.36,.18)*fall*.34*smoothstep(-.45,.1,nl)*smoothstep(.55,.05,nl)*(.4+.6*sh);
  // 地面把火光弹回来，照亮下巴、衣摆、箱子的背面
  float g=length(vec2(vL.xy-vW.xz))*near; fire+=warm*vec3(1.,.74,.52)*vL.z*fl/(1.1+g*g*.55)*(.62-.38*N.y)*.30*ao*exp(-max(vW.y,0.)*.45*near);
  // 从背后勾出的暖边
  float edge=pow(1.-seen,3.2); fire+=warm*edge*clamp(dot(L,-V)*1.2+.2,0.,1.)*fall*(.35+.65*sh)*.9;
  vec3 hemi=(mix(uLand,uSky,N.y*.5+.5)*1.75+(uSky+vec3(.012))*seen*2.1)*(.25+.75*ao*ao);
  // 月亮在右后方：上沿一条冷光
  vec3 M=normalize(vec3(.42,.52,.62)); float ml=max(dot(N,M),0.); vec3 moon=uMoon*(ml*(.35+.65*ao)+edge*clamp(N.y+.55,0.,1.)*(.55+.9*max(dot(N,normalize(vec3(M.x,.25,M.z))),0.))*ao*1.5);
  vec3 c=alb*(hemi+moon+fire);
  if(vG>.01){ vec3 H=normalize(L+V); float e=exp2(2.+vG*6.5), k=vG*vG*(.35+.65*edge); c+=warm*pow(max(dot(N,H),0.),e)*fall*sh*k*(e*.03+.25)+uMoon*pow(max(dot(N,normalize(M+V)),0.),e)*k*2.2; }
  if(vK>2.5&&vK<3.5) c=mix(alb,vec3(1.,.55,.16)*max(alb.r,alb.g),.45)*(3.0+1.0*fl); else if(vK>3.5&&vK<4.5) c+=alb*(.42+.16*fl)*(.35+.65*ao); else if(vK>4.5&&vK<5.5) c=lin(vec3(1.,.34,.10))*(.25+5.*vL.z*wob(uTime*1.3+vW.x*9.+vW.z*7.,vL.w)); else if(vK>10.5) c+=alb*.6;
  // 还没坐下的你：一个亮着边的淡影
  if(vT.a>.8&&alpha<.985) c=mix(lin(vT.rgb)*(.30+.45*(N.y*.5+.5)+.9*lam*fall)+mix(lin(vT.rgb),vec3(1.),.35)*edge*2.4,c,smoothstep(.62,.985,alpha));
  float far=1.-exp(-max(dist-14.,0.)*.0125); c=mix(c,uFog+uHaze*exp(-max(vW.y,0.)*.5),far*.9);
  o=vec4(c*alpha,alpha);
}`;

// 影子：从火的位置往四周拍一张深度图
const SHADE_VS = `#version 300 es
precision highp float;
${PLACE}
void main(){ vec3 n; gl_Position=uVP*vec4(place(n),1.); }`;
const SHADE_FS = `#version 300 es
precision mediump float; void main(){}`;
/** 立方体六个面的朝向；头顶那面用不着 */
const FACES: [V3, V3][] = [[[1, 0, 0], [0, -1, 0]], [[-1, 0, 0], [0, -1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, -1, 0]], [[0, 0, -1], [0, -1, 0]]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function faceView(e: V3, f: V3, up: V3) {
  const s = cross(f, up), u = cross(s, f), zn = 0.1, zf = 14, A = (zf + zn) / (zf - zn), B = (-2 * zf * zn) / (zf - zn);
  return [s[0], u[0], A * f[0], f[0], s[1], u[1], A * f[1], f[1], s[2], u[2], A * f[2], f[2], -dot(s, e), -dot(u, e), -A * dot(f, e) + B, -dot(f, e)];
}

export class Stage {
  static readonly sources = [[MESH_VS, MESH_FS], [SHADE_VS, SHADE_FS]] as const;
  models: Record<string, Model> = {};
  triangles = 0;
  private unit = 10; private file: ArrayBuffer | null = null; private skip = 0;
  private vao!: WebGLVertexArrayObject; private verts!: WebGLBuffer; private tris!: WebGLBuffer; private spots!: WebGLBuffer; private count = 0;
  /** 走近的那堆火的影子 */
  cube: WebGLTexture | null = null; private faces: WebGLFramebuffer[] = []; private side = 0;
  private lists = new Map<string, number[]>(); private soft = new Map<string, number[]>(); private shades = new Map<string, number[]>();
  private data = new Float32Array(4096 * FLOATS); private loc = new Map<string, WebGLUniformLocation | null>();

  constructor(private gl: WebGL2RenderingContext) {}
  async load() {
    const res = await fetch(url); if (!res.ok) throw new Error('camp-models ' + res.status);
    this.file = await res.arrayBuffer();
    const size = new DataView(this.file).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(this.file, 4, size)));
    this.models = head.models; this.unit = head.unit; this.count = head.verts; this.skip = 4 + size;
  }
  get loaded() { return this.file !== null; }
  /** 显卡资源；画面丢失再恢复时会重来一遍 */
  upload() {
    const gl = this.gl; this.loc.clear();
    this.vao = gl.createVertexArray()!; gl.bindVertexArray(this.vao);
    this.verts = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.verts); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(this.file!, this.skip, this.count * 16), gl.STATIC_DRAW);
    this.tris = gl.createBuffer()!; gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.tris); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(this.file!, this.skip + this.count * 16), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) gl.enableVertexAttribArray(i);
    this.spots = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.spots); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 4; i < 10; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null); this.cube = null; this.faces = []; this.side = 0;
  }
  has(name: string) { return name in this.models; }
  clear() { for (const m of [this.lists, this.soft, this.shades]) for (const l of m.values()) l.length = 0; }
  add(name: string, x: number, y: number, z: number, light: Light | null, p: Prop = {}, shade = false) {
    if (!(name in this.models)) return;
    const lists = shade ? this.shades : (p.alpha ?? 1) < 0.995 ? this.soft : this.lists, l = light ?? UNLIT, t = p.tint;
    let list = lists.get(name); if (!list) lists.set(name, (list = []));
    list.push(x, y, z, p.yaw ?? 0, p.scale ?? 1, p.stretch ?? 1, p.turn ?? 0, p.nod ?? 0, l.x, l.z, l.power, l.seed, l.col[0], l.col[1], l.col[2], p.alpha ?? 1, t ? t[0] : 0, t ? t[1] : 0, t ? t[2] : 0, t ? (p.dye ?? 1) : 0, p.breath ?? 0, 0);
  }
  private u(g: WebGLProgram, id: string, name: string) { const k = id + name; let v = this.loc.get(k); if (v === undefined) this.loc.set(k, (v = this.gl.getUniformLocation(g, name))); return v; }
  private draw(g: WebGLProgram, id: string, lists: Map<string, number[]>) {
    const gl = this.gl; let n = 0; for (const l of lists.values()) n += l.length;
    if (!n) return;
    if (n > this.data.length) { this.data = new Float32Array(Math.ceil(n * 1.5)); }
    let at = 0; for (const l of lists.values()) { this.data.set(l, at); at += l.length; }
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.spots); gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, n), gl.DYNAMIC_DRAW);
    at = 0;
    for (const [name, l] of lists) {
      if (!l.length) continue;
      const m = this.models[name], many = l.length / FLOATS, from = m.base * 16;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.verts); gl.vertexAttribPointer(0, 4, gl.SHORT, true, 16, from); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, from + 8); gl.vertexAttribPointer(2, 2, gl.SHORT, true, 16, from + 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.spots);
      for (let i = 0; i < 6; i++) gl.vertexAttribPointer(4 + i, i < 5 ? 4 : 2, gl.FLOAT, false, FLOATS * 4, at * 4 + i * 16);
      gl.uniform3fv(this.u(g, id, 'uPivot'), m.pivot);
      gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, m.first * 2, many); at += l.length; this.triangles += (m.count / 3) * many;
    }
    gl.bindVertexArray(null);
  }
  render(g: WebGLProgram, v: Look) {
    const gl = this.gl; gl.useProgram(g); this.triangles = 0;
    gl.uniformMatrix4fv(this.u(g, 'm', 'uVP'), false, v.vp); gl.uniform1f(this.u(g, 'm', 'uUnit'), this.unit); gl.uniform1f(this.u(g, 'm', 'uTime'), v.time);
    gl.uniform3fv(this.u(g, 'm', 'uCam'), v.cam); gl.uniform3fv(this.u(g, 'm', 'uSky'), v.sky); gl.uniform3fv(this.u(g, 'm', 'uLand'), v.ground); gl.uniform3fv(this.u(g, 'm', 'uMoon'), v.moon); gl.uniform3fv(this.u(g, 'm', 'uFog'), v.fog); gl.uniform3fv(this.u(g, 'm', 'uHaze'), v.haze); this.shine(g, (n) => this.u(g, 'm', n), v);
    gl.disable(gl.BLEND); this.draw(g, 'm', this.lists);
    // 半透明的先只占住深度，再上色：每个只透出背景，不会透出自己的里面
    gl.colorMask(false, false, false, false); this.draw(g, 'm', this.soft); gl.colorMask(true, true, true, true);
    gl.enable(gl.BLEND); this.draw(g, 'm', this.soft);
  }
  /** 把影子交给要用它的着色器 */
  shine(g: WebGLProgram, at: (n: string) => WebGLUniformLocation | null, v: Look) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.dark()); gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(at('uCast'), 4); gl.uniform4f(at('uLamp'), v.lamp[0], v.lamp[1], v.lamp[2], v.lampOn);
  }
  /** 没走近时用一张 1×1 的空图顶着，着色器总得有东西可取 */
  private dark(side = this.side || 1) {
    const gl = this.gl; if (this.cube && side === this.side) return this.cube;
    if (this.cube) { gl.deleteTexture(this.cube); this.faces.forEach((f) => gl.deleteFramebuffer(f)); }
    this.side = side; this.cube = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.cube); gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.DEPTH_COMPONENT24, side, side);
    for (const [k, w] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_CUBE_MAP, k, w);
    this.faces = FACES.map((_, i) => { const f = gl.createFramebuffer()!; gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, this.cube, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.clear(gl.DEPTH_BUFFER_BIT); return f; });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); return this.cube;
  }
  cast(g: WebGLProgram, v: Look, side: number) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); gl.depthMask(true); this.dark(side); gl.bindTexture(gl.TEXTURE_CUBE_MAP, null); gl.activeTexture(gl.TEXTURE0);
    gl.useProgram(g); gl.uniform1f(this.u(g, 's', 'uUnit'), this.unit); gl.uniform1f(this.u(g, 's', 'uTime'), v.time);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.viewport(0, 0, side, side);
    FACES.forEach(([f, up], i) => { if (i === 2) return; gl.bindFramebuffer(gl.FRAMEBUFFER, this.faces[i]); gl.clear(gl.DEPTH_BUFFER_BIT); gl.uniformMatrix4fv(this.u(g, 's', 'uVP'), false, faceView(v.lamp, f, up)); this.draw(g, 's', this.shades); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.enable(gl.BLEND);
  }
}
