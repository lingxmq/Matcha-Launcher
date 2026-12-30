// 营地的着色器：夜空与地面、星星、以及所有光效贴片（地面火光、火焰、火星、烟、雾、空位）共用的一支。立体模型在 stage.ts，后期在 lens.ts。
import { TONE } from './lens';
import { CAST } from './stage';

const NOISE = `
float hash1(float n){ return fract(sin(n*127.1)*43758.5453); }
float hash2(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+17.1; a*=.5; } return s; }
`;
// 草地纹理和营火用同一套推移，往前走时地面跟着火一起过来；林间小路也长在这套坐标里
const GROUND = `
uniform float uOffset, uK, uR0, uOpen, uSpan;
float slotAt(float r){ return (r*r-uR0*uR0)/uK+uOffset; }
float trail(float s){ return uSpan*(.17*sin(s*.052+1.3)+.10*sin(s*.021+4.)); }
// 越远的地面推移得越快，按距离换一档花纹，粗细看上去就一致
vec2 flow(vec2 xz,float k){ float r=length(xz); return vec2(atan(xz.x,xz.y)*15.8, (r*r-uR0*uR0+uK*uOffset)/uR0*.5*k); }
float patchy(vec2 xz,float size,float seed){ float l=log2(max(length(xz)/uR0,.6))*1.6+1., i=floor(l), f=l-i;
  float a=mix(noise(flow(xz,exp2(-i))/size+seed),noise(flow(xz,exp2(-i-1.))/size+seed+3.7),smoothstep(0.,1.,f));
  return uOpen>.002?mix(a,noise(xz/size+seed*1.7),uOpen):a; }
`;

export const BACK_VS = `#version 300 es
layout(location=0) in vec2 a; out vec2 vN;
void main(){ vN=a; gl_Position=vec4(a,0.,1.); }`;

