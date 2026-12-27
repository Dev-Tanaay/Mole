// WebGL2 renderer: two shadow maps (still office cached once, people every frame), procedural materials, no textures to download.
import { mat, mul, persp, ortho, lookAt, clamp } from './math.js';
import { buildScene } from './scene.js';
import { buildParts, drawPerson } from './people.js';
import { CEIL } from './world.js';

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;`;
const VS = `${HEAD}
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c;
#ifdef INST
layout(location=3) in mat4 im; layout(location=7) in vec4 ic;
#endif
uniform mat4 uVP; out vec3 vP; out vec3 vN; out vec3 vC; flat out float vM;
void main(){ vM=floor(c.a*255.+.5); vC=c.rgb;
#ifdef INST
 vec4 w=im*vec4(p,1.); vN=mat3(im)*n; vC*=ic.rgb;
#else
 vec4 w=vec4(p,1.); vN=n;
#endif
 vP=w.xyz; gl_Position=uVP*w; }`;
const FS = `${HEAD}
in vec3 vP; in vec3 vN; in vec3 vC; flat in float vM; out vec4 o;
uniform vec3 uEye; uniform vec4 uZone; uniform vec4 uTorch; uniform vec2 uHalf; uniform float uT, uGlass, uRich, uDark, uChar; uniform mat4 uS0,uS1;
uniform sampler2DShadow sh0,sh1; uniform sampler2D uAO, uLM;
const vec3 SUN=normalize(vec3(.42,1.,.3));
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float nz(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); }
float lights(vec2 p,float b){ vec2 q=abs(mod(p+vec2(2.,1.5),vec2(4.,3.))-vec2(2.,1.5)); vec2 e=smoothstep(vec2(1.15,.17)+b,vec2(1.15,.17)-b,q); return e.x*e.y; }
float shade(sampler2DShadow s,mat4 m,vec3 p){ vec3 q=(m*vec4(p,1.)).xyz*.5+.5; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.;
 float t=1./float(textureSize(s,0).x); if(uRich<.5) return texture(s,q);
 return (texture(s,q+vec3(-t,-.6*t,0))+texture(s,q+vec3(.6*t,-t,0))+texture(s,q+vec3(t,.6*t,0))+texture(s,q+vec3(-.6*t,t,0)))*.25; }
