// All GLSL for the page. Everything renders in linear light; only the final
// composite converts to sRGB.
const H = `#version 300 es
precision highp float;
precision highp int;
`;

const NOISE = `
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(.8,.6,-.6,.8);
  for(int i=0;i<5;i++){s+=a*noise(p);p=m*p*2.03+7.1;a*=.5;}return s;}
`;

export const fullVS = H + `
out vec2 vUv;
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vUv=p*.5+.5;gl_Position=vec4(p,0,1);}`;

// ---------------------------------------------------------------- cubes
const CUBE_IN = `
layout(location=0) in vec3 aP;
layout(location=1) in vec3 aN;
layout(location=2) in vec4 iPos;    // xyz, spin angle
layout(location=3) in vec4 iCol;    // rgb, scale
layout(location=4) in vec4 iAxis;   // spin axis, seed
layout(location=5) in float iGlow;
layout(location=6) in vec3 iStretch;
vec3 spin(vec3 v){float c=cos(iPos.w),s=sin(iPos.w);vec3 k=iAxis.xyz;
  return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c);}
`;

export const cubeVS = H + CUBE_IN + `
uniform mat4 uVP;
uniform mat4 uSM;
uniform float uMirror;
uniform float uFloor;
out vec3 vW; out vec3 vN; out vec3 vC; out float vG; out vec4 vS;
void main(){
  vec3 w=spin(aP*iStretch)*iCol.w+iPos.xyz;
  vW=w; vN=spin(aN); vC=iCol.rgb; vG=iGlow; vS=uSM*vec4(w,1.);
  if(uMirror>.5) w.y=2.*uFloor-w.y;
  gl_Position=uVP*vec4(w,1.);
}`;

export const cubeFS = H + `
precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec3 vC; in float vG; in vec4 vS;
uniform vec3 uEye, uKey, uKeyC, uAmbT, uAmbB, uRim, uPt, uPtC;
uniform float uPtR, uEmis, uMirror, uFloor, uDim;
uniform sampler2DShadow uShadow;
out vec4 o;
vec3 env(vec3 r){
  vec3 c=mix(uAmbB,uAmbT,smoothstep(-.6,.9,r.y));
  c+=uKeyC*smoothstep(.72,.95,dot(r,uKey))*1.3;
  c+=uRim*smoothstep(.12,.0,abs(r.x*.8+r.y*.35-.25))*smoothstep(-.1,.5,r.z)*1.4;
  return c;
}
float shade(vec3 n){
  vec3 p=vS.xyz*.5+.5;
  if(p.z>1.||any(lessThan(p.xy,vec2(0)))||any(greaterThan(p.xy,vec2(1)))) return 1.;
  p.z-=.0022;
  float t=1.1/float(textureSize(uShadow,0).x);
  return .25*(texture(uShadow,p+vec3(-t,-t,0))+texture(uShadow,p+vec3(t,-t,0))
             +texture(uShadow,p+vec3(-t,t,0))+texture(uShadow,p+vec3(t,t,0)));
}
void main(){
  if(uMirror>.5 && vW.y<uFloor) discard;
  vec3 N=normalize(vN), V=normalize(uEye-vW), H=normalize(V+uKey);
  float nl=max(dot(N,uKey),0.), sh=nl>0.?shade(N):0.;
  vec3 amb=mix(uAmbB,uAmbT,N.y*.5+.5);
  vec3 col=vC*(amb+uKeyC*nl*sh+uEmis);
  float fr=.045+.955*pow(1.-max(dot(N,V),0.),5.);
  col+=env(reflect(-V,N))*(fr*.75+.05)*(.55+.45*sh);
  col+=uKeyC*pow(max(dot(N,H),0.),90.)*sh*.9;
  vec3 d=uPt-vW; float l2=dot(d,d);
  col+=(vC*.85+.05)*uPtC*max(dot(N,d)/sqrt(l2+1e-3)*.7+.3,0.)/(1.+l2/(uPtR*uPtR));
  col*=uDim;
  col+=vC*vG*1.7+vG*vG*.22;
  o=vec4(col,1.);
}`;

export const depthVS = H + CUBE_IN + `
uniform mat4 uVP;
void main(){gl_Position=uVP*vec4(spin(aP*iStretch)*iCol.w+iPos.xyz,1.);}`;
export const depthFS = H + `void main(){}`;

