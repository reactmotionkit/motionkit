// Shared GLSL chunks for the Effects family. Paste into fragment shaders with template strings:
//   const frag = `precision highp float; ${GLSL_NOISE} ${GLSL_OKLAB} ${GLSL_GRAIN} void main(){...}`

/** 2D/3D simplex noise (Ashima / Stefan Gustavson, MIT) and fbm. */
export const GLSL_NOISE = /* glsl */ `
vec3 mk_mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mk_mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 mk_perm(vec4 x){return mk_mod289(((x*34.)+10.)*x);}
vec4 mk_tis(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mk_mod289(i);
  vec4 p=mk_perm(mk_perm(mk_perm(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
  float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=mk_tis(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
  return 105.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p){float a=.5;float s=0.;for(int i=0;i<5;i++){s+=a*snoise(p);p=p*2.02+vec3(17.1,-3.7,5.3);a*=.5;}return s;}
`

/** OKLab mixing in linear light: mixOklab(srgbA, srgbB, t). Inputs/outputs are sRGB 0..1. */
export const GLSL_OKLAB = /* glsl */ `
vec3 mk_toLin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 mk_toSrgb(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 mk_linToOklab(vec3 c){
  float l=.4122214708*c.r+.5363325363*c.g+.0514459929*c.b;
  float m=.2119034982*c.r+.6806995451*c.g+.1073969566*c.b;
  float s=.0883024619*c.r+.2817188376*c.g+.6299787005*c.b;
  l=pow(l,1./3.);m=pow(m,1./3.);s=pow(s,1./3.);
  return vec3(.2104542553*l+.793617785*m-.0040720468*s,1.9779984951*l-2.428592205*m+.4505937099*s,.0259040371*l+.7827717662*m-.808675766*s);
}
vec3 mk_oklabToLin(vec3 c){
  float l=c.x+.3963377774*c.y+.2158037573*c.z;float m=c.x-.1055613458*c.y-.0638541728*c.z;float s=c.x-.0894841775*c.y-1.291485548*c.z;
  l=l*l*l;m=m*m*m;s=s*s*s;
  return vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s);
}
vec3 mixOklab(vec3 a,vec3 b,float t){
  return mk_toSrgb(mk_oklabToLin(mix(mk_linToOklab(mk_toLin(a)),mk_linToOklab(mk_toLin(b)),t)));
}
`

/** Film-like grain: add to final colour. px = gl_FragCoord.xy, seed changes per frame (e.g. floor(t*24.)). */
export const GLSL_GRAIN = /* glsl */ `
float mk_hash(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 grain(vec2 px,float seed,float strength){
  float n=mk_hash(vec3(px,seed))+mk_hash(vec3(px+17.,seed*1.3))-1.;
  return vec3(n*strength);
}
`