export const BACK_FS = `#version 300 es
precision highp float;
in vec2 vN; out vec4 o;
uniform vec3 uF,uR,uU,uCam; uniform vec2 uTan; uniform float uTime,uMoon,uGlow,uEnd;
uniform sampler2D uFloor; uniform vec2 uPix; uniform vec4 uHub; uniform vec3 uHubCol,uHaze;
uniform vec3 uTop,uMid,uHorizon,uGround,uTurf,uMoonCol;
${NOISE}${GROUND}${TONE}${CAST}
// 一排松树的剪影：每棵有自己的高矮，边缘是一层层枝条
float pines(float x,float y,float h){ float m=step(y,0.), aa=fwidth(x)*.9; for(int j=-1;j<=1;j++){ float i=floor(x)+float(j), k=.42+.58*hash1(i+3.7), c=i+.5+(hash1(i+9.1)-.5)*.8, t=y/(h*k); if(t<0.||t>1.) continue; float w=(1.-t)*.60*(.60+.40*(1.-fract(t*5.+hash1(i)))); m=max(m,smoothstep(aa,-aa,abs(x-c)-w)); } return m; }
void main(){
  vec3 ray=normalize(uF+uR*vN.x*uTan.x+uU*vN.y*uTan.y);
  float az=atan(ray.x,ray.z), el=asin(clamp(ray.y,-1.,1.)), rise=el+uCam.y/uEnd;
  vec3 c, add=vec3(0.);
  if(rise>-.001||ray.y>-.0005){
    float t=clamp(rise/.27,0.,1.);
    c=mix(uHorizon,uMid,smoothstep(0.,.42,t)); c=mix(c,uTop,smoothstep(.22,1.,t));
    // 银河
    float band=(el-(.15+az*.09))/.05; float milk=exp(-band*band)*(.35+.9*fbm(vec2(az*8.,el*34.)+3.));
    c+=mix(uMoonCol,uMid*1.6,.55)*milk*.13;
    // 薄云
    float cl=smoothstep(.5,.82,fbm(vec2(az*4.2+uTime*.004,el*26.-uTime*.002)));
    c=mix(c,mix(uHorizon,uMoonCol,.22),cl*.2*(1.-t*.6));
    // 月亮：盈亏就是扫描进度
    vec2 m=vec2(az-.40,el-.118)/.0215; float d=length(m);
    // 走近一堆火时，月亮要是正好在标题后面就躲进云里
    float hide=1.-uOpen*.86*smoothstep(.30,.20,abs(.40-atan(uF.x,uF.z)));
    float disc=smoothstep(1.,.95,d)*hide;
    float edge=sqrt(max(0.,1.-m.y*m.y)); float lit=smoothstep(-.12,.12,m.x-edge*(1.-2.*uMoon)+.14*smoothstep(.9,1.,uMoon));
    float sea=fbm(m*1.7+4.); vec3 mc=uMoonCol*(.82+.26*smoothstep(.62,.38,sea));
    c=mix(c,mix(c*.86+uMoonCol*.05,mc,lit),disc);
    c+=uMoonCol*(exp(-max(d-1.,0.)*.5)*.2+exp(-max(d-1.,0.)*.09)*.10)*(1.-disc)*(.25+.75*uMoon)*hide;
  } else {
    float d=-uCam.y/ray.y; vec2 P=uCam.xz+ray.xz*d; float r=length(P), far=1.-exp(-max(d-10.,0.)*.0115);
    vec4 lit=texture(uFloor,gl_FragCoord.xy*uPix); float warm=dot(lit.rgb,vec3(.4,.45,.15));
    // 大片的草和土、小路、火堆边踩秃的地
    float big=patchy(P,5.2,0.), mid=patchy(P,1.5,11.), way=slotAt(r), off=abs(az-trail(way))*r;
    float path=smoothstep(1.55,.55,off+(mid-.5)*1.5)*smoothstep(9.,15.,r);
    float bare=clamp(path*.95+smoothstep(.10,.75,warm*(.55+mid*.9))*.85+smoothstep(.62,.80,big*.7+mid*.3)*.55,0.,1.);
    if(uHub.z>.01) bare=max(bare,smoothstep(8.2,3.8,distance(P,uHub.xy)+(mid-.5)*2.6)*uHub.w);
    // 近处才看得清的草茎、土粒、碎石和松针
    float fine=1., bump=0.; vec2 tilt=vec2(0.); float near=smoothstep(62.,14.,d);
    if(near>.01){ vec2 g=mix(flow(P,1.),P,uOpen);
      float blade=noise(g*vec2(15.,5.)+big*4.)*.6+noise(g*vec2(34.,12.))*.4, grit=noise(g*11.)*.5+noise(g*29.)*.5, stone=smoothstep(.80,.88,noise(g*5.3+31.))*bare;
      float a1=noise(g*1.4+70.)*6.28, needle=smoothstep(.90,.97,noise(vec2(dot(g,vec2(cos(a1),sin(a1)))*6.,dot(g,vec2(-sin(a1),cos(a1)))*62.)))*.8;
      fine=mix(1.,mix(.55+.95*blade,.72+.56*grit,bare)*(1.+stone*.45)*(1.-needle*.30*bare),near);
      float e=.09; tilt=vec2(noise((g+vec2(e,0.))*3.1)-noise((g-vec2(e,0.))*3.1),noise((g+vec2(0.,e))*3.1)-noise((g-vec2(0.,e))*3.1))*near*1.6+(vec2(noise(g*13.+5.),noise(g*13.+9.))-.5)*near*.5; }
    vec3 earth=mix(uGround,vec3(.168,.142,.118),.52), grass=mix(uGround,uTurf,.30+.70*big*mid*1.9);
    c=mix(grass,earth,bare)*mix(1.,fine,.75)*(.80+.40*smoothstep(70.,12.,d));
    vec3 alb=mix(vec3(.105,.125,.045),vec3(.182,.150,.098),bare)*fine*(.78+.44*mid), gold=vec3(1.,1.32,1.55);
    add=alb*lit.rgb*gold*5.2; c*=lit.a;
    if(uHub.z>.01){ vec3 G=vec3(P.x,0.,P.y), L=uLamp.xyz-G; float q=length(L); L/=q; float h=length(L.xz)*q/uLamp.y*.78; vec3 N=normalize(vec3(-tilt.x*.42,1.,-tilt.y*.42));
      float sh=veil(G,vec3(0.,1.,0.),20); add+=alb*uHubCol*gold*uHub.z*max(dot(N,L)+.05,0.)/(.34+h*h*.17)*5.4*smoothstep(9.5,3.5,length(P-uHub.xy))*mix(.06,1.,sh); c*=mix(1.,.72+.28*sh,uHub.w*smoothstep(7.,3.,length(P-uHub.xy)))*(1.+.95*uHub.w*smoothstep(12.,4.5,length(P-uHub.xy))); }
    c=mix(c,mix(uGround,uHorizon,.5),far*.92); add=mix(add,uHaze+lit.rgb*.05,far*.9);
  }
  // 远山和两层树林，从山谷尽头长起来
  el=rise; float grow=clamp(150./uEnd,.8,1.7);
  float a1=az+uCam.x*.0006, a2=az+uCam.x*.0016, a3=az+uCam.x*.0036;
  float h1=.030+.036*fbm(vec2(a1*5.5+2.,1.))+.010*noise(vec2(a1*30.,4.));
  float h2=.012+.024*fbm(vec2(a2*4.+9.,2.));
  float h3=.001+.017*fbm(vec2(a3*3.+21.,3.));
  float px=fwidth(el)*1.1;
  float mist=.50+.5*fbm(vec2(az*6.-uTime*.006,el*18.));
  if(el>-.03){
    float base=smoothstep(-.004,.004,el);
    vec3 far1=mix(uHorizon,uMid,.42), far2=mix(uGround,uHorizon,.42), far3=mix(uGround,uHorizon,.17);
    c=mix(c,mix(far1,uHorizon,smoothstep(.04,.0,el)*.6),smoothstep(px,-px,el-h1)*base);
    c=mix(c,mix(far2,uHorizon,smoothstep(.034,-.002,el)*mist),max(pines(a2*210./grow,el-h2,.013*grow),pines(a2*128./grow+5.,el-h2,.017*grow))*base);
    c=mix(c,mix(far3,mix(uGround,uHorizon,.5),smoothstep(.022,-.004,el)*(.35+mist*.65)),max(pines(a3*120./grow,el-h3,.024*grow),pines(a3*74./grow+2.,el-h3,.031*grow))*base);
  }
  // 地平线上火海映出的暖光
  c+=vec3(1.,.52,.2)*uGlow*(exp(-abs(el-.004)*26.)*.055+exp(-max(el,0.)*9.)*.030)*exp(-az*az*1.3);
  c+=(hash2(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.010;
  o=vec4(unfilm(c)+add,1.);
}`;