// ---------------------------------------------------------------- background
export const bgFS = H + NOISE + `
in vec2 vUv; out vec4 o;
uniform float uT, uAsp, uFever;
uniform vec4 uW;       // brand, neon night, violet day, finale
uniform vec2 uC;       // focus of the 3D scene, same space as p
uniform vec3 uArena;
uniform vec4 uWav[6];  // x, y, radius, strength
const vec3 PINK=vec3(.78,.022,.13), BLUE=vec3(.0,.085,.45);

vec3 brand(vec2 p,float deep){
  vec2 q=vec2(fbm(p*1.3+uT*.05),fbm(p*1.3+vec2(5.2,1.3)-uT*.06));
  float n=fbm(p*1.7+q*1.9+uT*.03);
  float k=smoothstep(-.75,.75,p.y*.85+p.x*.35+(n-.5)*1.5);
  vec3 c=mix(PINK,BLUE,k);
  // hot filaments where the two colours meet
  float f=pow(1.-abs(2.*k-1.),5.)*smoothstep(.35,.75,n);
  c+=vec3(1.,.22,.32)*f*.55;
  // the arcs of the logo, travelling outwards above and below the focus
  vec2 d=p-uC; float r=length(d), a=abs(d.x)/max(r,1e-3);
  float w=sin(r*17.-uT*1.7); w=smoothstep(.55,.95,w)*smoothstep(.78,.6,a)*exp(-r*.75);
  c+=mix(PINK,vec3(1.,.4,.5),.4)*w*.2;
  return c*mix(1.,.55,deep)*(1.-.28*smoothstep(.3,1.6,length(p)));
}
vec3 night(vec2 p){
  vec2 q=vec2(fbm(p*1.1+uT*.02),fbm(p*1.1+9.-uT*.025));
  float n=fbm(p*1.5+q*2.2);
  vec3 c=vec3(.0025,.004,.011);
  c+=uArena*pow(smoothstep(.38,.95,n),1.6)*.34;
  c+=vec3(.0,.06,.12)*smoothstep(.45,.9,q.y)*.45;
  // the planet edge from the game's artwork
  float R=3.2; vec2 e=p-vec2(.25,-R-.78); float h=length(e)-R;
  float lim=exp(-abs(h)*70.)*1.1+exp(-max(h,0.)*7.)*.16;
  c=mix(c,vec3(.001,.002,.006),smoothstep(.0,-.03,h)*.85);
  c+=mix(vec3(.09,.42,1.),uArena,.35)*lim*exp(-p.x*p.x*.55);
  // fever: flames at the edges
  float dx=min(vUv.x,1.-vUv.x)*uAsp, dy=min(vUv.y,1.-vUv.y);
  float fl=noise(vec2(p.x*5.+uT,p.y*6.-uT*2.6))*.6+noise(vec2(p.x*13.,p.y*15.-uT*5.))*.4;
  float ed=1.-smoothstep(0.,(.05+fl*.16)*min(uAsp,1.),min(dx,dy));
  c+=mix(vec3(1.,.04,.55),vec3(1.,.5,.04),clamp(vUv.y*.8+fl-.6,0.,1.))*ed*ed*ed*uFever*.7;
  return c;
}
float box(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
vec3 day(vec2 p){
  vec3 c=mix(vec3(.066,.035,.50),vec3(.115,.075,.72),smoothstep(-1.,1.,p.y*.8-p.x*.3));
  c+=vec3(.10,.06,.24)*exp(-dot(p-uC,p-uC)*1.6);
  // big soft times and divide signs, drifting like in the store artwork
  for(int i=0;i<9;i++){
    float f=float(i), h=hash(vec2(f,3.7)), g=hash(vec2(f,9.1));
    vec2 s=vec2((h*2.-1.)*max(uAsp,.6)*1.15, mod(g*2.8+uT*(.018+.02*h),2.8)-1.4);
    float a=uT*(.12+.1*g)*(h>.5?1.:-1.)+f, z=.10+.13*fract(h*7.3);
    vec2 q=(p-s)/z; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
    float d=i%3==0
      ? min(box(q,vec2(1.,.2),.2),min(length(q-vec2(0,.62)),length(q+vec2(0,.62)))-.23)
      : min(box(q,vec2(1.,.27),.27),box(q,vec2(.27,1.),.27));
    float m=smoothstep(.05,-.05,d);
    c=mix(c,c*1.35+vec3(.035,.03,.10),m*.55);
    c+=vec3(.12,.1,.3)*smoothstep(.12,.0,abs(d+.06))*.22;
  }
  return c;
}
void main(){
  vec2 p=(vUv*2.-1.)*vec2(uAsp,1.);
  vec3 c=vec3(0);
  if(uW.x>.003) c+=brand(p,0.)*uW.x;
  if(uW.y>.003) c+=night(p)*uW.y;
  if(uW.z>.003) c+=day(p)*uW.z;
  if(uW.w>.003) c+=brand(vec2(-p.x,p.y*.8-.15),1.)*uW.w;
  for(int i=0;i<6;i++){
    if(uWav[i].w<=0.) continue;
    float x=(length(p-uWav[i].xy)-uWav[i].z)/.16;
    c+=c*exp(-x*x)*min(uWav[i].w,.8)*1.2;
  }
  o=vec4(c,1.);
}`;

