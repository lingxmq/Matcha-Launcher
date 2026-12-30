// 镜头：先把场景画成高动态范围，再做辉光、景深、调色，最后才上屏。
// 营火可以比屏幕亮好几倍，辉光和远处虚化成的光斑都靠这个。

/** 屏幕上的颜色和场景里的亮度互相换算；夜空和雾的取色沿用主题色，要先换回亮度 */
export const TONE = `
vec3 lin(vec3 c){ return c*c*(c*.305+.695); }
vec3 film(vec3 x){ x=max(x,0.); return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2)); }
vec3 unfilm(vec3 c){ vec3 y=pow(clamp(c,0.,.985),vec3(2.2)), a=2.51-2.43*y, b=.59*y-.03; return (b+sqrt(b*b+.56*a*y))/(2.*a); }
`;
/** 和 TONE 里的 unfilm 是同一个算式 */
export const unfilm = (c: number) => { const y = Math.pow(Math.min(Math.max(c, 0), 0.985), 2.2), a = 2.51 - 2.43 * y, b = 0.59 * y - 0.03; return (b + Math.sqrt(b * b + 0.56 * a * y)) / (2 * a); };

const FULL_VS = `#version 300 es
layout(location=0) in vec2 a; out vec2 uv; void main(){ uv=a*.5+.5; gl_Position=vec4(a,0.,1.); }`;

// 一级级缩小。第一级压住孤立的亮点，免得闪
const DOWN_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA; uniform vec2 uPx; uniform float uFirst;
vec3 s(float x,float y){ return min(texture(uA,uv+vec2(x,y)*uPx).rgb,vec3(60.)); }
void main(){
  vec3 a=s(-1.,-1.), b=s(1.,-1.), c=s(-1.,1.), d=s(1.,1.), e=s(0.,0.), f=s(-2.,0.), g=s(2.,0.), h=s(0.,-2.), i=s(0.,2.);
  if(uFirst>.5){ vec4 w=1./(1.+vec4(dot(a,vec3(.33)),dot(b,vec3(.33)),dot(c,vec3(.33)),dot(d,vec3(.33)))); o=vec4((a*w.x+b*w.y+c*w.z+d*w.w)/(w.x+w.y+w.z+w.w),1.); }
  else o=vec4((a+b+c+d)*.16+e*.16+(f+g+h+i)*.05,1.);
}`;
const UP_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA; uniform vec2 uPx; uniform float uGain;
vec3 s(float x,float y){ return texture(uA,uv+vec2(x,y)*uPx).rgb; }
void main(){ o=vec4((s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))/16.*uGain,1.); }`;

const FOCUS = `
uniform sampler2D uDepth; uniform vec4 uFocus; uniform vec3 uBlur;  // 焦点距离、清晰的前后范围、过渡长度；远处、近处、夜空的虚化像素
float away(vec2 p){ float z=texture(uDepth,p).r*2.-1.; return 2.*.25*420./(420.25-z*419.75); }
float soft(vec2 p){ float z=away(p); if(z>400.) return uBlur.z; return z>uFocus.x?uBlur.x*clamp((z-uFocus.x-uFocus.z)/uFocus.w,0.,1.):uBlur.y*clamp((uFocus.x-uFocus.y-z)/(uFocus.x*.22),0.,1.); }
`;
const NEAR_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA; uniform vec2 uPx;${FOCUS}
void main(){ vec3 c=(min(texture(uA,uv+uPx*vec2(-.5,-.5)).rgb,vec3(24.))+min(texture(uA,uv+uPx*vec2(.5,-.5)).rgb,vec3(24.))+min(texture(uA,uv+uPx*vec2(-.5,.5)).rgb,vec3(24.))+min(texture(uA,uv+uPx*vec2(.5,.5)).rgb,vec3(24.)))*.25; o=vec4(c,soft(uv)); }`;
// 圆形光斑：每个点只扩散到自己该有的大小，清楚的东西不会被背景糊进来
const BOKEH_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA; uniform vec2 uPx; uniform float uMax; uniform int uTaps;
void main(){
  vec4 c=texture(uA,uv); vec3 sum=c.rgb; float n=1., far=c.a;
  float spin=6.28318*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=1;i<uTaps;i++){ float r=sqrt(float(i)/float(uTaps))*uMax, a=float(i)*2.39996+spin*.15; vec4 s=texture(uA,uv+vec2(cos(a),sin(a))*r*uPx); float k=s.a; if(k>c.a) k=min(k,c.a*2.); float m=smoothstep(r-1.,r+1.,k); sum+=mix(sum/n,s.rgb,m); far+=mix(c.a,s.a,m); n+=1.; }
  o=vec4(sum/n,far/n);
}`;
const FINAL_FS = `#version 300 es
precision highp float; in vec2 uv; out vec4 o; uniform sampler2D uA,uB,uC; uniform vec2 uPx; uniform float uGlow,uTime,uSoft; uniform vec3 uCool;${FOCUS}${TONE}
float grain(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
void main(){
  vec3 c=texture(uA,uv).rgb;
  if(uSoft>.5){ vec4 b=texture(uC,uv); c=mix(c,b.rgb,smoothstep(.35,1.6,max(soft(uv),b.a*.6))); }
  c+=texture(uB,uv).rgb*uGlow;
  vec2 v=(uv-.5)*vec2(.92,.98); c*=1.-smoothstep(.18,.82,dot(v,v)*2.)*.46;
  c=film(c);
  // 暗部偏冷、亮部偏暖，对比柔和
  float y=dot(c,vec3(.3,.59,.11)); c=mix(c,c*c*(3.-2.*c),.16); c+=uCool*(1.-y)*(1.-y)*.030; c=mix(vec3(y),c,1.05);
  c+=(grain(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.012;
  o=vec4(c,1.);
}`;