export const STAR_VS = `#version 300 es
layout(location=0) in vec4 a;  // 方位、仰角、亮度、种子
layout(location=1) in vec3 b;  // 起始可见度、目标可见度、起始时间
uniform vec3 uF,uR,uU; uniform vec2 uTan; uniform float uTime,uPx,uHover,uFade;
out float vA; out float vB; out float vS;
void main(){
  vec3 d=vec3(sin(a.x)*cos(a.y),sin(a.y),cos(a.x)*cos(a.y));
  float z=dot(d,uF); vec2 p=vec2(dot(d,uR)/uTan.x,dot(d,uU)/uTan.y)/max(z,.001);
  float seen=mix(b.x,b.y,clamp((uTime-b.z-fract(a.w*7.3)*.5)/.45,0.,1.));
  float tw=.78+.22*sin(uTime*(1.1+fract(a.w*3.1)*2.2)+a.w*40.);
  float hot=abs(float(gl_VertexID)-uHover)<.5?1.:0.;
  vB=a.z; vS=a.w; vA=seen*mix(1.,tw,.4+.6*a.z)*uFade*(z>0.?1.:0.);
  gl_PointSize=(a.z>.4?mix(9.,15.,a.z)*(1.+hot*.9):1.5+a.z*2.6)*uPx;
  gl_Position=vec4(p,0.,1.);
}`;
export const STAR_FS = `#version 300 es
precision mediump float;
in float vA; in float vB; in float vS; out vec4 o; uniform vec3 uStar;
void main(){
  vec2 p=gl_PointCoord*2.-1.; float d=length(p);
  vec3 c=mix(uStar,mix(vec3(1.,.86,.7),vec3(.78,.88,1.),fract(vS*5.7)),.5);
  float k;
  if(vB>.4){ float ray=max(0.,1.-abs(p.x)*9.)*max(0.,1.-abs(p.y))+max(0.,1.-abs(p.y)*9.)*max(0.,1.-abs(p.x)); k=smoothstep(.30,.10,d)+exp(-d*5.)*.55*step(d,1.)+ray*.42; k*=smoothstep(1.,.7,d); }
  else k=smoothstep(1.,.3,d)*(.24+vB*1.1);
  k*=vA; o=vec4(c*c*k*(vB>.4?1.05:.55),k*.1);
}`;