// ---------------------------------------------------------------- floor
export const floorVS = H + `
uniform mat4 uVP; uniform vec3 uO; uniform float uS;
out vec3 vW; out vec4 vP; out vec2 vQ;
void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vQ=q;
  vW=vec3(uO.x+q.x*uS,uO.y,uO.z+q.y*uS);vP=uVP*vec4(vW,1.);gl_Position=vP;}`;
export const floorFS = H + NOISE + `
precision highp sampler2DShadow;
in vec3 vW; in vec4 vP; in vec2 vQ;
uniform sampler2D uBg, uRef; uniform sampler2DShadow uShadow; uniform mat4 uSM;
uniform float uT, uK, uGloss, uUnit;
out vec4 o;
void main(){
  vec2 uv=vP.xy/vP.w*.5+.5;
  vec2 g=vW.xz/uUnit;
  float n=noise(g*7.+vec2(uT*.5,0.)), m=noise(g*7.+vec2(4.,-uT*.6));
  vec2 off=(vec2(n,m)-.5)*.013;
  vec3 bg=texture(uBg,uv).rgb;
  vec2 px=1.6/vec2(textureSize(uRef,0));
  vec4 r=texture(uRef,uv+off)*.36;
  for(int i=0;i<4;i++){vec2 d=vec2(i<2?1.:-1.,i%2==0?1.:-1.)*px*1.5;r+=texture(uRef,uv+off*1.4+d)*.16;}
  vec4 s=uSM*vec4(vW,1.); vec3 p=s.xyz*.5+.5; float sh=0.;
  if(all(greaterThan(p.xy,vec2(.01)))&&all(lessThan(p.xy,vec2(.99)))&&p.z<1.){
    float t=1.8/float(textureSize(uShadow,0).x);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) sh+=texture(uShadow,p+vec3(vec2(x,y)*t,-.002));
    sh/=9.;
  } else sh=1.;
  vec3 c=bg*mix(.42,1.,sh);
  c=mix(c,r.rgb/max(r.a,1e-3),r.a*uGloss);
  float a=uK*smoothstep(1.,.25,length(vQ));
  o=vec4(c,a);
}`;