export interface Focus { at: number; before: number; after: number; ease: number; far: number; near: number; sky: number }
type Target = { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number };
type U = (p: WebGLProgram, name: string) => WebGLUniformLocation | null;

export class Lens {
  static readonly sources = [[FULL_VS, DOWN_FS], [FULL_VS, UP_FS], [FULL_VS, NEAR_FS], [FULL_VS, BOKEH_FS], [FULL_VS, FINAL_FS]] as const;
  progs: WebGLProgram[] = [];
  w = 0; h = 0;
  /** 地面火光：先单独画成半张小图，再由地面一次取用 */
  floor: Target | null = null;
  private shot: Target | null = null; private depth: WebGLTexture | null = null;
  private msaa: { fb: WebGLFramebuffer; color: WebGLRenderbuffer; depth: WebGLRenderbuffer } | null = null;
  private glow: Target[] = []; private pre: Target | null = null; private bokeh: Target | null = null; private grade = 1;

  constructor(private gl: WebGL2RenderingContext, private u: U) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('hdr');
  }
  private target(w: number, h: number, inner: number, format: number): Target {
    const gl = this.gl, tex = gl.createTexture()!, fb = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, inner, w, h);
    const f = format === gl.DEPTH_COMPONENT ? gl.NEAREST : gl.LINEAR;
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (format !== gl.DEPTH_COMPONENT) { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); }
    return { fb, tex, w, h };
  }
  private drop(t: Target | null) { if (t) { this.gl.deleteFramebuffer(t.fb); this.gl.deleteTexture(t.tex); } }
  /** 画面丢失后旧的资源已经作废，直接忘掉 */
  forget() { this.floor = this.shot = this.pre = this.bokeh = null; this.depth = null; this.msaa = null; this.glow = []; this.w = this.h = 0; }
  resize(w: number, h: number, grade: number) {
    if (w === this.w && h === this.h && grade === this.grade && this.shot) return;
    const gl = this.gl; this.w = w; this.h = h; this.grade = grade;
    for (const t of [this.floor, this.shot, this.pre, this.bokeh, ...this.glow]) this.drop(t);
    if (this.depth) gl.deleteTexture(this.depth);
    if (this.msaa) { gl.deleteFramebuffer(this.msaa.fb); gl.deleteRenderbuffer(this.msaa.color); gl.deleteRenderbuffer(this.msaa.depth); }
    const half = (v: number) => Math.max(2, v >> 1);
    this.shot = this.target(w, h, gl.RGBA16F, gl.RGBA);
    const d = this.target(w, h, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT); gl.deleteFramebuffer(d.fb); this.depth = d.tex;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shot.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.depth, 0);
    const samples = grade > 0.9 ? Math.min(4, gl.getParameter(gl.MAX_SAMPLES) as number) : grade > 0.5 ? 2 : 0;
    if (samples) {
      const fb = gl.createFramebuffer()!, color = gl.createRenderbuffer()!, depth = gl.createRenderbuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA16F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
      gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
      this.msaa = { fb, color, depth };
    } else this.msaa = null;
    this.floor = this.target(half(w), half(h), gl.RGBA16F, gl.RGBA);
    this.pre = this.target(half(w), half(h), gl.RGBA16F, gl.RGBA); this.bokeh = this.target(half(w), half(h), gl.RGBA16F, gl.RGBA);
    this.glow = []; for (let i = 0, a = half(w), b = half(h); i < 6 && Math.min(a, b) > 6; i++, a = half(a), b = half(b)) this.glow.push(this.target(a, b, gl.RGBA16F, gl.RGBA));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  aim(t: 'floor' | 'scene') {
    const gl = this.gl;
    if (t === 'floor') { gl.bindFramebuffer(gl.FRAMEBUFFER, this.floor!.fb); gl.viewport(0, 0, this.floor!.w, this.floor!.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); return; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.msaa ? this.msaa.fb : this.shot!.fb); gl.viewport(0, 0, this.w, this.h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT);
  }
  bind(unit: number, tex: WebGLTexture | null) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
  /** 收尾：把画好的场景变成最后的画面 */
  develop(tri: WebGLVertexArrayObject, f: Focus, time: number, bloom: number, cool: readonly number[]) {
    const gl = this.gl, [down, up, near, bokeh, final] = this.progs, u = this.u, shot = this.shot!;
    if (this.msaa) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, shot.fb);
      gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.msaa.fb); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    }
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.bindVertexArray(tri);
    const pass = (p: WebGLProgram, to: Target | null, from: Target) => {
      gl.useProgram(p); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, to ? to.w : this.w, to ? to.h : this.h);
      this.bind(0, from.tex); gl.uniform1i(u(p, 'uA'), 0); gl.uniform2f(u(p, 'uPx'), 1 / from.w, 1 / from.h);
    };
    const focus = (p: WebGLProgram, k: number) => { this.bind(1, this.depth); gl.uniform1i(u(p, 'uDepth'), 1); gl.uniform4f(u(p, 'uFocus'), f.at, f.before, f.after, f.ease); gl.uniform3f(u(p, 'uBlur'), f.far * k, f.near * k, f.sky * k); };
    const tri3 = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disable(gl.BLEND);
    this.glow.forEach((t, i) => { pass(down, t, i ? this.glow[i - 1] : shot); gl.uniform1f(u(down, 'uFirst'), i ? 0 : 1); tri3(); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.glow.length - 1; i > 0; i--) { pass(up, this.glow[i - 1], this.glow[i]); gl.uniform1f(u(up, 'uGain'), 0.92); tri3(); }
    gl.disable(gl.BLEND);
    const k = this.h / 1000, soft = this.grade > 0.5 && Math.max(f.far, f.near) * k > 0.6;
    if (soft) {
      pass(near, this.pre, shot); focus(near, k * 0.5); tri3();
      pass(bokeh, this.bokeh, this.pre!); gl.uniform1f(u(bokeh, 'uMax'), Math.max(f.far, f.near) * k * 0.5); gl.uniform1i(u(bokeh, 'uTaps'), this.grade > 0.9 ? 44 : 22); tri3();
    }
    pass(final, null, shot); focus(final, k * 0.5);
    this.bind(2, this.glow[0].tex); gl.uniform1i(u(final, 'uB'), 2); this.bind(3, soft ? this.bokeh!.tex : this.glow[0].tex); gl.uniform1i(u(final, 'uC'), 3);
    gl.uniform1f(u(final, 'uSoft'), soft ? 1 : 0); gl.uniform1f(u(final, 'uGlow'), bloom); gl.uniform1f(u(final, 'uTime'), time); gl.uniform3f(u(final, 'uCool'), cool[0], cool[1], cool[2]); tri3();
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(null); gl.activeTexture(gl.TEXTURE0); gl.depthMask(true);
  }
}