// kind：0 地面火光 1 远处的火 2 地面暗影 3 光点 4 烟团 5 空位 6 光晕和火星 7 火焰 8 烟柱 9 地雾。0 和 2 画进地面光照图，其余画进场景
export const QUAD_VS = `#version 300 es
layout(location=0) in vec2 aQ;
layout(location=1) in vec3 iPos;
layout(location=2) in vec2 iSize;
layout(location=3) in vec4 iUv;
layout(location=4) in vec4 iCol;
layout(location=5) in vec4 iMisc;
uniform mat4 uVP; uniform vec3 uR,uCam;
out vec2 vQ; out vec3 vW; flat out vec4 vUv; out vec4 vCol; flat out vec4 vM; out float vD;
void main(){
  float k=iMisc.x; vec3 p;
  if(k<.5||(k>1.5&&k<2.5)||(k>4.5&&k<5.5)) p=iPos+vec3(aQ.x*iSize.x,.02,(aQ.y-.5)*iSize.y);
  else if(k>2.5&&k<6.5) p=iPos+uR*aQ.x*iSize.x+vec3(0.,(aQ.y-.5)*iSize.y,0.);
  else p=iPos+uR*(aQ.x*iSize.x)+vec3(0.,aQ.y*iSize.y,0.);
  vQ=aQ; vW=p; vUv=iUv; vCol=iCol; vM=iMisc; vD=distance(uCam,iPos);
  gl_Position=uVP*vec4(p,1.);
}`;