// ---------------------------------------------------------------- particles
export const dustVS = H + `
uniform mat4 uVP; uniform vec3 uO; uniform float uT, uR, uPx; uniform vec4 uW;
out vec4 vC;
float h(float n){return fract(sin(n)*43758.5453);}
void main(){
  float i=float(gl_VertexID);
  vec3 s=vec3(h(i*1.13+1.),h(i*2.71+4.),h(i*3.97+7.));
  float sp=.4+h(i*5.3);
  s.y=fract(s.y+uT*.012*sp); s.x=fract(s.x+.01*sin(uT*.3+i));
  vec3 p=uO+(s*2.-1.)*vec3(2.6,1.7,1.8)*uR;
  gl_Position=uVP*vec4(p,1.);
  float tw=.55+.45*sin(uT*(.8+2.*sp)+i*7.);
  gl_PointSize=clamp(uPx*(.5+1.3*h(i*9.1))*uR*2.2/gl_Position.w,1.,18.);
  vec3 c=uW.x*vec3(1.,.62,.7)+uW.y*mix(vec3(.5,.8,1.),vec3(.8,.55,1.),h(i*4.4))*1.3
        +uW.z*vec3(1.,.86,.5)*.8+uW.w*vec3(1.,.55,.7);
  float ed=smoothstep(0.,.12,s.y)*smoothstep(1.,.88,s.y);
  vC=vec4(c*tw*ed*.55,1.);
}`;
export const sparkVS = H + `
layout(location=0) in vec4 aA; // origin, birth
layout(location=1) in vec4 aB; // velocity, life
layout(location=2) in vec4 aC; // colour, size
uniform mat4 uVP; uniform float uT, uPx;
out vec4 vC;
void main(){
  float t=uT-aA.w, k=t/aB.w;
  if(t<0.||k>=1.){gl_Position=vec4(2,2,2,1);gl_PointSize=0.;vC=vec4(0);return;}
  vec3 p=aA.xyz+aB.xyz*(1.-exp(-2.6*t))/2.6; p.y-=9.*t*t;
  gl_Position=uVP*vec4(p,1.);
  gl_PointSize=clamp(uPx*aC.w*(1.-k*.7)/gl_Position.w,1.,60.);
  vC=vec4(aC.rgb*(1.-k)*(1.-k),1.);
}`;
export const pointFS = H + `
in vec4 vC; out vec4 o;
void main(){float d=length(gl_PointCoord*2.-1.);float a=smoothstep(1.,0.,d);o=vec4(vC.rgb*a*a*2.,0.);}`;

// ---------------------------------------------------------------- post
export const downFS = H + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform float uTh;
void main(){vec2 h=.5/vec2(textureSize(uTex,0))*2.;
  vec3 c=texture(uTex,vUv).rgb*4.;
  c+=texture(uTex,vUv+h).rgb+texture(uTex,vUv-h).rgb+texture(uTex,vUv+vec2(h.x,-h.y)).rgb+texture(uTex,vUv+vec2(-h.x,h.y)).rgb;
  c/=8.;
  if(uTh>0.){c=min(c,vec3(12.));float l=max(c.r,max(c.g,c.b));c*=smoothstep(uTh,uTh*2.4,l);}
  o=vec4(c,1.);}`;
export const upFS = H + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform float uK;
void main(){vec2 h=1./vec2(textureSize(uTex,0));
  vec3 c=texture(uTex,vUv+vec2(-h.x*2.,0)).rgb+texture(uTex,vUv+vec2(h.x*2.,0)).rgb
        +texture(uTex,vUv+vec2(0,-h.y*2.)).rgb+texture(uTex,vUv+vec2(0,h.y*2.)).rgb;
  c+=2.*(texture(uTex,vUv+h).rgb+texture(uTex,vUv-h).rgb+texture(uTex,vUv+vec2(h.x,-h.y)).rgb+texture(uTex,vUv+vec2(-h.x,h.y)).rgb);
  o=vec4(c/12.*uK,1.);}`;

export const finalFS = H + NOISE + `
in vec2 vUv; out vec4 o;
uniform sampler2D uTex, uBloom;
uniform float uAsp, uT, uBl, uCA;
uniform vec4 uWav[6];
void main(){
  vec2 p=(vUv*2.-1.)*vec2(uAsp,1.), off=vec2(0); float ring=0.;
  for(int i=0;i<6;i++){
    if(uWav[i].w<=0.) continue;
    vec2 d=p-uWav[i].xy; float r=length(d)+1e-4, x=(r-uWav[i].z)/.11;
    float g=exp(-x*x);
    off+=d/r*x*g*uWav[i].w*.11;
    ring+=g*g*min(uWav[i].w,.8);
  }
  off/=vec2(uAsp,1.);
  vec2 ca=(vUv-.5)*dot(vUv-.5,vUv-.5)*uCA;
  vec3 c;
  c.r=texture(uTex,vUv-off*1.35-ca).r;
  c.g=texture(uTex,vUv-off).g;
  c.b=texture(uTex,vUv-off*.65+ca).b;
  c+=texture(uBloom,vUv-off).rgb*uBl;
  c+=c*ring*.5;
  // keeps brand colours exact in the mid range, rolls off highlights only
  vec3 hi=max(c-.72,0.); c=min(c,.72)+.28*(1.-exp(-hi/.28));
  c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(hash(vUv*731.+fract(uT))-.5)*.016;
  o=vec4(c,1.);
}`;