vec3 skyc(vec3 d){ return mix(vec3(.93,.84,.72),vec3(.36,.58,.82),smoothstep(-.05,.5,d.y)); }
void main(){
 vec3 N=normalize(vN), V=normalize(uEye-vP); if(!gl_FrontFacing&&uGlass<.5) N=-N; vec3 a=pow(vC,vec3(2.2)); float g=0.,rough=.12; float D=length(uEye-vP);
 vec3 R=reflect(-V,N); float fr=pow(1.-max(dot(N,V),0.),4.);
 if(vM==8.){ // city beyond the windows
  vec2 q=vec2(abs(N.x)>.5?vP.z:vP.x,vP.y); vec2 c=fract(q/vec2(1.7,2.3)); float w=step(.2,c.x)*step(.3,c.y)*step(abs(N.y),.5);
  vec3 k=a*(.55+.5*max(dot(N,normalize(vec3(.6,.5,-.4))),0.)); k=mix(k,mix(vec3(.2,.29,.37),vec3(.95,.75,.45),step(.86,h(floor(q/vec2(1.7,2.3))))),w*.75);
  o=vec4(pow(mix(k,vec3(.80,.79,.76),clamp(D/190.,0.,.72)),vec3(1./2.2)),1.); return; }
 if(vM==1.){ vec2 q=vP.xz/1.; vec2 id=floor(q); float s=mod(id.x+id.y,2.); vec2 f=vP.xz*90.; float fade=clamp(1.-D/9.,0.,1.); a*=.86+.1*h(id)+.07*s; a*=1.+fade*(h(floor(s>.5?f.xy*vec2(1.,.25):f.xy*vec2(.25,1.)))-.5)*.45; }
 else if(vM==2.){ float row=floor(vP.z/.19); vec2 q=vec2(vP.x/1.7+h(vec2(row,3.))*7.,row); float id=h(vec2(floor(q.x),row)); a*=.72+.42*id; a*=.88+.22*nz(vec2(vP.x*2.5+id*30.,vP.z*42.)); float e=min(fract(vP.z/.19),1.-fract(vP.z/.19))*.19; float e2=min(fract(q.x),1.-fract(q.x))*1.7; a*=mix(1.,.55+.45*smoothstep(0.,.006+D*.0012,min(e,e2)),clamp(1.-D/22.,0.,1.)); g=.5; rough=.22; }
 else if(vM==3.){ vec2 q=fract(vP.xz/.6); vec2 e=min(q,1.-q); a*=.93+.1*h(floor(vP.xz/.6)); a*=mix(1.,.65+.35*smoothstep(0.,.012+D*.002,min(e.x,e.y)),clamp(1.-D/24.,0.,1.)); g=.62; rough=.1; }
 else if(vM==7.){ g=.55; rough=.16; } else if(vM==0.) g=.12;
 float ao=1.; if(vP.y<CEILH-.05){ ao=texture(uAO,vec2(vP.x/(2.*uHalf.x)+.5,vP.z/(2.*uHalf.y)+.5)).r; ao=mix(ao,1.,N.y>.5?smoothstep(.02,.35,vP.y):smoothstep(0.,1.3,vP.y)); }
 vec3 col;
 vec2 luv=vP.xz/(2.*uHalf)+.5; float lit=1.-uDark; vec3 lm=vP.y<CEILH+.01?texture(uLM,luv).rgb:vec3(0.);
 if(vM==4.) col=a*2.6;
 else if(vM==10.){ vec2 id=floor(vP.xz/1.); vec2 q=fract(vP.xz/1.); vec2 e=min(q,1.-q); float beat=floor(uT*2.42); float k=h(id+beat*.37); vec3 c=.5+.5*cos(6.283*(h(id+beat*.11)+vec3(0.,.33,.67))); col=mix(vec3(.03,.03,.05),c*c*(.25+1.9*step(.45,k))*(1.-.45*fract(uT*2.42)),smoothstep(.02,.05,min(e.x,e.y))); col+=vec3(1.)*pow(max(R.y,0.),3.)*fr*.4; }
 else if(vM==5.){ vec2 q=vec2(abs(N.x)>.5?vP.z:vP.x,vP.y)*vec2(26.,38.); vec2 id=floor(q); float ln=step(h(vec2(id.y,floor(q.x/14.))),.62)*step(.35,fract(q.y))*step(.18,h(id+floor(uT*.4+h(id.yy)*9.)*.13)); float head=step(.9,fract(vP.y*2.7)); col=a*(.75+ln*1.7+head*.4)*1.25; }
 else if(vM==6.){ vec2 q=fract(vP.xz/vec2(1.,1.)); vec2 e=min(q,1.-q); float L=lights(vP.xz,.02); col=a*lit*vec3(.5,.49,.47)*(1.+.5*lights(vP.xz,.9))*mix(.72,1.,smoothstep(.0,.02+D*.001,min(e.x,e.y))); col=mix(col,vec3(2.1,2.03,1.9)*(lit+uDark*.02),L); col+=a*lm*.45; }
 else {
  float nl=max(dot(N,SUN),0.), s=1.; if(nl>0.&&uGlass<.5){ vec3 b=vP+N*.035; s=min(shade(sh0,uS0,b),shade(sh1,uS1,b)); }
  vec3 amb=mix(vec3(.34,.29,.25),vec3(.55,.57,.6),N.y*.5+.5); float edge=max(smoothstep(uHalf.x-9.,uHalf.x,abs(vP.x)),smoothstep(uHalf.y-8.,uHalf.y,abs(vP.z)));
  amb+=vec3(.16,.13,.08)*edge; float pool=.82+.36*lights(vP.xz,1.3);
  amb*=lit*.94+.06; col=a*(amb*ao*mix(vec3(1.),vec3(.45,.6,1.3),uDark)+vec3(1.12,1.,.84)*nl*s*.98*pool*(lit*.96+.04)*mix(ao,1.,.55));
  col+=a*lm*ao*(1.7-.28*vP.y)*(.75+.25*N.y)*(1.+uDark*.3);
  if(uChar>.5){ float rim=pow(1.-max(dot(N,V),0.),2.6); col+=(vec3(.5,.46,.4)*lit+lm*1.6)*(.22+a*.8)*rim*smoothstep(-.3,.6,N.y+.35); col+=a*lit*.05*max(dot(N,V),0.); col*=.9; }
  if(vM==9.) col+=a*fr*.45*ao;
  if(R.y>.02&&g>0.){ vec2 hit=vP.xz+R.xz*(CEILH-vP.y)/R.y; float far=(CEILH-vP.y)/R.y; col+=vec3(1.,.97,.9)*lights(hit,rough+far*.03)*lit*g*(.1+fr*1.1)*mix(1.,s,.4)*ao*smoothstep(60.,8.,far); }
  if(g>.3) col=mix(col,vec3(.62,.62,.6),fr*g*.4*ao);
 }
 if(uDark>.01&&uTorch.w>.5&&vM!=4.){ vec3 T=vec3(uTorch.x,1.35,uTorch.y),d=vP-T; float l=length(d); d/=l; vec3 f=vec3(sin(uTorch.z),-.1,cos(uTorch.z)); float c=smoothstep(.86,.97,dot(d,normalize(f))); col+=a*vec3(1.6,1.45,1.1)*c*uDark*(.25+max(dot(N,-d),0.))*smoothstep(17.,1.,l)*1.5; }
 if(uZone.w>.5){ float d=length(vP.xz-uZone.xy)-uZone.z; float out_=smoothstep(-.05,.6,d); vec3 z=vec3(dot(col,vec3(.33)))*vec3(.42,.72,1.15); col=mix(col,z,out_*.68); col+=vec3(.15,.6,1.)*exp(-abs(d)*7.)*(.8+.2*sin(uT*5.)); }
 col=(col*(2.51*col+.03))/(col*(2.43*col+.59)+.14); // filmic curve
 float al=1.; if(uGlass>.5) al=vM==0.?.56:1.-pow(.9-fr*.4,2.);
 o=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),al); }`.replaceAll('CEILH', CEIL.toFixed(2));
const ZVS = `${HEAD}
layout(location=0) in vec2 p; uniform mat4 uVP; uniform vec4 uZone; out vec2 u;
void main(){ float a=p.x*6.2831853; u=vec2(p.x*uZone.z*6.2831853,p.y*3.4); gl_Position=uVP*vec4(uZone.x+sin(a)*uZone.z,p.y*3.4,uZone.y+cos(a)*uZone.z,1.); }`;
const ZFS = `${HEAD}
in vec2 u; uniform float uT; out vec4 o;
void main(){ vec2 q=u*2.2; vec2 r=vec2(1.,1.732),h=r*.5; vec2 a=mod(q,r)-h,b=mod(q-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; float e=max(abs(g.x),dot(abs(g),normalize(r))); float l=smoothstep(.40,.5,e);
 float sw=pow(.5+.5*sin(u.y*2.4-uT*2.6),6.); float base=exp(-u.y*1.6); o=vec4(vec3(.22,.66,1.)*(l*(.35+sw*.7)+base*.8+.1),1.)*.75; }`;
const SKV = `${HEAD}
layout(location=0) in vec2 p; out vec2 u; void main(){ u=p; gl_Position=vec4(p,.99999,1.); }`;
const SKF = `${HEAD}
in vec2 u; uniform mat4 uInv; uniform vec3 uEye; out vec4 o; void main(){ vec4 w=uInv*vec4(u,1.,1.); vec3 d=normalize(w.xyz/w.w-uEye); vec3 c=mix(vec3(.93,.88,.79),vec3(.45,.65,.86),smoothstep(-.05,.45,d.y)); o=vec4(c,1.); }`;

const QV = `${HEAD}
layout(location=0) in vec2 p; out vec2 u; void main(){ u=p*.5+.5; gl_Position=vec4(p,0.,1.); }`;
const BRIGHT = `${HEAD}
in vec2 u; uniform sampler2D t; uniform vec2 d; out vec4 o; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 q=vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.); c+=texture(t,u+q*d).rgb; } c*=.25; float l=max(c.r,max(c.g,c.b)); o=vec4(c*smoothstep(.8,1.,l)+c*smoothstep(.45,.9,l-min(c.r,min(c.g,c.b)))*.35,1.); }`;
const BLUR = `${HEAD}
in vec2 u; uniform sampler2D t; uniform vec2 d; out vec4 o; void main(){ vec3 c=texture(t,u).rgb*.2; c+=(texture(t,u+d*1.4).rgb+texture(t,u-d*1.4).rgb)*.2; c+=(texture(t,u+d*3.3).rgb+texture(t,u-d*3.3).rgb)*.13; c+=(texture(t,u+d*5.6).rgb+texture(t,u-d*5.6).rgb)*.07; o=vec4(c,1.); }`;
const FINAL = `${HEAD}
in vec2 u; uniform sampler2D t,b; uniform float uT,uV; out vec4 o; void main(){ vec3 c=texture(t,u).rgb; vec3 g=texture(b,u).rgb; c=1.-(1.-c)*(1.-g*.55); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.06); c=mix(c,c*c*(3.-2.*c),.32); c*=mix(vec3(.97,.985,1.03),vec3(1.025,1.,.965),l); vec2 q=u-.5; c*=1.-dot(q,q)*uV; float n=fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453); c+=(n-.5)*.012; o=vec4(c,1.); }`;

function invert(o, m) { // general 4x4 inverse
  const a = [...m], b = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let c = 0; c < 4; c++) { let p = c; for (let r = c + 1; r < 4; r++) if (Math.abs(a[r * 4 + c]) > Math.abs(a[p * 4 + c])) p = r; for (let k = 0; k < 4; k++) { [a[c * 4 + k], a[p * 4 + k]] = [a[p * 4 + k], a[c * 4 + k]]; [b[c * 4 + k], b[p * 4 + k]] = [b[p * 4 + k], b[c * 4 + k]]; } const d = a[c * 4 + c]; for (let k = 0; k < 4; k++) { a[c * 4 + k] /= d; b[c * 4 + k] /= d; } for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r * 4 + c]; for (let k = 0; k < 4; k++) { a[r * 4 + k] -= f * a[c * 4 + k]; b[r * 4 + k] -= f * b[c * 4 + k]; } } }
  o.set(b); return o;
}
// Sort triangles into 7 m tiles so off-screen parts of the office are never drawn
function chunk(d, HX, HZ) {
  const f = new Float32Array(d.data), ix = d.index, bins = new Map(), S = 7;
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 5, ix[i + 1] * 5, ix[i + 2] * 5], xs = [f[a], f[b], f[c]], zs = [f[a + 2], f[b + 2], f[c + 2]], x = (xs[0] + xs[1] + xs[2]) / 3, z = (zs[0] + zs[1] + zs[2]) / 3;
    const big = Math.max(...xs) - Math.min(...xs) > 14 || Math.max(...zs) - Math.min(...zs) > 14, k = big || Math.abs(x) > HX + 1 || Math.abs(z) > HZ + 1 ? 'far' : Math.floor(x / S) + ',' + Math.floor(z / S);
    let g = bins.get(k); if (!g) bins.set(k, g = { i: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], far: k === 'far' }); g.i.push(ix[i], ix[i + 1], ix[i + 2]); for (const v of [a, b, c]) for (let j = 0; j < 3; j++) { g.lo[j] = Math.min(g.lo[j], f[v + j]); g.hi[j] = Math.max(g.hi[j], f[v + j]); }
  }
  let o = 0; const out = []; for (const g of bins.values()) { d.index.set(g.i, o); out.push({ lo: g.lo, hi: g.hi, far: g.far, start: o * 4, count: g.i.length, d: 0 }); o += g.i.length; } return out;
}
// Is a box entirely behind one solid floor-to-ceiling wall? If all four corners are, everything between them is too, so skipping it can never change the picture.
export function behindWall(walls, ex, ez, lo, hi) {
  for (const w of walls) {
    const x = w.axis === 'x', at = x ? (w.z0 + w.z1) / 2 : (w.x0 + w.x1) / 2, a = x ? w.x0 : w.z0, b = x ? w.x1 : w.z1, e = x ? ez : ex, f = x ? ex : ez, n = x ? lo[2] : lo[0], m = x ? hi[2] : hi[0], u = x ? lo[0] : lo[2], v = x ? hi[0] : hi[2];
    if (e < at ? n <= at : m >= at) continue; const hit = (d, s) => { const p = f + (s - f) * (at - e) / (d - e); return p > a && p < b; };
    if (hit(n, u) && hit(n, v) && hit(m, u) && hit(m, v)) return true;
  }
  return false;
}
function visible(m, lo, hi) { // box against the camera frustum
  for (let a = 0; a < 3; a++) for (const s of a === 2 ? [1] : [1, -1]) { const A = m[3] + s * m[a], B = m[7] + s * m[4 + a], C = m[11] + s * m[8 + a], D = m[15] + s * m[12 + a]; if (A * (A > 0 ? hi[0] : lo[0]) + B * (B > 0 ? hi[1] : lo[1]) + C * (C > 0 ? hi[2] : lo[2]) + D < 0) return false; }
  return true;
}
export const QUALITY = { low: { px: 1, sh: 1024, rich: 0, aa: 2, post: 0 }, medium: { px: 1.5, sh: 1024, rich: 1, aa: 4, post: 1 }, high: { px: 2, sh: 2048, rich: 1, aa: 4, post: 1 } };
// Pixels to draw for a window: always at least one per window pixel, and the screen's real density up to the cap
export const resolution = (cw, ch, dpr, q) => { const k = Math.max(1, Math.min(dpr || 1, q.px)); return [Math.max(2, Math.round(cw * k)), Math.max(2, Math.round(ch * k))]; };
const STR = 20;

export class Renderer {
  constructor(canvas, world) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: false, alpha: true, powerPreference: 'high-performance' });
    if (!gl) throw Error('This browser has no WebGL2. Try an up-to-date Chrome, Edge or Firefox.');
    this.canvas = canvas; this.vp = mat(); this.pv = mat(); this.vw = mat(); this.inv = mat(); this.s0 = mat(); this.s1 = mat();
    this.pS = this.program(VS, FS); this.pI = this.program(VS.replace('#version 300 es', '#version 300 es\n#define INST'), FS); const EMPTY = `${HEAD}\nvoid main(){}`;
    this.dS = this.program(VS, EMPTY); this.dI = this.program(VS.replace('#version 300 es', '#version 300 es\n#define INST'), EMPTY); this.pZ = this.program(ZVS, ZFS); this.pK = this.program(SKV, SKF);
    this.pB = this.program(QV, BRIGHT); this.pU = this.program(QV, BLUR); this.pF = this.program(QV, FINAL); this.dark = 0;
    const parts = buildParts(); this.parts = {}; for (const k in parts) { const m = this.mesh(parts[k]); m.n = 0; m.data = new Float32Array(STR * (k === 'spark' || k === 'chunk' ? 260 : 200)); m.ib = gl.createBuffer(); gl.bindVertexArray(m.vao); gl.bindBuffer(gl.ARRAY_BUFFER, m.ib); gl.bufferData(gl.ARRAY_BUFFER, m.data.byteLength, gl.DYNAMIC_DRAW); for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(3 + i); gl.vertexAttribPointer(3 + i, 4, gl.FLOAT, false, STR * 4, i * 16); gl.vertexAttribDivisor(3 + i, 1); } this.parts[k] = m; }
    const z = []; for (let i = 0; i < 96; i++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) z.push((i + a) / 96, b); this.zone = this.flat(z); this.tri = this.flat([-1, -1, 3, -1, -1, 3]);
    this.setWorld(world); this.setQuality('medium'); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
    this.add = (k, m, c) => { const p = this.parts[k], o = p.n * STR; if (o >= p.data.length) return; p.data.set(m, o); p.data[o + 16] = c[0]; p.data[o + 17] = c[1]; p.data[o + 18] = c[2]; p.n++; };
  }
  setWorld(world) { // swap the building: a bigger lobby gets a bigger office
    if (this.world === world) return; const gl = this.gl, first = !this.world; this.world = world; this.solidWalls = world.walls.filter(w => !w.glass && !w.lintel); this.hx = world.hx; this.hz = world.hz; for (const m of [this.solid, this.glass]) if (m) { gl.deleteVertexArray(m.vao); m.bufs.forEach(b => gl.deleteBuffer(b)); } for (const t of [this.aoT, this.lmT]) if (t) gl.deleteTexture(t);
    const sc_ = buildScene(world); this.chunks = chunk(sc_.solid, world.hx, world.hz); this.solid = this.mesh(sc_.solid); this.glass = this.mesh(sc_.glass); this.tris = sc_.solid.count / 3; this.ao(world); this.lamps(world); if (!first) this.still();
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } return { p, u };
  }
  mesh(d) {
    const gl = this.gl, vao = gl.createVertexArray(), bufs = [gl.createBuffer(), gl.createBuffer()]; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, d.data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 20, 12); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 20, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, d.index, gl.STATIC_DRAW); return { vao, count: d.count, bufs };
  }
  flat(a) { const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); return { vao, count: a.length / 2 }; }
  shadow(size) {
    const gl = this.gl, tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0); gl.drawBuffers([gl.NONE]); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return { tex, fb, size };
  }
  light(o, x, z, half) { const v = mat(), p = mat(); lookAt(v, [x + .42 * 30, 30, z + .3 * 30], [x, 0, z]); ortho(p, half, half > 52 ? 1 : 5, half > 52 ? 66 : 60); return mul(o, p, v); }
  setQuality(q) {
    const gl = this.gl; this.q = QUALITY[q] || QUALITY.medium; for (const s of [this.m0, this.m1]) if (s) { gl.deleteTexture(s.tex); gl.deleteFramebuffer(s.fb); }
    this.m0 = this.shadow(this.still0()); this.m1 = this.shadow(this.q.sh); this.tw = 0; this.still();
  }
  still0() { return Math.min(4096, this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE), this.q.sh * (this.hx > 28 ? 4 : 2)); } // a bigger office gets a bigger shadow map, so shadows stay as sharp
  still() { // the office's own shadows, drawn once
    const gl = this.gl; if (this.m0.size !== this.still0()) { gl.deleteTexture(this.m0.tex); gl.deleteFramebuffer(this.m0.fb); this.m0 = this.shadow(this.still0()); } this.light(this.s0, 0, 0, Math.hypot(this.hx, this.hz) + 1.2);
    this.depth(this.m0, this.s0, () => { gl.useProgram(this.dS.p); gl.uniformMatrix4fv(this.dS.u.uVP, false, this.s0); gl.bindVertexArray(this.solid.vao); gl.drawElements(gl.TRIANGLES, this.solid.count, gl.UNSIGNED_INT, 0); });
  }
  depth(m, _, draw) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.size, m.size); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.enable(gl.CULL_FACE); draw(); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
  ao(world) { // soft contact shading around furniture and walls, baked once into one small texture
    const gl = this.gl, HX = world.hx, HZ = world.hz, W = HX * 16, H = HZ * 16; let a = new Float32Array(W * H).fill(1), b = new Float32Array(W * H);
    for (const q of world.boxes) for (let j = Math.max(0, Math.floor((q.z0 + HZ) * 8)); j < Math.min(H, (q.z1 + HZ) * 8); j++) for (let i = Math.max(0, Math.floor((q.x0 + HX) * 8)); i < Math.min(W, (q.x1 + HX) * 8); i++) a[j * W + i] = q.glass ? .75 : .18;
    for (let n = 0; n < 3; n++) for (const [st, len, o, ln] of [[1, W, W, H], [W, H, 1, W]]) { for (let l = 0; l < ln; l++) for (let i = 0; i < len; i++) { let s = 0; for (let k = -3; k <= 3; k++) s += a[l * o + clamp(i + k, 0, len - 1) * st]; b[l * o + i * st] = s / 7; } [a, b] = [b, a]; }
    const u = Uint8Array.from(a, v => clamp(v, 0, 1) * 255); this.aoT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.aoT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, W, H, 0, gl.RED, gl.UNSIGNED_BYTE, u);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  lamps(world) { // coloured light pools for each room, stopped by walls. Also baked once.
    const gl = this.gl, S = 2, W = world.hx * 2 * S, H = world.hz * 2 * S, a = new Float32Array(W * H * 3);
    for (const l of world.lamps) for (let j = Math.max(0, Math.floor((l.z - l.r + world.hz) * S)); j < Math.min(H, (l.z + l.r + world.hz) * S); j++) for (let i = Math.max(0, Math.floor((l.x - l.r + world.hx) * S)); i < Math.min(W, (l.x + l.r + world.hx) * S); i++) { const x = (i + .5) / S - world.hx, z = (j + .5) / S - world.hz, dx = x - l.x, dz = z - l.z, d = Math.hypot(dx, dz); if (d >= l.r || (d > .5 && world.ray(l.x, 2.8, l.z, dx / d, 0, dz / d, d, true) < d - .3)) continue; const k = (1 - (d / l.r) ** 2) ** 2 * l.k; for (let c = 0; c < 3; c++) a[(j * W + i) * 3 + c] += l.c[c] * k; }
    const u = new Uint8Array(W * H * 4); for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) u[i * 4 + c] = clamp(a[i * 3 + c], 0, 1) * 255; u[i * 4 + 3] = 255; } this.lmT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.lmT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, u); this.smooth();
  }
  smooth() { const gl = this.gl; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
  picture(w, h) { const gl = this.gl, tex = gl.createTexture(), fb = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); this.smooth(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); return { tex, fb, w, h }; }
  finish(w, h, t) { // glow around bright things, richer colour, soft corners
    const gl = this.gl, [full, a, b] = this.pics; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, full.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.bindVertexArray(this.tri.vao); const pass = (p, to, src, dx, dy) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null); gl.viewport(0, 0, to ? to.w : w, to ? to.h : h); gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src.tex); gl.uniform1i(p.u.t, 0); if (p.u.d) gl.uniform2f(p.u.d, dx, dy); if (p === this.pF) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, a.tex); gl.uniform1i(p.u.b, 1); gl.uniform1f(p.u.uT, t % 10); gl.uniform1f(p.u.uV, .42); } gl.drawArrays(gl.TRIANGLES, 0, 3); };
    pass(this.pB, a, full, 1 / w, 1 / h); for (const k of [1, 2]) { pass(this.pU, b, a, k / a.w, 0); pass(this.pU, a, b, 0, k / a.h); } pass(this.pF, null, full); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
  }
  target(w, h, aa) { // smoothed drawing surface at the screen's own resolution; nothing ever lowers it behind the player's back
    const gl = this.gl; if (this.fb) { gl.deleteFramebuffer(this.fb); this.rb.forEach(b => gl.deleteRenderbuffer(b)); } this.fb = gl.createFramebuffer(); this.rb = []; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    const n = Math.min(aa, gl.getParameter(gl.MAX_SAMPLES)); for (const [f, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); this.rb.push(b); }
    for (const p of this.pics || []) { gl.deleteTexture(p.tex); gl.deleteFramebuffer(p.fb); } this.pics = this.q.post ? [this.picture(w, h), this.picture(Math.ceil(w / 4), Math.ceil(h / 4)), this.picture(Math.ceil(w / 4), Math.ceil(h / 4))] : null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.tw = w; this.th = h; this.ta = aa;
  }
  draw(sim, cam, fx, dt, focus) {
    const gl = this.gl, c = this.canvas, [w, h] = resolution(c.clientWidth, c.clientHeight, window.devicePixelRatio, this.q);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (this.tw !== w || this.th !== h || this.ta !== this.q.aa) this.target(w, h, this.q.aa);
    for (const k in this.parts) this.parts[k].n = 0; persp(this.pv, cam.fov, w / h, .1, 260); lookAt(this.vw, cam.eye, cam.at); mul(this.vp, this.pv, this.vw); const hidden = (lo, hi) => cam.eye[1] < 3.3 && behindWall(this.solidWalls, cam.eye[0], cam.eye[2], lo, hi); for (const p of sim.chars) if (visible(this.vp, [p.x - 1.6, 0, p.z - 1.6], [p.x + 1.6, 2.2, p.z + 1.6])) if (!p.hide && !hidden([p.x - 1.6, 0, p.z - 1.6], [p.x + 1.6, 2.2, p.z + 1.6])) drawPerson(p, sim.t, dt, this.add, sim.fx?.bigheads); fx(this.add); this.dark += ((sim.isDark?.() ? 1 : 0) - this.dark) * Math.min(1, dt * 9);
    for (const k in this.parts) { const p = this.parts[k]; if (p.n) { gl.bindBuffer(gl.ARRAY_BUFFER, p.ib); gl.bufferSubData(gl.ARRAY_BUFFER, 0, p.data, 0, p.n * STR); } }
    const people = skip => { for (const k in this.parts) { const p = this.parts[k]; if (!p.n || (skip && (k === 'spark' || k === 'bolt' || k === 'chunk'))) continue; gl.bindVertexArray(p.vao); gl.drawElementsInstanced(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0, p.n); } };
    this.light(this.s1, focus.x, focus.z, 15); this.depth(this.m1, this.s1, () => { gl.useProgram(this.dI.p); gl.uniformMatrix4fv(this.dI.u.uVP, false, this.s1); people(true); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    const z = sim.zone, zone = [z.x, z.z, z.r, sim.role === 'none' ? 0 : 1];
    const use = (p, glass) => { gl.useProgram(p.p); const u = p.u; gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform3fv(u.uEye, cam.eye); gl.uniform4fv(u.uZone, zone); gl.uniform1f(u.uT, sim.t); gl.uniform1f(u.uGlass, glass); gl.uniform1f(u.uRich, this.q.rich); gl.uniformMatrix4fv(u.uS0, false, this.s0); gl.uniformMatrix4fv(u.uS1, false, this.s1); gl.uniform1i(u.sh0, 0); gl.uniform1i(u.sh1, 1); gl.uniform1i(u.uAO, 2); gl.uniform1i(u.uLM, 3); gl.uniform2f(u.uHalf, this.hx, this.hz); gl.uniform1f(u.uDark, this.dark); gl.uniform1f(u.uChar, p === this.pI ? 1 : 0); const H = sim.hunter; gl.uniform4f(u.uTorch, H ? H.x : 0, H ? H.z : 0, H ? (H.isPlayer && sim.player === H ? cam.yaw : H.yaw) : 0, H && sim.role !== 'none' && H.state !== 'dead' ? 1 : 0); [this.m0.tex, this.m1.tex, this.aoT, this.lmT].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); };
    const seen = this.chunks.filter(k => k.far || (visible(this.vp, k.lo, k.hi) && !(this.cull !== false && hidden(k.lo, k.hi)))); for (const k of seen) k.d = k.far ? 1e9 : Math.hypot((k.lo[0] + k.hi[0]) / 2 - cam.eye[0], (k.lo[2] + k.hi[2]) / 2 - cam.eye[2]);
    seen.sort((a, b) => a.d - b.d); this.drawn = 0;
    use(this.pI, 0); people(false); use(this.pS, 0); gl.bindVertexArray(this.solid.vao); for (const k of seen) { gl.drawElements(gl.TRIANGLES, k.count, gl.UNSIGNED_INT, k.start); this.drawn += k.count / 3; }
    gl.depthFunc(gl.LEQUAL); gl.useProgram(this.pK.p); gl.uniformMatrix4fv(this.pK.u.uInv, false, invert(this.inv, this.vp)); gl.uniform3fv(this.pK.u.uEye, cam.eye); gl.bindVertexArray(this.tri.vao); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); use(this.pS, 1); gl.bindVertexArray(this.glass.vao); gl.drawElements(gl.TRIANGLES, this.glass.count, gl.UNSIGNED_INT, 0); gl.disable(gl.CULL_FACE);
    if (zone[3] && z.r < (sim.radii ? sim.radii[0] : 36) - .1) { gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(this.pZ.p); gl.uniformMatrix4fv(this.pZ.u.uVP, false, this.vp); gl.uniform4fv(this.pZ.u.uZone, zone); gl.uniform1f(this.pZ.u.uT, sim.t); gl.bindVertexArray(this.zone.vao); gl.drawArrays(gl.TRIANGLES, 0, this.zone.count); }
    gl.enable(gl.CULL_FACE); gl.depthMask(true); gl.disable(gl.BLEND);
    if (this.pics) { this.finish(w, h, sim.t); return; }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  project(x, y, z) { const m = this.vp, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < .1) return null; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * this.canvas.clientWidth, (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5) * this.canvas.clientHeight]; }
}