export const QUAD_FS = `#version 300 es
precision highp float;
in vec2 vQ; in vec3 vW; flat in vec4 vUv; in vec4 vCol; flat in vec4 vM; in float vD; out vec4 o;
uniform float uTime,uSolid; uniform vec3 uFog,uAccent,uHaze;
${NOISE}${TONE}
float flick(float s){ return .84+.16*noise(vec2(uTime*5.3+s*57.,s*11.))+.08*sin(uTime*13.+s*90.); }
// 火舌：从下往上越来越散，边缘被气流撕开；返回强弱，1 是最亮的火心
float blaze(vec2 p,float s,float t){
  float y=max(p.y,0.), up=smoothstep(.04,.85,y), f=-1.;
  float bend=(noise(vec2(y*1.25-t*.85,s*31.))-.5)*.62*up+(noise(vec2(y*3.3-t*1.7,s*17.))-.5)*.30*up;
  // 一根主火舌，左右各两根矮的，各晃各的
  for(int i=0;i<5;i++){ float n=float(i), g=i==0?0.:(mod(n,2.)<.5?1.:-1.), far=i<3?.17:.33;
    float h=i==0?.90+.08*noise(vec2(t*.8,s*7.)):(i<3?.66:.40)+.20*noise(vec2(t*(.9+n*.13)+n*9.,s*23.)), q=y/h;
    float c=g*far*.80*(1.-q*.62)+bend*1.25*(i==0?1.:.75+.1*n)+(noise(vec2(y*4.6-t*2.3+n*5.,s*11.+n))-.5)*.17*smoothstep(.1,.9,q);
    float w=(i==0?.215:i<3?.135:.095)*pow(max(1.-q,0.),.72)*(.72+.28*smoothstep(-.05,.22,q))+.004;
    f=max(f,q<1.?mix(-1.,max(1.-abs(p.x-c)/w,-1.),smoothstep(1.,.78,q))+.14*(1.-q):-1.); }
  float curl=noise(vec2(p.x*4.2+s*9.,y*3.1-t*2.0))*.6+noise(vec2(p.x*9.-s*5.,y*6.4-t*3.4))*.4;
  return f*.95+(curl-.5)*(.30+.85*y)-y*.10;
}
void main(){
  float k=vM.x, seed=vM.y, heat=vM.z; float a=vCol.a; vec3 col=lin(vCol.rgb);
  float fog=exp(-max(vD-14.,0.)*.0105);
  if(k<.5){
    vec2 d=vec2(vQ.x,vQ.y-.5)*2.; float r=length(d); if(r>1.) discard; float shade=1.;
    // 远处的人影：从火边向外拉长，越远越淡越软
    if(vUv.x>.5){ float n=vUv.y, st=6.28318/n; float an=atan(d.x,d.y)-vUv.w; float mid=(floor(an/st)+.5)*st; float off=abs(an-mid); float turn=abs(mod(mid+3.14159,6.28318)-3.14159);
      float on=smoothstep(.02,-.02,turn-(vUv.x/n)*3.14159); shade=1.-on*.74*smoothstep(st*.46,st*.05,off)*smoothstep(vUv.z*.8,vUv.z*1.5,r)*(1.-r*.75); }
    float f=(1.-r)*(1.-r)*(.55+.9/(1.+r*r*22.)); o=vec4(col*f*shade*flick(seed)*heat*a,0.);
  } else if(k<1.5){
    vec2 p=vec2(vQ.x*2.,vQ.y); float fl=flick(seed); vec2 q=vec2(p.x*2.1,(p.y-.10)*1.62);
    float sway=(noise(vec2(uTime*1.3+seed*50.,q.y*1.7))-.5)*q.y*.62;
    float w=.44*pow(max(1.-q.y,0.),.80)*smoothstep(-.12,.14,q.y), body=smoothstep(.0,.55,1.-abs(q.x+sway)/max(w,.004))*step(0.,1.-q.y);
    float halo=exp(-dot(vec2(q.x*.8,q.y-.34),vec2(q.x*.8,q.y-.34))*2.8)*smoothstep(1.,.5,max(abs(p.x),abs(vQ.y*2.-1.)));
    float w1=clamp((col.r-max(col.g,col.b))*2.2+.35,0.,1.); vec3 c=mix(col*mix(vec3(1.),vec3(1.,.7,.6),w1)*1.1,mix(col,vec3(1.,.50,.10),.6*w1)*2.1,body*body*(1.-q.y*.6))*body+col*halo*.20; float h=min(heat,1.3);
    // 再远就只剩一粒暖光
    float speck=smoothstep(70.,150.,vD); vec2 e=vec2(p.x*1.15,(vQ.y-.24)*2.); float ball=exp(-dot(e,e)*9.); c=mix(c,mix(col,vec3(1.,.46,.12),.5*w1)*(ball*2.6+exp(-dot(e,e)*2.6)*smoothstep(1.,.5,abs(p.x))*.22),speck); body=mix(body,ball,speck);
    o=vec4(c*fl*h*a*mix(.30,1.,fog*fog),body*.7*min(h,1.)*a*fog);
  } else if(k<2.5){
    float r=length(vec2(vQ.x,vQ.y-.5))*2.; o=vec4(0.,0.,0.,smoothstep(1.,.12,r)*a);
  } else if(k<3.5){
    float d=length(vec2(vQ.x,vQ.y-.5))*2.; float g=smoothstep(.30,.0,d)*3.2+exp(-d*d*7.)*.35; g*=smoothstep(1.,.6,d); o=vec4(col*g*a,min(g,1.)*a*.12);
  } else if(k<4.5){
    vec2 p=vec2(vQ.x,vQ.y-.5)*2.; float d=length(p); float n=fbm(p*1.6+vec2(seed*9.,-uTime*.35)); float g=smoothstep(1.,.15,d+(n-.45)*.8)*a; o=vec4(mix(uFog,col,.35)*g,g);
  } else if(k<5.5){
    vec2 d=vec2(vQ.x,vQ.y-.5)*2.; float r=length(d); if(r>1.) discard; float pulse=.5+.5*sin(uTime*2.4+seed*6.), an=atan(d.x,d.y);
    // 一圈会呼吸的暖光，外加一粒绕着走的火星
    float ring=exp(-pow((r-.78)/.019,2.))*(.85+.35*pulse)+exp(-abs(r-.78)*17.)*.16+smoothstep(.80,.0,r)*(.05+.05*pulse+heat*.22), run=mod(an-uTime*1.5,6.28318)/6.28318; ring+=exp(-pow((r-.78)/.030,2.))*pow(run,7.)*3.;
    o=vec4(lin(uAccent)*ring*a*(1.-smoothstep(.93,1.,r)),ring*a*.10);
  } else if(k<6.5){
    vec2 p=vec2(vQ.x,vQ.y-.5)*2.; float t=uTime*(1.+seed*.25)+seed*83., d2=dot(p*vec2(1.15,1.),p*vec2(1.15,1.));
    vec3 c=col*exp(-d2*4.2)*smoothstep(1.,.5,max(abs(p.x),abs(p.y)))*.085*flick(seed)*heat;
    if(vUv.x>.5) for(int i=0;i<12;i++){ float h=hash1(seed*71.+float(i)*3.3), h2=hash1(h*91.+2.), life=fract(t*(.13+h*.17)+h*7.); vec2 s=vec2((h2-.5)*.30+sin(t*(1.1+h)+h*40.)*.10*life+sin(t*2.7+h2*30.)*.035*life,-.16+life*(.75+.4*h2)); float sz=.0026+.0038*h2*(1.-life*.5); vec2 e=(p-s)*vec2(1.,.62); float sp=smoothstep(sz,sz*.2,length(e))*pow(1.-life,.7)*smoothstep(0.,.06,life); c+=mix(col,vec3(1.,.42,.10),.55)*sp*(3.2+2.*sin(t*9.+h*50.)*h); }
    o=vec4(c*a*mix(.4,1.,fog),0.);
  } else if(k<7.5){
    vec2 p=vec2(vQ.x*2.,vQ.y*1.08-.04); float t=uTime*(.92+seed*.2)+seed*61., f=blaze(p*vec2(.62,1.),seed,t); f*=smoothstep(1.,.86,abs(p.x));
    f*=smoothstep(1.0,.80,p.y); float edge=smoothstep(.03,.15,f), mid=smoothstep(.10,.55,f+.10-p.y*.22), core=smoothstep(.42,1.10,f+.16-p.y*.62);
    // 暖色的火走橙黄，绿火、紫火留住自己的颜色
    float w=clamp((col.r-max(col.g,col.b))*2.2+.35,0.,1.);
    vec3 rim=mix(col*col*1.1,mix(col*vec3(1.,.48,.40),vec3(1.,.20,.02),.45)*.95,w), warm=mix(col*1.05,mix(col,vec3(1.,.30,.035),.5)*1.25,w), hot=mix(mix(col,vec3(1.),.16)*2.1,mix(col,vec3(1.,.44,.055),.80)*1.95,w);
    vec3 c=(mix(mix(rim,warm,mid),hot,core)+mix(vec3(.72,.86,.80),vec3(1.,.66,.24)*1.7,w)*core*core*core*smoothstep(.62,.06,p.y))*flick(seed)*min(heat,1.25);
    // 火根贴着木柴，微微发蓝发暗
    float root=smoothstep(-.03,.13,p.y); float cover=edge*root*a; if(uSolid>.5&&cover<.35) discard; o=vec4(c*cover*mix(.35,1.,fog),cover*mix(.50,.80,mid)*mix(.6,1.,fog));
  } else if(k<8.5){
    vec2 p=vec2(vQ.x*2.,vQ.y); float t=uTime*.16+seed*31., bend=(noise(vec2(p.y*1.6-t,seed*9.))-.5)*1.1*p.y+p.y*p.y*.35, w=.045+.30*p.y, x=(p.x+.12-bend)/w; float n=fbm(vec2(p.x*2.2+seed*7.,p.y*3.4-t*2.6));
    float g=exp(-x*x*1.6)*smoothstep(.0,.16,p.y)*smoothstep(1.,.35,p.y)*smoothstep(.30,.72,n)*a*mix(.35,1.,fog)*smoothstep(1.,.75,abs(p.x)); o=vec4((uFog*1.6+col*.045*exp(-p.y*6.))*g,g);
  } else {
    vec2 p=vec2(vQ.x*2.,vQ.y); float n=fbm(vec2(p.x*2.4+seed*13.+uTime*.018,p.y*1.5-seed*5.-uTime*.010)); float g=smoothstep(.30,.75,n)*smoothstep(1.,.35,abs(p.x))*smoothstep(0.,.22,p.y)*smoothstep(1.,.30,p.y)*a; o=vec4((uFog*1.05+uHaze*1.1+col*.012)*g*.75,g*.75);
  }
}`;
