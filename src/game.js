'use strict';
(async()=>{
const R=RAAM,{D2R,R2D,KT,FT,NM,clamp,lerp,sstep,v3,vadd,vsub,vmul,vdot,vlen,vnorm,vdist,qrot,qrotInv,FWD,UP,terrainH,TER,SITES,RWY}=R;
const $=id=>document.getElementById(id),T=window.THREE;
const glc=$('gl'),hudc=$('hud');let ctx=hudc.getContext('2d');
let renderer;
try{if(!T)throw 0;renderer=new T.WebGLRenderer({canvas:glc,antialias:true,logarithmicDepthBuffer:true,powerPreference:'high-performance'});}
catch(e){$('loadErr').hidden=false;$('loading').hidden=true;$('startRwy').disabled=$('startAir').disabled=true;return;}
let W=null,state='menu',view=0,timeAcc=1,simAcc=0,muted=false,overT=0,gAcc=0,vw=1,vh=1,dpr=1,clock=0;
const rnd=(()=>{let a=1234567;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};})();
/* loading is split into slices with a pause between them, so the page paints, the bar moves and taps register */
const tick=()=>new Promise(r=>setTimeout(r,0)),loadBar=document.querySelector('#loading .bar i');
const prog=p=>{if(loadBar){loadBar.style.animation='none';loadBar.style.width=Math.round(p*100)+'%';}return tick();};
let theatre0='south',demFail=false,q0='high';try{const o=JSON.parse(localStorage.getItem('haniaflight-opts')||'{}');q0=o.q||(matchMedia('(pointer:coarse)').matches?'low':'high');
  /* the world edition: the map and the home base follow the jet and who flies it (a campaign stage may ask for its own map) */
  if(R.GLOBAL){const g=R.globalHome(R.PLANES[o.plane]?o.plane:'F15I');let th=g.th;try{const pd=localStorage.getItem('haniaflight-pend');if(pd==='camp2')th='far';else if(pd==='camp3')th='south';}catch(e){}
    theatre0=th;R.setTheatre(th);R.setBase(g.base,g.lat,g.lon,g.snow);}
  else if(o.theatre==='north'||o.theatre==='far'){theatre0=o.theatre;R.setTheatre(o.theatre);}
  /* the real map: real heights, downloaded once (the service worker keeps it for offline play) */
  else if(o.theatre==='israel'){try{const lt=document.getElementById('loadText');if(lt)lt.textContent='טוען את מפת ישראל…';const r=await fetch('data/israel-dem.bin');if(!r.ok)throw new Error(r.status);R.setTheatre('israel',new Int16Array(await r.arrayBuffer()),o.isrBase);theatre0='israel';}catch(e){demFail=true;}}}catch(e){}
for(const p of R.terrainSteps())await prog(p*0.55);

/* ================= scene ================= */
const scene=new T.Scene(),HAZE=0xc3d2d6;scene.fog=new T.FogExp2(HAZE,1.25e-5);scene.background=new T.Color(HAZE);
const camera=new T.PerspectiveCamera(62,1,0.8,500000);
const sunDir=new T.Vector3(-0.45,0.62,0.5).normalize();
const hemi=new T.HemisphereLight(0xdfeaf5,0x8a7a5c,0.78);scene.add(hemi);
const sun=new T.DirectionalLight(0xfff2d8,0.85);sun.position.copy(sunDir);scene.add(sun);scene.add(sun.target);
/* a sharp shadow map that follows the player's jet: the jet shades itself, and the runway under it */
if(renderer){renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;}
/* aerial perspective, in three's own fog shader: distance turns things a little bluer and lighter before the haze takes
   them, the haze itself is warmer near and cooler far, and looking down through it reads bluer than along the horizon */
if(T&&T.ShaderChunk.fog_fragment.includes('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );')){const C=T.ShaderChunk;
  C.fog_pars_vertex+='\n#ifdef USE_FOG\nvarying vec3 vFogPos;\n#endif\n';C.fog_vertex+='\n#ifdef USE_FOG\nvFogPos=mvPosition.xyz;\n#endif\n';C.fog_pars_fragment+='\n#ifdef USE_FOG\nvarying vec3 vFogPos;\n#endif\n';
  C.fog_fragment=C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',`{vec3 apD=normalize(vFogPos);float apY=dot(apD,normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz));
    vec3 apC=mix(fogColor*vec3(1.035,1.0,0.94),fogColor*vec3(0.9,0.97,1.1),smoothstep(0.1,0.8,fogFactor));apC=mix(apC,apC*vec3(0.9,0.96,1.07),clamp(-apY*3.0,0.0,1.0)*0.5);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,gl_FragColor.rgb*vec3(0.88,0.95,1.07)+fogColor*0.05,fogFactor*0.55);gl_FragColor.rgb=mix(gl_FragColor.rgb,apC,fogFactor);}`);}
/* film grade, done inside every material's own shader (no extra pass, so it costs nothing on phones):
   a soft shoulder on the highlights, a touch more contrast and colour, cool shadows and warm light */
if(renderer&&T.CustomToneMapping!==undefined){const k='vec3 CustomToneMapping( vec3 color ) { return color; }';
  if(T.ShaderChunk.tonemapping_pars_fragment.includes(k)){T.ShaderChunk.tonemapping_pars_fragment=T.ShaderChunk.tonemapping_pars_fragment.replace(k,`vec3 CustomToneMapping( vec3 c ){
    c=clamp(c*toneMappingExposure,0.0,1.0);
    c=mix(c,c*c*(3.0-2.0*c),0.38);
    float l=dot(c,vec3(0.2126,0.7152,0.0722));
    c=mix(vec3(l),c,1.18);
    c+=vec3(-0.02,0.006,0.03)*(1.0-l)*(1.0-l)+vec3(0.035,0.015,-0.025)*l*l;
    return clamp(c,0.0,1.0);}`);renderer.toneMapping=T.CustomToneMapping;renderer.toneMappingExposure=1.0;}}
{const c=sun.shadow.camera;c.left=c.bottom=-17;c.right=c.top=17;c.near=1;c.far=420;sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-0.0004;sun.shadow.normalBias=0.03;}
const lam=(c,o)=>new T.MeshLambertMaterial(Object.assign({color:c},o||{}));
const part=(g,m,x,y,z,par)=>{const me=new T.Mesh(g,m);me.position.set(x||0,y||0,z||0);par.add(me);return me;};
/* a normal map from a height field on a canvas (red channel): Sobel slopes, wrapping at the edges */
function normalTex(hc,str){const w=hc.width,h=hc.height,src=hc.getContext('2d').getImageData(0,0,w,h).data,c=document.createElement('canvas');c.width=w;c.height=h;
  const x=c.getContext('2d'),im=x.createImageData(w,h),d=im.data,H=new Float32Array(w*h);for(let k=0;k<w*h;k++)H[k]=src[k*4]/255;const at=(i,j)=>H[((j+h)%h)*w+((i+w)%w)];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){const dx=at(i+1,j-1)+2*at(i+1,j)+at(i+1,j+1)-at(i-1,j-1)-2*at(i-1,j)-at(i-1,j+1),dy=at(i-1,j+1)+2*at(i,j+1)+at(i+1,j+1)-at(i-1,j-1)-2*at(i,j-1)-at(i+1,j-1);
    const nx=-dx*str,ny=dy*str,l=Math.hypot(nx,ny,1),o=(j*w+i)*4;d[o]=(nx/l*0.5+0.5)*255;d[o+1]=(ny/l*0.5+0.5)*255;d[o+2]=(1/l*0.5+0.5)*255;d[o+3]=255;}
  x.putImageData(im,0,0);const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t;}
const hiQ=()=>{try{return opts.q==='high';}catch(e){return false;}},TERR={lo:null,hi:null,mesh:null};
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;draw(c.getContext('2d'),w,h);const t=new T.CanvasTexture(c);return t;}
/*@HD@*/
/* night lights: soft glowing points that keep a minimum size on screen, fade in fog, and can flash in sequence */
const glowMats=[],nightGlow=[],baseLife={},TREES={m:null,cx:1e9,cz:1e9};
function glowPts(pos,col,o={}){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('col',new T.Float32BufferAttribute(col,3));g.setAttribute('seq',new T.Float32BufferAttribute(o.seq||new Array(pos.length/3).fill(-1),1));
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{pr:{value:1},k:{value:o.k||2600},mn:{value:o.mn||1.6},mx:{value:o.mx||9},t:{value:0},vis:{value:1},fd:{value:1e-5},day:{value:o.day||0}},
    vertexShader:'attribute vec3 col;attribute float seq;varying vec3 vc;varying float va;uniform float k,mn,mx,t,vis,fd,pr;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){vec4 mv=modelViewMatrix*vec4(position,1.);float d=-mv.z;gl_PointSize=clamp(k/d,mn,mx)*pr;vc=col;va=vis*exp(-d*d*fd*fd);if(seq>=0.){float f=fract(t*1.7-seq);va*=f<0.09?1.6:0.;}gl_Position=projectionMatrix*mv;\n#include <logdepthbuf_vertex>\n}',
    fragmentShader:'varying vec3 vc;varying float va;\n#include <logdepthbuf_pars_fragment>\nvoid main(){\n#include <logdepthbuf_fragment>\nvec2 c=gl_PointCoord-.5;float r=length(c)*2.;float h=smoothstep(1.,0.,r);float a=max(smoothstep(0.55,0.1,r),h*h*0.7);gl_FragColor=vec4(vc*a*va,1.);}'});
  const p=new T.Points(g,m);p.frustumCulled=false;p.renderOrder=6;glowMats.push(m);if(!o.always){nightGlow.push(p);p.visible=false;}scene.add(p);return p;}
const glowTex=canvasTex(64,64,(x,w)=>{const gr=x.createRadialGradient(32,32,0,32,32,32);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(0.25,'rgba(255,255,255,0.6)');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,w,w);});
const navSprites=[],papi={pts:null,units:null};
const landLight=new T.SpotLight(0xfff4e0,0,1400,0.3,0.55,1);scene.add(landLight);scene.add(landLight.target);
const landGlow=new T.Sprite(new T.SpriteMaterial({map:null,color:0xfff2d8,blending:T.AdditiveBlending,depthWrite:false,sizeAttenuation:false,fog:false}));landGlow.scale.setScalar(0.05);landGlow.visible=false;scene.add(landGlow);function navLight(par,x,y,z,col){const s=new T.Sprite(new T.SpriteMaterial({map:glowTex,color:col,blending:T.AdditiveBlending,depthWrite:false,sizeAttenuation:false,fog:false}));s.scale.setScalar(0.016);s.position.set(x,y,z);s.visible=false;par.add(s);navSprites.push(s);return s;}
let seaNorm=null,sky,sunSp,sunHalo,seaMat,tod='day',eco=false;const cloudMats=[],duskOnly=[],cloudSp=[],cloudDark=[],CLOUD=[],stormCells=[];
const TOD={day:{zen:0x2c66ad,mid:0x86b4d6,hz:0xc3d2d6,hz2:0xc3d2d6,sun:[-0.45,0.62,0.5],sunCol:0xfff2d8,sunI:0.85,sky:0xdfeaf5,gnd:0x8a7a5c,hemiI:0.78,fog:1.25e-5,cloud:0xffffff,glow:0xfff6dc,halo:0.22,sea:0x2d6d8c},
  dusk:{zen:0x1f2f5c,mid:0x8e7f9c,hz:0xf2a868,hz2:0x6f7396,sun:[-0.9,0.11,0.3],sunCol:0xff9a55,sunI:1.15,sky:0xa3a6cc,gnd:0x6b5644,hemiI:0.78,fog:1.5e-5,cloud:0xffbf98,glow:0xff9a4a,halo:0.6,sea:0x2a4a6a},
  night:{zen:0x03050c,mid:0x070b16,hz:0x101726,hz2:0x0a0f1a,sun:[0.35,0.55,-0.6],sunCol:0x8fa6d8,sunI:0.2,sky:0x2a3550,gnd:0x0c0e12,hemiI:0.2,fog:1.1e-5,cloud:0x1a2030,glow:0xcfdcff,halo:0.07,sea:0x070d16}};const nightOnly=[];
{const g=new T.SphereGeometry(300000,48,24);g.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3));
  /* the sky: the time-of-day gradient from setTOD, plus in the shader a bright haze along the horizon, the glow around
     the sun (a wide soft one and a tight one), a warm band toward the sun at dusk, and a dither against banding */
  sky=new T.Mesh(g,new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{sunD:{value:new T.Vector3(0,1,0)},sunC:{value:new T.Color(1,1,1)},hzc:{value:new T.Color(1,1,1)},glow:{value:0.2},dusk:{value:0}},
    vertexShader:'attribute vec3 color;varying vec3 vC,vD;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){vC=color;vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);\n#include <logdepthbuf_vertex>\n}',
    fragmentShader:`uniform vec3 sunD,sunC,hzc;uniform float glow,dusk;varying vec3 vC,vD;
#include <logdepthbuf_pars_fragment>
void main(){
#include <logdepthbuf_fragment>
  vec3 d=normalize(vD),c=vC;float mu=max(dot(d,sunD),0.0),y=d.y,hz=1.0-abs(y);
  c=mix(c,hzc*1.06,pow(hz,9.0)*0.4);
  c+=sunC*(pow(mu,7.0)*glow*0.55+pow(mu,80.0)*0.45)*(y>-0.04?1.0:0.25);
  c+=sunC*dusk*pow(hz,5.0)*pow(mu,3.0)*0.5;
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/200.0;
  gl_FragColor=vec4(c,1.0);
#include <tonemapping_fragment>
}`}));sky.renderOrder=-10;sky.frustumCulled=false;scene.add(sky);
  const puff=canvasTex(128,128,(x,w)=>{const gr=x.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(0.1,'rgba(255,255,255,0.9)');gr.addColorStop(0.35,'rgba(255,255,255,0.2)');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,w,w);});
  const mk=(sc,op)=>{const sp=new T.Sprite(new T.SpriteMaterial({map:puff,blending:T.AdditiveBlending,fog:false,depthWrite:false,opacity:op}));sp.scale.setScalar(sc);sp.renderOrder=-9;scene.add(sp);return sp;};
  sunSp=mk(80000,1);sunHalo=mk(330000,0.25);}
let nvg=false;function setNVG(on){nvg=on;glc.style.filter=on?'grayscale(1) brightness(5) contrast(1.15) sepia(1) hue-rotate(62deg) saturate(3.2)':'';}
{const a=[];for(let i=0;i<1400;i++){const u=rnd()*2-1,t=rnd()*6.283,r=Math.sqrt(1-u*u),y=Math.abs(u)*0.97+0.03;a.push(r*Math.cos(t)*280000,y*280000,r*Math.sin(t)*280000);}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(a,3));const st=new T.Points(g,new T.PointsMaterial({color:0xdfe6ff,size:1.6,sizeAttenuation:false,fog:false,depthWrite:false,transparent:true,opacity:0.85}));st.frustumCulled=false;st.renderOrder=-9;st.visible=false;scene.add(st);nightOnly.push(st);}
const DECK=2600,wxB={fog:1e-5,sunI:1,hemiI:1,col:new T.Color()};let deck;
{const t=canvasTex(256,256,(x,w)=>{x.fillStyle='#fff';x.fillRect(0,0,w,w);for(let i=0;i<260;i++){const g=150+rnd()*105|0;x.fillStyle=`rgba(${g},${g},${g+6},0.16)`;x.beginPath();x.arc(rnd()*w,rnd()*w,10+rnd()*34,0,7);x.fill();}});t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(70,70);
  deck=new T.Mesh(new T.PlaneGeometry(700000,700000),new T.MeshBasicMaterial({map:t,transparent:true,opacity:0.94,side:T.DoubleSide,depthWrite:false}));deck.rotation.x=-Math.PI/2;deck.position.set(100000,DECK,0);deck.visible=false;deck.renderOrder=-5;scene.add(deck);}
let flashT=-9,nextFlash=6;
/* how deep the camera is inside a cloud, 0 outside to 1 well inside, and whether that cloud is a thunderstorm */
function cloudIn(q,storm){let k=0,s=false;for(const c of CLOUD){if(c.storm&&!storm)continue;const dx=(q.x-c.x)/c.rx,dz=(q.z-c.z)/c.rx;if(Math.abs(dx)>1.05||Math.abs(dz)>1.05)continue;const dy=(q.y-c.y)/c.ry,d=dx*dx+dy*dy+dz*dz;if(d<1){const v=clamp((1-d)*4,0,1);if(v>k){k=v;s=!!c.storm;}}}return{k,s};}
/* a lightning bolt from the base of a storm cell to the ground, for a fraction of a second */
const bolt=(()=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(17*3),3));const l=new T.Line(g,new T.LineBasicMaterial({color:0xf2f4ff,fog:false,transparent:true,opacity:0.95}));l.visible=false;l.frustumCulled=false;scene.add(l);return l;})();
function strike(c){const a=bolt.geometry.attributes.position,x0=c.x+(rnd()-0.5)*c.r,z0=c.z+(rnd()-0.5)*c.r,gy=terrainH(x0,z0);let x=x0,z=z0;
  for(let i=0;i<17;i++){const y=DECK-(DECK-gy)*i/16;a.setXYZ(i,x,y,z);x+=(rnd()-0.5)*260;z+=(rnd()-0.5)*260;}a.needsUpdate=true;bolt.visible=true;bolt.userData.t=clock;}
function rain(n,wet){const q=camera.position,v=W&&W.player?W.player.vel:v3();for(let i=0;i<n;i++){const t=0.15+rnd()*0.7;spawn(v3(q.x+v.x*t+(rnd()-0.5)*70,q.y+v.y*t+(rnd()-0.4)*50,q.z+v.z*t+(rnd()-0.5)*70),v3(0,-42,0),0.9,0.32,0.22,wet,0.5);}}
/* inside a cloud the sky goes too: a grey shell around the camera, behind the jet and in front of everything far away */
/* ===== clouds, lit: the sprites shade darker toward the base and catch a silver edge on the side facing the sun ===== */
const CLD={U:{cSunS:{value:new T.Vector2(0,1)},cSunC:{value:new T.Color(1,0.95,0.85)}},v:new T.Vector3(),vm:[],vOn:false,
  VU:{sunD:{value:new T.Vector3(0,1,0)},sunC:{value:new T.Color(1,1,1)},amb:{value:new T.Color(0.7,0.75,0.82)},fogC:{value:new T.Color(0.8,0.85,0.9)},fogD:{value:1.25e-5},tm:{value:0}}};
function litCloud(m){m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,CLD.U);sh.fragmentShader='uniform vec2 cSunS;uniform vec3 cSunC;\n'+sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  diffuseColor.rgb*=mix(0.72,1.06,smoothstep(0.15,0.85,vUv.y));{vec2 sd=normalize(vUv-0.5+1e-4);diffuseColor.rgb+=cSunC*0.32*pow(max(dot(sd,cSunS),0.0),2.0)*(1.0-smoothstep(0.05,0.55,diffuseColor.a));}`);};}
/* ===== volumetric clouds (high quality on a computer): each cumulus becomes a raymarched volume inside its ellipsoid,
   with fractal noise for the heaps, a flat base, one step of light toward the sun, and the haze of distance.
   The sprites of that cloud are hidden while it is on. ===== */
const vcOn=()=>{try{return opts.q==='high'&&opts.vclouds!=='off'&&!touchOn&&!xr.on&&renderer.capabilities.isWebGL2;}catch(e){return false;}};
function buildVClouds(){const g=new T.SphereGeometry(1,20,14),mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.BackSide,uniforms:CLD.VU,
  vertexShader:'varying vec3 vW;varying vec3 vC;varying vec3 vR;\n#include <common>\n#include <logdepthbuf_pars_vertex>\nvoid main(){vec4 w=modelMatrix*vec4(position,1.0);vW=w.xyz;vC=(modelMatrix*vec4(0.0,0.0,0.0,1.0)).xyz;vR=vec3(length(modelMatrix[0].xyz),length(modelMatrix[1].xyz),length(modelMatrix[2].xyz));gl_Position=projectionMatrix*viewMatrix*w;\n#include <logdepthbuf_vertex>\n}',
  fragmentShader:`uniform vec3 sunD,sunC,amb,fogC;uniform float fogD,tm;varying vec3 vW,vC,vR;
#include <logdepthbuf_pars_fragment>
float h3(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return n3(p)*0.62+n3(p*2.03+3.1)*0.28+n3(p*4.1+7.7)*0.1;}
float dens(vec3 w){vec3 q=(w-vC)/vR;float r=length(q),sh=1.0-r;sh*=smoothstep(-0.62,-0.3,q.y);if(sh<=0.0)return 0.0;float nz=fbm(w*0.00038+vec3(tm*0.004,0.0,0.0));return clamp(sh*2.0+(nz-0.56)*1.5,0.0,1.0);}
void main(){
#include <logdepthbuf_fragment>
  vec3 ro=cameraPosition,rd=normalize(vW-ro),o=(ro-vC)/vR,d=rd/vR;float a=dot(d,d),b=dot(o,d),c=dot(o,o)-1.0,disc=b*b-a*c;if(disc<0.0)discard;float sq=sqrt(disc),t0=max((-b-sq)/a,0.0),t1=(-b+sq)/a;if(t1<=t0)discard;
  float st=(t1-t0)/30.0,t=t0+st*(0.5+0.18*(fract(sin(dot(floor(gl_FragCoord.xy*0.5),vec2(12.9898,78.233)))*43758.5453)-0.5)),Tr=1.0;vec3 col=vec3(0.0);
  for(int i=0;i<30;i++){vec3 p=ro+rd*t;float de=dens(p);if(de>0.01){float l=dens(p+sunD*vR.y*0.35)*0.7+dens(p+sunD*vR.y*0.8)*0.3,li=exp(-l*2.6);float hy=clamp(((p.y-vC.y)/vR.y)*0.5+0.5,0.0,1.0);
      vec3 cc=mix(amb*mix(0.62,1.0,hy),sunC*1.12,li*0.85);float ab=1.0-exp(-de*st*0.0042);col+=Tr*ab*cc;Tr*=1.0-ab;if(Tr<0.03)break;}t+=st;}
  float al=1.0-Tr;if(al<0.004)discard;float dist=length(vC-ro),fg=1.0-exp(-fogD*fogD*dist*dist);col=mix(col/max(al,1e-3),fogC,fg*0.9);
  gl_FragColor=vec4(col,al);
#include <tonemapping_fragment>
}`});
  for(const c of CLOUD){if(!c.sp)continue;const m=new T.Mesh(g,mat);m.position.set(c.x,c.y,c.z);m.scale.set(c.rx*1.05,c.ry*1.6,c.rx*1.05);m.renderOrder=4;m.visible=false;m.userData.c=c;scene.add(m);CLD.vm.push(m);}}
function cloudStep(){const on=vcOn()&&W&&W.wx!=='storm';if(on!==CLD.vOn){CLD.vOn=on;for(const m of CLD.vm){m.visible=on;for(const s of m.userData.c.sp)s.visible=!on;}}
  CLD.VU.tm.value=clock;CLD.VU.fogC.value.copy(scene.fog.color);CLD.VU.fogD.value=scene.fog.density;
  CLD.v.copy(camera.position).addScaledVector(sunDir,1000).project(camera);const sx=CLD.v.x,sy=CLD.v.y,l=Math.hypot(sx,sy)||1;camera.getWorldDirection(post.f);const fr=post.f.dot(sunDir)>0?1:-1;CLD.U.cSunS.value.set(sx/l*fr,sy/l*fr);}
const cloudBall=(()=>{const m=new T.Mesh(new T.SphereGeometry(650,24,16),new T.MeshBasicMaterial({color:0xdddddd,transparent:true,opacity:0,depthWrite:false,fog:false,side:T.BackSide}));m.visible=false;m.renderOrder=-1;m.frustumCulled=false;scene.add(m);return m;})();
function updWx(){
  const wf=W&&W.wxF!=null?W.wxF:1,stm=!!W&&W.wx==='storm'&&wf>0.35;for(const c of stormCells)if(c.g.visible!==stm)c.g.visible=stm;if(bolt.visible&&clock-bolt.userData.t>0.22)bolt.visible=false;
  /* inside a cloud: white-out, darker and wet inside a thunderstorm; the fog weather keeps its own handling below the clouds */
  const ic=cloudIn(camera.position,stm);
  cloudBall.visible=ic.k>0.02;
  if(ic.k>0.02){updWx.on=true;const night=tod==='night',g=night?0.05:ic.s?0.34:tod==='dusk'?0.66:0.86,k=ic.k;cloudBall.position.copy(camera.position);cloudBall.material.color.setRGB(g,g,g+0.02);cloudBall.material.opacity=clamp(k*1.1,0,ic.s?0.97:0.9);scene.fog.density=wxB.fog+k*k*(ic.s?4.2e-3:2.8e-3);
    scene.fog.color.setRGB(lerp(wxB.col.r,g,k),lerp(wxB.col.g,g,k),lerp(wxB.col.b,g+0.02,k));sun.intensity=wxB.sunI*(1-0.6*k);hemi.intensity=wxB.hemiI*(ic.s?0.7:1);sunSp.visible=sunHalo.visible=k<0.4;
    if(ic.s&&state==='fly'){rain(eco?4:12,[0.72,0.76,0.82]);if(clock>nextFlash){flashT=clock;nextFlash=clock+2+rnd()*6;const d=0.2+rnd()*1.2;setTimeout(()=>{if(state==='fly')Snd.boom(0.7/(0.6+d*0.5));},d*1000);}
      const fl=clock-flashT<0.2?(((clock-flashT)*30|0)%2?0.5:2.4):0;hemi.intensity+=fl;}
    return;}
  if(W&&W.wx==='fog'){/* morning fog: thick near the ground, gone a few hundred metres up */
    updWx.on=true;if(deck.visible)deck.visible=false;const agl=camera.position.y-terrainH(camera.position.x,camera.position.z),k=clamp(1-agl/320,0,1)*wf;
    scene.fog.density=wxB.fog+k*k*1.25e-3;const g=tod==='night'?0.07:tod==='dusk'?0.62:0.8;scene.fog.color.setRGB(lerp(wxB.col.r,g,k),lerp(wxB.col.g,g,k),lerp(wxB.col.b,g+0.02,k));sun.intensity=wxB.sunI*(1-0.5*k);hemi.intensity=wxB.hemiI;sunSp.visible=sunHalo.visible=k<0.6;return;}
  const st=!!W&&W.wx==='storm';if(deck.visible!==st)deck.visible=st;if(st)deck.material.opacity=0.94*wf;if(!st){if(updWx.on){updWx.on=false;scene.fog.density=wxB.fog;scene.fog.color.copy(wxB.col);sun.intensity=wxB.sunI;hemi.intensity=wxB.hemiI;sunSp.visible=sunHalo.visible=true;}return;}
  updWx.on=true;const y=camera.position.y,d=Math.abs(y-DECK),inC=clamp(1-d/260,0,1),below=y<DECK,night=tod==='night';
  deck.material.color.setScalar(night?0.1:below?(tod==='dusk'?0.5:0.62):1);if(tod==='dusk'&&!below)deck.material.color.setRGB(1,0.82,0.7);
  scene.fog.density=lerp(wxB.fog,wxB.fog*(below?3.2:1.3)+inC*4e-3,wf);tv.set(night?0.05:0.62,night?0.06:0.64,night?0.08:0.67);scene.fog.color.setRGB(lerp(wxB.col.r,tv.x,Math.max(below?0.55:0,inC)),lerp(wxB.col.g,tv.y,Math.max(below?0.55:0,inC)),lerp(wxB.col.b,tv.z,Math.max(below?0.55:0,inC)));
  /* lightning: a flash every so often, thunder a moment later */
  if(state==='fly'&&below&&rnd()<wf)rain(eco?3:8,[0.7,0.74,0.8]);
  if(state==='fly'&&wf>0.6){if(clock>nextFlash){flashT=clock;nextFlash=clock+7+rnd()*16;let nc=null,nd=6e4;for(const c of stormCells){const q=Math.hypot(c.x-camera.position.x,c.z-camera.position.z);if(q<nd){nd=q;nc=c;}}if(nc)strike(nc);const d=nc?Math.max(0.3,nd/340/6):0.4+rnd()*2.6;setTimeout(()=>{if(state==='fly')Snd.boom(0.5/(0.6+d*0.5));},d*1000);}}
  const fl=clock-flashT<0.22?(((clock-flashT)*30|0)%2?0.4:1.6):0;
  sun.intensity=wxB.sunI*(below?lerp(1,0.35,wf):1);hemi.intensity=wxB.hemiI*(below?lerp(1,0.85,wf):1)+fl*(below||inC>0.2?1:0.3);sunSp.visible=sunHalo.visible=!below&&inC<0.5;}
function setTOD(k){tod=k;const c=TOD[k],pos=sky.geometry.attributes.position,col=sky.geometry.attributes.color,zen=new T.Color(c.zen),mid=new T.Color(c.mid),hz=new T.Color(c.hz),hz2=new T.Color(c.hz2),h=new T.Color(),o=new T.Color();
  sunDir.set(c.sun[0],c.sun[1],c.sun[2]).normalize();const sl=Math.hypot(sunDir.x,sunDir.z)||1;
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i)/300000,z=pos.getZ(i),hl=Math.hypot(x,z)||1,f=(x*sunDir.x+z*sunDir.z)/(hl*sl)*0.5+0.5;
    h.copy(hz2).lerp(hz,f*f);if(y<=0)o.copy(h);else if(y<0.22)o.copy(h).lerp(mid,y/0.22);else o.copy(mid).lerp(zen,Math.min(1,(y-0.22)/0.55));col.setXYZ(i,o.r,o.g,o.b);}
  col.needsUpdate=true;h.copy(hz2).lerp(hz,0.45);scene.fog.color.copy(h);scene.fog.density=c.fog;scene.background.copy(h);
  CLD.U.cSunC.value.set(c.sunCol);CLD.VU.sunD.value.copy(sunDir);CLD.VU.sunC.value.set(c.sunCol).multiplyScalar(Math.min(1.2,c.sunI*1.15));CLD.VU.amb.value.set(c.sky).multiplyScalar(k==='night'?0.25:0.82);
  CITY.U.nightK.value=k==='night'?1:k==='dusk'?0.45:0;CITY.U.skyc.value.copy(h).lerp(new T.Color(c.zen),0.4);
  if(seaMat&&seaMat.userData.U){const S=seaMat.userData.U;S.skyH.value.copy(h);S.skyZ.value.set(c.zen);S.sunD.value.copy(sunDir);S.sunC.value.set(c.sunCol).multiplyScalar(c.sunI);}
  if(sky.material.uniforms){const U=sky.material.uniforms;U.sunD.value.copy(sunDir);U.sunC.value.set(c.sunCol);U.hzc.value.copy(h);U.glow.value=c.halo;U.dusk.value=k==='dusk'?1:0;}
  sun.color.set(c.sunCol);sun.intensity=c.sunI;sun.position.copy(sunDir);hemi.color.set(c.sky);hemi.groundColor.set(c.gnd);hemi.intensity=c.hemiI;
  for(const m of cloudMats)m.color.set(c.cloud);for(const[m,k]of cloudDark)m.color.multiplyScalar(k);sunSp.material.color.set(c.glow);sunHalo.material.color.set(c.glow);sunHalo.material.opacity=c.halo;if(seaMat)seaMat.color.set(c.sea);
  wxB.fog=c.fog;wxB.sunI=c.sunI;wxB.hemiI=c.hemiI;wxB.col.copy(scene.fog.color);updWx.on=true;
  updEnv(c);for(const m of NIGHTMATS)m.emissiveIntensity=k==='night'?0.95:k==='dusk'?0.35:0;for(const d of duskOnly)d.visible=k!=='day';for(const g of nightGlow)g.visible=k!=='day';for(const m of glowMats)m.uniforms.vis.value=k==='night'?1:k==='dusk'?0.6:0.9;for(const n of navSprites)n.userData.on=k!=='day';landLight.visible=k!=='day'&&opts.q!=='eco';for(const d of nightOnly)d.visible=k==='night';sunSp.scale.setScalar(k==='night'?26000:80000);if(k!=='night')setNVG(false);
}
await prog(0.58);
/* ---------- Israel: bases, place names and landmarks ---------- */
const PLACES=[['תל אביב',32.08,34.78,1],['ירושלים',31.778,35.215,1],['חיפה',32.80,34.99,1],['באר שבע',31.25,34.79,1],['אשדוד',31.80,34.65,1],['נתניה',32.32,34.86,1],['אשקלון',31.67,34.57,1],['אילת',29.556,34.952,1],
  ['טבריה',32.79,35.53,1],['נצרת',32.70,35.30,1],['עפולה',32.61,35.29,1],['חדרה',32.44,34.92,1],['צפת',32.96,35.50,1],['קריית שמונה',33.21,35.57,1],['נהריה',33.01,35.10,1],['ראשון לציון',31.96,34.80,1],
  ['פתח תקווה',32.09,34.88,1],['רחובות',31.89,34.81,1],['מודיעין',31.90,35.01,1],['כרמיאל',32.92,35.30,1],['דימונה',31.07,35.03,1],['ערד',31.26,35.21,1],['מצפה רמון',30.61,34.80,1],['בית שאן',32.50,35.50,1],
  ['הרצליה',32.165,34.84,1],['כפר סבא',32.18,34.91,1],['קריית גת',31.61,34.76,1],['שדרות',31.52,34.60,1],['יקנעם',32.66,35.11,1],
  ['הכנרת',32.82,35.59,2],['ים המלח',31.55,35.48,2],['החרמון',33.416,35.857,2],['מצדה',31.3156,35.3536,2],['מכתש רמון',30.60,34.86,2],['הר מירון',32.99,35.41,2],['הכרמל',32.73,35.05,2],['נתב"ג',32.0055,34.8854,2],['מגדלי עזריאלי',32.0745,34.7917,3],['העיר העתיקה',31.7767,35.2340,3],['הגנים הבהאיים',32.8144,34.9877,3],['ארובות חדרה',32.4706,34.8836,3]];
const CITIES=[[32.08,34.80,4.5],[31.78,35.21,3.5],[32.80,35.00,3],[31.25,34.79,2.5],[31.80,34.65,2],[32.32,34.86,2],[31.96,34.80,2.5],[32.09,34.88,2],[31.89,34.81,1.6],[32.18,34.91,1.6],[31.67,34.57,1.6],[32.44,34.92,1.4],
    [31.90,35.01,1.4],[32.61,35.29,1.2],[32.70,35.30,1.6],[32.79,35.53,1],[29.56,34.95,1.3],[32.92,35.30,1.1],[33.21,35.57,0.8],[31.07,35.03,0.8],[31.26,35.21,0.8],[32.96,35.50,0.9],[33.01,35.10,1],[32.50,35.50,0.7],
    [32.66,35.11,0.8],[31.61,34.76,1],[31.52,34.60,0.6],[31.31,34.62,0.6],[30.61,34.80,0.5],[30.99,34.93,0.5],[32.17,34.84,1.2],[31.50,34.46,2.5],[31.53,35.10,1.6],[32.22,35.26,1.6],[31.90,35.20,1.3],[32.46,35.30,0.9],
    [31.95,35.93,4],[32.55,35.85,2.2],[32.07,36.09,2.2],[29.53,35.01,1.2],[32.62,36.10,1.2],[31.18,35.70,0.7],[32.92,35.07,1.2]];
const placeLabels=[];
function labelSprite(text,kind){const cv=document.createElement('canvas'),x=cv.getContext('2d'),f=kind===1?'700 44px Assistant,Arial,sans-serif':'600 38px Assistant,Arial,sans-serif';x.font=f;const w=Math.ceil(x.measureText(text).width)+28;cv.width=w;cv.height=64;
  x.font=f;x.direction='rtl';x.textAlign='center';x.textBaseline='middle';x.lineWidth=7;x.strokeStyle='rgba(10,14,16,0.85)';x.strokeText(text,w/2,33);x.fillStyle=kind===1?'#f6f0de':kind===2?'#bfe6ff':'#ffd98a';x.fillText(text,w/2,33);
  const sp=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(cv),depthTest:false,depthWrite:false,transparent:true,sizeAttenuation:false,fog:false}));const h=kind===1?0.034:0.028;sp.scale.set(h*w/64,h,1);sp.renderOrder=30;return sp;}
/* ===== cities, made in code: blocks of buildings on a rotated street grid around each real city centre (the Israel map)
   or a handful of towns on flat land elsewhere. Every building is one instance of one box, so a whole city is one draw;
   the walls draw their own floors and windows in the shader, glass that takes the sky by day and lights at night.
   Quality sets how many of the (shuffled) buildings are drawn. ===== */
const CITY={meshes:[],mat:null,trees:null,U:{nightK:{value:0},skyc:{value:new T.Color(0x86b4d6)}}};
const ISR_CITIES=[['תל אביב',32.073,34.786,5.0,160,0.07,'m',0.32],['רמת גן',32.085,34.826,2.8,140,0.05,'m',0.3],['חולון ובת ים',32.018,34.772,3.2,90,0.03,'w',0.4],
  ['ראשון לציון',31.966,34.8,3.2,90,0.03,'w',0.2],['הרצליה',32.166,34.845,2.6,60,0.02,'w',0.35],['כפר סבא ורעננה',32.18,34.895,2.6,50,0.02,'w',0.1],['פתח תקווה',32.09,34.886,3.0,110,0.03,'m',0.25],
  ['נתניה',32.322,34.862,3.0,100,0.05,'w',0.45],['חדרה',32.44,34.92,2.2,40,0.01,'w',0.2],['חיפה',32.795,35.0,4.4,110,0.04,'m',0.85],['הקריות',32.84,35.085,2.8,40,0.01,'w',0.6],
  ['ירושלים',31.78,35.205,5.4,70,0.015,'s',0.1],['מודיעין',31.9,35.01,2.4,40,0.01,'w',0.5],['רחובות',31.895,34.81,2.4,40,0.01,'w',0.3],['אשדוד',31.8,34.655,3.8,90,0.04,'w',0.6],
  ['אשקלון',31.668,34.575,3.0,60,0.02,'w',0.55],['קריית גת',31.61,34.77,1.6,30,0,'w',0.2],['באר שבע',31.252,34.79,4.4,60,0.02,'w',0.15],['דימונה',31.07,35.03,1.5,20,0,'w',0.4],
  ['נצרת',32.7,35.3,2.4,30,0,'s',0.7],['עפולה',32.608,35.29,1.8,25,0,'w',0.1],['טבריה',32.79,35.53,1.8,30,0,'s',0.9],['אילת',29.557,34.952,2.4,40,0.01,'w',0.3]];
function cityMat(){if(CITY.mat)return CITY.mat;const m=new T.MeshLambertMaterial({color:0xffffff});
  m.onBeforeCompile=sh=>{Object.assign(sh.uniforms,CITY.U);
    sh.vertexShader='varying vec3 vWP,vWN;varying float vB,vSd;\n'+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
      vec4 cw=modelMatrix*instanceMatrix*vec4(transformed,1.0);vWP=cw.xyz;vWN=normalize(mat3(modelMatrix*instanceMatrix)*objectNormal);vB=(modelMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0)).y;vSd=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);`);
    sh.fragmentShader='uniform float nightK;uniform vec3 skyc;varying vec3 vWP,vWN;varying float vB,vSd;\n'+sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      {vec3 n=normalize(vWN);float side=1.0-step(0.6,abs(n.y)),fy=vWP.y-vB,u=dot(vWP.xz,normalize(vec2(-n.z,n.x)+1e-4));
       float fl=fract(fy/3.3),co=fract(u/(2.6+vSd*1.6));float win=step(0.3,fl)*step(fl,0.8)*step(0.16,co)*step(co,0.84)*side*step(3.0,fy);
       float dist=length(vWP-cameraPosition),wd=win*(1.0-smoothstep(2500.0,7000.0,dist)),wn=win*(1.0-smoothstep(16000.0,32000.0,dist));win=wd;
       vec3 glass=mix(vec3(0.16,0.2,0.25),skyc,0.45+0.25*vSd);diffuseColor.rgb=mix(diffuseColor.rgb,glass,win*0.8);
       diffuseColor.rgb*=mix(1.0,0.8,step(0.6,n.y))*mix(0.9,1.0,smoothstep(0.0,12.0,fy));
       float h=fract(sin(dot(floor(vec2(u/3.0,fy/3.3))+vSd*17.0,vec2(12.9898,78.233)))*43758.5453);
       totalEmissiveRadiance+=wn*step(0.45,h)*nightK*vec3(1.0,0.8,0.48)*1.7+side*nightK*vec3(0.06,0.05,0.035);}`);};
  return CITY.mat=m;}
function buildCities(){const pts=[],noGo=[{x:0,z:0,r:6500}];for(const s0 of[SITES.tgt,SITES.sam])if(s0)noGo.push({x:s0.x,z:s0.z,r:2500});
  const isr=theatre0==='israel';let rs=0x5eed;const rr=()=>{rs=(rs*16807)%2147483647;return rs/2147483647;};
  if(isr){const I=R.ISR;for(const b of I.BASES){const q=I.xy(b[2],b[3]);noGo.push({x:q.x,z:q.z,r:2800});}const oc=I.xy(31.7767,35.2345);noGo.push({x:oc.x,z:oc.z,r:900});const az=I.xy(32.0745,34.7918);noGo.push({x:az.x,z:az.z,r:260});
    for(const c of ISR_CITIES){const q=I.xy(c[1],c[2]);pts.push({name:c[0],x:q.x,z:q.z,r:c[3]*1000,maxH:c[4],tall:c[5],st:c[6],a:c[7]});}}
  else{let tries=0;while(pts.length<6&&tries++<400){const X0=TER.x0+12000,X1=TER.x0+(TER.nx-1)*TER.cell-12000,Z0=TER.z0+12000,Z1=TER.z0+(TER.nz-1)*TER.cell-12000,x=X0+rr()*(X1-X0),z=Z0+rr()*(Z1-Z0),h=terrainH(x,z);if(h<6||h>700)continue;const sl=Math.abs(terrainH(x+300,z)-terrainH(x-300,z))+Math.abs(terrainH(x,z+300)-terrainH(x,z-300));if(sl>40)continue;
    if(noGo.some(n=>Math.hypot(n.x-x,n.z-z)<n.r+3000)||pts.some(q=>Math.hypot(q.x-x,q.z-z)<15000))continue;pts.push({x,z,r:1200+rr()*1300,maxH:24+rr()*24,tall:0.01,st:theatre0==='nordic'?'n':'w',a:rr()*3});}}
  const box=new T.BoxGeometry(1,1,1);box.translate(0,0.5,0);const tree=new T.IcosahedronGeometry(1,0);tree.translate(0,0.6,0);
  const PAL={w:[[0.93,0.92,0.88],[0.9,0.87,0.8],[0.95,0.93,0.86],[0.86,0.84,0.8],[0.92,0.88,0.82]],s:[[0.86,0.8,0.66],[0.82,0.76,0.62],[0.89,0.84,0.71]],m:[[0.93,0.92,0.88],[0.88,0.86,0.82],[0.9,0.87,0.8]],n:[[0.62,0.24,0.2],[0.86,0.82,0.7],[0.92,0.9,0.86],[0.55,0.58,0.6]]};
  const M=new T.Matrix4(),Q=new T.Quaternion(),S=new T.Vector3(),Pv=new T.Vector3(),C=new T.Color(),Yax=new T.Vector3(0,1,0);let total=0;
  for(const c of pts){const B=[],Tr=[],sp=105,n=Math.ceil(c.r/sp)+1,ca=Math.cos(c.a),sa=Math.sin(c.a);
    for(let gi=-n;gi<=n;gi++)for(let gj=-n;gj<=n;gj++){const lx=gi*sp,lz=gj*sp,d=Math.hypot(lx,lz),edge=c.r*(0.78+0.22*Math.sin(Math.atan2(lz,lx)*3+c.a*5));if(d>edge)continue;const t=d/edge;
      if(rr()<0.04+t*0.18){if(rr()<0.5)for(let k=0;k<5;k++)Tr.push([lx+(rr()-0.5)*80,lz+(rr()-0.5)*80]);continue;}
      const k=t<0.6?2:1+(rr()<0.6?1:0);for(let m=0;m<k;m++){const w=(k===2?22:30)+rr()*(t<0.5?30:18),dd=16+rr()*(t<0.5?26:16),ox=k===2?(m?1:-1)*(sp/4.2)+(rr()-0.5)*6:(rr()-0.5)*Math.max(0,sp-14-w)*0.8,oz=(rr()-0.5)*Math.max(0,sp-14-dd)*0.8;
        let h=(2+Math.floor(rr()*(t<0.5?6:4)))*3.3;if(rr()<c.tall*Math.pow(1-t,2)*6)h=Math.min(c.maxH,50+rr()*(c.maxH-40));B.push([lx+ox,lz+oz,w,dd,h]);}
      if(rr()<0.35)Tr.push([lx+sp/2,lz+(rr()-0.5)*sp]);}
    const keep=[];for(const b of B){const x=c.x+b[0]*ca-b[1]*sa,z=c.z+b[0]*sa+b[1]*ca;if(noGo.some(q=>Math.hypot(q.x-x,q.z-z)<q.r))continue;
      const hs=[terrainH(x-b[2]/2,z-b[3]/2),terrainH(x+b[2]/2,z-b[3]/2),terrainH(x-b[2]/2,z+b[3]/2),terrainH(x+b[2]/2,z+b[3]/2)],lo=Math.min(...hs),hi=Math.max(...hs);if(lo<2||hi-lo>14)continue;keep.push([x,z,b[2],b[3],b[4],lo-1.5,hi-lo]);}
    if(!keep.length)continue;for(let i=keep.length-1;i>0;i--){const j=Math.floor(rr()*(i+1));[keep[i],keep[j]]=[keep[j],keep[i]];}
    const g=box.clone(),im=new T.InstancedMesh(g,cityMat(),keep.length);const pal=PAL[c.st]||PAL.w;Q.setFromAxisAngle(Yax,-c.a);let cy=0;
    keep.forEach((b,i)=>{Pv.set(b[0],b[5],b[1]);S.set(b[2],b[4]+b[6]+1.5,b[3]);M.compose(Pv,Q,S);im.setMatrixAt(i,M);const pc=b[4]>45&&c.st==='m'&&rr()<0.6?[0.56,0.66,0.74]:pal[Math.floor(rr()*pal.length)],v=0.92+rr()*0.12;C.setRGB(pc[0]*v,pc[1]*v,pc[2]*v);im.setColorAt(i,C);cy+=b[5];});
    cy/=keep.length;g.boundingSphere=new T.Sphere(new T.Vector3(c.x,cy,c.z),c.r+300);im.frustumCulled=true;im.userData={n:keep.length,cx:c.x,cz:c.z,r:c.r};scene.add(im);CITY.meshes.push(im);total+=keep.length;
    const tk=[];for(const t of Tr){const x=c.x+t[0]*ca-t[1]*sa,z=c.z+t[0]*sa+t[1]*ca,h=terrainH(x,z);if(h<2)continue;tk.push([x,h,z]);}
    if(tk.length){const tg=tree.clone(),tm=new T.InstancedMesh(tg,lam(0xffffff),tk.length);tk.forEach((t,i)=>{const sc=3+rr()*3.5;Pv.set(t[0],t[1]-0.5,t[2]);S.set(sc,sc*(1.1+rr()*0.6),sc);M.compose(Pv,Q,S);tm.setMatrixAt(i,M);C.setRGB(0.22+rr()*0.1,0.36+rr()*0.12,0.16+rr()*0.06);tm.setColorAt(i,C);});
      tg.boundingSphere=new T.Sphere(new T.Vector3(c.x,cy,c.z),c.r+300);tm.userData={n:tk.length,cx:c.x,cz:c.z,r:c.r};scene.add(tm);CITY.meshes.push(tm);}}
  {const tm=TERR.mesh;if(tm){const g2=tm.geometry,P2=g2.attributes.position,C2=g2.attributes.color,U2=[0.6,0.58,0.54];
    for(const c of pts){const R2=c.r*1.15;for(let i=0;i<P2.count;i++){const dx=P2.getX(i)-c.x;if(dx>R2||dx<-R2)continue;const dz=P2.getZ(i)-c.z;if(dz>R2||dz<-R2)continue;const d=Math.hypot(dx,dz)/R2;if(d>=1)continue;
      const k=(1-d*d)*0.62;C2.setXYZ(i,C2.getX(i)+(U2[0]-C2.getX(i))*k,C2.getY(i)+(U2[1]-C2.getY(i))*k,C2.getZ(i)+(U2[2]-C2.getZ(i))*k);}}C2.needsUpdate=true;}}
  CITY.total=total;cityQ();}
/* how much of each city is drawn, by quality; and cities far beyond the fog are not drawn at all */
function cityQ(){let f=1;try{f=opts.q==='eco'?0.3:opts.q==='low'?0.6:1;}catch(e){f=0.6;}for(const m of CITY.meshes)m.count=Math.max(1,Math.round(m.userData.n*f));}
function cityStep(){for(const m of CITY.meshes){const d=Math.hypot(camera.position.x-m.userData.cx,camera.position.z-m.userData.cz)-m.userData.r;m.visible=d<60000;}}
function buildIsrael(rt,shel,conc,tar){const I=R.ISR,P=(la,lo)=>I.xy(la,lo),glass=lam(0x8fa3b2),stone=lam(0xd9cba8),gold=new T.MeshPhongMaterial({color:0xd8a930,specular:0xfff0b0,shininess:60}),white=lam(0xe8e6e0),red=lam(0xb83a2c);
  const at=(q,y)=>terrainH(q.x,q.z)+(y||0),box=(w,h,d,m,q,ry,y)=>{const b=part(new T.BoxGeometry(w,h,d),m,q.x,at(q,y)+h/2,q.z,scene);if(ry)b.rotation.y=ry;return b;},cyl=(r,h,m,q,y,seg)=>part(new T.CylinderGeometry(r,r,h,seg||16),m,q.x,at(q,y)+h/2,q.z,scene);
  const M0={steel:lam(0x9a9ea2),gold:new T.MeshPhongMaterial({color:0xe0b23a,specular:0xfff2c0,shininess:80})};
  /* a tower with real floors and windows: its texture repeats by size, and its windows light up at night */
  const tower=(kind,r,h,mt,q,ry)=>{const g=kind==='cyl'?new T.CylinderGeometry(r,r,h,24):kind==='tri'?new T.CylinderGeometry(r,r,h,3):new T.BoxGeometry(r,h,r*0.8),uv=g.attributes.uv,per=kind==='box'?r:2*Math.PI*r;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*per/12,uv.getY(i)*h/14);const m=part(g,mt.m,q.x,at(q,h/2),q.z,scene);if(ry)m.rotation.y=ry;m.castShadow=false;return m;};
  const LP=[],LC=[];
  /* airfields: a runway on its real heading, a parallel taxiway, shelters, a tower and edge lights */
  for(const b of I.alt){const h=SITES['ab_'+b.id].h,G=new T.Group();G.position.set(b.x,h,b.z);G.rotation.y=Math.PI/2-b.hdg;scene.add(G);
    const rw=part(new T.PlaneGeometry(2600,45),new T.MeshPhongMaterial({map:rt,shininess:6,specular:0x161616}),0,0.35,0,G);rw.rotation.x=-Math.PI/2;
    const tw=part(new T.PlaneGeometry(2500,22),tar,0,0.3,190,G);tw.rotation.x=-Math.PI/2;for(const xx of[-1150,0,1150]){const c=part(new T.PlaneGeometry(22,190),tar,xx,0.3,95,G);c.rotation.x=-Math.PI/2;}
    for(let i=0;i<6;i++){const g=new T.CylinderGeometry(15,15,34,14,1,false,0,Math.PI);g.rotateZ(Math.PI/2);g.rotateY(Math.PI/2);part(g,shel,-700+i*80,0,420,G);}
    part(new T.BoxGeometry(8,24,8),conc,500,12,330,G);part(new T.BoxGeometry(13,5,13),lam(0x394a52),500,26.5,330,G);
    const ca=Math.cos(Math.PI/2-b.hdg),sa=Math.sin(Math.PI/2-b.hdg),wp=(lx,lz)=>[b.x+lx*ca+lz*sa,h+0.9,b.z-lx*sa+lz*ca];for(let lx=-1300;lx<=1300;lx+=65)for(const lz of[-23,23]){LP.push(...wp(lx,lz));LC.push(1,0.95,0.82);}
    const L=labelSprite('בסיס '+b.name,3);L.position.set(b.x,h+500,b.z);L.userData.r=40000;scene.add(L);placeLabels.push(L);}
  /* Tel Aviv: the three Azrieli towers (round, triangular, square) in glass, and towers along the coast */
  {const az=P(32.0745,34.7917),gm=towerMat(0x8ea4b4),gm2=towerMat(0xa9b4bc),wm=towerMat(0xd8d4c8,true);
    tower('cyl',26,187,gm,{x:az.x-75,z:az.z-10});tower('tri',30,169,gm,{x:az.x+5,z:az.z+55});tower('box',50,154,gm,{x:az.x+80,z:az.z-5});
    for(const[dx,h]of[[-75,187],[80,154]]){const q={x:az.x+dx,z:az.z};part(new T.CylinderGeometry(0.6,0.9,26,6),M0.steel,q.x,at(q,h+13),q.z,scene);}
    part(new T.CylinderGeometry(70,70,14,24),wm.m,az.x,at(az,7),az.z+20,scene);
    for(let i=0;i<46;i++){const q=P(32.035+rnd()*0.095,34.764+rnd()*0.034);if(R.isWater(q.x,q.z)||Math.hypot(q.x-az.x,q.z-az.z)<160)continue;const h=50+rnd()*rnd()*190;tower(rnd()<0.25?'cyl':'box',22+rnd()*20,h,rnd()<0.55?gm:rnd()<0.5?gm2:wm,q,rnd()*3);}}
  /* Jerusalem: the Old City walls with battlements, gates and the citadel, the Temple Mount plaza and the golden dome */
  {const c=P(31.7767,35.2330),hw=470,wallM=lam(0xdccfae),plazaM=lam(0xb3aa92),rot=0.06,ca=Math.cos(rot),sa=Math.sin(rot),W2=(dx,dz)=>({x:c.x+dx*ca-dz*sa,z:c.z+dx*sa+dz*ca});
    for(const[dx,dz,w,d]of[[0,-hw,2*hw,7],[0,hw,2*hw,7],[-hw,0,7,2*hw],[hw,0,7,2*hw]])box(w,13,d,wallM,W2(dx,dz),-rot);
    const mer=new T.InstancedMesh(new T.BoxGeometry(1.6,2.2,7.4),wallM,1200),o3=new T.Object3D();let n=0;
    for(const[x1,z1,x2,z2]of[[-hw,-hw,hw,-hw],[hw,-hw,hw,hw],[hw,hw,-hw,hw],[-hw,hw,-hw,-hw]]){const L=Math.hypot(x2-x1,z2-z1),k=Math.floor(L/3.2);for(let i=0;i<k&&n<1200;i++){const t=(i+0.5)/k,q=W2(lerp(x1,x2,t),lerp(z1,z2,t));o3.position.set(q.x,at(q,14.1),q.z);o3.rotation.y=-rot+(x1===x2?Math.PI/2:0);o3.updateMatrix();mer.setMatrixAt(n++,o3.matrix);}}
    mer.count=n;scene.add(mer);
    for(const[dx,dz,h]of[[-hw,-120,22],[-60,-hw,20],[hw,60,18],[-hw,180,30]])box(26,h,20,wallM,W2(dx,dz),-rot);
    const cit=W2(-hw+50,-60);box(40,24,40,wallM,cit,-rot);cyl(7,40,wallM,{x:cit.x+12,z:cit.z-10});
    const pl=W2(250,40);box(300,4,470,plazaM,pl,-rot);
    const d=P(31.7780,35.2354),tile=domeTiles(),oct=part(new T.CylinderGeometry(27,27,11,8),new T.MeshLambertMaterial({map:tile}),d.x,at(d,4+5.5),d.z,scene);oct.rotation.y=Math.PI/8;
    part(new T.CylinderGeometry(12,12,7,24),new T.MeshLambertMaterial({map:tile}),d.x,at(d,4+14.5),d.z,scene);const dm=part(new T.SphereGeometry(11.5,28,14,0,Math.PI*2,0,Math.PI/2),M0.gold,d.x,at(d,4+18),d.z,scene);dm.scale.y=1.3;
    part(new T.CylinderGeometry(0.5,0.5,5,6),M0.gold,d.x,at(d,4+33),d.z,scene);
    const aq=W2(240,240);box(80,12,40,wallM,aq,-rot);const ad=part(new T.SphereGeometry(8,18,10,0,Math.PI*2,0,Math.PI/2),lam(0x5d6468),aq.x,at(aq,16),aq.z-12,scene);ad.scale.y=1.2;
    for(let i=0;i<90;i++){const q=W2((rnd()-0.5)*880,(rnd()-0.5)*880);if(Math.hypot(q.x-pl.x,q.z-pl.z)<260)continue;box(12+rnd()*16,6+rnd()*9,12+rnd()*16,stone,q,rnd()*3);if(rnd()<0.08){const dd=part(new T.SphereGeometry(4,10,6,0,Math.PI*2,0,Math.PI/2),lam(0x8c8f90),q.x,at(q,12),q.z,scene);}}}
  /* Haifa: the Baha'i shrine on its terraces down the Carmel, the Sail tower, and the port with its gantry cranes */
  {const sh=P(32.8144,34.9877),wm=lam(0xf0ece2);box(32,9,32,wm,sh);for(let i=0;i<12;i++){const a=i/12*Math.PI*2;part(new T.CylinderGeometry(0.9,0.9,9,8),wm,sh.x+Math.cos(a)*19,at(sh,4.5),sh.z+Math.sin(a)*19,scene);}
    part(new T.CylinderGeometry(9,9,9,16),wm,sh.x,at(sh,13.5),sh.z,scene);const dm=part(new T.SphereGeometry(9,24,12,0,Math.PI*2,0,Math.PI/2),M0.gold,sh.x,at(sh,18),sh.z,scene);dm.scale.y=1.45;
    const ter=terraceTex();for(let i=-9;i<=9;i++){if(!i)continue;const q={x:sh.x+i*13,z:sh.z-i*24},t=part(new T.BoxGeometry(70-Math.abs(i)*1.5,2,26),new T.MeshLambertMaterial({map:ter}),q.x,at(q,1),q.z,scene);t.rotation.y=0.5;}
    const sail=new T.Shape();sail.moveTo(0,0);sail.lineTo(30,0);sail.quadraticCurveTo(28,90,0,137);sail.lineTo(0,0);const sg=new T.ExtrudeGeometry(sail,{depth:24,bevelEnabled:false});const st=P(32.7915,34.9900);
    const sm=part(sg,towerMat(0x8fb0c4).m,st.x-12,at(st),st.z-12,scene);sm.rotation.y=0.7;
    for(let i=0;i<6;i++){const q=P(32.8185+i*0.0016,35.0055+i*0.0019),cr=new T.Group();cr.position.set(q.x,at(q),q.z);cr.rotation.y=0.85;scene.add(cr);const cm=lam(0xc24c2a);
      for(const[x,z]of[[-9,-12],[9,-12],[-9,12],[9,12]])part(new T.BoxGeometry(1.4,40,1.4),cm,x,20,z,cr);part(new T.BoxGeometry(22,3,3),cm,0,40,-12,cr);part(new T.BoxGeometry(22,3,3),cm,0,40,12,cr);part(new T.BoxGeometry(3,3,70),cm,0,44,-8,cr);part(new T.BoxGeometry(5,4,4),lam(0xd8d4c8),0,42,-4,cr);}
    for(let i=0;i<40;i++){const q=P(32.817+rnd()*0.012,35.003+rnd()*0.014);if(!R.isWater(q.x,q.z))box(12,2.6*(1+(rnd()*3|0)),2.5,lam([0x3a6d9a,0xb84030,0x4c7a3a,0xd8c060][i%4]),q,0.85);}}
  /* Ben Gurion airport: crossing runways, the terminal and concourse, airliners at the gates */
  {const c=P(32.0055,34.8854);for(const[hd,l]of[[80,3100],[120,3000],[30,2700]]){const g=new T.Group();g.position.set(c.x+(hd===30?-900:0),at(c)+0.1,c.z+(hd===30?400:0));g.rotation.y=Math.PI/2-hd*D2R;scene.add(g);const r=part(new T.PlaneGeometry(l,50),new T.MeshPhongMaterial({map:rt,shininess:6,specular:0x161616}),0,0.4,0,g);r.rotation.x=-Math.PI/2;r.receiveShadow=true;}
    const tm={x:c.x+1100,z:c.z+900},tg=new T.Group();tg.position.set(tm.x,at(tm),tm.z);tg.rotation.y=0.3;scene.add(tg);part(new T.BoxGeometry(420,20,120),white,0,10,0,tg);part(new T.BoxGeometry(60,14,520),white,0,7,-310,tg);
    part(new T.CylinderGeometry(6,8,72,10),conc,-260,36,40,tg);part(new T.CylinderGeometry(14,10,10,10),lam(0x394a52),-260,76,40,tg);
    for(let i=0;i<6;i++){const a=buildAirliner();a.position.set(i%2?52:-52,0,-130-(i>>1)*120);a.rotation.y=i%2?-Math.PI/2:Math.PI/2;tg.add(a);}}
  /* power station chimneys, red and white with platforms: Hadera and Ashkelon */
  for(const[la,lo,n]of[[32.4706,34.8836,4],[31.6267,34.5258,2]]){const c=P(la,lo);for(let i=0;i<n;i++){const q={x:c.x+i*45,z:c.z};for(let k=0;k<5;k++){part(new T.CylinderGeometry(5.5-k*0.4,6-k*0.4,50,14),k%2?white:red,q.x,at(q,k*50+25),q.z,scene);part(new T.CylinderGeometry(7.2-k*0.4,7.2-k*0.4,0.8,14),M0.steel,q.x,at(q,k*50+49),q.z,scene);}}
    box(170,42,85,lam(0x9a9890),{x:c.x+60,z:c.z+120});box(60,30,60,lam(0x8b8a84),{x:c.x-40,z:c.z+130});}
  /* Eilat: the hotel row on the north beach */
  for(let i=0;i<14;i++){const q=P(29.5545+rnd()*0.003,34.951+i*0.0011);if(!R.isWater(q.x,q.z))box(40,30+rnd()*35,22,white,q,0.4);}
  if(LP.length)glowPts(LP,LC,{k:9000,mn:3,mx:12});
  for(const[n,la,lo,k]of PLACES){const q=P(la,lo),L=labelSprite(n,k);L.position.set(q.x,Math.max(terrainH(q.x,q.z),0)+(k===1?900:k===2?700:450),q.z);L.userData.r=k===1?38000:k===2?40000:16000;scene.add(L);placeLabels.push(L);}}
const NIGHTMATS=[];
function houseTex(lit){return canvasTex(128,128,(x,w)=>{x.fillStyle=lit?'#000':'#f4f2ec';x.fillRect(0,0,w,w);for(let r=0;r<3;r++)for(let c=0;c<3;c++){const on=!lit||rnd()<0.4;x.fillStyle=lit?(on?'#ffcf90':'#000'):'#5b6a74';x.fillRect(c*42+12,r*42+12,18,16);}if(!lit){x.fillStyle='#d8d2c4';x.fillRect(0,0,w,5);}});}
function facadeTex(lit){return canvasTex(256,256,(x,w)=>{x.fillStyle=lit?'#000':'#fff';x.fillRect(0,0,w,w);for(let r=0;r<4;r++)for(let c=0;c<4;c++){const on=lit?rnd()<0.45:true;x.fillStyle=lit?(on?`rgba(255,${200+rnd()*40|0},${130+rnd()*60|0},1)`:'#000'):`rgba(${40+rnd()*30|0},${60+rnd()*30|0},${80+rnd()*30|0},0.85)`;x.fillRect(c*64+6,r*64+10,52,40);}
  if(!lit){x.fillStyle='rgba(255,255,255,0.5)';for(let r=0;r<4;r++)x.fillRect(0,r*64+56,w,4);}});}
const FACADE={};function towerMat(col,stone){const map=FACADE.m||(FACADE.m=facadeTex(false)),em=FACADE.e||(FACADE.e=facadeTex(true));[map,em].forEach(t=>{t.wrapS=t.wrapT=T.RepeatWrapping;});
  const m=stdMat({color:col,map,emissiveMap:em,emissive:0xffe0b0,emissiveIntensity:0,roughness:stone?0.8:0.18,metalness:stone?0.05:0.55,envMapIntensity:stone?0.3:1.1});NIGHTMATS.push(m);return{m};}
function domeTiles(){return canvasTex(256,128,(x,w,h)=>{x.fillStyle='#2f6fa8';x.fillRect(0,0,w,h);x.fillStyle='#e9e4d6';x.fillRect(0,h*0.72,w,h*0.28);
  for(let i=0;i<8;i++){x.fillStyle='#1d4e7d';x.beginPath();x.arc(i*32+16,h*0.45,11,Math.PI,0);x.lineTo(i*32+27,h*0.72);x.lineTo(i*32+5,h*0.72);x.closePath();x.fill();}
  x.strokeStyle='rgba(255,255,255,0.35)';for(let i=0;i<40;i++){x.beginPath();x.arc(rnd()*w,rnd()*h*0.4,3,0,7);x.stroke();}x.fillStyle='#d8c070';x.fillRect(0,h*0.08,w,4);});}
function terraceTex(){return canvasTex(128,64,(x,w,h)=>{x.fillStyle='#4f8a3c';x.fillRect(0,0,w,h);x.fillStyle='#e6e0cc';x.fillRect(w/2-7,0,14,h);x.fillStyle='#c0443a';x.fillRect(0,0,w,4);x.fillRect(0,h-4,w,4);
  x.fillStyle='#2f5d2a';for(let i=0;i<14;i++){x.beginPath();x.arc(8+(i%7)*16+(i>6?w/2+4:0)*0,h/2+((i/7|0)-0.5)*20,4,0,7);x.fill();}});}
/* an airliner in plain white with a blue cheatline, for the airport */
function buildAirliner(){const G=new T.Group(),w=lam(0xf2f2ee),b=lam(0x2f5aa0),g=lam(0x9aa0a6);let c=new T.CylinderGeometry(2,2,38,14);c.rotateX(Math.PI/2);part(c,w,0,4.5,0,G);
  c=new T.SphereGeometry(2,14,10);part(c,w,0,4.5,-19,G).scale.z=1.8;c=new T.ConeGeometry(2,8,14);c.rotateX(Math.PI/2);part(c,w,0,5.2,23,G);
  part(new T.BoxGeometry(0.1,0.5,40),b,2.02,5,0,G);part(new T.BoxGeometry(0.1,0.5,40),b,-2.02,5,0,G);
  for(const s of[-1,1]){part(shapeGeo([[1.5,-3],[17,6],[17,8],[1.5,5]].map(p=>[p[0]*s,p[1]]),0.4,false),g,0,3.2,0,G);let e=new T.CylinderGeometry(1.1,1.1,4,12);e.rotateX(Math.PI/2);part(e,w,s*6.5,2.2,-1,G);
    part(shapeGeo([[0.8,20],[6.5,25],[6.5,26.5],[0.8,25]].map(p=>[p[0]*s,p[1]]),0.25,false),w,0,6,0,G);}
  part(shapeGeo([[19,1.5],[25,1.5],[27,9],[24,9]],0.35,true),b,0.17,4.5,0,G);for(const[x,z]of[[0,-15],[-3,2],[3,2]])part(new T.CylinderGeometry(0.5,0.5,0.5,10),lam(0x161616),x,0.5,z,G).rotation.z=Math.PI/2;return G;}
/* the nearest named place below, for the line on the HUD */
function placeBelow(p){if(theatre0!=='israel')return null;let best=null,bd=1e9;for(const[n,la,lo,k]of PLACES){const q=R.ISR.xy(la,lo),d=Math.hypot(q.x-p.pos.x,q.z-p.pos.z),r=k===1?5000:k===2?7000:2500;if(d<r&&d<bd){bd=d;best=n;}}
  for(const b of R.ISR.alt)if(Math.hypot(b.x-p.pos.x,b.z-p.pos.z)<4000)best='בסיס '+b.name;return best;}
/* ground colour on the real map: green in the wetter north and on the coastal plain, desert in the Negev and the Judean desert,
   dark basalt on the Golan, red granite around Eilat */
let CITYXY=null;
function isrCol(x,z,hh,patch){const I=R.ISR,LL=I.ll(x,z),lat=LL.lat,lon=LL.lon;if(!CITYXY)CITYXY=CITIES.map(([la,lo,r])=>{const q=I.xy(la,lo);return[q.x,q.z,r*1000];});
  let wet=sstep(lat,30.95,32.1)*(1-0.85*sstep(lon,35.22,35.4)*(1-sstep(lat,32.3,32.55)))*(1-0.7*sstep(lon,36.05,36.45)*(1-sstep(lat,33.15,33.45)));wet*=0.55+0.45*patch;
  const sand=[0.82,0.72,0.53],loess=[0.74,0.63,0.47],green=[0.42,0.5,0.3],farm=[0.5,0.55,0.33],basalt=[0.4,0.38,0.34],granite=[0.66,0.5,0.4];
  let c=lerp3(lerp3(sand,loess,sstep(lat,30.8,31.4)),lerp3(green,farm,patch),wet*sstep(hh,-200,40));
  if(lat>32.7&&lon>35.62&&lon<36.0)c=lerp3(c,basalt,0.45*sstep(hh,150,500));if(lat<29.9)c=lerp3(c,granite,sstep(hh,150,600)*0.7);
  /* built-up areas read as town from the air */
  let u=0;for(const[cx,cz,r]of CITYXY){const d=Math.hypot(x-cx,z-cz);if(d<r*1.3)u=Math.max(u,1-sstep(d,r*0.55,r*1.3));}if(u>0)c=lerp3(c,[0.6,0.58,0.53],u*0.75);return c;}
const lerp3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
/* the north of Europe: dark forest and bog in the lowlands, bare rock and heather higher up, snow above the snow line, pale shores */
function nordCol(x,z,hh,sl,patch){const sn=R.THEATRE.snow||700,heath=sn>900;let c=lerp3([0.2,0.29,0.16],[0.36,0.37,0.22],0.35*patch);
  if(heath)c=lerp3(c,[0.42,0.33,0.3],sstep(hh,250,600)*(0.4+0.5*patch));c=lerp3(c,[0.45,0.43,0.4],sstep(hh,sn*0.55,sn*0.9)*0.7);c=lerp3(c,[0.42,0.4,0.38],sstep(sl,0.12,0.45));
  c=lerp3(c,[0.93,0.95,0.98],sstep(hh,sn,sn+250)*(1-sstep(sl,0.5,0.9)*0.6));c=lerp3(c,[0.62,0.6,0.52],sstep(hh,6,0));return c;}
/* terrain */
{const{nx,nz,cell,x0,z0,h}=TER,P=new Float32Array(nx*nz*3),C=new Float32Array(nx*nz*3),U=new Float32Array(nx*nz*2);
  const mix=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
  const sand=[0.80,0.71,0.52],green=[0.50,0.55,0.35],hill=[0.68,0.57,0.42],rock=[0.46,0.40,0.34],pale=[0.66,0.62,0.56],beach=[0.88,0.83,0.66];
  for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const k=j*nx+i,x=x0+i*cell,z=z0+j*cell,hh=h[k];P[k*3]=x;P[k*3+1]=hh;P[k*3+2]=z;U[k*2]=x/640;U[k*2+1]=z/640;
    const hx=h[j*nx+Math.min(i+1,nx-1)]-h[j*nx+Math.max(i-1,0)],hz=h[Math.min(j+1,nz-1)*nx+i]-h[Math.max(j-1,0)*nx+i],sl=Math.hypot(hx,hz)/(2*cell);
    const n=(Math.sin(i*12.9898+j*78.233)*43758.5453)%1,patch=0.5+0.5*Math.sin(x/3100+Math.sin(z/1900)*1.7)*Math.sin(z/2700+Math.sin(x/2300));
    let c=theatre0==='nordic'?nordCol(x,z,hh,sl,patch):theatre0==='israel'?isrCol(x,z,hh,patch):theatre0==='north'?mix(mix(sand,green,0.55),[0.36,0.47,0.27],sstep(hh,3,40)*(0.35+0.65*patch)*sstep(hh,1500,500)):mix(sand,green,sstep(x,40000,-6000)*sstep(hh,3,30)*(0.25+0.75*patch)*0.85);
    if(theatre0==='nordic'){}
    else if(theatre0==='israel'){c=mix(c,rock,sstep(sl,0.12,0.5)*0.8);c=mix(c,[0.93,0.94,0.96],sstep(hh,2050,2500));if(x<R.ISR.seaX)c=mix(c,beach,sstep(hh,6,0));else if(hh<-300)c=mix(c,[0.86,0.83,0.74],0.6);}
    else{c=mix(c,hill,sstep(hh,160,700));c=mix(c,rock,sstep(sl,0.1,0.42));c=mix(c,pale,sstep(hh,1300,2100)*0.6);c=mix(c,beach,sstep(hh,8,0));}
    const p2=0.5+0.5*Math.sin(x/7300+Math.sin(z/5100)*2.1)*Math.sin(z/6100+Math.sin(x/4700)*1.3),cv=(h[j*nx+Math.min(i+1,nx-1)]+h[j*nx+Math.max(i-1,0)]+h[Math.min(j+1,nz-1)*nx+i]+h[Math.max(j-1,0)*nx+i])/4-hh,f=(0.93+0.1*Math.abs(n))*(0.84+0.22*p2)*(1-clamp(cv/45,-0.13,0.24));C[k*3]=c[0]*f;C[k*3+1]=c[1]*f;C[k*3+2]=c[2]*f;}
  const I=new Uint32Array((nx-1)*(nz-1)*6);let q=0;
  for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const a=j*nx+i,b=a+1,c=a+nx,d=c+1;I[q++]=a;I[q++]=c;I[q++]=b;I[q++]=b;I[q++]=c;I[q++]=d;}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(P,3));g.setAttribute('color',new T.BufferAttribute(C,3));g.setAttribute('uv',new T.BufferAttribute(U,2));g.setIndex(new T.BufferAttribute(I,1));g.computeVertexNormals();
  const det=canvasTex(512,512,(x,w)=>{x.fillStyle='#e6e6e6';x.fillRect(0,0,w,w);
    for(let i=0;i<320;i++){const r=14+rnd()*60,c=rnd()<0.55?0:255;x.fillStyle=`rgba(${c},${c},${c},0.045)`;x.beginPath();x.arc(rnd()*w,rnd()*w,r,0,7);x.fill();}
    for(let i=0;i<26000;i++){const k=1+rnd()*2.2;x.fillStyle=rnd()<0.6?`rgba(30,30,30,${0.04+rnd()*0.14})`:`rgba(255,255,255,${0.1+rnd()*0.2})`;x.fillRect(rnd()*w,rnd()*w,k,k);}
    for(let i=0;i<700;i++){x.fillStyle=`rgba(45,45,45,${0.2+rnd()*0.3})`;x.beginPath();x.arc(rnd()*w,rnd()*w,0.8+rnd()*1.8,0,7);x.fill();}});
  det.wrapS=det.wrapT=T.RepeatWrapping;det.anisotropy=renderer.capabilities.getMaxAnisotropy();
  const tmat=new T.MeshLambertMaterial({vertexColors:true,map:det});
  tmat.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec2 u2=mat2(0.8,-0.6,0.6,0.8)*vUv;float dd=texture2D(map,vUv*9.0).g*texture2D(map,vUv).g*texture2D(map,u2*0.11+vec2(0.31,0.17)).g;float zc=1.0/gl_FragCoord.w,near=clamp(1.0-zc/2500.0,0.0,1.0);dd*=mix(1.0,texture2D(map,u2*61.0).g*1.12,near*0.85);diffuseColor.rgb*=dd*1.5;`);};
  /* high quality: the same ground lit per pixel, with rock grain, pebbles and cracks in relief */
  const rockH=document.createElement('canvas');rockH.width=rockH.height=512;{const x=rockH.getContext('2d'),w=512,wrap=f=>{for(const ox of[-w,0,w])for(const oy of[-w,0,w]){x.save();x.translate(ox,oy);f();x.restore();}};
    x.fillStyle='#808080';x.fillRect(0,0,w,w);
    for(let i=0;i<420;i++){const cx=rnd()*w,cy=rnd()*w,r=8+rnd()*46,g=rnd()<0.5?40:215;wrap(()=>{x.fillStyle=`rgba(${g},${g},${g},0.07)`;x.beginPath();x.ellipse(cx,cy,r,r*(0.5+rnd()*0.5),rnd()*3,0,7);x.fill();});}
    for(let i=0;i<900;i++){const cx=rnd()*w,cy=rnd()*w,r=1.2+rnd()*3.5;wrap(()=>{x.fillStyle='rgba(60,60,60,0.5)';x.beginPath();x.arc(cx+0.8,cy+0.8,r,0,7);x.fill();x.fillStyle='rgba(225,225,225,0.55)';x.beginPath();x.arc(cx,cy,r,0,7);x.fill();});}
    x.lineCap='round';for(let i=0;i<34;i++){let px=rnd()*w,py=rnd()*w,a=rnd()*7;const pts=[[px,py]];for(let k=0;k<26;k++){a+=(rnd()-0.5)*0.9;px+=Math.cos(a)*7;py+=Math.sin(a)*7;pts.push([px,py]);}const lw=0.8+rnd()*1.6;
      wrap(()=>{x.strokeStyle='rgba(20,20,20,0.75)';x.lineWidth=lw;x.beginPath();pts.forEach((q,k)=>k?x.lineTo(q[0],q[1]):x.moveTo(q[0],q[1]));x.stroke();});}
    for(let i=0;i<30000;i++){const g=rnd()<0.5?0:255;x.fillStyle=`rgba(${g},${g},${g},0.05)`;x.fillRect(rnd()*w,rnd()*w,1.5,1.5);}}
  const rockN=normalTex(rockH,3.5),tmatHi=new T.MeshPhongMaterial({vertexColors:true,map:det,normalMap:rockN,normalScale:new T.Vector2(1.6,1.6),shininess:5,specular:0x0b0b0a});
  tmatHi.onBeforeCompile=s=>{tmat.onBeforeCompile(s);s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`vec3 mapN=texture2D(normalMap,u2*61.0).xyz*2.0-1.0,mapN2=texture2D(normalMap,vUv*9.0+0.37).xyz*2.0-1.0;
    mapN=normalize(vec3((mapN.xy*near+mapN2.xy*0.55)*normalScale,1.0));normal=perturbNormal2Arb(-vViewPosition,normal,mapN,faceDirection);`);};
  const tm=new T.Mesh(g,hiQ()?tmatHi:tmat);tm.frustumCulled=false;tm.receiveShadow=true;scene.add(tm);TERR.lo=tmat;TERR.hi=tmatHi;TERR.mesh=tm;
  {const nm=canvasTex(256,256,(x,w)=>{const H=new Float32Array(w*w);for(let k=0;k<26;k++){const fx=(1+(rnd()*5|0))*2*Math.PI/w,fy=(1+(rnd()*5|0))*2*Math.PI/w,ph=rnd()*7,a=0.6+rnd();for(let j=0;j<w;j++)for(let i=0;i<w;i++)H[j*w+i]+=a*Math.sin(i*fx+j*fy+ph);}
      const im=x.createImageData(w,w);for(let j=0;j<w;j++)for(let i=0;i<w;i++){const dx=H[j*w+(i+1)%w]-H[j*w+(i+w-1)%w],dy=H[((j+1)%w)*w+i]-H[((j+w-1)%w)*w+i],o=(j*w+i)*4;im.data[o]=128+dx*9;im.data[o+1]=128+dy*9;im.data[o+2]=255;im.data[o+3]=255;}x.putImageData(im,0,0);});
    nm.wrapS=nm.wrapT=T.RepeatWrapping;nm.repeat.set(1800,1800);seaNorm=nm;}
  seaMat=new T.MeshPhongMaterial({color:0x2d6d8c,specular:0x262c30,shininess:220,normalMap:seaNorm,normalScale:new T.Vector2(0.3,0.3)});
  /* the sea, live: three layers of ripples drifting different ways and a slow swell, the sky reflected with Fresnel
     (more at a glancing look, the water's own colour straight down), and a sharp sun glint. Off in eco. */
  {const U={t:{value:0},on:{value:1},skyH:{value:new T.Color(0xc3d2d6)},skyZ:{value:new T.Color(0x2c66ad)},sunD:{value:new T.Vector3(0,1,0)},sunC:{value:new T.Color(1,1,1)}};seaMat.userData.U=U;
    seaMat.onBeforeCompile=sh=>{Object.assign(sh.uniforms,U);
      sh.fragmentShader='uniform float t,on;uniform vec3 skyH,skyZ,sunD,sunC;\n'+sh.fragmentShader.replace('#include <normal_fragment_maps>',`vec3 mapN=texture2D(normalMap,vUv+vec2(t*0.011,t*0.004)).xyz*2.0-1.0;
        if(on>0.5){vec3 m2=texture2D(normalMap,vUv*0.43+vec2(-t*0.006,t*0.009)+0.3).xyz*2.0-1.0,m3=texture2D(normalMap,vUv*0.031+vec2(t*0.0012,-t*0.0007)+0.7).xyz*2.0-1.0;mapN=vec3(mapN.xy+m2.xy*0.8+m3.xy*1.6,1.0);}
        mapN.xy*=normalScale;normal=perturbNormal2Arb(-vViewPosition,normal,normalize(mapN),faceDirection);`).replace('#include <envmap_fragment>',`if(on>0.5){vec3 V=normalize(vViewPosition),N=normalize(normal),r=reflect(-V,N);vec3 up=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz),sv=normalize((viewMatrix*vec4(sunD,0.0)).xyz);
        float ry=clamp(dot(r,up),0.0,1.0),fr=0.03+0.97*pow(1.0-clamp(dot(N,V),0.0,1.0),5.0);vec3 sk=mix(skyH,skyZ,pow(ry,0.6));
        float tr=clamp(dot(N,up),0.0,1.0);outgoingLight*=mix(0.78,1.12,pow(tr,6.0));outgoingLight=mix(outgoingLight,sk,fr*0.85)+sunC*pow(max(dot(r,sv),0.0),900.0)*1.2;}
      #include <envmap_fragment>`);};}
  /* in Israel the sea stops west of the Jordan rift, which lies below sea level; the two lakes get their own water */
  if(theatre0==='israel'){const xs=R.ISR.seaX,xw=x0-300000,sea=new T.Mesh(new T.PlaneGeometry(xs-xw,900000),seaMat);sea.rotation.x=-Math.PI/2;sea.position.set((xs+xw)/2,0,z0+nz*cell/2);scene.add(sea);
    for(const L of R.LAKES){const m=new T.Mesh(new T.PlaneGeometry(L.x2-L.x1,L.z2-L.z1),seaMat);m.rotation.x=-Math.PI/2;m.position.set((L.x1+L.x2)/2,L.h+0.6,(L.z1+L.z2)/2);scene.add(m);}}
  else{const sea=new T.Mesh(new T.PlaneGeometry(900000,900000),seaMat);sea.rotation.x=-Math.PI/2;sea.position.set(80000,0,0);scene.add(sea);}}
await prog(0.74);
/* base */
const BY=SITES.base.h;
{const rt=canvasTex(2048,64,(x,w,h)=>{x.fillStyle='#2e3032';x.fillRect(0,0,w,h);x.fillStyle='#d9d9d2';
    for(let i=120;i<w-120;i+=46)x.fillRect(i,31,24,2);x.fillRect(0,2,w,1.5);x.fillRect(0,h-3.5,w,1.5);
    for(const e of[18,w-48])for(let k=0;k<8;k++)x.fillRect(e,7+k*6.6,30,3.4);
    x.fillStyle='#17181a';for(let i=0;i<60;i++)x.fillRect(150+rnd()*240,26+rnd()*12,60+rnd()*120,1.5);for(let i=0;i<60;i++)x.fillRect(w-390+rnd()*240-150,26+rnd()*12,60+rnd()*120,1.5);
    x.fillStyle='#d9d9d2';x.font='bold 26px sans-serif';x.textAlign='center';x.textBaseline='middle';
    x.save();x.translate(78,32);x.rotate(Math.PI/2);x.fillText('09',0,0);x.restore();x.save();x.translate(w-78,32);x.rotate(-Math.PI/2);x.fillText('27',0,0);x.restore();});
  rt.anisotropy=renderer.capabilities.getMaxAnisotropy();
  const flat=(w,d,m,x,z,y)=>{const p=part(new T.PlaneGeometry(w,d),m,x,BY+(y||0.3),z,scene);p.rotation.x=-Math.PI/2;p.receiveShadow=true;return p;};
  flat(2700,60,new T.MeshPhongMaterial({map:rt,shininess:6,specular:0x161616}),0,0,0.35);
  const tar=new T.MeshPhongMaterial({color:0x3b3d3d,shininess:4,specular:0x101010});flat(2700,24,tar,0,230);flat(24,230,tar,-1300,115);flat(24,230,tar,1300,115);flat(24,230,tar,0,115);flat(700,260,lam(0x4a4b49),-200,380);
  const shel=lam(0xb39e78),conc=lam(0xa9a595);
  /* the player's own shelter is hollow, with a back wall, a floor and strip lights; the others stay closed */
  {const px=R.PARK.x,pz=R.PARK.z-4,inner=new T.MeshLambertMaterial({color:0x8d8a7c,side:T.DoubleSide});
    const SH=window.HF_SHELL=[];const g=new T.CylinderGeometry(10.5,10.5,36,22,1,true,0,Math.PI);g.rotateZ(Math.PI/2);g.rotateY(Math.PI/2);SH.push(part(g,inner,px,BY,pz,scene));
    const g2=new T.CylinderGeometry(11.1,11.1,36.6,22,1,true,0,Math.PI);g2.rotateZ(Math.PI/2);g2.rotateY(Math.PI/2);SH.push(part(g2,shel,px,BY,pz,scene));
    /* the back wall is one-sided, so the chase camera behind the jet looks into the shelter */
    const wall=part(new T.CircleGeometry(10.5,22,0,Math.PI),lam(0x858274),px,BY,pz+18,scene);wall.rotation.y=Math.PI;SH.push(wall);
    const fl=part(new T.PlaneGeometry(21,36),lam(0x6f706b),px,BY+0.34,pz,scene);fl.rotation.x=-Math.PI/2;
    for(const lx of[-4.5,0,4.5])SH.push(part(new T.BoxGeometry(0.4,0.1,24),new T.MeshBasicMaterial({color:0xfff2c8,fog:false}),px+lx,BY+(lx?9.3:10.35),pz,scene));
    const ln=part(new T.PlaneGeometry(0.5,150),new T.MeshBasicMaterial({color:0xd8b020}),px,BY+0.36,pz-90,scene);ln.rotation.x=-Math.PI/2;}
  for(let i=0;i<8;i++){if(-480+i*80===R.PARK.x)continue;const g=new T.CylinderGeometry(15,15,34,14,1,false,0,Math.PI);g.rotateZ(Math.PI/2);g.rotateY(Math.PI/2);part(g,shel,-480+i*80,BY,470,scene);}
  part(new T.BoxGeometry(9,30,9),conc,260,BY+15,330,scene);part(new T.BoxGeometry(15,6,15),lam(0x394a52),260,BY+33,330,scene);
  for(let i=0;i<10;i++)part(new T.BoxGeometry(30+rnd()*40,6+rnd()*8,20+rnd()*20),conc,350+rnd()*500,BY+4,340+rnd()*260,scene);
  /* base life: a windsock, the tower's radar turning, jets parked in front of the shelters, a fuel truck and a tug driving the apron */
  {const pole=part(new T.CylinderGeometry(0.12,0.15,8,6),lam(0xd8d8d0),-900,BY+4,-60,scene);const ws=new T.Group();ws.position.set(-900,BY+7.6,-60);scene.add(ws);
    const sock=new T.ConeGeometry(0.55,4,10,1,true);sock.rotateZ(-Math.PI/2);sock.translate(2,0,0);const sm=new T.Mesh(sock,new T.MeshLambertMaterial({map:canvasTex(64,16,(x,w,h)=>{for(let i=0;i<5;i++){x.fillStyle=i%2?'#f2f2ee':'#e8501c';x.fillRect(i*w/5,0,w/5,h);}}),side:T.DoubleSide}));ws.add(sm);baseLife.sock=ws;
    const rad=new T.Group();rad.position.set(260,BY+37.5,330);scene.add(rad);part(new T.BoxGeometry(6,1.6,0.4),lam(0xe0e0d8),0,0,0,rad);baseLife.rad=rad;
    baseLife.parkJets=()=>{for(const i of[1,3,6]){const j=buildJet({camo:i===3?'gray':'il',nose:0x5b6166,scale:0.88});j.userData.gear.visible=true;j.position.set(-480+i*80,BY+2.3,445);j.rotation.y=Math.PI;scene.add(j);}};
    const truck=(c)=>{const g=new T.Group();part(new T.BoxGeometry(2.5,2.6,7),lam(c),0,1.8,0.5,g);part(new T.BoxGeometry(2.4,2.2,2.2),lam(0x2f3a2a),0,1.6,-3.6,g);for(const z of[-3.2,0,2.6])for(const s of[-1,1]){const w=new T.CylinderGeometry(0.55,0.55,0.4,10);w.rotateZ(Math.PI/2);part(w,lam(0x151515),s*1.2,0.55,z,g);}scene.add(g);return g;};
    baseLife.cars=[{m:truck(0x6f7b55),s:0,sp:7,path:[[-420,330],[200,330],[200,420],[-420,420]]},{m:truck(0xc8a020),s:300,sp:5,path:[[-150,380],[400,380],[400,250],[-150,250]]}];
    for(const c of baseLife.cars){c.m.scale.setScalar(c.m===baseLife.cars[1]?0.6:1);}}
  /* trees and scrub: low-poly crowns on a fixed grid around the camera, regrown as it moves; forests in patches where the land is green */
  {const NT=q0==='eco'?0:q0==='low'?2200:5000;if(NT){const crown=new T.IcosahedronGeometry(1,0),tm=new T.MeshLambertMaterial({color:0xffffff,flatShading:true}),ti=new T.InstancedMesh(crown,tm,NT);{const c0=new T.Color(0.2,0.3,0.15);for(let i=0;i<NT;i++)ti.setColorAt(i,c0);}ti.count=0;ti.frustumCulled=false;scene.add(ti);
    TREES.m=ti;TREES.n=NT;TREES.d=new T.Object3D();TREES.c=new T.Color();}}
  /* towns */
  /* on the real map: the cities and towns where they really are, sized roughly by population */

  const isr=theatre0==='israel',tl=[],N=isr?(q0==='eco'?4000:q0==='low'?8000:12000):1700,houseMat=new T.MeshLambertMaterial({color:0xffffff,map:houseTex(false),emissiveMap:houseTex(true),emissive:0xffd9a0,emissiveIntensity:0}),im=new T.InstancedMesh(new T.BoxGeometry(1,1,1),houseMat,N);NIGHTMATS.push(houseMat),d=new T.Object3D(),c=new T.Color();let n=0;
  const towns=[],TL=isr?CITIES.map(([la,lo,r])=>{const q=R.ISR.xy(la,lo);return[q.x,q.z,r];}):Array.from({length:17},()=>[-9000+rnd()*52000,-60000+rnd()*120000,1]);
  for(const[cx,cz,rk]of TL){if(Math.hypot(cx,cz)<5000)continue;if(!R.isWater(cx,cz))towns.push([cx,cz,rk]);
    for(let i=0,nb=Math.round(isr?120*rk*rk+60:100*rk);i<nb&&n<N;i++){const a=rnd()*7,r=Math.pow(rnd(),isr?0.7:0.5)*1000*rk,x=cx+Math.cos(a)*r,z=cz+Math.sin(a)*r,y=terrainH(x,z);if(R.isWater(x,z)||(!isr&&y<3))continue;
      const hh=(4+rnd()*10)*(isr&&rk>2&&r<1200*rk*0.4?1+rnd()*3:1);tl.push(x,y+hh,z);d.position.set(x,y+hh/2,z);{const big=isr&&rk>1.5&&r<rk*600?1.8:1;d.scale.set((9+rnd()*16)*big,hh,(9+rnd()*16)*big);}d.rotation.y=rnd()*3;d.updateMatrix();im.setMatrixAt(n,d.matrix);
      c.setHSL(0.1,0.18,0.72+rnd()*0.2);im.setColorAt(n,c);n++;}}
  im.count=n;im.frustumCulled=false;scene.add(im);
  /* roads between the base and the towns, and farmed plots around them; both follow the terrain triangles exactly */
  {const{nx,nz,cell,x0,z0,h}=TER,mh=(x,z)=>{const gx=clamp((x-x0)/cell,0,nx-1.001),gz=clamp((z-z0)/cell,0,nz-1.001),i=gx|0,j=gz|0,fx=gx-i,fz=gz-j,k=j*nx+i,a=h[k],b=h[k+1],c2=h[k+nx],d2=h[k+nx+1];
      return Math.max(0,fx+fz<=1?a+(b-a)*fx+(c2-a)*fz:d2+(c2-d2)*(1-fx)+(b-d2)*(1-fz));};
    const V=[],C2=[],quad=(p,col)=>{for(const i of[0,1,2,2,1,3]){V.push(p[i][0],p[i][1],p[i][2]);C2.push(col[0],col[1],col[2]);}};
    const road=(x1,z1,x2,z2,w,col)=>{const L=Math.hypot(x2-x1,z2-z1),nseg=Math.max(1,Math.ceil(L/90)),nxn=-(z2-z1)/L*w/2,nzn=(x2-x1)/L*w/2;let pa=null;
      for(let i=0;i<=nseg;i++){const t=i/nseg,bend=Math.min(260,L*0.05)*Math.sin(t*Math.PI)*Math.sin(t*L/1700+x1),x=lerp(x1,x2,t)+nxn/w*2*bend,z=lerp(z1,z2,t)+nzn/w*2*bend;
        const l=[x-nxn,mh(x-nxn,z-nzn)+0.9,z-nzn],r=[x+nxn,mh(x+nxn,z+nzn)+0.9,z+nzn];if(pa&&(theatre0==='israel'?!R.isWater(l[0],l[2])&&!R.isWater(r[0],r[2]):l[1]>3&&r[1]>3))quad([pa[0],pa[1],l,r],col);pa=[l,r];}};
    const nodes=[[700,640]],asph=[0.2,0.2,0.2],dirt=[0.52,0.46,0.36];
    for(const[cx,cz,rk]of towns){let best=nodes[0],bd=1e12;for(const q of nodes){const d=Math.hypot(q[0]-cx,q[1]-cz);if(d<bd){bd=d;best=q;}}road(best[0],best[1],cx,cz,11,asph);nodes.push([cx,cz]);
      for(let i=0;i<3;i++){const a=rnd()*7;road(cx,cz,cx+Math.cos(a)*1700,cz+Math.sin(a)*1700,6,dirt);}
      for(let i=0;i<26;i++){const a=rnd()*7,r=Math.max(1100,(rk||1)*1000+300)+rnd()*2600,fx=cx+Math.cos(a)*r,fz=cz+Math.sin(a)*r,w=160+rnd()*300,dd=160+rnd()*300,rot=rnd()*3,ca=Math.cos(rot),sa=Math.sin(rot),g=rnd(),col=g<0.5?[0.3+rnd()*0.1,0.42+rnd()*0.12,0.2]:g<0.8?[0.55,0.47,0.3]:[0.66,0.6,0.36];if(theatre0==='israel'?R.isWater(fx,fz):mh(fx,fz)<4)continue;
        const pt=(u,v)=>{const x=fx+(u*w*ca-v*dd*sa),z=fz+(u*w*sa+v*dd*ca);return[x,mh(x,z)+0.6,z];},N=4;
        for(let iu=0;iu<N;iu++)for(let iv=0;iv<N;iv++)quad([pt(iu/N-0.5,iv/N-0.5),pt((iu+1)/N-0.5,iv/N-0.5),pt(iu/N-0.5,(iv+1)/N-0.5),pt((iu+1)/N-0.5,(iv+1)/N-0.5)],col);}}
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(V,3));g.setAttribute('color',new T.Float32BufferAttribute(C2,3));g.computeVertexNormals();
    const m=new T.Mesh(g,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}));m.frustumCulled=false;scene.add(m);}
  const mkPts=(arr,col,size)=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(arr,3));const p=new T.Points(g,new T.PointsMaterial({color:col,size,sizeAttenuation:false}));p.frustumCulled=false;scene.add(p);duskOnly.push(p);};
  /* towns at night: windows and roof lights, and street lamps along a few streets in each town */
  {const P=[],C=[],add=(x,y,z,c)=>{P.push(x,y,z);C.push(...c);};for(let i=0;i<tl.length;i+=3){const r=rnd();add(tl[i],tl[i+1]-1.5,tl[i+2],r<0.7?[1,0.78,0.45]:r<0.9?[1,0.92,0.75]:[0.75,0.85,1]);}
    for(const[cx,cz]of towns)for(let k=0;k<7;k++){const a=k/7*6.283+rnd(),L=500+rnd()*700;for(let d=60;d<L;d+=75){const x=cx+Math.cos(a)*d,z=cz+Math.sin(a)*d,y=terrainH(x,z);if(R.isWater(x,z)||(theatre0!=='israel'&&y<3))break;add(x,y+7,z,[1,0.66,0.3]);}}
    glowPts(P,C,{k:9000,mn:2.4,mx:9});}
  /* the airfield: runway edges, thresholds, approach lights with a running strobe, blue taxiway edges and apron floodlights */
  {const P=[],C=[],S=[],add=(x,y,z,c,q)=>{P.push(x,y,z);C.push(...c);S.push(q==null?-1:q);};const W1=[1,0.95,0.82],GR=[0.35,1,0.5],RD=[1,0.25,0.2],BL=[0.35,0.55,1];
    for(let x=RWY.x1;x<=RWY.x2;x+=60){const end=Math.min(x-RWY.x1,RWY.x2-x)<600;add(x,BY+0.9,-31,end?[1,0.8,0.35]:W1);add(x,BY+0.9,31,end?[1,0.8,0.35]:W1);}
    for(let z=-28;z<=28;z+=3.5){add(RWY.x1-3,BY+0.9,z,GR);add(RWY.x2+3,BY+0.9,z,GR);add(RWY.x1-6,BY+0.9,z,RD);add(RWY.x2+6,BY+0.9,z,RD);}
    for(const sd of[-1,1]){const x0=sd<0?RWY.x1:RWY.x2;for(let d=60;d<=900;d+=30){const x=x0+sd*d;for(let z=-6;z<=6;z+=3)add(x,BY+1.4,z,W1);if(d===300)for(let z=-21;z<=21;z+=3)if(Math.abs(z)>7)add(x,BY+1.4,z,W1);add(x,BY+2.2,0,[1,1,1],1-d/900);}}
    for(let x=-1350;x<=1350;x+=50){add(x,BY+0.6,218,BL);add(x,BY+0.6,242,BL);}for(const tx of[-1300,0,1300])for(let z=40;z<=218;z+=40){add(tx-12,BY+0.6,z,BL);add(tx+12,BY+0.6,z,BL);}
    for(let x=-540;x<=140;x+=40){add(x,BY+0.6,252,BL);add(x,BY+0.6,505,BL);}for(const[x,z]of[[-520,300],[-200,300],[100,300],[-520,420],[100,420],[400,360],[700,420]])add(x,BY+18,z,[1,0.9,0.7]);
    glowPts(P,C,{k:9000,mn:3.2,mx:14,seq:S});}
  /* PAPI next to each touchdown zone: four lights, white above the 3 degree slope, red below */
  {const P=[];for(const[x,z0,sd]of[[RWY.x1+300,-45,-1],[RWY.x2-300,45,1]])for(let j=0;j<4;j++)P.push(x,BY+1.2,z0+sd*(3-j)*9);papi.pts=glowPts(P,new Array(24).fill(1),{k:12000,mn:3.6,mx:16,always:true});papi.units=[[RWY.x1+300,-45,-1],[RWY.x2-300,45,1]];}
  /* the real map: the other Air Force bases, names over the cities, and landmarks people know */
  if(theatre0==='israel')buildIsrael(rt,shel,conc,tar);
  try{buildCities();}catch(e){console.warn('cities',e);}
  /* target and SAM pads */
  for(const s of[SITES.tgt,SITES.sam]){const p=part(new T.CircleGeometry(s===SITES.tgt?620:330,40),lam(0x94805f),s.x,s.h+0.4,s.z,scene);p.rotation.x=-Math.PI/2;
    if(s===SITES.tgt)for(let i=0;i<14;i++)part(new T.BoxGeometry(14+rnd()*20,5+rnd()*4,10+rnd()*12),lam(0x8f8a78),s.x-450+rnd()*900,s.h+3,s.z-450+rnd()*500,scene);}
  /* clouds */
  const ct=canvasTex(256,256,(x,w)=>{for(let i=0;i<22;i++){const px=60+rnd()*136,py=96+rnd()*80-(i/22)*30,r=26+rnd()*44,gr=x.createRadialGradient(px,py,0,px,py,r);gr.addColorStop(0,'rgba(255,255,255,0.85)');gr.addColorStop(0.55,'rgba(255,255,255,0.4)');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,w,w);}});
  const cm=new T.SpriteMaterial({map:ct,transparent:true,opacity:0.82,depthWrite:false}),ci=new T.SpriteMaterial({map:ct,transparent:true,opacity:0.2,depthWrite:false}),cb=new T.SpriteMaterial({map:ct,transparent:true,opacity:0.86,depthWrite:false});cloudMats.push(cm,ci,cb);cloudDark.push([cb,0.74]);for(const m of[cm,ci,cb])litCloud(m);
  /* cumulus: a heap of puffs, the flat base darker than the sunlit tops; each heap is also a volume you can fly into */
  for(let i=0;i<58;i++){const cx=theatre0==='israel'?-90000+rnd()*220000:-40000+rnd()*260000,cy=3000+rnd()*2200,cz=theatre0==='israel'?-100000+rnd()*420000:-85000+rnd()*170000,big=1700+rnd()*2500,n=5+(rnd()*5|0);
    const grp=[];for(let j=0;j<n;j++){const low=j<2,s=new T.Sprite(low?cb:cm),k=big*(0.6+rnd()*0.8);grp.push(s);s.position.set(cx+(rnd()-0.5)*big*(low?2.4:3.2),low?cy-big*0.12:cy+(rnd()-0.2)*big*0.5,cz+(rnd()-0.5)*big*(low?2.4:3.2));s.scale.set(k*1.6,low?k*0.6:k,1);scene.add(s);cloudSp.push(s);}
    CLOUD.push({x:cx,y:cy+big*0.08,z:cz,rx:big*1.5,ry:big*0.42,sp:grp});}
  try{buildVClouds();}catch(e){console.warn('vclouds',e);}
  /* thunderstorms (stormy weather only): towers from the overcast to 11 km with an anvil on top, dark inside, lightning */
  {const T0=R.SITES.tgt,dm=new T.SpriteMaterial({map:ct,transparent:true,opacity:0.9,depthWrite:false}),dt2=new T.SpriteMaterial({map:ct,transparent:true,opacity:0.88,depthWrite:false});cloudMats.push(dm,dt2);cloudDark.push([dm,0.5],[dt2,0.9]);
    for(let i=0;i<7;i++){const f=[0.25,0.45,0.62,0.8,0.35,0.7,1.05][i],side=[1,-1,1,-1,-1,1,0.4][i],x=T0.x*f+side*(9000+rnd()*7000),z=T0.z*f+side*(13000+rnd()*9000)*(i%2?1:-1)*0.6,R0=3500+rnd()*2000,g=new T.Group();
      for(let y=DECK;y<10500;y+=900){const w=R0*(0.8+0.25*Math.sin(y/2600))*(y>9000?1.8:1);for(let j=0;j<4;j++){const s=new T.Sprite(y<6000?dm:dt2),k=w*(0.7+rnd()*0.6);s.position.set(x+(rnd()-0.5)*w*1.2,y+rnd()*500,z+(rnd()-0.5)*w*1.2);s.scale.set(k*1.5,k*(y>9000?0.45:0.9),1);g.add(s);}}
      g.visible=false;scene.add(g);stormCells.push({g,x,z,r:R0});CLOUD.push({x,y:6500,z,rx:R0*1.25,ry:4800,storm:true});}}
  R.setClouds(CLOUD);
  for(let i=0;i<26;i++){const s=new T.Sprite(ci);s.position.set(-60000+rnd()*300000,10800+rnd()*1500,-90000+rnd()*180000);const k=14000+rnd()*22000;s.scale.set(k*2.6,k*0.5,1);scene.add(s);}
}
await prog(0.84);
/* ---------- pilot profile: name, call sign and a tail emblem, kept on this device ---------- */
const EMBLEMS=[['hammer','פטיש'],['eagle','נשר'],['bolt','ברק'],['star','כוכב'],['sword','חרב'],['wave','גל']];
function readPilot(){try{return Object.assign({name:'',call:'',emblem:'hammer'},JSON.parse(localStorage.getItem('haniaflight-pilot')||'{}'));}catch(e){return{name:'',call:'',emblem:'hammer'};}}
function drawEmblem(x,k,w){const c=w/2;x.clearRect(0,0,w,w);x.fillStyle='#f4f1e6';x.beginPath();x.arc(c,c,c*0.94,0,7);x.fill();x.lineWidth=w*0.05;x.strokeStyle='#1f4fa3';x.stroke();x.fillStyle=x.strokeStyle='#1f4fa3';x.lineWidth=w*0.09;x.lineCap='round';x.lineJoin='round';
  const P=(...a)=>{x.beginPath();a.forEach((q,i)=>x[i?'lineTo':'moveTo'](c+q[0]*c,c+q[1]*c));};
  if(k==='eagle'){P([-0.7,-0.1],[-0.25,-0.35],[0,0.05],[0.25,-0.35],[0.7,-0.1]);x.stroke();P([0,0.05],[0,0.5]);x.stroke();}
  else if(k==='bolt'){P([0.15,-0.65],[-0.3,0.05],[0.05,0.05],[-0.15,0.65],[0.35,-0.1],[0.02,-0.1]);x.closePath();x.fill();}
  else if(k==='star'){x.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?0.28:0.66;x[i?'lineTo':'moveTo'](c+Math.cos(a)*r*c,c+Math.sin(a)*r*c);}x.closePath();x.fill();}
  else if(k==='sword'){P([0,-0.68],[0,0.5]);x.stroke();P([-0.3,0.22],[0.3,0.22]);x.stroke();}
  else if(k==='wave'){for(const dy of[-0.25,0.1,0.45]){x.beginPath();for(let i=0;i<=20;i++){const u2=-0.6+i*0.06;x[i?'lineTo':'moveTo'](c+u2*c,c+(dy+Math.sin(i*0.9)*0.1)*c);}x.stroke();}}
  else{x.fillRect(c-c*0.42,c-c*0.55,c*0.84,c*0.34);P([0,-0.25],[0,0.62]);x.stroke();}}
function emblemTex(){return canvasTex(128,128,x=>drawEmblem(x,readPilot().emblem,128));}
/* career: rank by experience points (every sortie, win, kill, landing and achievement counts) */
const RANKS=[[0,'סגן'],[300,'סרן'],[1200,'רב־סרן'],[3000,'סגן־אלוף'],[6000,'אלוף־משנה'],[10000,'תת־אלוף'],[16000,'אלוף']];
/* ---------- aircraft models ---------- */
/* shared detail work: an all-moving tail plane on its own pivot, pitot, strobe, burner glow, drop tanks and the pilot's emblem */
function stabPart(G,pts,th,mat,y,pz,side){const g=flatGeo(pts,th);g.translate(0,0,-pz);const h=new T.Group();h.position.set(0,y,pz);h.add(new T.Mesh(g,mat));G.add(h);(G.userData.stabs=G.userData.stabs||[]).push({h,side});return h;}
function dressJet(G,o){const ud=G.userData,dark=lam(0x1a1b1c);
  if(!o.noPitot){const pt=new T.CylinderGeometry(0.02,0.035,1.3,6);pt.rotateX(Math.PI/2);part(pt,lam(0xb0b4b6),0,0,o.nose-0.6,G);}
  ud.strobe=part(new T.SphereGeometry(0.1,8,6),new T.MeshBasicMaterial({color:0xfff4e0,fog:false}),0,o.spine,o.spineZ,G);
  for(const[x,z,r]of o.noz){const d=part(new T.CircleGeometry(r*0.92,14),dark,x,o.nozY||0,z-0.55,G);d.rotation.y=Math.PI;
    const gl=part(new T.CircleGeometry(r*0.8,14),new T.MeshBasicMaterial({color:0xffb060,fog:false,transparent:true,opacity:0.9}),x,o.nozY||0,z-0.4,G);gl.visible=false;ud.ab.push(gl);}
  ud.tanks=[];for(const[x,y,z,l,r]of o.tanks||[]){const t=new T.Group();t.position.set(x,y,z);let g=new T.CylinderGeometry(r,r,l,10);g.rotateX(Math.PI/2);part(g,lam(0x8e9498),0,0,0,t);
    for(const sd of[-1,1]){g=new T.ConeGeometry(r,l*0.28,10);g.rotateX(sd*Math.PI/2);part(g,lam(0x8e9498),0,0,sd*l*0.64,t);}part(new T.BoxGeometry(0.12,0.4,l*0.4),lam(0x4a4d50),0,r+0.15,0,t);G.add(t);ud.tanks.push(t);}
  if(o.fins&&o.player)for(const[x,y,z,ry]of o.fins){const e=part(new T.PlaneGeometry(0.95,0.95),new T.MeshBasicMaterial({map:emblemTex(),transparent:true,fog:false}),x,y,z,G);e.rotation.y=ry;}
  for(const[x,y,z]of o.pylons||[])part(new T.BoxGeometry(0.1,0.34,1.9),lam(0x4a4d50),x,y,z,G);
  if(o.player&&o.tip){ud.nav=[navLight(G,-o.tip[0],o.tip[1],o.tip[2],0xff3020),navLight(G,o.tip[0],o.tip[1],o.tip[2],0x30ff60),navLight(G,0,o.spine+0.4,o.spineZ+5.5,0xffffff)];for(const n of ud.nav)n.userData.on=tod!=='day';}}

function shapeGeo(pts,th,fin){const s=new T.Shape();pts.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1]));const g=new T.ExtrudeGeometry(s,{depth:th,bevelEnabled:false}),uv=g.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*0.09,uv.getY(i)*0.09);if(fin)g.rotateY(-Math.PI/2);else g.rotateX(Math.PI/2);return g;}
const flatGeo=(p,t)=>shapeGeo(p,t,false),finGeo=(p,t)=>shapeGeo(p,t,true);
function camoTex(a,b,c){const t=canvasTex(256,256,(x,w)=>{x.fillStyle=a;x.fillRect(0,0,w,w);
    for(const col of[b,c])for(let i=0;i<7;i++){const px=rnd()*w,py=rnd()*w;x.fillStyle=col;for(let k=0;k<6;k++){x.beginPath();x.ellipse(px+(rnd()-0.5)*70,py+(rnd()-0.5)*70,18+rnd()*34,12+rnd()*22,rnd()*3,0,7);x.fill();}}
    x.fillStyle='rgba(0,0,0,0.06)';for(let i=0;i<900;i++)x.fillRect(rnd()*w,rnd()*w,1+rnd()*2,1);x.strokeStyle='rgba(0,0,0,0.1)';x.lineWidth=1;for(let i=0;i<w;i+=64){x.strokeRect(i,0,64,w);}});
  t.wrapS=t.wrapT=T.RepeatWrapping;return t;}
const CAMO={il:camoTex('#c9ad7c','#93704a','#8a9462'),gray:camoTex('#9aa3ab','#8b949c','#a6aeb5'),mig:camoTex('#8f979d','#6d7a85','#a7aeb3')};
let roundel=canvasTex(128,128,x=>{x.fillStyle='#f4f4f0';x.beginPath();x.arc(64,64,60,0,7);x.fill();x.strokeStyle='#1f4fa3';x.lineWidth=9;
  for(const s of[1,-1]){x.beginPath();for(let i=0;i<3;i++){const a=-Math.PI/2*s+i*2.0944;x[i?'lineTo':'moveTo'](64+Math.cos(a)*42,64+Math.sin(a)*42);}x.closePath();x.stroke();}});
/* the world edition's markings, one per air force: rings from the outside in, or a disc with a star or crowns */
const ROUNDELS={};function roundelOf(op){if(ROUNDELS[op])return ROUNDELS[op];const R0={usa:['#1f3a7a'],nor:['#c8102e','#ffffff','#00205b'],jpn:['#ffffff','#bc002d'],ita:['#009246','#ffffff','#ce2b37'],
    fra:['#ce1126','#ffffff','#002395'],gbr:['#1f3a7a','#ffffff','#c8102e'],swe:['#006aa7']}[op]||['#888'];
  return ROUNDELS[op]=canvasTex(128,128,x=>{R0.forEach((c,i)=>{x.fillStyle=c;x.beginPath();x.arc(64,64,60*(1-i/R0.length*0.95),0,7);x.fill();});
    if(op==='usa'){x.fillStyle='#f4f4f0';x.beginPath();for(let k=0;k<10;k++){const r=k%2?19:46,a=-Math.PI/2+k*Math.PI/5;x.lineTo(64+r*Math.cos(a),64+r*Math.sin(a));}x.fill();}
    if(op==='swe'){x.fillStyle='#fecc00';for(const[cx,cy]of[[64,40],[44,74],[84,74]]){x.beginPath();x.moveTo(cx-12,cy+8);x.lineTo(cx-12,cy-6);x.lineTo(cx-6,cy+1);x.lineTo(cx,cy-9);x.lineTo(cx+6,cy+1);x.lineTo(cx+12,cy-6);x.lineTo(cx+12,cy+8);x.fill();}}});}
function buildJet(o){const G=new T.Group(),body=new T.MeshLambertMaterial({map:CAMO[o.camo]}),wing=body,tail=body,dark=lam(0x2a2c2e),steel=lam(0x4a4d50),glass=new T.MeshPhongMaterial({color:0x16242b,shininess:110,specular:0xbbccdd});
  let g=new T.ConeGeometry(0.72,3.6,16);g.rotateX(-Math.PI/2);part(g,lam(o.nose),0,0,-7.9,G);
  g=new T.CylinderGeometry(0.72,1.0,4.2,16);g.rotateX(-Math.PI/2);part(g,body,0,0,-4.0,G);
  part(new T.SphereGeometry(1,16,12),glass,0,0.62,o.two?-4.2:-4.6,G).scale.set(0.6,0.68,o.two?2.7:1.9);
  part(new T.BoxGeometry(0.08,0.5,0.1),dark,0,1.08,o.two?-4.3:-4.7,G).scale.set(1,1,1);
  part(new T.BoxGeometry(3.0,1.5,9.5),body,0,0,2.2,G);
  g=new T.CylinderGeometry(0.75,0.95,7.5,10,1,false,-Math.PI/2,Math.PI);g.rotateX(-Math.PI/2);part(g,body,0,0.7,1.2,G).scale.set(1,0.45,1);
  const ud=G.userData;ud.ab=[];ud.bombs=[];ud.aams=[];ud.front=G.children.slice(0,4);
  ud.sb=new T.Group();ud.sb.position.set(0,1.15,-0.4);G.add(ud.sb);part(new T.BoxGeometry(1.5,0.07,3.2),body,0,0,1.6,ud.sb);
  const fl=(r,l,c,op)=>{const k=new T.ConeGeometry(r,l,12,1,true);k.rotateX(Math.PI/2);k.translate(0,0,l/2);return new T.Mesh(k,new T.MeshBasicMaterial({color:c,transparent:true,opacity:op,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide}));};
  for(const s of[-1,1]){
    part(new T.BoxGeometry(1.0,1.45,3.6),body,s*1.45,-0.05,-1.9,G);part(new T.BoxGeometry(0.9,1.3,0.1),dark,s*1.45,-0.05,-3.72,G);
    if(o.cft)part(new T.BoxGeometry(0.55,0.95,6.5),body,s*1.95,-0.1,1.6,G);
    g=new T.CylinderGeometry(0.68,0.68,3.6,14);g.rotateX(Math.PI/2);part(g,body,s*0.8,0,7.4,G);
    g=new T.CylinderGeometry(0.64,0.5,1.0,14,1,true);g.rotateX(-Math.PI/2);part(g,steel,s*0.8,0,9.65,G).material.side=T.DoubleSide;
    part(flatGeo([[1.5,-1.6],[6.52,3.2],[6.52,5.0],[1.5,5.6]].map(p=>[p[0]*s,p[1]]),0.2),wing,0,0.3,0,G);
    stabPart(G,[[1.4,6.6],[4.3,8.6],[4.3,9.7],[1.4,9.4]].map(p=>[p[0]*s,p[1]]),0.14,wing,0.15,8.4,s);
    part(finGeo([[5.4,0.7],[8.9,0.7],[9.3,4.0],[8.0,4.0]],0.14),tail,s*1.75+0.07,0,0,G);
    part(new T.BoxGeometry(0.14,0.34,2.4),steel,s*3.4,-0.02,2.6,G);
    part(new T.SphereGeometry(0.13,8,6),new T.MeshBasicMaterial({color:s<0?0xff3030:0x30ff60}),s*6.5,0.25,4.7,G);
    for(const[r,l,c,op]of[[0.5,7,0xff9a45,0.75],[0.3,4.2,0xdfe8ff,0.9]]){const f=fl(r,l,c,op);f.position.set(s*0.8,0,10);f.visible=false;G.add(f);ud.ab.push(f);}
    if(o.player){
      const rd=part(new T.CircleGeometry(0.85,20),new T.MeshLambertMaterial({map:roundel}),s*4.3,0.32,3.3,G);rd.rotation.x=-Math.PI/2;
      for(const z of[-0.6,3.6]){g=new T.CylinderGeometry(0.3,0.3,3.6,10);g.rotateX(Math.PI/2);const b=part(g,lam(0x565a4c),s*2.0,-0.85,z,G);const nc=new T.ConeGeometry(0.3,0.8,10);nc.rotateX(-Math.PI/2);part(nc,lam(0x3d4036),0,0,-2.2,b);ud.bombs.push(b);}
      for(const[x,l]of[[3.4,3.6],[4.5,3.0]]){g=new T.CylinderGeometry(0.1,0.1,l,8);g.rotateX(Math.PI/2);const a=part(g,lam(0xe6e6e0),s*x,x<4?-0.32:-0.15,2.6,G);a.userData.k=x<4?'aim120':'python';a.userData.th=x<4?(s<0?0:2):(s<0?0:1);part(new T.BoxGeometry(0.6,0.03,0.4),lam(0xe6e6e0),0,0,l/2-0.3,a);part(new T.BoxGeometry(0.03,0.6,0.4),lam(0xe6e6e0),0,0,l/2-0.3,a);ud.aams.push(a);}
    }}
  dressJet(G,{tip:[6.4,0.05,3.6],nose:-9.7,spine:1.0,spineZ:2.5,noz:[[-0.8,10.15,0.62],[0.8,10.15,0.62]],player:o.player,tanks:o.player?[[0,-0.95,1.5,5.2,0.42],[-3.0,-0.62,2.9,5.0,0.4],[3.0,-0.62,2.9,5.0,0.4]]:[],fins:[[-1.86,2.9,8.6,-Math.PI/2],[1.86,2.9,8.6,Math.PI/2]],pylons:[[-3.4,-0.2,2.6],[3.4,-0.2,2.6]]});
  part(new T.TorusGeometry(0.62,0.035,6,18,Math.PI),dark,0,0.62,o.two?-5.9:-5.6,G);part(new T.BoxGeometry(2.9,0.06,0.5),dark,0,0.74,-2.4,G);
  ud.gear=new T.Group();G.add(ud.gear);
  for(const[x,z]of[[0,-5.5],[-1.4,1.6],[1.4,1.6]]){part(new T.CylinderGeometry(0.09,0.09,1.6,6),lam(0xc9c9c9),x,-1.5,z,ud.gear);const wg=new T.CylinderGeometry(0.42,0.42,0.3,12);wg.rotateZ(Math.PI/2);part(wg,dark,x,-1.98,z,ud.gear);}
  if(o.scale)G.scale.setScalar(o.scale);return G;}
function buildF16(){const G=new T.Group(),body=new T.MeshLambertMaterial({map:CAMO.il}),dark=lam(0x2a2c2e),steel=lam(0x4a4d50),white=lam(0xe6e6e0),glass=new T.MeshPhongMaterial({color:0x16242b,shininess:110,specular:0xbbccdd});
  let g=new T.ConeGeometry(0.5,2.6,16);g.rotateX(-Math.PI/2);part(g,lam(0x86857c),0,0,-6.2,G);
  g=new T.CylinderGeometry(0.5,0.85,3.6,16);g.rotateX(-Math.PI/2);part(g,body,0,0,-3.1,G);
  part(new T.SphereGeometry(1,16,12),glass,0,0.6,-3.3,G).scale.set(0.52,0.62,2.3);
  part(new T.BoxGeometry(1.9,1.3,7.5),body,0,0,1.6,G);part(new T.BoxGeometry(0.62,0.5,6.2),body,0,0.82,1.6,G);
  part(new T.BoxGeometry(1.25,0.62,3.2),body,0,-0.88,-1.4,G);part(new T.BoxGeometry(1.1,0.5,0.1),dark,0,-0.88,-3.02,G);
  g=new T.CylinderGeometry(0.66,0.66,2.6,14);g.rotateX(Math.PI/2);part(g,body,0,0,6.2,G);
  g=new T.CylinderGeometry(0.62,0.48,1.0,14,1,true);g.rotateX(-Math.PI/2);part(g,steel,0,0,7.95,G).material.side=T.DoubleSide;
  part(finGeo([[3.8,0.6],[7.1,0.6],[7.5,3.5],[6.4,3.5]],0.14),body,0.07,0,0,G);
  const ud=G.userData;ud.ab=[];ud.bombs=[];ud.aams=[];ud.front=G.children.slice(0,3);ud.sb=new T.Group();G.add(ud.sb);
  for(const[r,l,c,op]of[[0.5,6.5,0xff9a45,0.75],[0.3,4,0xdfe8ff,0.9]]){const k=new T.ConeGeometry(r,l,12,1,true);k.rotateX(Math.PI/2);k.translate(0,0,l/2);
    const f=new T.Mesh(k,new T.MeshBasicMaterial({color:c,transparent:true,opacity:op,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide}));f.position.set(0,0,8.3);f.visible=false;G.add(f);ud.ab.push(f);}
  for(const s of[-1,1]){
    part(new T.BoxGeometry(0.5,0.55,5),body,s*1.08,0.52,0.9,G);
    part(flatGeo([[0.95,-1.2],[4.75,2.3],[4.75,3.4],[0.95,3.9]].map(p=>[p[0]*s,p[1]]),0.16),body,0,0.08,0,G);
    part(flatGeo([[0.9,-4.4],[0.95,-1.2],[1.7,-1.2]].map(p=>[p[0]*s,p[1]]),0.1),body,0,0.05,0,G);
    stabPart(G,[[0.9,5.2],[2.9,6.5],[2.9,7.3],[0.9,7.0]].map(p=>[p[0]*s,p[1]]),0.12,body,-0.1,6.5,s);
    part(finGeo([[5.6,-0.95],[6.9,-0.95],[6.7,-0.3],[5.6,-0.3]],0.08),body,s*0.55+0.04,0,0,G);
    part(new T.SphereGeometry(0.11,8,6),new T.MeshBasicMaterial({color:s<0?0xff3030:0x30ff60}),s*4.75,0.05,3.2,G);
    const rd=part(new T.CircleGeometry(0.7,20),new T.MeshLambertMaterial({map:roundel}),s*3.2,0.1,2.3,G);rd.rotation.x=-Math.PI/2;
    for(const x of[1.9,2.9]){g=new T.CylinderGeometry(0.24,0.24,3.0,10);g.rotateX(Math.PI/2);const b=part(g,lam(0x565a4c),s*x,-0.55,1.9,G);const nc=new T.ConeGeometry(0.24,0.7,10);nc.rotateX(-Math.PI/2);part(nc,lam(0x3d4036),0,0,-1.85,b);ud.bombs.push(b);part(new T.BoxGeometry(0.12,0.3,1.8),steel,s*x,-0.2,1.9,G);}
    for(const[x,y,l,k]of[[4.85,0.02,3.6,'aim120'],[3.85,-0.3,3.0,'python']]){g=new T.CylinderGeometry(0.09,0.09,l,8);g.rotateX(Math.PI/2);const a=part(g,white,s*x,y,2.6,G);a.userData.k=k;a.userData.th=s<0?0:1;
      part(new T.BoxGeometry(0.55,0.03,0.4),white,0,0,l/2-0.3,a);part(new T.BoxGeometry(0.03,0.55,0.4),white,0,0,l/2-0.3,a);ud.aams.push(a);}}
  ud.bombs.sort((a,b)=>Math.abs(b.position.x)-Math.abs(a.position.x));
  dressJet(G,{tip:[4.75,0.05,2.6],nose:-7.5,spine:1.1,spineZ:2.0,noz:[[0,8.45,0.6]],player:true,tanks:[[-2.4,-0.62,1.7,4.6,0.36],[2.4,-0.62,1.7,4.6,0.36]],fins:[[-0.05,2.4,6.4,-Math.PI/2],[0.19,2.4,6.4,Math.PI/2]]});
  part(new T.TorusGeometry(0.54,0.03,6,18,Math.PI),dark,0,0.6,-4.6,G);
  ud.gear=new T.Group();G.add(ud.gear);
  for(const[x,z]of[[0,-4.2],[-1.2,1.3],[1.2,1.3]]){part(new T.CylinderGeometry(0.08,0.08,1.0,6),lam(0xc9c9c9),x,-1.1,z,ud.gear);const wg=new T.CylinderGeometry(0.36,0.36,0.26,12);wg.rotateZ(Math.PI/2);part(wg,dark,x,-1.54,z,ud.gear);}
  return G;}
/* the working switches, in two rows: start-up on the first, flight on the second */
const SWITCHES=[[['batt','BATT'],['jfs','JFS'],['eng0','ENG L'],['eng1','ENG R'],['ins','INS'],['radar','RADAR'],['canopy','CANOPY'],['pbrake','P-BRAKE'],['lights','LIGHTS'],['auto','AUTO ST']],
  [['gear','GEAR'],['flaps','FLAPS'],['arm','M-ARM'],['ap','A/P'],['ardoor','AR DOOR'],['fire0','FIRE L'],['fire1','FIRE R'],['rmode','RDR MODE'],['rrngdn','RNG -'],['rrng','RNG +']]];
/* state of a switch for its lever and lamp: 0 off, 1 on, 2 working on it, 3 alarm */
function swState(id){const s=W.sys,p=W.player,i=+id.slice(-1);
  switch(id){case 'batt':return +s.batt;case 'jfs':return s.jfsOn?(s.jfs<1?2:1):0;case 'eng0':case 'eng1':return i>=p.nEng?0:s.start[i]?2:+(p.rpm[i]>=1);
    case 'ins':return s.ins>=1?1:s.insOn?2:0;case 'radar':return +W.radarOn;case 'canopy':return s.canopyOpen?0:s.canopy>0.05?2:1;case 'pbrake':return +s.pbrake;case 'lights':return +s.lights;case 'ecm':return +W.ecm;case 'jett':return 0;case 'auto':return W.autoStart?2:0;
    case 'gear':return p.gear?(p.gearPos<0.95?2:1):0;case 'flaps':return +p.flaps;case 'arm':return W.arm?3:0;case 'ap':return +ap.on;case 'ardoor':return W.ar.state==='contact'?2:+s.arDoor;
    case 'fire0':case 'fire1':return i<p.nEng&&p.fire[i]?3:0;case 'rmode':return +(W.radar.mode==='ACM');}return 0;}
function doSwitch(id){if(!W||state!=='fly')return;const cs=cockpit.userData.sw[id];if(cs)cs.clickT=clock;if(id==='ecm'){act('ecm');return;}if(id==='jett'){act('jett');return;}if(id==='ap')act('ap');else if(id==='auto'){W.autoStart=!W.autoStart;beep(900,0.04);}else W.sw(id);}
/* cockpit interior, built around the pilot's eye point (origin). Displays are canvas textures filled by drawHUD. */
/* cockpit stick: rubber boot, shaft and a moulded grip with trigger, weapon release, trim hat and paddle switch */
function buildStick(S,side){const rub=stdMat({color:0x161718,roughness:0.95}),grip=stdMat({color:0x2a2c2e,roughness:0.75}),metal=stdMat({color:0x8b9094,roughness:0.35,metalness:0.8}),red=stdMat({color:0xc0302a,roughness:0.5}),blk=stdMat({color:0x0e0f10,roughness:0.6});
  if(!side){for(let i=0;i<4;i++)part(new T.TorusGeometry(0.06-i*0.009,0.012,6,20),rub,0,0.012+i*0.018,0,S).rotation.x=Math.PI/2;part(new T.CylinderGeometry(0.016,0.02,0.24,10),metal,0,0.17,0,S);}
  else part(new T.CylinderGeometry(0.03,0.045,0.05,14),rub,0,0.02,0,S);
  const pr=[[0,0],[0.022,0.004],[0.03,0.03],[0.032,0.07],[0.029,0.1],[0.026,0.122],[0.017,0.135],[0,0.14]].map(q=>new T.Vector2(q[0],q[1])),gg=new T.LatheGeometry(pr,18);gg.scale(1,1,1.25);
  const g=part(gg,grip,0,side?0.04:0.29,0,S);g.rotation.x=-0.18;
  const top=new T.Group();top.position.set(0,side?0.17:0.42,0.004);top.rotation.x=-0.18;S.add(top);
  part(new T.CylinderGeometry(0.008,0.008,0.012,10),red,-0.014,0,-0.006,top);
  const hat=part(new T.BoxGeometry(0.016,0.01,0.016),blk,0.012,0.002,0.004,top);hat.rotation.y=Math.PI/4;
  part(new T.BoxGeometry(0.03,0.008,0.012),blk,0,-0.02,0.032,top);
  const tr=part(new T.TorusGeometry(0.014,0.004,6,12,Math.PI),metal,0,side?0.12:0.37,-0.036,S);tr.rotation.y=Math.PI/2;tr.rotation.z=Math.PI;
  part(new T.BoxGeometry(0.006,0.03,0.012),blk,0,side?0.115:0.365,-0.04,S);}
/* throttle quadrant on the left console: a slotted base and the grip (twin levers in the Raam and Baz) */
function buildThrottle(G,kind){const base=stdMat({color:0x2b2e30,roughness:0.85}),grip=stdMat({color:0x26282a,roughness:0.7}),metal=stdMat({color:0x9aa0a4,roughness:0.35,metalness:0.8}),blk=stdMat({color:0x0d0e0f,roughness:0.6}),amb=stdMat({color:0xb38a2a,roughness:0.5});
  part(new T.BoxGeometry(0.14,0.04,0.26),base,-0.47,-0.49,-0.33,G);part(new T.BoxGeometry(0.03,0.042,0.2),blk,-0.47,-0.488,-0.33,G);
  for(const z of[-0.26,-0.3,-0.34,-0.37])part(new T.BoxGeometry(0.1,0.002,0.003),metal,-0.47,-0.468,z,G);
  const T0=new T.Group();T0.position.set(-0.47,-0.43,-0.3);G.add(T0);const twin=kind==='F15I'||kind==='F15C';
  for(const x of twin?[-0.012,0.012]:[0])part(new T.BoxGeometry(0.01,0.07,0.012),metal,x,-0.03,0,T0);
  const h=part(new T.BoxGeometry(twin?0.075:0.06,0.045,0.11),grip,0,0.012,0.005,T0);h.rotation.x=0.12;
  part(new T.CylinderGeometry(0.008,0.008,0.012,10),blk,0.018,0.04,-0.03,T0);part(new T.BoxGeometry(0.014,0.008,0.014),amb,-0.014,0.04,-0.02,T0);
  part(new T.BoxGeometry(0.012,0.012,0.02),blk,0.03,0.015,-0.035,T0);for(const z of[0.01,0.03,0.05])part(new T.BoxGeometry(0.078,0.003,0.004),blk,0,-0.006,z,T0);
  return T0;}
function buildCockpit(kind){const G=new T.Group(),dk=lam(0x26292b),pn=lam(kind==='F15C'?0x1b2228:kind==='F35I'?0x131517:0x181a1c),blk=lam(0x0d0e0f),ud=G.userData;ud.cv={};ud.kind=kind;ud.helmet=kind==='F35I';
  const scr=(k,w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');x.textBaseline='middle';x.direction='ltr';x.fillStyle='#020a06';x.fillRect(0,0,w,h);
    const t=new T.CanvasTexture(c);if(renderer.capabilities.isWebGL2||h===w){t.generateMipmaps=true;t.minFilter=T.LinearMipmapLinearFilter;t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());}else t.minFilter=T.LinearFilter;ud.cv[k]={ctx:x,tex:t};return new T.MeshBasicMaterial({map:t,fog:false});};
  part(new T.BoxGeometry(1.24,0.03,0.26),blk,0,-0.245,-0.75,G);part(new T.BoxGeometry(0.26,0.035,0.2),blk,0,-0.222,-0.74,G);
  const panel=new T.Group();panel.position.set(0,-0.53,-0.73);panel.rotation.x=-0.2;G.add(panel);part(new T.BoxGeometry(1.2,0.56,0.04),pn,0,0,0,panel);
  if(kind==='F35I'){/* one wide touch display across the whole panel */
    part(new T.BoxGeometry(1.02,0.36,0.02),blk,0,0.06,0.025,panel);part(new T.PlaneGeometry(0.96,0.32),scr('w',768,256),0,0.06,0.037,panel);
    for(const x of[-0.2,0.2])part(new T.BoxGeometry(0.05,0.05,0.012),dk,x,-0.17,0.024,panel);}
  else{
  for(const[k,x]of[['r',-0.31],['t',0.31]]){part(new T.BoxGeometry(0.27,0.27,0.02),blk,x,0.05,0.025,panel);part(new T.PlaneGeometry(0.22,0.22),scr(k,256,256),x,0.05,0.037,panel);
    for(let i=0;i<5;i++)for(const sd of[-1,1])part(new T.BoxGeometry(0.014,0.02,0.012),dk,x+sd*0.124,0.05+(i-2)*0.042,0.036,panel);}
  part(new T.BoxGeometry(0.3,0.19,0.02),blk,0,0.125,0.025,panel);part(new T.PlaneGeometry(0.24,0.15),scr('e',256,160),0,0.125,0.037,panel);
  const dial=canvasTex(64,64,x=>{x.fillStyle='#0b0c0d';x.beginPath();x.arc(32,32,31,0,7);x.fill();x.strokeStyle='#cfd3d1';x.lineWidth=2;for(let i=0;i<12;i++){const a=i*Math.PI/6;x.beginPath();x.moveTo(32+Math.cos(a)*24,32+Math.sin(a)*24);x.lineTo(32+Math.cos(a)*29,32+Math.sin(a)*29);x.stroke();}
    x.lineWidth=3;x.beginPath();x.moveTo(32,32);x.lineTo(46,18);x.stroke();});
  for(const x of[-0.11,0,0.11])part(new T.CircleGeometry(0.046,24),new T.MeshBasicMaterial({map:dial,fog:false,color:0x9aa0a0}),x,-0.1,0.022,panel);
  if(kind==='F15C')for(const x of[-0.5,-0.42,0.42,0.5])for(const y of[-0.1,-0.19])part(new T.CircleGeometry(0.034,20),new T.MeshBasicMaterial({map:dial,fog:false,color:0x8a9090}),x,y,0.022,panel);
  }
  ud.caution=part(new T.BoxGeometry(0.07,0.022,0.01),new T.MeshBasicMaterial({color:0x2a1500,fog:false}),0,-0.19,0.024,panel);
  for(const sd of[-1,1]){part(new T.BoxGeometry(0.06,0.07,1.7),dk,sd*0.58,-0.3,-0.25,G);part(new T.BoxGeometry(0.2,0.34,1.1),pn,sd*0.53,-0.63,0.02,G);
    for(let i=0;i<7;i++)part(new T.BoxGeometry(0.03,0.012,0.03),lam(0x4a4f52),sd*(0.44+rnd()*0.1),-0.455,-0.42+i*0.11,G);}
  if(kind!=='F16I'&&kind!=='F35I')part(new T.TorusGeometry(0.74,0.018,8,48,Math.PI),blk,0,-0.27,-1.1,G);part(new T.TorusGeometry(0.62,0.03,8,40,Math.PI),dk,0,-0.3,0.25,G);
  const fr=lam(0x101213);ud.postL=part(new T.BoxGeometry(0.012,1,0.012),fr,0,0,-0.62,G);ud.postR=part(new T.BoxGeometry(0.012,1,0.012),fr,0,0,-0.62,G);ud.bar=part(new T.BoxGeometry(1,0.012,0.012),fr,0,0,-0.62,G);
  ud.glass=part(new T.PlaneGeometry(1,1),new T.MeshBasicMaterial({color:0x7dffb0,transparent:true,opacity:0.045,depthWrite:false,fog:false}),0,0,-0.62,G);
  ud.stick=new T.Group();const side=kind==='F16I'||kind==='F35I';if(side){ud.stick.position.set(0.47,-0.62,-0.34);ud.stick.scale.setScalar(0.62);}else ud.stick.position.set(0,-0.86,-0.46);G.add(ud.stick);
  buildStick(ud.stick,side);if(side)part(new T.BoxGeometry(0.16,0.05,0.34),stdMat({color:0x26292b,roughness:0.85}),0.47,-0.66,-0.3,G);
  ud.thr=buildThrottle(G,kind);
  /* switch pedestal below the main panel: two rows of working switches, each with a label and a status lamp */
  const ped=new T.Group();ped.position.set(0,-0.81,-0.672);ped.rotation.x=-0.9;G.add(ped);part(new T.BoxGeometry(1.24,0.3,0.03),pn,0,-0.15,-0.016,ped);
  const lab=t=>{const tx=canvasTex(128,32,x=>{x.fillStyle='#17191b';x.fillRect(0,0,128,32);x.fillStyle='#d9dcd6';x.font='700 21px "Share Tech Mono",ui-monospace,Menlo,monospace';x.textAlign='center';x.textBaseline='middle';x.fillText(t,64,17);});tx.minFilter=T.LinearFilter;return new T.MeshBasicMaterial({map:tx,fog:false});};
  ud.sw={};ud.hits=[];const hitM=new T.MeshBasicMaterial({visible:false});
  /* each control is built like the real thing: lever switches, lit push-buttons, rotary selectors, the gear handle and pull handles */
  const KIND={jfs:'push',auto:'push',ap:'push',ins:'knob',radar:'knob',rmode:'knob',fire0:'pull',fire1:'pull',rrng:'tap',rrngdn:'tap',gear:'gear',arm:'guard'};
  const metal=lam(0xb8bcbc),knobM=lam(0x2c2f31),white=new T.MeshBasicMaterial({color:0xe8e8e0,fog:false});
  /* single-engine jets have no right engine: those two places carry the jammer and the stores jettison instead */
  const SW=SWITCHES.map(row=>row.map(q=>kind==='F16I'||kind==='F35I'?(q[0]==='eng1'?['ecm','ECM']:q[0]==='fire1'?['jett','JETT']:q[0]==='eng0'?['eng0','ENG']:q[0]==='fire0'?['fire0','FIRE']:q):q[0]==='lights'?['ecm','ECM']:q));
  if(kind==='F35I')for(const k of['batt','eng0','canopy','pbrake','flaps','ardoor','ecm','jett'])KIND[k]='push';if(kind!=='F35I'){KIND.ecm='push';KIND.jett='tap';}
  /* seat head-box behind the pilot and three mirrors on the canopy bow */
  part(new T.BoxGeometry(0.34,0.3,0.1),lam(0x2a2d2f),0,0.02,0.34,G);part(new T.BoxGeometry(0.5,0.9,0.12),lam(0x202325),0,-0.6,0.36,G);
  if(kind!=='F35I')for(const[mx,my,rz]of[[-0.3,0.33,0.5],[0,0.42,0],[0.3,0.33,-0.5]]){const mr=part(new T.PlaneGeometry(0.16,0.06),new T.MeshBasicMaterial({color:0x9fc4e4,fog:false}),mx,my,-0.58,G);mr.rotation.z=rz;part(new T.BoxGeometry(0.18,0.075,0.01),blk,mx,my,-0.585,G).rotation.z=rz;}
  SW.forEach((row,ri)=>row.forEach(([id,name],ci)=>{const x=(ci-4.5)*0.088+(ci<5?-0.03:0.03),y=-0.075-ri*0.135,g=new T.Group(),kind=KIND[id]||'toggle';g.position.set(x,y,0);ped.add(g);
    part(new T.BoxGeometry(0.066,0.06,0.012),blk,0,-0.012,0.004,g);part(new T.PlaneGeometry(0.084,0.024),lab(name),0,0.04,0.002,g);
    const lev=new T.Group();g.add(lev);let lamp;
    const mkLamp=(lx,ly)=>part(new T.CircleGeometry(0.011,14),new T.MeshBasicMaterial({color:0x202422,fog:false}),lx,ly,0.012,g);
    if(kind==='push'){lev.position.set(0,-0.012,0.012);part(new T.BoxGeometry(0.04,0.036,0.012),knobM,0,0,0,lev);lamp=part(new T.PlaneGeometry(0.032,0.028),new T.MeshBasicMaterial({color:0x202422,fog:false}),0,0,0.0065,lev);}
    else if(kind==='tap'){lev.position.set(0,-0.012,0.012);const c=new T.CylinderGeometry(0.015,0.015,0.012,14);c.rotateX(Math.PI/2);part(c,metal,0,0,0,lev);lamp=mkLamp(0.026,-0.03);lamp.visible=false;}
    else if(kind==='knob'){lev.position.set(-0.008,-0.012,0.012);const c=new T.CylinderGeometry(0.019,0.022,0.02,18);c.rotateX(Math.PI/2);part(c,knobM,0,0,0.004,lev);part(new T.BoxGeometry(0.004,0.02,0.004),white,0,0.01,0.015,lev);
      for(const a of[-0.8,0,0.8])part(new T.BoxGeometry(0.003,0.006,0.001),white,-0.008+Math.sin(a)*0.028,-0.012+Math.cos(a)*0.028,0.011,g).rotation.z=-a;lamp=mkLamp(0.026,-0.03);}
    else if(kind==='pull'){lev.position.set(0,-0.012,0.014);part(new T.BoxGeometry(0.008,0.008,0.03),metal,0,0,-0.006,lev);part(new T.BoxGeometry(0.05,0.022,0.012),lam(0xc8a018),0,0,0.012,lev);for(const sx of[-0.015,0,0.015])part(new T.BoxGeometry(0.006,0.0225,0.0125),blk,sx,0,0.012,lev);lamp=mkLamp(0.022,-0.034);}
    else if(kind==='gear'){lev.position.set(-0.012,-0.012,0.01);part(new T.BoxGeometry(0.008,0.05,0.008),metal,0,0.012,0.014,lev);const c=new T.CylinderGeometry(0.014,0.014,0.012,14);c.rotateZ(Math.PI/2);part(c,lam(0xe8e8e0),0,0.04,0.014,lev);lamp=mkLamp(0.022,-0.012);}
    else{lev.position.set(-0.012,-0.012,0.01);part(new T.CylinderGeometry(0.004,0.007,0.05,8),metal,0,0.012,0.014,lev).rotation.x=Math.PI/2*0;part(new T.SphereGeometry(0.007,8,6),metal,0,0.038,0.014,lev);
      if(kind==='guard'){const gd=part(new T.BoxGeometry(0.03,0.05,0.004),new T.MeshLambertMaterial({color:0xc02818,transparent:true,opacity:0.75}),-0.012,0.004,0.034,g);g.userData.guard=gd;}
      lamp=mkLamp(0.022,-0.012);}
    const hit=part(new T.BoxGeometry(0.086,0.13,0.05),hitM,0,0.005,0.02,g);hit.userData.sw=id;ud.hits.push(hit);ud.sw[id]={lev,lamp,kind,g,clickT:-9,a:0,ins:id==='ins'};}));
  dressCockpit(G,kind,panel);G.visible=false;return G;}
/* the carrier: hull, flight deck with the angled landing area, wires and catapults painted on, the island, the landing lens on the port side.
   Built in ship coordinates: x to starboard, -z forward, deck top at 19 m. */
function buildCarrier(){const G=new T.Group(),CV=R.CV,hl=lam(0x5d646b),dkM=lam(0x6a6f74),ud=G.userData,X=c=>c,Z=a=>-a;
  part(flatGeo([[0,-180],[12,-158],[20,-110],[22,-40],[22,140],[18,162],[-18,162],[-22,140],[-22,-40],[-20,-110],[-12,-158]],26),hl,0,18.6,0,G);
  part(flatGeo([[-6,-176],[6,-176],[30,-120],[34,60],[34,150],[-30,162],[-38,40],[-38,-60],[-20,-150]],1.4),hl,0,19,0,G);
  const W2=256,H2=1024,tx=canvasTex(W2,H2,(x,w,h)=>{const P=(a,c)=>[(c+38)/72*w,(170-a)/330*h];x.fillStyle='#3d4145';x.fillRect(0,0,w,h);
    for(let i=0;i<900;i++){x.fillStyle=`rgba(${20+Math.random()*30|0},${20+Math.random()*30|0},${22+Math.random()*30|0},0.25)`;x.fillRect(Math.random()*w,Math.random()*h,2+Math.random()*6,1+Math.random()*3);}
    const ln=(a1,c1,a2,c2,col,wd,dash)=>{x.strokeStyle=col;x.lineWidth=wd;x.setLineDash(dash||[]);x.beginPath();x.moveTo(...P(a1,c1));x.lineTo(...P(a2,c2));x.stroke();x.setLineDash([]);};
    const ca=Math.cos(CV.ang),sa=Math.sin(CV.ang),LP=(u,v)=>[CV.lo[0]+u*ca+v*sa,CV.lo[1]-u*sa+v*ca];
    for(const v of[-12,12]){const A=LP(-5,v),B=LP(235,v);ln(A[0],A[1],B[0],B[1],'#e8e8e0',2.2);}
    {const A=LP(-5,0),B=LP(235,0);ln(A[0],A[1],B[0],B[1],'#f0c020',2,[10,8]);}
    for(const u of CV.wires){const A=LP(u,-16),B=LP(u,16);ln(A[0],A[1],B[0],B[1],'#1c1c1c',3);ln(A[0],A[1],B[0],B[1],'#9a9a94',1);}
    for(const[a,c]of CV.cats){ln(a,c,a+CV.stroke,c,'#202224',3);ln(a,c,a+CV.stroke,c,'#c8c8c0',1);ln(a-4,c,a+2,c,'#f0c020',4);}
    ln(170,-1,-160,-1,'rgba(240,240,230,0.5)',1,[6,10]);x.fillStyle='#e8e8e0';x.font='bold 46px sans-serif';x.textAlign='center';x.save();const q=P(130,-14);x.translate(q[0],q[1]);x.fillText('77',0,0);x.restore();});
  tx.anisotropy=4;const deck=part(new T.PlaneGeometry(72,330),new T.MeshLambertMaterial({map:tx}),-2,19.06,-5,G);deck.rotation.x=-Math.PI/2;
  /* wires, a hand's breadth over the deck */
  const ca=Math.cos(CV.ang),sa=Math.sin(CV.ang);for(const u of CV.wires){const a=CV.lo[0]+u*ca,c=CV.lo[1]-u*sa,w=part(new T.CylinderGeometry(0.05,0.05,32,5),lam(0x2a2a2a),X(c),19.15,Z(a),G);w.rotation.z=Math.PI/2;w.rotation.y=-CV.ang;}
  /* island: superstructure, mast, radars */
  const I=CV.isl,ic=(I[2]+I[3])/2,ia=(I[0]+I[1])/2;part(new T.BoxGeometry(I[3]-I[2],I[4],I[1]-I[0]),hl,X(ic),19+I[4]/2,Z(ia),G);
  part(new T.BoxGeometry(I[3]-I[2]+1,3,12),lam(0x33383d),X(ic),19+I[4]+1.5,Z(ia+6),G);part(new T.CylinderGeometry(0.5,0.8,14,6),hl,X(ic),19+I[4]+8,Z(ia-2),G);
  const rad=part(new T.BoxGeometry(6,1.4,0.4),lam(0xb4b8bb),X(ic),19+I[4]+13,Z(ia-2),G);ud.rad=rad;for(let i=0;i<4;i++)part(new T.BoxGeometry(0.4,1.2,7),lam(0x2a2e33),X(I[2]-0.25),19+I[4]-3-i*3.5,Z(ia),G);
  /* the landing lens on the port side: five cells and green datum bars, the lit cell shows where the jet is on the glide path */
  const lens=new T.Group();lens.position.set(-40,21,Z(-55));G.add(lens);ud.cells=[];for(let i=0;i<5;i++)ud.cells.push(part(new T.BoxGeometry(1.4,1.1,0.4),new T.MeshBasicMaterial({color:0x221a10,fog:false}),0,2.4-i*1.2,0,lens));
  for(const sx of[-1,1])part(new T.BoxGeometry(3.2,0.4,0.4),new T.MeshBasicMaterial({color:0x30ff60,fog:false}),sx*2.5,0,0,lens);part(new T.BoxGeometry(1.8,6.8,0.3),lam(0x202326),0,0,0.4,lens);
  /* edge lights of the landing area */
  for(let u=0;u<=230;u+=23)for(const v of[-13,13]){const a=CV.lo[0]+u*ca+v*sa,c=CV.lo[1]-u*sa+v*ca;part(new T.SphereGeometry(0.25,6,4),new T.MeshBasicMaterial({color:0xd8e8ff,fog:false}),X(c),19.2,Z(a),G);}
  return G;}
function updCarrier(dt){const cv=W.carrier,m=cvMesh;if(!cv||!m)return;m.position.set(cv.pos.x,0,cv.pos.z);m.rotation.y=-cv.hdg;m.userData.rad.rotation.y+=dt*2;
  const g=W.cvGS,k=g?(g.deg>0.5?0:g.deg>0.2?1:g.deg>-0.2?2:g.deg>-0.45?3:4):-1;m.userData.cells.forEach((c,i)=>c.material.color.setHex(i===k?(k===4?0xff3020:0xffb030):0x221a10));
  if(dt>0&&state==='fly'&&rnd()<0.6){const b=cv.world(-165,(rnd()-0.5)*30,0.8);spawn(v3(b.x,0.8,b.z),v3((rnd()-0.5)*3,1,(rnd()-0.5)*3),3,7,25,[0.9,0.93,0.95],0.3);}}
/* the loyal wingman: a small tailless jet with a V tail, intake on the back, no canopy */
/* an airliner: white body, swept wings, two engines under them, a tall fin */
function buildCivJet(){const G=new T.Group(),w=lam(0xeef0f2),g=lam(0x9aa2a8),bl=lam(0x2a5a9a);let c=new T.CylinderGeometry(2,2,34,14);c.rotateX(Math.PI/2);part(c,w,0,0,0,G);c=new T.SphereGeometry(2,14,10);part(c,w,0,0,-17,G).scale.set(1,1,1.6);
  c=new T.ConeGeometry(2,7,14);c.rotateX(Math.PI/2);part(c,w,0,0.4,20.4,G);for(const s of[-1,1]){part(flatGeo([[1.5,-3],[17,6],[17,8],[1.5,5]].map(q=>[q[0]*s,q[1]]),0.35),g,0,-0.9,0,G);c=new T.CylinderGeometry(0.9,0.9,4,10);c.rotateX(Math.PI/2);part(c,g,s*6,-2,0.5,G);
    part(flatGeo([[0.8,15],[6.5,20],[6.5,21.5],[0.8,20]].map(q=>[q[0]*s,q[1]]),0.2),w,0,0.8,0,G);}
  part(finGeo([[15,1.5],[21,1.5],[23.5,9],[20.5,9]],0.3),bl,0.15,0,0,G);for(let i=0;i<14;i++)part(new T.BoxGeometry(0.05,0.35,0.5),lam(0x1a2430),2.0,0.5,-12+i*1.8,G);G.scale.setScalar(1);return G;}
function buildLW(){const G=new T.Group(),b=lam(0x8a9096),dk=lam(0x3a3f44);let g=new T.CylinderGeometry(0.55,0.75,8,10);g.rotateX(Math.PI/2);part(g,b,0,0,0,G);g=new T.ConeGeometry(0.55,2.2,10);g.rotateX(-Math.PI/2);part(g,b,0,0,-5.1,G);
  for(const s of[-1,1]){part(flatGeo([[0.5,-1.5],[s*0+3.8,2.2],[3.8,3.0],[0.5,2.6]].map(q=>[q[0]*s,q[1]]),0.12),b,0,0,0,G);const f=part(finGeo([[2.6,0],[3.8,0],[4.1,1.4],[3.4,1.4]],0.08),dk,s*0.4,0.3,0,G);f.rotation.z=-s*0.6;}
  part(new T.BoxGeometry(0.9,0.4,1.6),dk,0,0.55,-0.5,G);part(new T.SphereGeometry(0.2,8,6),new T.MeshBasicMaterial({color:0x30ff60}),3.8,0,2.6,G);part(new T.SphereGeometry(0.2,8,6),new T.MeshBasicMaterial({color:0xff3030}),-3.8,0,2.6,G);G.scale.setScalar(1.15);return G;}
function buildTanker(){const G=new T.Group(),bd=lam(0xb4b8bc),dk=lam(0x4c5258);
  let g=new T.CylinderGeometry(1.9,1.9,40,18);g.rotateX(Math.PI/2);part(g,bd,0,0,0,G);
  g=new T.ConeGeometry(1.9,5,18);g.rotateX(-Math.PI/2);part(g,bd,0,0,-22.5,G);g=new T.CylinderGeometry(1.9,0.5,7,18);g.rotateX(-Math.PI/2);part(g,bd,0,0.5,23.5,G).rotation.x=0.09;
  part(new T.BoxGeometry(2.2,0.6,2.2),dk,0,0.9,-21.4,G);
  for(const s of[-1,1]){part(flatGeo([[1.6,-4],[21.5,8.5],[21.5,11],[1.6,5.5]].map(p=>[p[0]*s,p[1]]),0.5),bd,0,-0.7,0,G);
    part(flatGeo([[1,18],[8,22.5],[8,24.5],[1,23.5]].map(p=>[p[0]*s,p[1]]),0.3),bd,0,1.2,0,G);
    for(const[x,z]of[[7.5,1],[13.5,5.2]]){g=new T.CylinderGeometry(0.95,0.8,4.6,12);g.rotateX(Math.PI/2);part(g,dk,s*x,-1.9,z,G);part(new T.BoxGeometry(0.25,1.2,2.6),bd,s*x,-1.1,z+0.6,G);}
    part(new T.SphereGeometry(0.2,8,6),new T.MeshBasicMaterial({color:s<0?0xff3030:0x30ff60}),s*21.5,-0.5,10.4,G);}
  part(finGeo([[16,1.5],[23,1.5],[24.5,9.5],[21.5,9.5]],0.4),bd,0.2,0,0,G);
  /* refuelling boom, from the tail down to the contact position */
  /* it hangs from a pivot under the tail: the operator flies it with its small wings and runs the inner tube out to the receiver */
  const bm=lam(0xd8d8d4),piv=new T.Group();piv.position.set(0,-1.6,20.5);G.add(piv);
  let bg=new T.CylinderGeometry(0.26,0.22,8,10);bg.rotateX(Math.PI/2);part(bg,bm,0,0,4,piv);
  for(const s of[-1,1])part(new T.BoxGeometry(1.6,0.06,0.7),bm,s*0.8,0,7.3,piv).rotation.z=s*0.6;
  bg=new T.CylinderGeometry(0.13,0.13,8,8);bg.rotateX(Math.PI/2);const inner=part(bg,lam(0xa8aaa8),0,0,6.6,piv);
  const tip=part(new T.SphereGeometry(0.18,8,6),new T.MeshBasicMaterial({color:0xffe8a0}),0,0,4,inner);tip.visible=false;
  G.userData.boom={piv,inner,tip,rest:new T.Vector3(0,-4.6,9.5),cur:new T.Vector3(0,-4.6,9.5)};
  /* pilot director lights under the belly: left bar up/down, right bar forward/back. The lit cell tells the receiver where to move. */
  const pdi=[[],[]];for(let b=0;b<2;b++)for(let i=0;i<5;i++){const m=part(new T.BoxGeometry(0.42,0.06,0.62),new T.MeshBasicMaterial({color:0x202020,fog:false}),b?1.15:-1.15,-1.95,-9+i*0.75,G);pdi[b].push(m);}
  for(const x of[-1.15,1.15])part(new T.BoxGeometry(0.6,0.04,4.1),lam(0x2a2d30),x,-1.9,-7.5,G);G.userData.pdi=pdi;
  return G;}
function buildDrone(){const G=new T.Group(),m=lam(0xb9b5a6);let g=new T.CylinderGeometry(0.28,0.3,3.3,8);g.rotateX(Math.PI/2);part(g,m,0,0,0,G);
  part(flatGeo([[0,-1.3],[1.3,1.5],[-1.3,1.5]],0.12),m,0,0.05,0,G);for(const s of[-1,1])part(new T.BoxGeometry(0.06,0.7,0.6),m,s*1.25,0,1.2,G);return G;}
/* rescue helicopter: a spinning main rotor and a tail rotor */
function buildHelo(enemy){const G=new T.Group(),b=lam(enemy?0x6b5e3e:0x55603f),dk=lam(0x2a2d27),gl=new T.MeshPhongMaterial({color:0x1d2a30,specular:0x8899aa,shininess:60});
  let g=new T.CylinderGeometry(1.35,1.1,9,12);g.rotateX(Math.PI/2);part(g,b,0,0,0,G);g=new T.SphereGeometry(1.35,12,8);part(g,gl,0,0.15,-4.6,G).scale.set(1,0.95,1.2);
  g=new T.CylinderGeometry(0.35,0.22,8,8);g.rotateX(Math.PI/2);part(g,b,0,0.5,8,G);part(finGeo([[11,0],[12.6,0],[13,2.4],[12,2.4]],0.18),b,0.09,0.4,0,G);
  part(new T.BoxGeometry(1.6,0.7,3),b,0,1.6,-0.4,G);for(const s of[-1,1])part(new T.BoxGeometry(0.12,0.12,4.2),dk,s*1.1,-1.75,-0.3,G);
  const rot=new T.Group();rot.position.set(0,2.2,-0.4);for(let i=0;i<4;i++){const bl=part(new T.BoxGeometry(0.42,0.05,8.2),dk,0,0,0,rot);bl.position.set(Math.sin(i*Math.PI/2)*4.1,0,Math.cos(i*Math.PI/2)*4.1);bl.rotation.y=i*Math.PI/2;}
  part(new T.CylinderGeometry(8.2,8.2,0.02,24),new T.MeshBasicMaterial({color:0x202020,transparent:true,opacity:0.18,depthWrite:false}),0,0,0,rot);G.add(rot);
  const tr=new T.Group();tr.position.set(0.35,1.1,12.4);for(let i=0;i<2;i++){const bl=part(new T.BoxGeometry(0.04,2.4,0.22),dk,0,0,0,tr);bl.rotation.x=i*Math.PI/2;}G.add(tr);
  /* the attack helicopter: stub wings with rocket pods, a chin gun, a stepped double canopy */
  if(enemy){for(const s of[-1,1]){part(new T.BoxGeometry(2.4,0.14,1.1),b,s*2.3,-0.5,0.4,G);const pd=new T.CylinderGeometry(0.28,0.28,1.6,8);pd.rotateX(Math.PI/2);part(pd,dk,s*3.1,-0.85,0.3,G);}
    const gn=new T.CylinderGeometry(0.07,0.07,1.4,6);gn.rotateX(Math.PI/2);part(gn,dk,0,-1.1,-5.6,G);part(new T.SphereGeometry(0.8,10,8),gl,0,0.7,-3.2,G).scale.set(0.9,0.8,1.1);}
  G.userData.rot=rot;G.userData.trot=tr;return G;}
function buildGround(gt){const G=new T.Group(),ol=lam(0x5e6247),gr=lam(0x9a9a8e);
  if(gt.kind==='ship'){const gy=lam(0x7d858c),dk=lam(0x4d5459);part(flatGeo([[0,-24],[4,-14],[4.2,20],[-4.2,20],[-4,-14]],3.4),dk,0,1.5,0,G);part(flatGeo([[0,-23],[3.7,-14],[3.9,19.6],[-3.9,19.6],[-3.7,-14]],0.3),gy,0,1.6,0,G);
    part(new T.BoxGeometry(5.4,4.5,11),gy,0,4,3,G);part(new T.BoxGeometry(4.4,2.4,5),gy,0,7.4,1.5,G);part(new T.CylinderGeometry(0.25,0.35,9,6),gy,0,12,2,G);
    const d=part(new T.BoxGeometry(3.4,1.2,0.3),lam(0xb4b8bb),0,16.2,2,G);G.userData.dish=d;for(const s of[-1,1]){const l=part(new T.BoxGeometry(1.2,1.2,6),dk,s*2.2,2.6,-12,G);l.rotation.x=-0.25;}part(new T.CylinderGeometry(0.6,0.8,1.8,8),dk,0,2.6,-17,G);}
  else if(gt.kind==='site'){const c=lam(0xa59f8e),d=lam(0x6f6a5e);for(let i=0;i<6;i++)part(new T.BoxGeometry(14+(i*7)%13,5+(i*3)%5,9+(i*5)%9),i%2?c:d,(i%3-1)*24,3,((i/3|0)-0.5)*26,G);
    part(new T.CylinderGeometry(0.5,0.9,26,6),lam(0x8a8d8f),30,13,-6,G);const dd=part(new T.SphereGeometry(4,12,8,0,7,0,1.2),lam(0xdcdcd4),-30,4,14,G);dd.rotation.x=-0.3;}
  else if(gt.kind==='truck'){part(new T.BoxGeometry(2.6,2.6,6.5),lam(0x6b6a55),0,2.1,0.8,G);part(new T.BoxGeometry(2.4,2,2.2),ol,0,1.8,-3.6,G);for(const z of[-3.4,-0.5,2.6])part(new T.BoxGeometry(2.8,1,1),lam(0x1c1c1a),0,0.5,z,G);G.userData.mover=true;}
  else if(gt.kind==='tel'){part(new T.BoxGeometry(13,2.4,3.2),ol,0,1.7,0,G);const m=part(new T.CylinderGeometry(0.5,0.5,11,8),gr,2.5,6.4,0,G);m.rotation.z=0.5;part(new T.BoxGeometry(3,2,3.2),ol,-5,3.6,0,G);}
  else if(gt.kind==='bunker'){part(new T.BoxGeometry(40,7,24),lam(0x9b978a),0,3.5,0,G);part(new T.BoxGeometry(46,3,30),lam(0x8d7b5c),0,1.5,0,G);part(new T.BoxGeometry(6,4,2),lam(0x33332f),0,2,12.1,G);}
  else if(gt.kind==='radar'||gt.kind==='ewr'){part(new T.BoxGeometry(8,3,3.5),ol,0,1.8,0,G);part(new T.CylinderGeometry(0.4,0.4,7,8),ol,0,6,0,G);const d=part(new T.BoxGeometry(7,5,0.6),gr,0,11,0,G);G.userData.dish=d;}
  /* close air support: armour, an APC, a dug-in machine gun, a mortar pit, a squad; our own forces in a lighter sand colour */
  else if(['tank','apc','nest','mortar','inf'].includes(gt.kind)){const c=gt.own?lam(0x8c815f):ol,dk=lam(0x2c2d27),sb=lam(0x9b8a66),k=gt.kind;
    if(k==='tank'){part(new T.BoxGeometry(3.5,1.5,7),c,0,1.2,0,G);part(new T.BoxGeometry(3.7,0.9,7.2),dk,0,0.5,0,G);part(new T.CylinderGeometry(1.4,1.6,0.9,10),c,0,2.4,0.4,G);const b=part(new T.CylinderGeometry(0.12,0.14,5.5,6),c,0,2.5,-2.8,G);b.rotation.x=Math.PI/2;}
    else if(k==='apc'){part(new T.BoxGeometry(3,2,6.5),c,0,1.7,0,G);const f=part(new T.BoxGeometry(3,1.2,1.6),c,0,1.9,-3.6,G);f.rotation.x=0.6;for(const z of[-2.2,0,2.2])for(const s of[-1,1]){const w=part(new T.CylinderGeometry(0.55,0.55,0.4,10),dk,s*1.5,0.6,z,G);w.rotation.z=Math.PI/2;}part(new T.BoxGeometry(0.9,0.5,0.9),c,0.5,2.9,0.5,G);}
    else if(k==='nest'||k==='mortar'){const r=k==='nest'?2.6:3.2;for(let i=0;i<12;i++){if(k==='nest'&&i===0)continue;const a=i/12*Math.PI*2;part(new T.BoxGeometry(1.4,0.8,0.7),sb,Math.cos(a)*r,0.45,Math.sin(a)*r,G).rotation.y=-a;}
      if(k==='nest'){const g=part(new T.CylinderGeometry(0.07,0.07,1.6,6),dk,r*0.4,1.1,0,G);g.rotation.z=Math.PI/2;part(new T.BoxGeometry(0.5,0.3,0.4),dk,-0.2,1,0,G);}else{const t=part(new T.CylinderGeometry(0.12,0.12,1.5,8),dk,0,0.9,0,G);t.rotation.x=0.8;}
      for(let i=0;i<2;i++)part(new T.BoxGeometry(0.45,1.7,0.35),gt.own?lam(0x6d6650):lam(0x4a4b3a),-0.8+i*1.3,0.85,0.9-i*1.4,G);}
    else{for(let i=0;i<7;i++)part(new T.BoxGeometry(0.45,1.75,0.35),lam(0x6d6650),(i%4)*1.6-2.4,0.88,(i/4|0)*2.2-1,G);}}
  else{part(new T.BoxGeometry(9,2.2,3.2),ol,0,1.6,0,G);for(let i=0;i<3;i++){const m=part(new T.CylinderGeometry(0.35,0.35,6,6),gr,1,4.4,-1+i,G);m.rotation.z=0.9;}}
  G.position.set(gt.pos.x,gt.pos.y,gt.pos.z);G.rotation.y=gt.kind==='ship'?0:gt.pos.x%3;return G;}
await prog(0.9);
/* ---------- particles ---------- */
const PM=9000,pp=new Float32Array(PM*3),pc=new Float32Array(PM*4),ps=new Float32Array(PM),pseed=new Float32Array(PM),P=[];let pHead=0;
for(let i=0;i<PM;i++)P.push({on:false});
const pgeo=new T.BufferGeometry();pgeo.setAttribute('position',new T.BufferAttribute(pp,3));pgeo.setAttribute('pcolor',new T.BufferAttribute(pc,4));pgeo.setAttribute('size',new T.BufferAttribute(ps,1));pgeo.setAttribute('seed',new T.BufferAttribute(pseed,1));
const pmat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{scale:{value:500}},
  vertexShader:`attribute float size,seed;attribute vec4 pcolor;varying vec4 vC;varying float vS;uniform float scale;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){vC=pcolor;vS=seed;vec4 mv=modelViewMatrix*vec4(position,1.0);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(size*scale/max(-mv.z,1.0),0.0,700.0);
#include <logdepthbuf_vertex>
}`,
  fragmentShader:`varying vec4 vC;varying float vS;
#include <logdepthbuf_pars_fragment>
float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
void main(){
#include <logdepthbuf_fragment>
vec2 q=gl_PointCoord-0.5;float r=length(q)*2.0;vec2 o=vec2(vS*37.0,vS*91.0);float n=vn(q*3.2+o)*0.65+vn(q*7.0+o.yx)*0.35;
float a=smoothstep(1.0,0.15,r+(n-0.5)*0.55)*vC.a;if(a<0.01)discard;gl_FragColor=vec4(vC.rgb*(0.86+0.28*n),a);
#include <tonemapping_fragment>
}`});
const pts=new T.Points(pgeo,pmat);pts.frustumCulled=false;pts.renderOrder=5;scene.add(pts);
function spawn(p,v,life,s0,s1,col,a0,o){if(eco&&rnd()<0.5)return;const q=P[pHead];pHead=(pHead+1)%PM;q.on=true;q.x=p.x;q.y=p.y;q.z=p.z;q.vx=v.x;q.vy=v.y;q.vz=v.z;q.t=0;q.life=life;q.s0=s0;q.s1=s1;q.r=col[0];q.g=col[1];q.b=col[2];q.a=a0;q.grav=o&&o.grav||0;q.drag=o&&o.drag||0;q.fire=o&&o.fire||0;pseed[(pHead+PM-1)%PM]=rnd();}
function updParticles(dt){for(let i=0;i<PM;i++){const q=P[i];if(!q.on){ps[i]=0;continue;}q.t+=dt;if(q.t>=q.life){q.on=false;ps[i]=0;pc[i*4+3]=0;continue;}
    const k=1-q.drag*dt;q.vx*=k;q.vy=q.vy*k+q.grav*dt;q.vz*=k;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=q.vz*dt;const t=q.t/q.life;
    pp[i*3]=q.x;pp[i*3+1]=q.y;pp[i*3+2]=q.z;ps[i]=lerp(q.s0,q.s1,t);
    if(q.fire){const f=clamp(1-t*q.fire,0,1);pc[i*4]=lerp(0.2,q.r,f);pc[i*4+1]=lerp(0.19,q.g,f);pc[i*4+2]=lerp(0.18,q.b,f);}else{pc[i*4]=q.r;pc[i*4+1]=q.g;pc[i*4+2]=q.b;}
    pc[i*4+3]=q.a*(1-t)*Math.min(1,t*12+0.3);}
  pgeo.attributes.position.needsUpdate=pgeo.attributes.pcolor.needsUpdate=pgeo.attributes.size.needsUpdate=pgeo.attributes.seed.needsUpdate=true;}
const rv=s=>v3((rnd()-0.5)*s,(rnd()-0.5)*s,(rnd()-0.5)*s);
const rings=[];let ringI=0,shake=0;
for(let i=0;i<5;i++){const r=part(new T.RingGeometry(0.8,1,56),new T.MeshBasicMaterial({color:0xfff0d0,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide,fog:false}),0,-9e5,0,scene);r.rotation.x=-Math.PI/2;r.userData.t=9;rings.push(r);}
/* the shock of a big blast: a faint condensation shell racing outwards, and the pressure wave that reaches the jet a moment later */
const shells=[];for(let i=0;i<4;i++){const m=new T.Mesh(new T.SphereGeometry(1,24,14),new T.MeshBasicMaterial({color:0xf4f1ea,transparent:true,opacity:0,depthWrite:false,side:T.DoubleSide}));m.visible=false;m.userData.t=9;scene.add(m);shells.push(m);}let shellI=0;const blastQ=[];
/* ===== the one post pass, high quality only: a radial blur at speed (stronger in the kill cam) and sun shafts
   that the jet and the clouds cut, both in one full-screen shader over the rendered frame ===== */
const post={rt:null,sc:null,cam:null,mat:null,sz:new T.Vector2(),v:new T.Vector3(),f:new T.Vector3()};
const postOn=()=>opts.q==='high'&&opts.post!=='off'&&!xr.on&&(state==='fly'||state==='replay'||state==='menu')&&renderer.capabilities.isWebGL2;
/* dynamic field of view, outside views only (the cockpit HUD is drawn to the real angles): it opens with speed and
   more in afterburner, and eases back when you slow down */
const dynFov={f:62};
function dynFovStep(dt){const f0=camera.userData.fov0||camera.fov,p=W&&W.player;let want=f0;
  if(camMode===1&&state==='fly'&&p&&p.alive&&!kc.on&&opts.post!=='off'){want=f0+clamp((vlen(p.vel)-170)/480,0,1)*8+(p.ctl&&p.ctl.throttle>0.97?3.5:0);}
  dynFov.f+=(want-dynFov.f)*Math.min(1,dt*(want>dynFov.f?1.6:0.9));if(Math.abs(camera.fov-dynFov.f)>0.03){camera.fov=dynFov.f;camera.updateProjectionMatrix();pmat.uniforms.scale.value=vh*renderer.getPixelRatio()/(2*Math.tan(camera.fov*D2R/2));}}
function postRender(){renderer.getDrawingBufferSize(post.sz);if(!post.rt){const RT=T.WebGLMultisampleRenderTarget||T.WebGLRenderTarget;post.rt=new RT(post.sz.x,post.sz.y,{samples:4});
    post.mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{tD:{value:post.rt.texture},blur:{value:0},ray:{value:0},sunP:{value:new T.Vector2(0.5,0.5)},asp:{value:1}},
      vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}',
      fragmentShader:`uniform sampler2D tD;uniform float blur,ray,asp;uniform vec2 sunP;varying vec2 vUv;
void main(){vec4 c=texture2D(tD,vUv);vec2 d=vUv-0.5;
  if(blur>0.0005){vec3 a=c.rgb;for(int i=1;i<7;i++)a+=texture2D(tD,vUv-d*(float(i)/7.0)*blur).rgb;c.rgb=mix(c.rgb,a/7.0,smoothstep(0.08,0.42,length(d*vec2(asp,1.0))));}
  if(ray>0.0005){vec2 st=(sunP-vUv)/20.0,u=vUv;vec3 sh=vec3(0.0);float dec=1.0;for(int i=0;i<20;i++){u+=st;vec3 s=texture2D(tD,clamp(u,0.001,0.999)).rgb;sh+=s*max(0.0,dot(s,vec3(0.333))-0.62)*5.5*dec;dec*=0.93;}c.rgb+=sh/20.0*ray;}
  gl_FragColor=c;}`});
    post.sc=new T.Scene();post.cam=new T.OrthographicCamera(-1,1,1,-1,0,1);const q=new T.Mesh(new T.PlaneGeometry(2,2),post.mat);q.frustumCulled=false;post.sc.add(q);}
  if(post.rt.width!==post.sz.x||post.rt.height!==post.sz.y)post.rt.setSize(post.sz.x,post.sz.y);
  const U=post.mat.uniforms,p=W&&W.player;let bl=0;if(state==='fly'&&p&&p.alive){bl=clamp((vlen(p.vel)-230)/500,0,1)*0.03;if(cockpit.visible)bl*=0.5;}if(kc.on&&!kc.end)bl=0.06;U.blur.value=bl;U.asp.value=vw/vh;
  post.v.copy(camera.position).addScaledVector(sunDir,1000).project(camera);camera.getWorldDirection(post.f);const inF=post.f.dot(sunDir)>0.05&&Math.abs(post.v.x)<1.4&&Math.abs(post.v.y)<1.4;
  U.ray.value=inF&&tod!=='night'?(tod==='dusk'?0.9:0.55)*clamp(1.6-Math.hypot(post.v.x,post.v.y),0,1):0;U.sunP.value.set((post.v.x+1)/2,(post.v.y+1)/2);
  renderer.setRenderTarget(post.rt);renderer.render(scene,camera);renderer.setRenderTarget(null);renderer.render(post.sc,post.cam);}
function explosion(p,size,ground){const n=Math.round(26*Math.min(size,3)+10);if(size>=2.4&&!eco){const s=shells[shellI++%4];s.position.set(p.x,p.y+3,p.z);s.userData.t=0;s.userData.s=size;s.visible=true;}
  spawn(p,v3(),0.3,110*size,190*size,[1,0.96,0.82],1);spawn(p,v3(),0.12,220*size,260*size,[1,1,0.95],0.7);
  for(let i=0;i<n;i++){const v=rv(60*size);if(ground)v.y=Math.abs(v.y)*1.6+8;spawn(vadd(p,rv(6*size)),v,2+rnd()*3*size,10*size,(40+rnd()*40)*size,[1,0.62+rnd()*0.25,0.2],0.9,{drag:1.2,fire:2.2,grav:ground?1:3});}
  for(let i=0;i<16;i++){const v=rv(140*Math.min(size,2));if(ground)v.y=Math.abs(v.y)+30;spawn(p,v,2.6+rnd()*1.5,2.6,1.4,[0.12,0.11,0.1],1,{grav:-30,drag:0.3});}
  if(ground){for(let i=0;i<n;i++){const v=rv(50*size);v.y=Math.abs(v.y)+10;spawn(vadd(p,rv(10*size)),v,5+rnd()*6,14*size,70*size,[0.62,0.55,0.42],0.55,{drag:0.9});}
    if(size>=1.5)for(let i=0;i<12;i++)spawn(vadd(p,v3((rnd()-0.5)*14*size,4+i*3*size,(rnd()-0.5)*14*size)),v3((rnd()-0.5)*3,6+rnd()*5,(rnd()-0.5)*3),12+rnd()*8,18*size,95*size,[0.16,0.15,0.14],0.5,{drag:0.25});
    if(size>2){const r=rings[ringI++%5];r.position.set(p.x,p.y+2.5,p.z);r.userData.t=0;r.userData.s=size;}}}
const emitters=[];
/* tracers */
const TM=400,tp=new Float32Array(TM*6),tgeo=new T.BufferGeometry();tgeo.setAttribute('position',new T.BufferAttribute(tp,3));
const tracers=new T.LineSegments(tgeo,new T.LineBasicMaterial({color:0xffe9a0,fog:false}));tracers.frustumCulled=false;scene.add(tracers);
/* far-away visibility dots */
const dp=new Float32Array(16*3),dgeo=new T.BufferGeometry();dgeo.setAttribute('position',new T.BufferAttribute(dp,3));
const dots=new T.Points(dgeo,new T.PointsMaterial({size:2.6,sizeAttenuation:false,color:0x1b1d20,fog:false}));dots.frustumCulled=false;scene.add(dots);
const shadow=part(new T.PlaneGeometry(24,24),new T.MeshBasicMaterial({color:0,transparent:true,opacity:0.32,depthWrite:false,map:canvasTex(128,128,x=>{x.fillStyle='#fff';x.filter='blur(3px)';
  x.beginPath();x.moveTo(64,10);x.lineTo(69,40);x.lineTo(72,52);x.lineTo(99,84);x.lineTo(99,92);x.lineTo(74,92);x.lineTo(88,108);x.lineTo(88,114);x.lineTo(70,112);x.lineTo(68,116);x.lineTo(60,116);x.lineTo(58,112);x.lineTo(40,114);x.lineTo(40,108);x.lineTo(54,92);x.lineTo(29,92);x.lineTo(29,84);x.lineTo(56,52);x.lineTo(59,40);x.closePath();x.fill();})}),0,0,0,scene);shadow.rotation.x=-Math.PI/2;shadow.renderOrder=2;

/* F-35I: blended body, chined nose, canted twin fins, one engine; everything is carried inside */
function buildF35(){const G=new T.Group(),body=lam(0x6d747b),dk=lam(0x555b61),dark=lam(0x2a2c2e),steel=lam(0x3c3f42),glass=new T.MeshPhongMaterial({color:0x3a2c12,shininess:120,specular:0xd8c090});
  let g=new T.ConeGeometry(0.62,3.0,4);g.rotateX(-Math.PI/2);g.rotateZ(Math.PI/4);part(g,dk,0,0,-6.3,G).scale.set(1.25,0.7,1);
  g=new T.CylinderGeometry(0.62,1.0,3.2,4);g.rotateX(-Math.PI/2);g.rotateZ(Math.PI/4);part(g,body,0,0,-3.2,G).scale.set(1.3,0.75,1);
  part(new T.SphereGeometry(1,16,12),glass,0,0.55,-3.4,G).scale.set(0.5,0.55,1.9);
  part(new T.BoxGeometry(3.0,1.25,8.2),body,0,0,2.1,G);part(new T.BoxGeometry(1.5,0.5,6.5),body,0,0.75,1.6,G);
  g=new T.CylinderGeometry(0.72,0.72,1.6,14);g.rotateX(Math.PI/2);part(g,body,0,0.05,6.9,G);
  g=new T.CylinderGeometry(0.66,0.52,1.0,14,1,true);g.rotateX(-Math.PI/2);part(g,steel,0,0.05,8.1,G).material.side=T.DoubleSide;
  const ud=G.userData;ud.ab=[];ud.bombs=[];ud.aams=[];ud.front=G.children.slice(0,3);ud.sb=new T.Group();G.add(ud.sb);
  for(const[r,l,c,op]of[[0.5,6.5,0xff9a45,0.75],[0.3,4,0xdfe8ff,0.9]]){const k=new T.ConeGeometry(r,l,12,1,true);k.rotateX(Math.PI/2);k.translate(0,0,l/2);
    const f=new T.Mesh(k,new T.MeshBasicMaterial({color:c,transparent:true,opacity:op,blending:T.AdditiveBlending,depthWrite:false,fog:false,side:T.DoubleSide}));f.position.set(0,0.05,8.5);f.visible=false;G.add(f);ud.ab.push(f);}
  for(const s of[-1,1]){
    part(new T.BoxGeometry(0.9,0.9,2.6),body,s*1.35,-0.1,-2.2,G);part(new T.BoxGeometry(0.8,0.75,0.1),dark,s*1.35,-0.1,-3.52,G);
    part(flatGeo([[1.4,-1.0],[5.35,3.4],[5.35,4.4],[1.4,5.6]].map(p=>[p[0]*s,p[1]]),0.18),body,0,0.15,0,G);
    stabPart(G,[[1.3,5.4],[3.5,7.4],[3.5,8.3],[1.3,8.0]].map(p=>[p[0]*s,p[1]]),0.13,body,0.1,7.2,s);
    const fin=part(finGeo([[4.6,0],[7.4,0],[8.2,2.9],[7.1,2.9]],0.13),body,s*1.25,0.55,0,G);fin.rotation.z=-s*0.42;
    part(new T.SphereGeometry(0.1,8,6),new T.MeshBasicMaterial({color:s<0?0xff3030:0x30ff60}),s*5.35,0.1,4.0,G);
    const rd=part(new T.CircleGeometry(0.6,20),new T.MeshLambertMaterial({map:roundel,color:0xb8bcc0}),s*3.4,0.17,3.1,G);rd.rotation.x=-Math.PI/2;}
  dressJet(G,{tip:[5.3,0.1,3.4],nose:-7.7,spine:1.05,spineZ:2.2,noz:[[0,8.6,0.62]],nozY:0.05,player:true,tanks:[],fins:[]});
  ud.gear=new T.Group();G.add(ud.gear);
  for(const[x,z]of[[0,-4.4],[-1.5,1.5],[1.5,1.5]]){part(new T.CylinderGeometry(0.08,0.08,1.1,6),lam(0xc9c9c9),x,-1.1,z,ud.gear);const wg=new T.CylinderGeometry(0.36,0.36,0.26,12);wg.rotateZ(Math.PI/2);part(wg,dark,x,-1.54,z,ud.gear);}
  return G;}
function buildCruise(){const G=new T.Group(),m=lam(0x8d9296);let g=new T.CylinderGeometry(0.3,0.3,5.2,8);g.rotateX(Math.PI/2);part(g,m,0,0,0,G);g=new T.ConeGeometry(0.3,0.9,8);g.rotateX(-Math.PI/2);part(g,m,0,0,-3.05,G);
  part(new T.BoxGeometry(3.0,0.06,0.6),m,0,0.1,0.2,G);part(new T.BoxGeometry(1.2,0.05,0.4),m,0,0,2.3,G);part(new T.BoxGeometry(0.05,0.6,0.4),m,0,0.3,2.3,G);G.userData.gear=new T.Group();return G;}
const mkPlayer=t=>R.GLOBAL?mkGlobal(t):t==='M346'?addMoving(buildM346HD(),'M346'):t==='F16I'?addMoving(buildF16HD(),'F16'):t==='F35I'?addMoving(buildF35HD(),'F35'):t==='F35C'?addMoving(buildF35HD({c:true}),'F35C'):t==='F15C'?addMoving(buildF15HD({camo:'gray',player:true,no:'688'}),'F15'):addMoving(buildF15HD({camo:'il',cft:true,two:true,player:true}),'F15');
/* the world edition: grey jets with their own air force's markings, a one-seat F-16 and the three canard deltas */
function mkGlobal(t){const pl=R.PLANES[t]||R.PLANES.F15I;roundel=roundelOf(pl.op);
  if(t==='TYPHOON'||t==='RAFALE'||t==='GRIPEN')return addMoving(buildDeltaHD(t),t);
  return t==='M346'?addMoving(buildM346HD(),'M346'):t==='F16I'?addMoving(buildF16HD({skin:'gray',single:true}),'F16'):t==='F35I'?addMoving(buildF35HD(),'F35'):t==='F35C'?addMoving(buildF35HD({c:true}),'F35C')
    :t==='F15C'?addMoving(buildF15HD({camo:'gray',player:true,no:'02-8915'}),'F15'):addMoving(buildF15HD({camo:'gray',cft:true,two:true,player:true}),'F15');}
const mkDrone=d=>d.type==='CM'?buildCruise():buildDrone();
/* ground crew: a crew chief who signals with wands, and two mechanics who pull the chocks */
function buildPerson(vest,wands){const G=new T.Group(),skin=lam(0xc9a27e),suit=lam(0x3f4a3a),ud=G.userData;
  part(new T.BoxGeometry(0.2,0.85,0.22),suit,-0.13,0.43,0,G);part(new T.BoxGeometry(0.2,0.85,0.22),suit,0.13,0.43,0,G);
  part(new T.BoxGeometry(0.52,0.62,0.28),lam(vest),0,1.16,0,G);part(new T.SphereGeometry(0.13,10,8),skin,0,1.62,0,G);part(new T.BoxGeometry(0.34,0.1,0.2),lam(0x2a2c2e),0,1.67,0,G);
  for(const sd of[-1,1]){const a=new T.Group();a.position.set(sd*0.33,1.42,0);G.add(a);part(new T.BoxGeometry(0.12,0.62,0.12),suit,0,-0.3,0,a);
    if(wands)part(new T.CylinderGeometry(0.035,0.035,0.5,6),new T.MeshBasicMaterial({color:0xff7a18,fog:false}),0,-0.82,0,a);ud[sd<0?'armR':'armL']=a;}
  return G;}
const crew={g:new T.Group(),chief:buildPerson(0xd8e020,true),m1:buildPerson(0xe07818,false),m2:buildPerson(0xe07818,false),a1:buildPerson(0xc82828,false),a2:buildPerson(0xc82828,false),chocks:[]};
{crew.g.add(crew.chief,crew.m1,crew.m2,crew.a1,crew.a2);for(let i=0;i<2;i++){const c=part(new T.BoxGeometry(0.7,0.22,0.3),lam(0xe0c020),0,0,0,crew.g);crew.chocks.push(c);}crew.g.visible=false;scene.add(crew.g);
  for(const k of['chief','m1','m2','a1','a2'])crew[k].userData.pos={x:0,z:0};}
function updCrew(dt){const c=W&&W.crew;const near=W&&Math.hypot(W.player.pos.x-R.PARK.x,W.player.pos.z-R.PARK.z)<1900,on=!!c&&state!=='replay'&&near&&W.player.onGround&&(W.stats.start==='cold'||W.flags.touch);if(crew.g.visible!==on)crew.g.visible=on;if(!on)return;
  const px=R.PARK.x,pz=R.PARK.z,p=W.player,y=SITES.base.h+0.35,ph=c.phase,t=clock,gh=TYPES_GEAR(W.plane.type);
  const go=(o,x,z,snap)=>{const u=o.userData.pos;if(snap||o.userData.fresh!==W){u.x=x;u.z=z;o.userData.fresh=W;}const dx=x-u.x,dz=z-u.z,d=Math.hypot(dx,dz),st=Math.min(d,2.6*Math.max(dt,0));if(d>0.01){u.x+=dx/d*st;u.z+=dz/d*st;}
    o.position.set(u.x,y+(d>0.3?Math.abs(Math.sin(t*9))*0.05:0),u.z);return d>0.3;};
  const face=(o,x,z)=>{o.rotation.y=Math.atan2(x-o.position.x,z-o.position.z);};
  const arms=(o,lz,lx,rz,rx)=>{const a=o.userData,k=Math.min(1,Math.max(dt,0.016)*10);a.armL.rotation.z+=(lz-a.armL.rotation.z)*k;a.armL.rotation.x+=(lx-a.armL.rotation.x)*k;a.armR.rotation.z+=(-rz-a.armR.rotation.z)*k;a.armR.rotation.x+=(rx-a.armR.rotation.x)*k;};
  /* crew chief */
  const ch=crew.chief,back=ph==='recv'||ph==='halt'||ph==='home',out=ph==='marshal'||ph==='salute'||ph==='done'||ph==='idle',walking=back?go(ch,px+0.2,pz+7.5,ch.userData.rc!==W&&(ch.userData.rc=W,true)):out?go(ch,px+8,pz-58):go(ch,px-5,pz-19);face(ch,p.pos.x,p.pos.z);
  const starting=W.sys.start.some(Boolean)||(W.sys.jfsOn&&W.sys.jfs<1);
  if(walking)arms(ch,0.15,Math.sin(t*9)*0.5,0.15,-Math.sin(t*9)*0.5);
  else if(ph==='pre')starting?arms(ch,0.1,0,2.7,Math.sin(t*9)*0.35):arms(ch,0.1,0,0.1,0);          /* one hand up, circling: start the engine */
  else if(ph==='chocks'){const k=0.9+Math.abs(Math.sin(t*3))*0.7;arms(ch,k,0,k,0);}                 /* fists swept outwards: chocks out */
  else if(ph==='marshal'){const k=-1.5+Math.sin(t*5)*0.75;arms(ch,0.25,k,0.25,k);}                  /* both wands beckoning: come ahead */
  else if(ph==='salute')arms(ch,0.1,0,2.2,-0.9);
  else if(ph==='recv'){const k=-1.5+Math.sin(t*5)*0.75;arms(ch,0.25,k,0.25,k);}
  else if(ph==='halt')arms(ch,2.75,0,2.75,0);                                                      /* wands crossed overhead: stop */
  else if(ph==='home')c.t<5?arms(ch,2.75,0,2.75,0):arms(ch,0.1,0,2.2,-0.9);
  else arms(ch,0.1,0,0.1,0);
  /* mechanics and chocks */
  const hx=c.homeAt?c.homeAt.x:px,hz=c.homeAt?c.homeAt.z:pz,wz=(ph==='home'?hz:pz)+1.6,side=ph!=='pre'&&ph!=='chocks'&&ph!=='home';
  /* armourers at the last-chance point */
  {const A=R.ARM_PT,work=c.arm==='work',done=c.arm==='done';[crew.a1,crew.a2].forEach((m,i)=>{const sx=i?1:-1,show=W.stats.start==='cold'&&!W.flags.airborne;m.visible=show;if(!show)return;const mv=work?go(m,p.pos.x+sx*3.6,p.pos.z+1.5):go(m,A.x+sx*13,A.z-18);m.scale.y=work&&!mv?0.62:1;face(m,p.pos.x,p.pos.z);
      mv?arms(m,0.15,Math.sin(t*9)*0.5,0.15,-Math.sin(t*9)*0.5):c.arm==='stop'?arms(m,2.75,0,2.75,0):done?arms(m,0.1,0,2.4,-0.3):arms(m,0.1,0,0.1,0);});}
  [crew.m1,crew.m2].forEach((m,i)=>{const sx=i?1:-1,busy=ph==='chocks'||ph==='home',mv=ph==='home'?go(m,hx+sx*2.6,wz-1.2):side?go(m,px+sx*7.5,pz-6):busy?go(m,px+sx*2.6,wz-1.2):go(m,px+sx*6.5,pz+3);
    m.scale.y=busy&&!mv?0.62:1;face(m,p.pos.x,p.pos.z);mv?arms(m,0.15,Math.sin(t*9)*0.5,0.15,-Math.sin(t*9)*0.5):side&&ph!=='done'?arms(m,0.1,0,2.4,-0.3):arms(m,0.1,0,0.1,0);
    const ck=crew.chocks[i];if(W.sys.chocks)ck.position.set(hx+sx*1.4,y+0.11,wz-0.75);else ck.position.set(m.position.x+sx*0.3,y+0.11,m.position.z+0.4);});}
const TYPES_GEAR=t=>R.TYPES[t].gearH;
/* base traffic: one jet taxis from its shelter and departs every few minutes; a fuel bowser drives round the apron */
const traffic={jet:null,truck:null};
{const tr=new T.Group();part(new T.BoxGeometry(2.6,2.4,7),lam(0xd8d4c4),0,1.9,1,tr);part(new T.BoxGeometry(2.5,2.2,2.2),lam(0xc23a28),0,1.7,-3.8,tr);for(const z of[-3.6,0,3])part(new T.BoxGeometry(2.8,1,1),lam(0x1c1c1a),0,0.5,z,tr);tr.visible=false;scene.add(tr);traffic.truck=tr;}
const TPATH=[[-160,470,0],[-160,232,9],[-1300,232,14],[-1300,2,9],[-1250,0,6],[1100,0,0],[6000,0,0]];
/* the grid of trees around the camera: each 90 m cell may hold one tree, decided by a hash of the cell so it never changes */
function updTrees(){const T0=TREES;if(!T0.m)return;const cx=camera.position.x,cz=camera.position.z;if(Math.hypot(cx-T0.cx,cz-T0.cz)<1200)return;T0.cx=cx;T0.cz=cz;
  const st=90,Rr=q0==='low'?3600:5200,hs=(i,j,k)=>{const v=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453;return v-Math.floor(v);};let n=0;const d=T0.d,c=T0.c;
  for(let j=Math.floor((cz-Rr)/st);j<=Math.ceil((cz+Rr)/st)&&n<T0.n;j++)for(let i=Math.floor((cx-Rr)/st);i<=Math.ceil((cx+Rr)/st)&&n<T0.n;i++){
    const x=(i+hs(i,j,1))*st,z=(j+hs(i,j,2))*st;if((x-cx)**2+(z-cz)**2>Rr*Rr)continue;
    const forest=0.5+0.5*Math.sin(x/1700+Math.sin(z/1300)*2.2)*Math.sin(z/2100+Math.sin(x/1500)*1.7);const fz=sstep(forest,0.52,0.78);let p=theatre0==='nordic'?0.12+fz*0.85:theatre0==='north'?0.04+fz*0.95:theatre0==='far'?0.03+fz*0.7:theatre0==='israel'?0.03+fz*0.85:0.02+fz*0.15;
    if(hs(i,j,3)>p)continue;const y=terrainH(x,z);if(y<2||R.isWater(x,z)||(Math.abs(z)<400&&Math.abs(x)<1600)||Math.hypot(x+150,z-380)<900||(theatre0==='north'&&y>1500)||(theatre0==='nordic'&&y>(R.THEATRE.snow||700)*0.8))continue;
    if(theatre0==='israel'){const q=isrCol(x,z,y,0.5);if(q[1]<q[0]*0.8&&hs(i,j,4)>0.15)continue;}
    const desert=theatre0==='south'||theatre0==='israel'&&y<0,h=desert?2.5+hs(i,j,5)*2:8+hs(i,j,5)*9;d.position.set(x,y+h*0.5,z);d.scale.set(h*(desert?0.9:0.5),h*(desert?0.32:0.62),h*(desert?0.9:0.5));d.rotation.set(0,hs(i,j,6)*7,0);d.updateMatrix();T0.m.setMatrixAt(n,d.matrix);
    const g=hs(i,j,7)*0.06;c.setRGB(desert?0.4:0.13+g,desert?0.4:0.2+g,desert?0.26:0.09+g*0.5);T0.m.setColorAt(n,c);n++;}
  T0.m.count=n;T0.m.instanceMatrix.needsUpdate=true;if(T0.m.instanceColor)T0.m.instanceColor.needsUpdate=true;}
function updBase(dt){updTrees();const B=baseLife;if(seaNorm){seaNorm.offset.x+=dt*0.004;seaNorm.offset.y+=dt*0.0025;}if(!B.rad)return;B.rad.rotation.y+=dt*1.6;
  const w=W&&W.wind;B.sock.rotation.y=w?Math.atan2(w.z,-w.x)+Math.PI:clock*0.05%7;B.sock.children[0].rotation.z=w?0.0:-0.9+Math.sin(clock*0.7)*0.1;
  for(const c of B.cars){const P=c.path;let L=0;const seg=P.map((a,i)=>{const b=P[(i+1)%P.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);L+=l;return l;});c.s=(c.s+c.sp*dt)%L;let s=c.s,i=0;while(s>seg[i]){s-=seg[i];i++;}
    const a=P[i],b=P[(i+1)%P.length],t=s/seg[i],x=a[0]+(b[0]-a[0])*t,z=a[1]+(b[1]-a[1])*t;c.m.position.set(x,BY+0.3,z);c.m.rotation.y=Math.atan2(-(b[0]-a[0]),-(b[1]-a[1]));}}
function updTraffic(dt){if(!W||state==='replay'||eco){if(traffic.jet)traffic.jet.visible=false;return;}
  if(!traffic.jet){traffic.jet=buildF16();scene.add(traffic.jet);}const j=traffic.jet,y0=SITES.base.h,tk=traffic.truck,pl=W.player;if(traffic.w!==W){traffic.w=W;traffic.t=190;}
  /* it gives way: it does not enter the runway area while the player is on the ground near the threshold */
  {const c0=traffic.t%300,busy=pl.onGround&&Math.abs(pl.pos.x+1300)<420&&Math.abs(pl.pos.z)<270;if(!(busy&&c0>95&&c0<170))traffic.t+=Math.max(dt,0);}const cyc=traffic.t%300;
  let t=cyc,vis=true,x=0,z=0,y=y0+1.9,hd=0,pitch=0;
  const legs=[];for(let i=0;i<4;i++){const a=TPATH[i],b=TPATH[i+1],d=Math.hypot(b[0]-a[0],b[1]-a[1]);legs.push({a,b,d,T:d/b[2]});}
  let done=false;for(const L of legs){if(t<L.T){const k=t/L.T;x=lerp(L.a[0],L.b[0],k);z=lerp(L.a[1],L.b[1],k);hd=Math.atan2(L.b[0]-L.a[0],-(L.b[1]-L.a[1]));done=true;break;}t-=L.T;}
  if(!done){if(t<8){x=-1250;z=0;hd=Math.PI/2;}else{const u2=t-8,run=Math.min(u2,26),sx=0.5*4.2*run*run+(u2>26?109*(u2-26):0);x=-1250+sx;z=0;hd=Math.PI/2;if(u2>24){const c=u2-24;y=y0+1.9+c*c*1.6;pitch=Math.min(0.28,c*0.07);}if(x>9000)vis=false;}}
  j.visible=vis&&Math.hypot(x-camera.position.x,z-camera.position.z)<9000;j.position.set(x,y,z);headE.set(pitch,-hd,0,'YXZ');j.quaternion.setFromEuler(headE);j.userData.gear.visible=y<y0+40;for(const f of j.userData.ab)f.visible=!done&&t>8&&y<y0+900;
  const a=clock*0.045,tx=-200+Math.cos(a)*300,tz=372+Math.sin(a)*95;tk.visible=Math.hypot(tx-camera.position.x,tz-camera.position.z)<4000;tk.position.set(tx,y0+0.35,tz);tk.rotation.y=Math.atan2(-(-Math.sin(a)*300),-(Math.cos(a)*95));}
const dchute=new T.Group();{const g=new T.ConeGeometry(2.2,2.6,12,1,true);g.rotateX(-Math.PI/2);part(g,new T.MeshLambertMaterial({color:0xe8e2d0,side:T.DoubleSide}),0,0.6,13,dchute);part(new T.CylinderGeometry(0.03,0.03,6,4),lam(0xd0d0d0),0,0.6,9,dchute).rotation.x=Math.PI/2;dchute.visible=false;scene.add(dchute);}
/* ejection seat and parachute */
const chute=new T.Group();{const g=new T.SphereGeometry(3.4,14,8,0,Math.PI*2,0,Math.PI/2);chute.userData.can=part(g,new T.MeshLambertMaterial({color:0xe8e2d0,side:T.DoubleSide}),0,6.5,0,chute);part(new T.BoxGeometry(0.5,1.1,0.5),lam(0x3c4a36),0,0,0,chute);
  for(const[x,z]of[[2.6,0],[-2.6,0],[0,2.6],[0,-2.6]]){const l=part(new T.CylinderGeometry(0.02,0.02,6.6,4),lam(0xd0d0d0),x/2,3.4,z/2,chute);l.rotation.z=-Math.atan2(x,6.5);l.rotation.x=Math.atan2(z,6.5);}chute.visible=false;scene.add(chute);}
function updChute(dt){if(!chute.visible||dt<=0)return;const c=chute.userData.sim;if(!c)return;c.t+=dt;const open=clamp((c.t-1.2)/1.5,0,1);
  if(open<=0){c.vel.y-=9.8*dt;c.vel.x-=c.vel.x*0.3*dt;c.vel.z-=c.vel.z*0.3*dt;}else{const kk=Math.min(1,dt*(0.6+open*1.4));c.vel.x-=c.vel.x*kk;c.vel.z-=c.vel.z*kk;c.vel.y+=(-6.5-c.vel.y)*kk;}
  c.pos.x+=c.vel.x*dt;c.pos.y+=c.vel.y*dt;c.pos.z+=c.vel.z*dt;const gh=terrainH(c.pos.x,c.pos.z)+0.6;if(c.pos.y<gh){c.pos.y=gh;c.vel.x=c.vel.y=c.vel.z=0;}
  chute.position.set(c.pos.x,c.pos.y,c.pos.z);chute.userData.can.scale.set(0.15+0.85*open,0.3+0.7*open,0.15+0.85*open);chute.userData.can.visible=c.pos.y>gh+0.1||open<1;}
/* ---------- dynamic objects ---------- */
let rec=[],recObj=[],recEv=[],recT=0,cvMesh=null;
const ckKind=t=>t==='F35C'?'F35I':t;let cockpit=buildCockpit('F15I');scene.add(cockpit);
const dyn=new T.Group();scene.add(dyn);let pMesh,meshOf=new Map(),camQ=new T.Quaternion(),mslGeo,bombGeo;
{mslGeo=new T.CylinderGeometry(0.11,0.11,3.6,6);mslGeo.rotateX(Math.PI/2);bombGeo=new T.CylinderGeometry(0.3,0.3,4.2,8);bombGeo.rotateX(Math.PI/2);}
function newGame(start,preview){
  const net=!preview&&mpg.on,rnd0=Math.random;if(net)Math.random=mpg.rng(mpg.cfg.seed);
  const ilsL=!preview&&opts.mission==='train'&&opts.lesson==='ils';if(!preview){const want=ilsL?'night':opts.tod;if(tod!==want)setTOD(want);}
  try{W=new R.World({start,diff:opts.diff,plane:opts.plane,mission:preview?'strike':opts.mission,wx:ilsL?'fog':opts.wx,plan:preview?null:planGet(),civ:!preview&&opts.civ!=='off',lw:!preview&&opts.lw==='on',wxDyn:!preview&&opts.wxdyn==='on',bomb:opts.bomb,fail:!preview&&opts.fail==='on',foe:opts.foe,lesson:opts.lesson,fuelPct:+opts.fuelPct,tanks:+opts.tanks,aam:opts.aam,call:readPilot().call,wing:!preview&&opts.wing==='on',load:mpg.on?null:loadSum(opts.plane),atc:preview?'simple':opts.atc,awacs:opts.awacs,...(preview?{}:campOpts()),...(net?mpg.worldOpts():{})});}finally{Math.random=rnd0;}
  if(cockpit.userData.kind!==ckKind(W.plane.type)){scene.remove(cockpit);cockpit=buildCockpit(ckKind(W.plane.type));scene.add(cockpit);layout();}chute.visible=false;rec.length=0;recObj=[...W.air,...W.friends,...(W.carrier?[W.carrier]:[])];recEv=[];recT=0;kills.length=0;myW.length=0;ridN=0;while(dyn.children.length)dyn.remove(dyn.children[0]);meshOf=new Map();emitters.length=0;for(const q of P)q.on=false;
  pMesh=mkPlayer(W.plane.type);dyn.add(pMesh);cvMesh=null;if(W.carrier){cvMesh=buildCarrier();dyn.add(cvMesh);meshOf.set(W.carrier,cvMesh);}
  for(const m of W.migs){const g=m.type==='MiG-21'?buildJet({camo:'mig',nose:0x5b6166,scale:0.62}):buildF15HD({camo:'mig',scale:m.type==='Su-27'?1.05:0.88});g.userData.gear.visible=false;dyn.add(g);meshOf.set(m,g);}
  for(const d of W.drones){const g=mkDrone(d);dyn.add(g);meshOf.set(d,g);}for(const c of W.civs||[]){const g=buildCivJet();dyn.add(g);meshOf.set(c,g);}for(const h of W.helis||[]){const g=buildHelo(true);dyn.add(g);meshOf.set(h,g);}
  for(const g of W.ground){const m=buildGround(g);dyn.add(m);meshOf.set(g,m);}
  for(const g of W.troops||[]){const m=buildGround(g);dyn.add(m);meshOf.set(g,m);}if(W.cas)emitters.push({pos:{...W.cas.smoke},vel:v3(),until:clock+1e7,rate:0.22,t:0,mark:true});
  for(const k of W.friends){const m=k.type==='TANKER'?buildTanker():k.type==='HELO'?buildHelo():k.type==='LW'?buildLW():mkPlayer(k.model||W.plane.type);if(k.type!=='TANKER'&&k.type!=='HELO'&&k.type!=='LW'){m.userData.gear.visible=false;m.userData.wing=true;}dyn.add(m);meshOf.set(k,m);}
  if(!preview&&mpg.on)mpg.setup();
  look.panel=false;toastT=0;$('toast').dataset.on='';checkSig='';
  const p=W.player;camQ.set(p.q.x,p.q.y,p.q.z,p.q.w);timeAcc=1;simAcc=0;overT=0;gAcc=0;stick.x=stick.y=0;look.yaw=look.pitch=look.g=0;ap.on=false;lever=p.ctl.throttle;radioQ.length=0;radioT=0;$('radio').textContent='';
}
/* ================= input ================= */
const keys={},stick={x:0,y:0,r:0},touch={on:false,x:0,y:0,gun:false,cm:false,brk:false};let lever=0,trigG=false,trigP=false,safeT=-9;const tap={gun:false,pickle:false,cm:false},ap={on:false,alt:0,hdg:0},look={yaw:0,pitch:0,g:0,drag:false,id:null,px:0,py:0,panel:false};let toastT=0,checkSig='';
const WSEL=['AIM120','PYTHON','GUN','SPICE'];
let mapOn=false,mapBg=null,padlock=false,ejT=-9;
function act(a){if(!W||state!=='fly')return;const p=W.player;if(view===0&&!['view','mute','time','map'].includes(a))click(0.7);if(a==='ufc'){ufc.on=!ufc.on;ufcTick(0);beep(900,0.03);return;}rear.userT=performance.now();if(rear.act(a))return;
  if(a==='gear'||a==='flaps'||a==='arm'||a==='ardoor'||a==='rmode'||a==='rrng'||a==='rrngdn')W.sw(a);
  else if(a==='panel'){if(view===0)look.panel=!look.panel;}
  else if(a==='view')view^=1;
  else if(a==='eject'){if(W.ejected||!p.alive)return;if(clock-ejT<1.6){if(W.eject()){look.panel=false;mapOn=false;}}else{ejT=clock;toast('נטישה: לחץ שוב לאישור');beep(1400,0.1,0.08);}}
  else if(a.startsWith('w_')){W.wingCmd(a.slice(2));beep(1100,0.04);}
  else if(a==='wing'){const w=W.wing;if(!w){toast('אין מספר שתיים במשימה הזאת');return;}const nx=w.mode==='form'?'attack':w.mode==='attack'?'cover':'form';W.wingCmd(nx==='attack'&&!(W.w.sel==='SPICE'?W.gtgt:(W.lock||W.irTgt))?'cover':nx);beep(1100,0.04);}
  else if(a==='ecm'){W.sw('ecm');toast(W.ecm?'שיבוש פועל: האויב רואה אותך מקרוב יותר, וגם המכ"ם שלך קצר יותר':'שיבוש כבוי');}
  else if(a==='map'){mapOn=!mapOn;beep(800,0.03);}
  else if(a==='reset'){if(!W.resetFaults())toast('אין מערכת שאפשר לאפס');}
  else if(a==='mfdR'){mfdPageR=(mfdPageR+1)%MFDPR.length;beep(1100,0.03);}
  else if(a==='mfd'){mfdPage=(mfdPage+1)%MFDP.length;beep(1100,0.03);}
  else if(a==='padlock'){if(!padlock&&!(W.lock||W.irTgt)){toast('אין מטרה לעקוב אחריה. נעל מטרה קודם.');}else{padlock=!padlock;if(padlock){view=0;look.panel=false;}beep(1000,0.04);toast(padlock?'מבט נעול על המטרה':'מבט חופשי');}}
  else if(a==='nvg'){if(tod==='night'){setNVG(!nvg);beep(700,0.05);toast(nvg?'משקפת לילה פועלת':'משקפת לילה כבויה');}else toast('משקפת לילה מיועדת לטיסת לילה');}
  else if(a==='tgt'){tgpHold=null;W.cycleTarget();beep(1200,0.04);}
  else if(a==='unlock')W.unlock();
  else if(a==='wpn'){W.select(WSEL[(WSEL.indexOf(W.w.sel)+1)%4]);beep(900,0.04);}
  else if(a==='time'){if(mpg.on){toast('במשחק רשת אין האצת זמן');return;}timeAcc=timeAcc>=8?1:timeAcc*2;}
  else if(a==='mute'){muted=!muted;if(muted)hush();if(Snd.master)Snd.master.gain.value=muted?0:0.9;}
  else if(a==='wp')W.wp=(W.wp+1)%W.wps.length;
  else if(a==='smoke'){if(!W.fly){toast('עשן יש רק במטס');return;}W.player.smoke=!W.player.smoke;toast(W.player.smoke?'עשן: פועל':'עשן: כבוי');}
  else if(a==='form'){if(W.form&&!W.formLead&&!W.fly){const r=W.formEnd();W.formJoin(null);toast(r?`יצאת מהמבנה: בעמדה ${r.pct}% מהזמן, טעות ממוצעת ${r.avg} מ'`:'יצאת מהמבנה');return;}
    let b=null,bd=12000;for(const e of W.remotes||[]){if(!e.alive||e.side!==0)continue;const d=vdist(e.pos,p.pos);if(d<bd){bd=d;b=e;}}
    if(!b){toast('אין חבר קרוב להצטרף אליו (עד 12 ק"מ)');return;}W.formJoin(b,'wing');toast(`מספר שתיים של ${b.label||b.name}: כנף`);}
  else if(a==='formk'){if(!W.form||W.fly)return;W.formKind();toast('מבנה: '+R.FORM[W.form.kind].n);}
  else if(a==='ap'){if(ap.on)ap.on=false;else if(!p.onGround){ap.on=true;ap.alt=p.pos.y;ap.hdg=p.euler().hdg;}beep(ap.on?1100:600,0.06);}
  else if(a==='mic'){if(opts.voice==='off'){toast('פקודות קוליות כבויות. אפשר להפעיל בתפריט.');return;}listen();}
  else if(a==='wcam'){if(!camWpn()){toast('אין באוויר חימוש עם מצלמה');return;}wcam=!wpnOn(podTgt());toast(wcam?'מצלמת החימוש בתעל':W.podSees(podTgt())?'התעל חזר לפוד של המטוס':'התעל חזר לפוד של המטוס. המטרה רחוקה מדי לפוד או מוסתרת');}
  else if(a==='join'){if(!W.tanker){toast('אין מתדלק במשימה הזאת');return;}if(W.arJoin){W.arJoin=false;toast('התקרבות אוטומטית בוטלה');return;}if(p.onGround||W.ar.state==='contact')return;W.arJoin=true;toast('התקרבות אוטומטית למתדלק. הזזת המוט מבטלת.');}
  else if(a==='hook'){W.sw('hook');toast(p.hook?'וו בלימה למטה: ייתפס בכבל 300 מטר לפני סוף המסלול':'וו בלימה למעלה');}
  else if(a==='relight'){if(W.relight())toast('התנעה באוויר: המנוע מסתובב, כ-12 שניות');}
  else if(a==='jett'){if(W.jettison())buzz(60);else beep(220,0.15,0.06);}}
/* free look: drag on the view (mouse or a spare finger); it springs back when released */
const ray=new T.Raycaster(),rayV=new T.Vector2();
glc.addEventListener('pointerdown',e=>{if(state!=='fly'||view!==0)return;look.drag=true;look.id=e.pointerId;look.px=e.clientX;look.py=e.clientY;look.sx=e.clientX;look.sy=e.clientY;look.st=performance.now();try{glc.setPointerCapture(e.pointerId);}catch(_){}});
glc.addEventListener('pointermove',e=>{if(!look.drag||e.pointerId!==look.id)return;look.yaw=clamp(look.yaw+(e.clientX-look.px)*0.0045,-2.6,2.6);look.pitch=clamp(look.pitch-(e.clientY-look.py)*0.0045,-0.75,1.3);look.px=e.clientX;look.py=e.clientY;});
for(const ev of['pointerup','pointercancel'])glc.addEventListener(ev,e=>{if(e.pointerId!==look.id||!look.drag)return;look.drag=false;
  if(ev==='pointerup'&&Math.hypot(e.clientX-look.sx,e.clientY-look.sy)<9&&performance.now()-look.st<450){const r=glc.getBoundingClientRect();rayV.set((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height*2-1));
    ray.setFromCamera(rayV,camera);const h=ray.intersectObjects(cockpit.userData.hits,false)[0];if(h){doSwitch(h.object.userData.sw);buzz(12);}return;}
  /* looking well down at the panel holds the view there; looking back up releases it */
  if(!look.panel&&look.pitch<-0.36)look.panel=true;else if(look.panel&&look.pitch>(touchOn?-0.55:-0.3))look.panel=false;});
$('lookBack').onclick=()=>{look.panel=false;};$('formBtn').onclick=()=>act('form');$('lwBtn').onclick=()=>{$('lwBox').hidden=!$('lwBox').hidden;};for(const b of $('lwBox').querySelectorAll('button'))b.onclick=()=>{if(W&&W.lw)W.lw.order(b.dataset.lw,W);$('lwBox').hidden=true;click(0.8);};$('walkSkip').onclick=()=>{if(walk.on)walkEnd();};$('formKBtn').onclick=()=>act('formk');$('nvgBtn').onclick=()=>act('nvg');$('mapBtn').onclick=()=>act('map');$('ecmBtn').onclick=()=>act('ecm');$('wingBtn').onclick=()=>act('wing');$('padBtn').onclick=()=>act('padlock');$('hookBtn').onclick=()=>act('hook');$('micBtn').onclick=()=>{if(voice.busy)micStop();else listen();};$('joinBtn').onclick=()=>act('join');
$('bettyTest').onclick=()=>{Snd.init();if(Snd.ac&&Snd.ac.state==='suspended')Snd.ac.resume();Betty.load();const k=['pull','bingo','coll','msl'][(Betty.tn=(Betty.tn||0)+1)%4];setTimeout(()=>{delete Betty.last[k];if(!Betty.say(k,10,0))toast(opts.betty==='off'?'ההתרעות הקוליות כבויות':'הצליל עוד נטען, נסה שוב');},350);};$('doorBtn').onclick=()=>act('ardoor');{const hb=$('mfdHit');let st=null;hb.addEventListener('pointerdown',e=>{try{hb.setPointerCapture(e.pointerId);}catch(x){}st={x:e.clientX,y:e.clientY,mv:false};});
  hb.addEventListener('pointermove',e=>{if(!st)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;if(!st.mv&&Math.hypot(dx,dy)<8)return;if(!tgpR&&!pod.free&&!pod.trk&&mfdPage!==4)return;st.mv=true;podSlew(dx,dy,mfdR?mfdR.s:200);st.x=e.clientX;st.y=e.clientY;});
  hb.addEventListener('pointerup',e=>{if(st&&!st.mv){const r=hb.getBoundingClientRect(),S2=sar.rect;
      /* on the SAR page: the tab strip changes page, the title shoots a new picture (or changes scale), the picture designates */
      if(mfdPage===5&&S2&&e.clientY<r.bottom-16*u){const lx=e.clientX-r.left+mfdR.x,ly=e.clientY-r.top+mfdR.y;if(ly<S2.y){if(e.clientX-r.left<r.width/2){sar.zi=(sar.zi+1)%SARZ.length;}sar.busy=performance.now()/1000+1.6;sar.img=null;}else sarTap(clamp((lx-S2.x)/S2.m,0,1),clamp((ly-S2.y)/S2.m,0,1));}
      else if(mfdPage===5&&!sar.img&&e.clientY<r.bottom-16*u)sar.busy=performance.now()/1000+1.6;else act('mfd');}st=null;});hb.addEventListener('pointercancel',()=>{st=null;});}
$('mfdHitR').onclick=()=>act('mfdR');$('mfdBtnR').onclick=()=>act('mfdR');
for(const b of $('podBar').querySelectorAll('button'))b.addEventListener('click',()=>podAct(b.dataset.pod));$('mfdBtn').onclick=()=>act('mfd');$('panelBtn').onclick=()=>act('panel');$('resetBtn').onclick=()=>act('reset');$('tiltBtn').onclick=()=>{if(!tilt.on)tiltOn(true);tilt.p0=tilt.pit??null;toast('הטיה: המצב הנוכחי הוא עכשיו "ישר"');};
$('wcamBtn').onclick=()=>act('wcam');$('smokeBtn').onclick=()=>act('smoke');$('relightBtn').onclick=()=>act('relight');
addEventListener('keydown',e=>{
  if(state==='photo'&&(e.code==='Escape'||e.code==='KeyP')){endPhoto();return;}
  if(state==='pause'&&(e.code==='Escape'||e.code==='KeyP')){resume();return;}
  if(state!=='fly')return;
  if(/^(Space|Arrow|Tab|Enter|Backspace|F4)/.test(e.code))e.preventDefault();
  keys[e.code]=true;if(e.repeat)return;if(e.code==='Backquote'&&mpg.on){mpVoice.key(true);return;}if(e.code==='F2'&&mpg.on){e.preventDefault();$('quickBox').hidden=!$('quickBox').hidden;return;}if(e.code==='Quote')tap.ch=true;if(mpg.on&&!$('quickBox').hidden&&/^Digit\d$/.test(e.code)){mpg.quick((+e.code[5]+9)%10);return;}if(e.code==='Space')tap.gun=true;if(e.code==='Enter'||e.code==='NumpadEnter')tap.pickle=true;if(e.code==='KeyC')tap.cm=true;if(e.code==='Quote'&&!mpg.on)tap.ch=true;
  const m={KeyG:'gear',KeyL:'flaps',KeyV:'view',KeyT:'tgt',KeyU:'unlock',KeyO:'time',KeyM:'arm',Digit0:'mute',KeyN:'wp',KeyH:'ap',KeyJ:'jett',KeyK:'ardoor',KeyY:'rmode',Period:'rrng',Comma:'rrngdn',Digit5:'ecm',Digit7:'w_attack',Digit8:'w_cover',Digit9:'w_form',KeyX:'panel',KeyI:'nvg',Tab:'map',KeyZ:'padlock',Backspace:'eject',Digit6:'hook',F4:'ufc',Semicolon:'relight',Backslash:'join',BracketLeft:'mic',BracketRight:'mfd',Slash:'wcam',Minus:'smoke'}[e.code];
  if(m)act(m);else if(/^Digit[1-4]$/.test(e.code)){W.select(WSEL[+e.code[5]-1]);beep(900,0.04);}
  else if(e.code==='Escape'||e.code==='KeyP')pause();});
addEventListener('keyup',e=>{keys[e.code]=false;if(e.code==='Backquote'&&MP.micOn)mpVoice.key(false);});
let startedAt=0;
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;if(state==='fly'&&!touchOn&&performance.now()-startedAt>1500)pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='fly'&&performance.now()-startedAt>2500)pause();});
const gpPrev=[];let padUsed=false;
/* the Android app's WebView has no gamepad API, so the app passes the controller's sticks and buttons in here, laid out like a standard pad */
const natPad={t:-1e9,axes:[0,0,0,0],b:[]};window.__hfPad=(lx,ly,rx,ry,lt,rt,mask)=>{natPad.t=performance.now();natPad.axes=[lx,ly,rx,ry];natPad.b=Array.from({length:16},(_,i)=>({value:i===6?lt:i===7?rt:(mask>>i)&1}));};
function readPad(dt){let gp=null;try{const l=navigator.getGamepads?navigator.getGamepads():[];for(const g of l)if(g&&g.connected){gp=g;break;}}catch(e){}
  if(!gp&&performance.now()-natPad.t<4000)gp={axes:natPad.axes,buttons:natPad.b,mapping:'standard',connected:true};if(!gp)return null;
  {const b0=i=>gp.buttons[i]&&gp.buttons[i].value>0.5,h=i=>{const on=b0(i),was=gpPrev[i];gpPrev[i]=on;return on&&!was;};
    if(state==='menu'||state==='debrief'||state==='pause'){const go=h(9),a=h(0);if(state==='menu'&&go&&!$('menu').hidden){const sb=['startRwy','startAir'].map($).find(x=>!x.hidden);if(sb)sb.click();}else if(state==='pause'&&(go||a))resume();else if(state==='debrief'&&go)$('again').click();return null;}}
  const dz=v=>{const a=Math.abs(v);return a<0.1?0:Math.sign(v)*Math.pow((a-0.1)/0.9,1.5);},b=i=>gp.buttons[i]?gp.buttons[i].value:0,std=gp.mapping==='standard';
  const hit=i=>{const on=b(i)>0.5,was=gpPrev[i];gpPrev[i]=on;return on&&!was;};
  if(hit(2))act('tgt');if(hit(3))act('wpn');
  if(hit(0))tap.pickle=true;
  if(std){lever=clamp(lever+(b(7)-b(6))*0.6*dt,0,1.3);if(hit(10))act('hook');if(hit(11))act('padlock');if(hit(14))act('view');if(hit(15))act('arm');if(hit(12))act('gear');if(hit(13))act('flaps');if(hit(8))act('time');if(hit(9)){pause();return null;}}
  /* right stick looks around in the air and steers the nose wheel on the ground */
  return{x:dz(gp.axes[0]||0),y:dz(gp.axes[1]||0),lx:std?dz(gp.axes[2]||0):0,ly:std?dz(gp.axes[3]||0):0,gun:b(std?5:1)>0.5,cm:std&&b(1)>0.5,brk:std&&b(4)>0.5};}
function readInput(dt){const pad=readXR(dt)||readPad(dt);if(state!=='fly')return;if(xr.on&&pad)padUsed=true;
  const k=keys,tx=(k.ArrowRight||k.KeyD?1:0)-(k.ArrowLeft||k.KeyA?1:0),ty=(k.ArrowDown||k.KeyS?1:0)-(k.ArrowUp||k.KeyW?1:0),tr=(k.KeyE?1:0)-(k.KeyQ?1:0);
  const ap=(c,t)=>{const rate=(t===0?5:3.2)*dt;return Math.abs(t-c)<rate?t:c+Math.sign(t-c)*rate;};
  if(tx||ty||tr)padUsed=false;else if(pad&&(pad.x||pad.y))padUsed=true;
  if(pad&&!look.drag&&(pad.lx||pad.ly)&&!W.player.onGround){look.yaw+=(pad.lx*2.3-look.yaw)*Math.min(1,dt*8);look.pitch+=(-pad.ly*1.0-look.pitch)*Math.min(1,dt*8);look.pad=true;}else look.pad=false;
  if(padUsed&&pad){stick.x=pad.x;stick.y=pad.y;stick.r=W.player.onGround?pad.lx:0;}
  else{if(opts.tilt==='on'&&tilt.ok&&!touch.held){stick.x=tilt.x;stick.y=tilt.y;stick.tilt=true;}else if(touch.on){stick.x=touch.x;stick.y=touch.y;}else{stick.x=ap(stick.x,tx);stick.y=ap(stick.y,ty);}stick.r=ap(stick.r,tr);}
  /* on the ground, left and right on the stick (touch, tilt or arrow keys) steer the nose wheel when no rudder is given */
  if(W.player.onGround&&!tr&&!(padUsed&&pad))stick.r=stick.x;
  const up=k.ShiftLeft||k.ShiftRight||k.Equal||k.KeyR,dn=k.Minus||k.KeyF;
  if(up)lever=Math.min(1.3,lever+0.55*dt);if(dn)lever=Math.max(0,lever-0.55*dt);
  if(W.ejected){stick.x=stick.y=stick.r=0;return;}
  if(W.arJoin&&(Math.abs(stick.x)>0.35||Math.abs(stick.y)>0.35)){W.arJoin=false;toast('התקרבות אוטומטית בוטלה');}if(W.arJoin){lever=W.player.ctl.throttle;trigG=trigP=false;return;}
  const cv=opts.tilt==='on'&&tilt.ok&&!touch.held&&!(padUsed&&pad)?tcurve:curve,c=W.player.ctl;c.roll=cv(stick.x);c.pitch=cv(stick.y)*(opts.inv==='on'?-1:1);c.yaw=stick.r;c.throttle=lever;c.brake=!!k.KeyB||touch.brk||!!(pad&&pad.brk);
  if(ap.on){if(Math.abs(stick.x)>0.25||Math.abs(stick.y)>0.25||W.player.onGround){ap.on=false;beep(600,0.06);}
    else R.apSteer(W.player,vnorm(v3(Math.sin(ap.hdg),clamp((ap.alt-W.player.pos.y)/1500,-0.2,0.2),-Math.cos(ap.hdg))),0.45);}
  trigG=!!k.Space||touch.gun||tap.gun||!!(pad&&pad.gun);trigP=!!k.Enter||!!k.NumpadEnter||tap.pickle;
  const fH=!!k.KeyC||touch.cm||tap.cm,cH=!!k.Quote||touch.ch||tap.ch,pH=!!(pad&&pad.cm);W.cmHeld=fH||cH||pH;W.cmKind=pH||(fH&&cH)?undefined:fH?'flare':'chaff';}
/* iPhone Safari ignores "user-scalable=no": a quick second tap or a pinch zooms the page in, and in a full-screen game there is no way back.
   Block the gestures, swallow the second tap of a double tap (re-sending it as a click so the button still works), and if the page did zoom, snap it back. */
{let lastT=0;const vm=document.querySelector('meta[name=viewport]');
  for(const ev of['gesturestart','gesturechange','gestureend'])document.addEventListener(ev,e=>e.preventDefault(),{passive:false});
  document.addEventListener('touchend',e=>{const now=e.timeStamp;if(now-lastT<350&&e.changedTouches.length===1){const t=e.target;if(!(t.closest&&t.closest('input,textarea,select'))){e.preventDefault();if(t.closest&&t.closest('button,a,[data-opt]')&&!(t.closest('#touch')))t.closest('button,a,[data-opt]').click();}}lastT=now;},{passive:false});
  document.addEventListener('dblclick',e=>e.preventDefault(),{passive:false});
  const unzoom=()=>{if(!window.visualViewport||visualViewport.scale<=1.01||!vm)return;const c=vm.content;vm.content=c.replace(/maximum-scale=[\d.]+/,'maximum-scale=1.01');requestAnimationFrame(()=>{vm.content=c;});};
  if(window.visualViewport)visualViewport.addEventListener('resize',()=>setTimeout(unzoom,120));}
/* tilt to fly: the phone is the stick. Roll it like a wheel, tip the top edge towards you to pull. */
const tilt={ok:false,on:false,x:0,y:0,p0:null};
function onTilt(e){if(e.beta==null||e.gamma==null)return;const b=e.beta*D2R,g=e.gamma*D2R,ux=-Math.cos(b)*Math.sin(g),uy=Math.sin(b),uz=Math.cos(b)*Math.cos(g);
  const a=(((screen.orientation&&screen.orientation.angle)||window.orientation||0)+360)%360;let sx=ux,sy=uy;if(a===90){sx=-uy;sy=ux;}else if(a===270){sx=uy;sy=-ux;}else if(a===180){sx=-ux;sy=-uy;}
  const roll=-Math.atan2(sx,Math.hypot(sy,uz)),pit=Math.atan2(uz,sy);if(tilt.p0==null)tilt.p0=pit;tilt.ok=true;tilt.seen=performance.now();tilt.pit=pit;
  /* gentler than before: full stick at 45 degrees of roll and 32 of pitch, a wider dead zone, and smoothing so hand tremor and sensor noise do not reach the stick */
  const dz=v=>Math.abs(v)<0.1?0:(v-Math.sign(v)*0.1)/0.9,rx=dz(clamp(roll/(45*D2R),-1,1)),ry=dz(clamp((pit-tilt.p0)/(32*D2R),-1,1));
  tilt.x+=(rx-tilt.x)*0.25;tilt.y+=(ry-tilt.y)*0.25;}
function tiltOn(ask){const add=()=>{if(!tilt.on){tilt.on=true;window.addEventListener('deviceorientation',onTilt);}};
  try{const D=window.DeviceOrientationEvent;if(D&&typeof D.requestPermission==='function'){if(ask)D.requestPermission().then(r=>{if(r==='granted')add();else{opts.tilt='off';applyOpts();}}).catch(()=>{});}else add();}catch(e){}}
const curve=v=>Math.sign(v)*Math.pow(Math.abs(v),{low:2.2,normal:1.6,high:1.1}[opts.sens]||1.6);
/* the tilt range is already wide, so its curve is milder than the touch stick's */
const tcurve=v=>Math.sign(v)*Math.pow(Math.abs(v),{low:1.6,normal:1.3,high:1}[opts.sens]||1.3);
/* touch controls */
{const tz=$('touch'),coarse=matchMedia('(pointer:coarse)').matches;if(coarse)tz.dataset.on='1';
  const st=$('tStick'),kn=$('tKnob'),th=$('tThr'),tk=$('tThrK');
  const mv=e=>{const r=st.getBoundingClientRect(),x=clamp((e.clientX-r.left)/r.width*2-1,-1,1),y=clamp((e.clientY-r.top)/r.height*2-1,-1,1);touch.on=true;touch.held=true;touch.x=x;touch.y=y;kn.style.transform=`translate(${x*30}px,${y*30}px) rotate(${x*14}deg) scale(${1-Math.abs(y)*0.06})`;};
  st.addEventListener('pointerdown',e=>{st.setPointerCapture(e.pointerId);mv(e);});st.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='touch')mv(e);});
  const end=()=>{touch.held=false;touch.x=touch.y=0;kn.style.transform='';};st.addEventListener('pointerup',end);st.addEventListener('pointercancel',end);st.addEventListener('lostpointercapture',end);
  const tm=e=>{const r=th.getBoundingClientRect(),v=clamp(1-(e.clientY-r.top)/r.height,0,1);let L=v*1.3;if(lever<=1&&L>1&&L<1.06)L=1;lever=L;};
  th.addEventListener('pointerdown',e=>{th.setPointerCapture(e.pointerId);tm(e);});th.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType==='touch')tm(e);});
  setInterval(()=>{tk.style.bottom=(lever/1.3*100)+'%';const ab=lever>1.001?'1':'';if(tk.dataset.ab!==ab)tk.dataset.ab=ab;},100);
  for(const b of tz.querySelectorAll('button')){const a=b.dataset.a;
    /* pointerdown, not click: a second finger does not produce a click while the first one holds the stick */
    const hold=a==='gun'||a==='cm'||a==='ch'||a==='brk';
    b.addEventListener('pointerdown',e=>{e.preventDefault();b.dataset.down='1';buzz(12);if(hold)touch[a]=true;else if(a==='pickle')tap.pickle=true;else if(a==='pause')pause();else act(a);});
    for(const ev of['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>{b.dataset.down='';if(hold)touch[a]=false;});
    b.addEventListener('contextmenu',e=>e.preventDefault());}}
let buzzT=0;function buzz(p){try{if(touchOn&&navigator.vibrate&&!muted)navigator.vibrate(p);}catch(e){}}
/* ================= audio ================= */
const Snd={ac:null,master:null,
  init(){if(this.ac)return;try{const A=window.AudioContext||window.webkitAudioContext;const ac=this.ac=new A();this.master=ac.createGain();this.master.gain.value=muted?0:0.9;this.master.connect(ac.destination);
      const buf=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate),d=buf.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;this.noise=buf;
      const mk=(type,f,q)=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;const fl=ac.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q||0.7;const g=ac.createGain();g.gain.value=0;s.connect(fl);fl.connect(g);g.connect(this.master);s.start();return{fl,g};};
      this.eng=mk('lowpass',300);this.rain=mk('highpass',3800,0.4);this.hiss=mk('bandpass',2100,1.6);{const w1=ac.createOscillator(),w2=ac.createOscillator(),wg=ac.createGain();w1.type='sine';w2.type='sine';wg.gain.value=0;w1.connect(wg);w2.connect(wg);wg.connect(this.master);w1.start();w2.start();this.whine={a:w1,b:w2,g:wg};}this.wind=mk('bandpass',1200,0.5);this.gun=mk('lowpass',900);
      /* a jet's roar is rumble more than hiss: brown noise for the core, sparse pops for the afterburner crackle, a buzz-saw at the fan blade rate */
      const mkBuf=(fill)=>{const b=ac.createBuffer(1,ac.sampleRate*3,ac.sampleRate);fill(b.getChannelData(0),ac.sampleRate);return b;},
        brown=mkBuf(d=>{let x=0;for(let i=0;i<d.length;i++){x=(x+0.02*(Math.random()*2-1))/1.02;d[i]=x*3.5;}}),
        crack=mkBuf((d,sr)=>{for(let k=0;k<3*70;k++){const at=Math.random()*d.length|0,len=(0.004+Math.random()*0.03)*sr|0,a=0.3+Math.random()*0.7;for(let i=0;i<len&&at+i<d.length;i++)d[at+i]+=(Math.random()*2-1)*a*Math.exp(-i/len*4);}}),
        loop=(buf,type,f,q)=>{const s=ac.createBufferSource();s.buffer=buf;s.loop=true;s.playbackRate.value=0.9+Math.random()*0.2;const fl=ac.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q||0.7;const g=ac.createGain();g.gain.value=0;s.connect(fl);fl.connect(g);g.connect(this.master);s.start();return{s,fl,g};};
      this.roar=loop(brown,'lowpass',260);this.cwind=loop(brown,'lowpass',140,0.9);this.crack=loop(crack,'bandpass',950,0.8);this.stat=loop(buf,'bandpass',1900,1.2);
      {const o=ac.createOscillator(),f=ac.createBiquadFilter(),g=ac.createGain();o.type='sawtooth';o.frequency.value=900;f.type='bandpass';f.Q.value=5;f.frequency.value=900;g.gain.value=0;o.connect(f);f.connect(g);g.connect(this.master);o.start();this.saw={o,f,g};}
      const o=ac.createOscillator();o.type='sawtooth';o.frequency.value=480;const lf=ac.createOscillator();lf.frequency.value=28;const lg=ac.createGain();lg.gain.value=60;lf.connect(lg);lg.connect(o.frequency);this.tone=ac.createGain();this.tone.gain.value=0;o.connect(this.tone);this.tone.connect(this.master);o.start();lf.start();
    }catch(e){this.ac=null;}},
  set(n,v,t){if(this.ac)n.setTargetAtTime(v,this.ac.currentTime,t||0.1);},
  boom(vol){if(!this.ac)return;const ac=this.ac,s=ac.createBufferSource();s.buffer=this.noise;const f=ac.createBiquadFilter();f.type='lowpass';f.frequency.value=260;const g=ac.createGain();g.gain.setValueAtTime(vol,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+1.6);s.connect(f);f.connect(g);g.connect(this.master);s.start();s.stop(ac.currentTime+1.7);},
  whoosh(){if(!this.ac)return;const ac=this.ac,s=ac.createBufferSource();s.buffer=this.noise;const f=ac.createBiquadFilter();f.type='bandpass';f.frequency.setValueAtTime(2400,ac.currentTime);f.frequency.exponentialRampToValueAtTime(300,ac.currentTime+1.3);const g=ac.createGain();g.gain.setValueAtTime(0.5,ac.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ac.currentTime+1.4);s.connect(f);f.connect(g);g.connect(this.master);s.start();s.stop(ac.currentTime+1.5);}};
/* the cockpit, heard from inside the helmet: a switch's click, the breath in the mask through the oxygen regulator */
function nburst(at,dur,type,f,q,vol,att,mod){const ac=Snd.ac,s=ac.createBufferSource();s.buffer=Snd.noise;s.playbackRate.value=0.8+Math.random()*0.4;const fl=ac.createBiquadFilter();fl.type=type;fl.frequency.value=f;fl.Q.value=q;const g=ac.createGain();
  g.gain.setValueAtTime(0.0001,at);g.gain.linearRampToValueAtTime(vol,at+(att||0.005));g.gain.setValueAtTime(vol,at+Math.max(att||0.005,dur*0.6));g.gain.exponentialRampToValueAtTime(0.0001,at+dur);
  if(mod){const o=ac.createOscillator(),og=ac.createGain();o.frequency.value=mod;og.gain.value=vol*0.6;o.connect(og);og.connect(g.gain);o.start(at);o.stop(at+dur);}
  s.connect(fl);fl.connect(g);g.connect(Snd.master);s.start(at,Math.random()*1.5);s.stop(at+dur+0.05);}
function click(v){if(!Snd.ac||opts.breath==='off'&&!v)return;const t=Snd.ac.currentTime,k=v||1;nburst(t,0.012,'highpass',2600,0.8,0.09*k);nburst(t,0.03,'lowpass',180,0.7,0.05*k);}
const breath={t:0,ph:0};
function updBreath(dt,p,fly){if(!Snd.ac||!fly||opts.breath==='off'||view!==0||muted)return;const g=Math.max(1,p.g||1),stress=(W.mwarn?1:0)+(W.threats&&W.threats.some(t=>t.lvl>=2)?0.5:0);
  const ac=Snd.ac;if(ac.currentTime<breath.t)return;const at=ac.currentTime+0.02;
  /* above 5.5 g the pilot strains against the g: a held breath, then a quick hard exhale and a gasp, every few seconds */
  if(g>5.5){breath.ph=0;nburst(at,0.16,'bandpass',520,1.1,0.05,0.01);nburst(at,0.12,'lowpass',260,0.9,0.05);nburst(at+0.2,0.22,'bandpass',1500,1.4,0.04,0.02);breath.t=at+2.2+Math.random()*0.7;return;}
  const rate=clamp(0.24+0.05*(g-1)+0.22*stress,0.22,0.7),per=1/rate;
  if(breath.ph===0){nburst(at,0.02,'highpass',3200,0.6,0.025);nburst(at+0.01,per*0.32,'bandpass',1150,1.3,0.022+0.006*stress,0.12);breath.ph=1;breath.t=at+per*0.38;}
  else{nburst(at,per*0.45,'bandpass',620,1.0,0.018+0.005*stress,0.08,17);breath.ph=0;breath.t=at+per*0.62;}}
function beep(f,d,v,type){const ac=Snd.ac;if(!ac)return;const o=ac.createOscillator(),g=ac.createGain();o.type=type||'square';o.frequency.value=f;g.gain.value=v||0.07;o.connect(g);g.connect(Snd.master);o.start();o.stop(ac.currentTime+d);}
let rwrT=0,warnT=0,gunSnd=0;
/*@VO@*/
/*@NET@*/
/*@UFC@*/
/*@MAINT@*/
/* cockpit voice warnings: one clip at a time, a more urgent one cuts in; each warning has its own repeat interval */
const Betty={buf:{},src:null,pri:0,last:{},ready:false,
  load(){if(this.ready||!Snd.ac)return;this.ready=true;for(const k in VO_SRC){try{const b64=VO_SRC[k].split(',')[1],bin=atob(b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
    const pr=Snd.ac.decodeAudioData(u.buffer,d=>{this.buf[k]=d;},()=>{});if(pr&&pr.catch)pr.catch(()=>{});}catch(e){}}},
  has(k){return opts.betty!=='off'&&!!this.buf[k];},
  say(k,pri,every){if(!this.has(k))return false;if(clock-(this.last[k]??-1e9)<every)return true;if(this.src&&this.pri>pri)return true;
    try{if(this.src){this.src.onended=null;this.src.stop();}}catch(e){}const ac=Snd.ac,s=ac.createBufferSource(),g=ac.createGain();s.buffer=this.buf[k];g.gain.value=0.9;s.connect(g);g.connect(Snd.master);s.start();
    this.src=s;this.pri=pri;this.last[k]=clock;s.onended=()=>{if(this.src===s){this.src=null;this.pri=0;}};return true;},
  stop(){try{if(this.src){this.src.onended=null;this.src.stop();}}catch(e){}this.src=null;this.pri=0;}};
/* mid-air collision: closest approach with any other aircraft inside 4 s and 35 m, while closing fast */
function collisionRisk(p){const L=[...W.air,...W.friends,...(W.remotes||[])];
  for(const o of L){if(!o||o===p||o.alive===false||!o.pos||!o.vel)continue;if(W.tanker&&o===W.tanker&&(W.ar.state==='contact'||W.arJoin))continue;
    const r=vsub(o.pos,p.pos),v=vsub(o.vel,p.vel),vv=vdot(v,v);if(vv<64)continue;const t=-vdot(r,v)/vv;if(t<0||t>4)continue;const m=vlen(vadd(r,vmul(v,t)));if(m<(o===W.tanker?45:35))return true;}
  return false;}
function updAudio(dt){if(!Snd.ac||!W)return;const p=W.player,fly=state==='fly'&&p.alive;
  const rpm=p.rpm.reduce((a,b)=>a+b,0)/p.nEng,spin=Math.max(rpm,W.sys.jfs*0.25);
  Snd.set(Snd.eng.g.gain,fly?(0.03+0.07*Math.min(p.eng,1)+(p.eng>1?0.12:0))*(view?1:0.7)*(Voice.busy?0.45:1)*Math.min(1,spin*1.2):0);
  {/* roar, afterburner crackle and the fan buzz-saw; inside the cockpit the canopy takes off the top end */
    const mil=Math.min(p.eng,1),ab=clamp((p.eng-1)/0.3,0,1)*(p.rpm.some(r=>r>=0.98)?1:0),vk=view?1:0.6,vb=Voice.busy?0.5:1,sp=Math.min(1,spin*1.2);
    Snd.set(Snd.roar.g.gain,fly?(0.05+0.13*mil+0.3*ab)*vk*vb*sp:0,0.15);Snd.set(Snd.roar.fl.frequency,(view?1:0.7)*(120+300*mil+220*ab)*(0.4+0.6*spin));
    Snd.set(Snd.crack.g.gain,fly?ab*(view?0.5:0.16)*vb:0,0.2);Snd.set(Snd.crack.fl.frequency,view?1100:600);
    const bp=(W.plane.type==='F16I'||/^F35/.test(W.plane.type)?2700:W.plane.type==='M346'?3300:2300)*(0.25+0.75*spin)*(0.8+0.2*mil);Snd.set(Snd.saw.o.frequency,bp/3,0.2);Snd.set(Snd.saw.f.frequency,bp,0.2);
    Snd.set(Snd.saw.g.gain,fly?0.012*sp*(0.4+0.6*mil)*(view?0.45:1)*vb:0,0.2);
    /* faint radio static under the intercom while flying a mission */
    Snd.set(Snd.stat.g.gain,fly&&opts.chatter!=='off'?(Voice.busy?0.012:0.0045)*(0.7+0.3*Math.sin(clock*0.7)):0,0.3);}Snd.set(Snd.eng.fl.frequency,(180+500*Math.min(p.eng,1)+(p.eng>1?-150:0))*(0.35+0.65*spin));
  {/* turbine whine: a single high note for the F-16, two beating notes for the twin F-15, a low heavy one for the F-35 */
    const tp=W.plane.type==='F35C'?'F35I':W.plane.type,base=tp==='F16I'?1650:tp==='F35I'?880:1250,det=tp==='F16I'||tp==='F35I'?1.004:1.035,lv=tp==='F35I'?0.02:0.013;
    Snd.set(Snd.whine.a.frequency,base*(0.3+0.7*spin)*(0.75+0.25*Math.min(p.eng,1)));Snd.set(Snd.whine.b.frequency,base*det*(0.3+0.7*spin)*(0.75+0.25*Math.min(p.eng,1)));
    Snd.set(Snd.whine.g.gain,fly?lv*Math.min(1,spin*1.3)*(view?0.5:1)*(Voice.busy?0.5:1):0);
    Snd.set(Snd.eng.fl.frequency,(180+500*Math.min(p.eng,1)+(p.eng>1?-150:0))*(0.35+0.65*spin)*(tp==='F35I'?0.78:tp==='F16I'?1.1:1));
    Snd.set(Snd.hiss.g.gain,Voice.busy&&Voice.radio&&!muted?0.022:0,0.03);
    const wet=fly&&W.wx==='storm'&&camera.position.y<DECK;Snd.set(Snd.rain.g.gain,wet?0.035+clamp(p.V/300,0,1)*0.03:0,0.4);}
  {const q=clamp((p.qbar||0)/60000,0,1.6),ins=view===0?1:0.55;Snd.set(Snd.wind.g.gain,fly?(0.025+q*0.06)*ins+(W.sys.canopy>0.1?W.sys.canopy*clamp(p.V/60,0,1)*0.12:0):0);if(Snd.cwind)Snd.set(Snd.cwind.g.gain,fly&&opts.breath!=='off'?q*q*0.09*ins+(p.mach>0.92&&p.mach<1.08?0.05:0):0);}
  updBreath(dt,p,fly);
  {const og=p.onGround,gp=p.gearPos,a=updAudio;if(fly&&a.og===false&&og){Snd.boom(clamp(0.25+(p.touchSink||0)*0.12,0.25,0.9));beep(2600,0.18,0.035,'sawtooth');buzz(60);shake=Math.max(shake,0.7);}
    if(fly&&a.gp!=null&&Math.abs(gp-a.gp)>1e-4&&!a.gm){a.gm=true;beep(95,0.5,0.05,'sawtooth');}else if(a.gm&&(gp<=0.001||gp>=0.999)){a.gm=false;if(fly){Snd.boom(0.3);buzz(25);}}else if(a.gm&&fly&&(clock*2.2|0)!==a.gt){a.gt=clock*2.2|0;beep(95,0.45,0.05,'sawtooth');}
    a.og=og;a.gp=gp;}
  const buf=fly&&!p.onGround?clamp((p.alpha*R2D-16)/10,0,1)*clamp(p.V/120,0,1)+(p.brakePos>0.5?0.25:0)*clamp(p.V/250,0,1):0;
  if(buf>0.02){Snd.set(Snd.wind.g.gain,clamp(p.V/340,0,1.6)*0.07+buf*0.16);Snd.set(Snd.wind.fl.frequency,1200-buf*650);}else Snd.set(Snd.wind.fl.frequency,1200);
  gunSnd=Math.max(0,gunSnd-dt);Snd.set(Snd.gun.g.gain,gunSnd>0?0.5:0,0.02);
  Snd.set(Snd.tone.gain,fly&&W.w.sel==='PYTHON'&&W.irTgt?0.035:0,0.05);
  if(!fly)return;rwrT-=dt;warnT-=dt;
  const lvl=W.mwarn?3:Math.max(-1,...(W.threats||[]).map(t=>t.lvl));
  if(rwrT<=0&&lvl>=1){if(lvl>=3){beep(1900,0.06,0.07);rwrT=0.14;}else if(lvl===2){beep(1500,0.08,0.06);rwrT=0.3;}else{beep(900,0.07,0.04);rwrT=1.1;}}
  const vb=Betty.has('pull');
  if(warnT<=0&&hudWarn.pull&&!vb){beep(700,0.12,0.09);setTimeout(()=>beep(1000,0.12,0.09),150);warnT=0.5;}
  else if(warnT<=0&&hudWarn.stall){beep(300,0.2,0.06,'sawtooth');warnT=0.45;}
  /* spoken warnings, most urgent first */
  const kc=p.V*Math.sqrt((p.rho||1.225)/1.225)*1.944,a2=updAudio,lim=(p.nLim||9)+0.3,air=!p.onGround;
  hudWarn.coll=air&&collisionRisk(p);
  if(air&&hudWarn.pull)Betty.say('pull',9,1.9);
  else if(hudWarn.coll){if(!Betty.say('coll',8,2.6)&&warnT<=0){beep(1200,0.1,0.08);setTimeout(()=>beep(1200,0.1,0.08),160);warnT=0.6;}}
  else if(W.mwarn&&!a2.mw)Betty.say('msl',7,0);
  else if(p.fire.some(Boolean))Betty.say('fire',6,7);
  else if(air&&p.flame&&p.flame.some((f,i)=>f&&p.rpm[i]<0.5))Betty.say('eng',5,9);
  else if(air&&p.g>lim)Betty.say('overg',5,3);
  else if(air&&p.gearPos<0.5&&p.agl<260&&kc<210&&p.vel.y<0)Betty.say('gear',4,8);
  else if(W.fuelShown<W.bingo*0.5)Betty.say('fuel',3,60);
  else if(W.fuelShown<W.bingo)Betty.say('bingo',3,120);
  /* landing callouts from the radar altimeter: minimums on the ILS, then 100, 50, 30, 20, 10 feet */
  {const ra=p.agl*3.281,pr=a2.ra??ra;a2.ra=ra;if(air&&p.gearPos>0.9&&p.vel.y<-0.3&&!(hudWarn.pull||hudWarn.coll||W.mwarn)){
    for(const[f,k]of[[200,'mins'],[100,'c100'],[50,'c50'],[30,'c30'],[20,'c20'],[10,'c10']])if(pr>f&&ra<=f){if(k!=='mins'||W.ils())Betty.say(k,2,1);break;}}}
  a2.mw=!!W.mwarn;}
/* ================= VR (WebXR) ================= */
/* in a headset the cockpit is all around you: the view follows your head, a HUD panel sits on the combiner glass,
   and the controllers fly the jet. The 2D overlays (menus, map) stay on the computer or phone screen. */
const xr={on:false,ok:false,session:null,rig:new T.Group(),prev:{}};scene.add(xr.rig);
try{if(navigator.xr&&navigator.xr.isSessionSupported)navigator.xr.isSessionSupported('immersive-vr').then(ok=>{xr.ok=!!ok;$('vrRow').hidden=!ok;}).catch(()=>{});}catch(e){}
const vrHud=(()=>{const cv=document.createElement('canvas');cv.width=cv.height=512;const tex=new T.CanvasTexture(cv),m=new T.Mesh(new T.PlaneGeometry(0.34,0.34),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false,fog:false,blending:T.AdditiveBlending}));m.renderOrder=20;m.visible=false;
  const cv2=document.createElement('canvas');cv2.width=1024;cv2.height=128;const tex2=new T.CanvasTexture(cv2),m2=new T.Mesh(new T.PlaneGeometry(0.5,0.0625),new T.MeshBasicMaterial({map:tex2,transparent:true,depthWrite:false,fog:false}));m2.renderOrder=20;m2.visible=false;
  return{cv,tex,m,cv2,tex2,m2,radio:''};})();
function drawVrHud(){const p=W.player,c=vrHud.cv.getContext('2d'),S=512,e=p.euler(),k=S/(2*Math.atan(0.17/0.62)),g='#74ff96';c.clearRect(0,0,S,S);c.strokeStyle=c.fillStyle=g;c.lineWidth=2.5;c.font='bold 22px monospace';c.textBaseline='middle';
  /* pitch ladder and horizon, turning with the bank */
  c.save();c.translate(S/2,S/2);c.rotate(-e.roll);for(let d=-30;d<=30;d+=5){const y=(e.pitch*R2D-d)*D2R*k;if(Math.abs(y)>S*0.42)continue;const w=d?70:200;c.setLineDash(d<0?[8,6]:[]);c.beginPath();c.moveTo(-w-40,y);c.lineTo(-40,y);c.moveTo(40,y);c.lineTo(w+40,y);c.stroke();if(d){c.textAlign='left';c.fillText(String(Math.abs(d)),w+46,y);}}c.setLineDash([]);c.restore();
  /* where the jet is really going */
  const vx=S/2+p.beta*k,vy=S/2+p.alpha*k;c.beginPath();c.arc(vx,vy,11,0,7);c.stroke();c.beginPath();c.moveTo(vx-26,vy);c.lineTo(vx-11,vy);c.moveTo(vx+11,vy);c.lineTo(vx+26,vy);c.moveTo(vx,vy-11);c.lineTo(vx,vy-22);c.stroke();
  c.textAlign='center';c.fillText(String(Math.round(e.hdg*R2D)%360).padStart(3,'0'),S/2,26);c.strokeRect(S/2-36,10,72,32);
  c.textAlign='left';c.fillText(Math.round(p.V*KT)+' KT',14,S/2);c.fillText('G '+p.g.toFixed(1),14,S/2+30);c.textAlign='right';c.fillText(Math.round(p.pos.y*FT)+' FT',S-14,S/2);
  const w=W.w,nm={AIM120:'AIM-120 ×'+w.aim120,PYTHON:'PYTHON ×'+w.python,GUN:'GUN '+w.gun,SPICE:W.plane.bomb.name+' ×'+w.spice}[w.sel];c.textAlign='left';c.fillText(nm+(W.arm?'  ARM':'  SAFE'),14,S-60);
  const T0=w.sel==='SPICE'?W.gtgt:W.lock;if(T0){c.textAlign='right';c.fillText((vdist(T0.pos,p.pos)/NM).toFixed(1)+' NM',S-14,S-60);const b=w.sel==='SPICE'?W.bombSol():null,z=W.dlz;c.textAlign='center';if(b&&b.ok||z&&z.R<z.rmax)c.fillText(b?'IN RNG':'SHOOT',S/2,S-100);}
  const warn=[...W.dmg.map(d=>d.t),W.mwarn?'MISSILE':'',p.alpha>p.t.aStall*0.85?'STALL':''].filter(Boolean);c.fillStyle='#ffbe55';c.textAlign='center';warn.slice(0,3).forEach((t,i)=>c.fillText(t,S/2,70+i*26));
  vrHud.tex.needsUpdate=true;
  const r=$('radio').textContent||'';if(r!==vrHud.radio){vrHud.radio=r;const c2=vrHud.cv2.getContext('2d');c2.clearRect(0,0,1024,128);if(r){c2.fillStyle='rgba(8,12,14,0.75)';c2.fillRect(0,0,1024,128);c2.fillStyle='#f1ead8';c2.font='600 34px Assistant,Arial,sans-serif';c2.direction='rtl';c2.textAlign='right';c2.textBaseline='middle';
    const words=r.split(' ');let line='',y=40;for(const wd of words){if(c2.measureText(line+' '+wd).width>980){c2.fillText(line,1004,y);y+=44;line=wd;}else line=line?line+' '+wd:wd;}c2.fillText(line,1004,y);}vrHud.tex2.needsUpdate=true;}}
/* the controllers: right stick flies, left stick is throttle and rudder; triggers fire, buttons lock, pickle and work the jet */
function readXR(dt){if(!xr.on||!xr.session)return null;const o={x:0,y:0,lx:0,ly:0,gun:false,cm:false,brk:false};
  for(const src of xr.session.inputSources){const gp=src.gamepad;if(!gp)continue;const ax=gp.axes,b=i=>!!(gp.buttons[i]&&gp.buttons[i].pressed),h=src.handedness,hit=i=>{const key=h+i,on=b(i),was=xr.prev[key];xr.prev[key]=on;return on&&!was;},dz=v=>Math.abs(v)<0.12?0:v;
    if(h==='right'){o.x=dz(ax[2]||0);o.y=dz(ax[3]||0);o.gun=b(0);if(hit(4))tap.pickle=true;if(hit(5))act('tgt');if(hit(1))act('padlock');if(hit(3))act('arm');}
    else{lever=clamp(lever-dz(ax[3]||0)*0.6*dt,0,1.3);o.lx=dz(ax[2]||0);o.cm=b(0);if(hit(4))act('wpn');if(hit(5))act('gear');if(hit(1))act('flaps');if(hit(3))act('mic');o.brk=false;}}
  return o;}
async function startVR(mode){if(!xr.ok)return;try{renderer.xr.enabled=true;renderer.xr.setReferenceSpaceType('local');renderer.xr.setFramebufferScaleFactor(opts.q==='high'?0.9:0.7);
    const sess=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']});await renderer.xr.setSession(sess);xr.session=sess;xr.on=true;xr.rig.add(camera);
    sess.addEventListener('end',endVR);renderer.setAnimationLoop(frame);cockpit.add(vrHud.m);cockpit.add(vrHud.m2);start(mode);view=0;}
  catch(e){renderer.xr.enabled=false;toast('לא ניתן להפעיל מציאות מדומה במכשיר הזה.');}}
function endVR(){if(!xr.on)return;xr.on=false;renderer.setAnimationLoop(null);renderer.xr.enabled=false;xr.rig.remove(camera);vrHud.m.visible=vrHud.m2.visible=false;xr.session=null;last=performance.now();requestAnimationFrame(frame);resize();if(state==='fly')pause();}
$('vrGo').onclick=()=>{const m=opts.mission;startVR(['duel','escort','tanker','train'].includes(m)?'air':'runway');};
/* ================= voice commands ================= */
/* say a short order in Hebrew. The browser's speech recogniser (or, in the Android app, the phone's own) turns it into text,
   and the first phrase that matches below is carried out. */
const SRec=window.SpeechRecognition||window.webkitSpeechRecognition;
const voice={busy:false,rec:null,get ok(){return !!SRec||!!(window.HFNative&&window.HFNative.canListen&&window.HFNative.canListen());}};
const VCMD=[[/(שחרר|בטל) נעילה/,'unlock','שחרור נעילה'],[/שתיים.*(תקוף|תקיפה)/,'w_attack','שתיים תוקף'],[/שתיים.*(חופשי|ציד|כסה|כיסוי)/,'w_cover','שתיים בציד חופשי'],[/שתיים.*(מבנה|חזור)/,'w_form','שתיים חוזר למבנה'],
  [/מגדל.*נחית|בקשה לנחיתה/,'atc_land','בקשת נחיתה'],[/מגדל.*המרא|בקשה להמראה/,'atc_to','בקשת המראה'],[/כן נסע|גלגלים/,'gear','כן נסע'],[/מדפים/,'flaps','מדפים'],[/נעל|נעילה|מטרה הבאה/,'tgt','נעילה'],
  [/מאסטר|חמש|נצור/,'arm','מאסטר ארם'],[/נורים|פלרים/,'cm','נורים'],[/מוץ/,'chaff','מוץ'],[/מפה/,'map','מפה'],[/טייס אוטומטי/,'ap','טייס אוטומטי'],[/דלת תדלוק/,'ardoor','דלת תדלוק'],[/התקרבות|מתדלק/,'join','התקרבות למתדלק'],
  [/שיבוש/,'ecm','שיבוש'],[/(^|\s)וו(\s|$)|וו בלימה/,'hook','וו בלימה'],[/התנעה|התנע/,'relight','התנעה באוויר'],[/משקפת/,'nvg','משקפת לילה'],[/השלך/,'jett','השלכה'],
  [/טיל מכ"?ם|אמרם|מכ"ם|מכם/,'s_AIM120','טיל מכ"ם'],[/פייתון|טיל חום|תרמי/,'s_PYTHON','טיל תרמי'],[/תותח/,'s_GUN','תותח'],[/פצצ|קרקע|דלילה|טיל ים|טילי ים/,'s_SPICE','חימוש לקרקע'],[/מבט|מצלמה/,'view','החלפת מבט'],[/השהי|עצור משחק/,'pause','השהיה'],[/ריסט|אתחול/,'reset','ריסט מערכות']];
function heard(alts){if(state!=='fly')return;for(const raw of alts){const t=String(raw).replace(/[\u0591-\u05C7]/g,'').trim();for(const[re,cmd,label]of VCMD)if(re.test(t)){doVoice(cmd);toast(`פקודה קולית: ${label}`);return;}}toast(`פקודה קולית: לא הבנתי: "${alts[0]||''}"`);}
function doVoice(c){const p=W.player;
  if(c.startsWith('s_')){W.select(c.slice(2));beep(900,0.04);}
  else if(c==='cm'||c==='chaff'){const k=c==='cm'?'flare':'chaff';for(let i=0;i<3;i++)setTimeout(()=>{if(W&&state==='fly')W.dispense(W.player,k);},i*300);}
  else if((c==='atc_land'||c==='atc_to')&&W.atcFull){const n=W.atcNext();if(n)W.atcReq(n.k);else W.msg('מגדל חצרים: פטיש אחת, אין צורך באישור כרגע.',true);}
  else if(c==='atc_land')W.msg(p.onGround?'מגדל חצרים: פטיש אחת, אתה כבר על הקרקע.':`מגדל חצרים: פטיש אחת, רשאי לנחות במסלול ${p.pos.x>0?'27':'09'}. כן נסע למטה, רוח שקטה.`);
  else if(c==='atc_to')W.msg(p.onGround?'מגדל חצרים: פטיש אחת, רשאי להמריא ממסלול 09. רוח שקטה.':'מגדל חצרים: פטיש אחת, אתה כבר באוויר.');
  else act(c);}
function listen(){if(!voice.ok||voice.busy||state!=='fly'||opts.voice==='off')return;voice.busy=true;$('micBtn').dataset.on='1';
  if(window.HFNative&&window.HFNative.listen){try{window.HFNative.listen();}catch(e){voice.busy=false;$('micBtn').dataset.on='';}return;}
  const r=new SRec();r.lang=R.GLOBAL?'en-US':'he-IL';r.interimResults=false;r.maxAlternatives=3;
  r.onresult=e=>{const res=e.results[e.results.length-1];heard([...res].map(a=>a.transcript));};
  r.onerror=e=>{if(e.error==='not-allowed'||e.error==='service-not-allowed'){toast('אין הרשאה למיקרופון. אפשר לאשר בהגדרות הדפדפן.');opts.voice='off';applyOpts();}};
  r.onend=()=>{voice.busy=false;voice.rec=null;$('micBtn').dataset.on='';if(opts.voice==='always'&&state==='fly')setTimeout(listen,250);};
  try{r.start();voice.rec=r;}catch(e){voice.busy=false;$('micBtn').dataset.on='';}}
function micStop(){try{if(voice.rec)voice.rec.abort();if(window.HFNative&&window.HFNative.stopListening)window.HFNative.stopListening();}catch(e){}voice.busy=false;}
window.__hfHeard=t=>{voice.busy=false;$('micBtn').dataset.on='';if(t)heard(String(t).split('\n'));if(opts.voice==='always'&&state==='fly')setTimeout(listen,250);};
/* ================= UI glue ================= */
const radioQ=[];let radioT=0;
/* spoken radio: the device's own Hebrew voice, when it has one */
const NAT=window.HFNative||null;
const Voice={v:null,busy:false,t:0,api:!!NAT||typeof speechSynthesis!=='undefined'&&typeof SpeechSynthesisUtterance!=='undefined'};
window.__hfSpoke=()=>{if(Voice.busy){Voice.busy=false;squelch();}};
function pickVoice(){let vs=[];try{if(NAT){if(NAT.hasVoice())vs=[{name:'Android',lang:R.GLOBAL?'en-US':'he-IL'}];}else if(Voice.api)vs=speechSynthesis.getVoices();}catch(e){}
  Voice.v=(R.GLOBAL?vs.find(v=>/^en-(US|GB)/i.test(v.lang))||vs.find(v=>/^en/i.test(v.lang)):vs.find(v=>/^(he|iw)/i.test(v.lang)))||null;
  $('voiceState').textContent=!Voice.api?'הדפדפן הזה לא תומך בהקראה.':Voice.v?'נמצא קול עברי: '+Voice.v.name:'לא נמצא קול עברי במכשיר הזה. הדיווחים יוצגו בכתב.';}
if(NAT){pickVoice();setTimeout(pickVoice,2500);}else if(Voice.api){pickVoice();try{speechSynthesis.addEventListener('voiceschanged',pickVoice);}catch(e){}}else pickVoice();
function squelch(){const ac=Snd.ac;if(!ac||muted)return;const b=ac.createBufferSource();b.buffer=Snd.noise;const f=ac.createBiquadFilter();f.type='bandpass';f.frequency.value=2600;const g=ac.createGain();g.gain.value=0.12;b.connect(f);f.connect(g);g.connect(Snd.master);b.start();b.stop(ac.currentTime+0.07);}
function hush(){Voice.busy=false;try{if(NAT)NAT.stop();else if(Voice.api)speechSynthesis.cancel();}catch(e){}}
function say(text,vol){if(NAT&&!Voice.v)pickVoice();if(muted||!Voice.v)return false;
  const t=text.replace(/^[^:]{2,14}:\s*/,'').replace(/כטב"מי/g,'כטבמי').replace(/כטב"מים/g,'כטבמים').replace(/כטב"ם/g,'כטבם').replace(/נ"מ/g,'נון מם').replace(/מכ"ם/g,'מכם').replace(/ק"מ/g,'קילומטר').replace(/SPICE/g,'ספייס').replace(/מיג-29/g,'מיג עשרים ותשע').replace(/מסלול 09/g,'מסלול אפס תשע');
  /* each speaker has a voice: tower high, controller low, instructor calm, number two quick, ground crew shouting over the engines with no radio */
  const who=/^מגדל/.test(text)?[1.15,1.1]:/^מדריך/.test(text)?[1.0,1.0]:/^שתיים/.test(text)?[1.3,1.22]:/^(ראש צוות|מכווין|צוות חימוש)/.test(text)?[0.72,1.15]:/^מוביל/.test(text)?[1.22,1.15]:[0.9,1.1];Voice.radio=!/^(ראש צוות|מכווין|צוות חימוש)/.test(text);
  if(NAT){try{if(Voice.radio)squelch();NAT.speak(t,who[0],who[1]);Voice.busy=true;Voice.t=clock;return true;}catch(e){Voice.busy=false;return false;}}
  try{const ut=new SpeechSynthesisUtterance(t);ut.voice=Voice.v;ut.lang=Voice.v.lang;ut.rate=who[1];ut.pitch=who[0];if(vol)ut.volume=vol;
    ut.onend=ut.onerror=()=>{if(Voice.busy){Voice.busy=false;squelch();}};speechSynthesis.cancel();squelch();speechSynthesis.speak(ut);Voice.busy=true;Voice.t=clock;return true;}catch(e){Voice.busy=false;return false;}}
/* background radio: other flights and the tower now and then, quieter than your own controller, cut off when yours talks */
const CHAT={t:30,cur:false,pick:a=>a[rnd()*a.length|0],
  line(){const P=CHAT.pick,c=P(['ברק','סערה','עקרב','נשר','להב','ברד','קשת','גרזן'])+' '+P(['אחת','שתיים','שלוש','ארבע']),h=String((rnd()*36|0)*10).padStart(3,'0'),fl=((rnd()*16|0)+10)*1000,near=W&&Math.hypot(W.player.pos.x,W.player.pos.z)<20000,rw=rnd()<0.5?'27':'09';
    return P(near?[`מגדל, כאן ${c}, מוכן להמראה, מסלול ${rw}.`,`${c}, מגדל, רשאי להמריא מסלול ${rw}, רוח ${h} מעלות ${5+(rnd()*10|0)} קשר.`,`מגדל, כאן ${c}, חמישה מייל לנחיתה, כן נסע למטה ונעול.`,`${c}, מגדל, רשאי לנחות מסלול ${rw}.`,`מגדל, ${c}, פינינו את המסלול, מסיעים לדת"ק.`,`${c}, מגדל, המתן בנקודת ההמתנה, תנועה בגישה.`]
      :[`בקר, כאן ${c}, מבנה של שניים, עולים לגובה ${fl} רגל.`,`${c}, בקר, פנה לכיוון ${h}, שמור גובה.`,`בקר, ${c}, במסלול המתנה, בינגו בעוד עשר דקות.`,`כאן ${c}, מגע במכ"ם, צפונה, רחוק, ידידותי.`,`${c}, בקר, קיבלתי, חזור לבסיס.`,`${c}, כאן דלק אחת, במסלול התדלוק, גובה ${fl} רגל.`,`בקר, ${c}, מגיעים לנקודה שתיים, הכול תקין.`]);}};
function updRadio(dt){radioT-=dt;const el=$('radio'),talking=Voice.busy&&clock-Voice.t<25;if(!talking)Voice.busy=false;
  if(CHAT.cur&&radioQ.length){hush();CHAT.cur=false;radioT=0;}
  if(radioT<=0&&!(talking&&!CHAT.cur)){if(radioQ.length){const m=radioQ.shift();CHAT.cur=false;el.dataset.bg='';el.textContent=m;el.dataset.on='1';radioT=say(m)?3:6.5;if(!Voice.busy)beep(1400,0.04,0.03,'sine');}
    else{if(!talking)CHAT.cur=false;el.dataset.on=CHAT.cur?'1':'';
      CHAT.t-=dt;if(CHAT.t<=0&&!talking&&state==='fly'&&W&&W.player.alive&&opts.chatter!=='off'&&W.missionId!=='train'&&!(mpg.on&&MP.micOn)){CHAT.t=35+rnd()*50;const m=CHAT.line();CHAT.cur=true;el.dataset.bg='1';el.textContent=m;el.dataset.on='1';radioT=say(m,0.5)?2.5:4.5;if(!Voice.busy)squelch();}}}}
function show(id,on){$(id).hidden=!on;}
function toast(t,ms){const el=$('toast');el.textContent=t;el.dataset.on='1';toastT=ms?ms/1000:3.2;}
/* start-up checklist: every line is also a button that works the switch */
function updCheck(dt){if(toastT>0){toastT-=dt;if(toastT<=0)$('toast').dataset.on='';}
  const el=$('check'),on=state==='fly'&&W&&W.stats.start==='cold'&&!W.flags.airborne&&W.player.alive&&!(W.flags.ready&&W.time-W.flags.readyT>6)&&!(W.flags.ready&&W.player.V>12)&&!(touchOn&&look.panel);
  if(el.hidden===on)el.hidden=!on;if(!on)return;
  const L=W.checklist(),sig=L.map(c=>c.done?'d':c.busy?'b'+Math.round((c.pct||0)*20):'-').join('')+(W.autoStart?'A':'');if(sig===checkSig)return;checkSig=sig;
  const nx=L.find(c=>!c.done);
  $('checkList').innerHTML=L.map(c=>`<li><button data-sw="${c.id}" class="${c.done?'done':c.busy?'busy':c===nx?'next':''}"><span>${c.done?'✓':c.busy?Math.round((c.pct||0)*100)+'%':'○'}</span>${c.t}</button></li>`).join('');
  $('autoStart').textContent=W.autoStart?'עצור':'התנעה אוטומטית';$('checkDone').hidden=!L.every(c=>c.done);}
$('checkList').addEventListener('pointerdown',e=>{const b=e.target.closest('button');if(b&&W&&state==='fly'){e.preventDefault();W.sw(b.dataset.sw);buzz(12);}});
$('autoStart').onclick=()=>{if(W){W.autoStart=!W.autoStart;checkSig='';}};
function goImmersive(){if(touchOn&&!window.HFNative&&!document.fullscreenElement&&!matchMedia('(display-mode: fullscreen)').matches){try{const el=document.documentElement,pr=el.requestFullscreen&&el.requestFullscreen();if(pr&&pr.then)pr.then(()=>{try{const o=screen.orientation&&screen.orientation.lock&&screen.orientation.lock('landscape');if(o&&o.catch)o.catch(()=>{});}catch(e){}}).catch(()=>{});}catch(e){}}
  try{if(navigator.wakeLock){const w=navigator.wakeLock.request('screen');if(w&&w.catch)w.catch(()=>{});}}catch(e){}}
/* first flight: a short tour of the controls and screens; the simulation waits while it is open */
const tour={on:false,i:0,steps:[]};
function tourSteps(){const t=touchOn,S=[];
  S.push([null,'ברוך הבא לתא הטייס. סיור קצר של חצי דקה על מה שיש פה. המטוס מחכה בינתיים.']);
  if(t){S.push(['tStick','הסטיק: גרור כדי להטות את המטוס ולמשוך את האף. אפשר גם להטיס בהטיית הטלפון, בהגדרות.'],['tThr','המצערת: גרור למעלה להאצה. מעל הסימון MIL נדלק המבער האחורי, AB.'],
    ['tbWpn','חימוש בוחר את הנשק. נעילה נועלת מטרה. פיקל משגר טיל או משחרר פצצה. הדק יורה בתותח.'],['tbCm','נורים ומוץ נגד טילים: נורים מטעים טיל מחפש חום, מוץ מטעה טיל מכ"ם.']);}
  else S.push([null,'במחשב: חצים או WASD לסטיק, Shift ו-F למצערת, Enter משגר, רווח יורה, T נועל, C נורים. כל המקשים בלשונית "עזרה".']);
  S.push(['chips','הכפתורים העליונים מחליפים מסכים, פותחים את לוח המתגים ואת המפה. חלק מהם מופיעים רק כשצריך אותם.'],
    ['mfdHit','מסכי התא: לחיצה על מסך מחליפה עמוד: מכ"ם, מפה, חימוש, לוחמה אלקטרונית ופוד.'],
    [null,'התצוגה העילית (HUD): מהירות משמאל, גובה מימין, כיוון למעלה. העיגול הקטן הוא וקטור המהירות, לשם המטוס באמת טס.'],
    [t?'tbPause':null,(t?'השהיה פותחת את התפריט. ':'P משהה ופותח את התפריט. ')+'המדריך המלא בלשונית "עזרה", ויש טיסות הדרכה עם מדריך ברדיו. טיסה נעימה!']);return S;}
function tourShow(){const s=tour.steps[tour.i],el=s[0]&&$(s[0]),r=el&&!el.hidden&&el.getBoundingClientRect(),ring=$('tourRing'),box=$('tourBox');
  if(r&&r.width){ring.hidden=false;Object.assign(ring.style,{left:r.left-6+'px',top:r.top-6+'px',width:r.width+12+'px',height:r.height+12+'px'});box.style.top=(r.top+r.height/2>innerHeight/2?Math.max(8,r.top-150):Math.min(innerHeight-150,r.bottom+14))+'px';}
  else{ring.hidden=true;box.style.top=Math.round(innerHeight*0.3)+'px';}
  $('tourText').textContent=s[1];$('tourN').textContent=(tour.i+1)+' / '+tour.steps.length;$('tourNext').textContent=tour.i===tour.steps.length-1?'לטיסה':'הבא';}
function tourStart(force){try{if(!force&&localStorage.getItem('haniaflight-tour'))return;localStorage.setItem('haniaflight-tour','1');}catch(e){}
  tour.on=true;tour.i=0;tour.steps=tourSteps();$('tour').hidden=false;setTimeout(tourShow,60);}
function tourEnd(){tour.on=false;$('tour').hidden=true;}
$('atcBtn').onclick=()=>{const k=$('atcBtn').dataset.k;if(W&&k){W.atcReq(k);squelch();}};$('tourAgain').onclick=()=>{try{localStorage.removeItem('haniaflight-tour');}catch(e){}toast('הסיור יופיע בתחילת הטיסה הבאה.');};$('tourNext').onclick=()=>{if(++tour.i>=tour.steps.length)tourEnd();else tourShow();};$('tourSkip').onclick=tourEnd;
function start(mode){lowT=-99;Object.assign(pod,{free:false,dir:null,trk:null,laser:false,big:false});tilt.warned=false;if(opts.tilt==='on'&&!tilt.on)tiltOn(true);tilt.seen=0;if(opts.voice==='always')setTimeout(listen,1500);tilt.p0=null;mapOn=false;padlock=false;startedAt=performance.now();goImmersive();hush();Snd.init();if(Snd.ac&&Snd.ac.state==='suspended')Snd.ac.resume();Betty.load();newGame(mode);view=0;state='fly';walk.on=false;if(mode==='cold'&&opts.walk!=='off'&&!mpg.on&&!xr.on&&W.stats.start==='cold')walkBegin();show('menu',false);show('pause',false);show('debrief',false);$('app').dataset.fly='1';{const ab=document.querySelector('#tThr .lab.ab');if(ab)ab.hidden=!!R.TYPES[W.plane.type].noAB;}if(!mpg.on)setTimeout(()=>tourStart(false),700);}
const photo={az:0.9,el:0.2,dist:38,drag:false,px:0,py:0};
function startPhoto(){if(state!=='pause')return;state='photo';show('pause',false);show('photoBar',true);photo.az=0.9;photo.el=0.2;photo.dist=38;$('app').dataset.photo='1';}
function endPhoto(){if(state!=='photo')return;show('photoBar',false);$('app').dataset.photo='';state='pause';show('pause',true);}
$('phSave').hidden=!!NAT;$('photoBtn').onclick=startPhoto;$('phBack').onclick=endPhoto;$('phIn').onclick=()=>{photo.dist=Math.max(9,photo.dist*0.75);};$('phOut').onclick=()=>{photo.dist=Math.min(2500,photo.dist*1.35);};
$('phSave').onclick=()=>{try{renderer.render(scene,camera);glc.toBlob(b=>{if(!b)return;const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='haniaflight.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);},'image/png');}catch(e){}};
glc.addEventListener('pointerdown',e=>{if(state!=='photo')return;photo.drag=true;photo.px=e.clientX;photo.py=e.clientY;try{glc.setPointerCapture(e.pointerId);}catch(_){}});
glc.addEventListener('pointermove',e=>{if(state!=='photo'||!photo.drag)return;photo.az-=(e.clientX-photo.px)*0.006;photo.el=clamp(photo.el+(e.clientY-photo.py)*0.005,-0.45,1.45);photo.px=e.clientX;photo.py=e.clientY;});
for(const ev of['pointerup','pointercancel'])glc.addEventListener(ev,()=>{photo.drag=false;});
glc.addEventListener('wheel',e=>{if(state!=='photo')return;e.preventDefault();photo.dist=clamp(photo.dist*(e.deltaY>0?1.15:0.87),9,2500);},{passive:false});
function pause(){if(state!=='fly'||xr.on)return;hush();micStop();state='pause';show('pause',true);$('resume').focus();}
function resume(){tilt.p0=null;state='fly';show('pause',false);last=performance.now();if(opts.voice==='always')setTimeout(listen,400);}
function toMenu(){mpg.end();if(window.__hfPending){location.reload();return;}hush();state='menu';dailyEnd();show('pause',false);show('debrief',false);show('menu',true);$('app').dataset.fly='';newGame('runway',true);}
let lastMode='runway';
/* menu tabs: one kind of choice per screen; the menu always opens on the flight tab */
/* ================= mission planner =================
   The route of the chosen mission on the map. Route points (CAP, IP, entry and turn points) can be dragged; the target, the fleet and
   home stay where they are. Each point has a height; a time over target spreads times over the points before it; number two can be
   given one of the targets to go for by himself. The plan is kept for this mission, theatre and jet. */
const plan={W:null,sel:-1,drag:-1,pick:false,view:null,key:''};window.__plan=plan;
const planKey=()=>[opts.mission,opts.theatre,opts.plane].join('|');
function planGet(){const P=opts.plan;return P&&P.key===planKey()?P:null;}
function planSave(P){opts.plan=P;try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));}catch(e){}planDraw();}
function planBase(){const k=planKey();if(plan.key!==k||!plan.W){plan.key=k;try{plan.W=new R.World({start:'air',plane:opts.plane,mission:opts.mission,bomb:opts.bomb,foe:opts.foe,lesson:opts.lesson,wing:opts.wing!=='off'});}catch(e){plan.W=null;}plan.sel=-1;}return plan.W;}
function planCur(){const B=planBase();if(!B)return null;const P=planGet();const def={key:planKey(),wps:B.wps.map(w=>[w.n,Math.round(w.x),Math.round(w.z),w.alt|0]),tot:0,wing:null};
  if(!P||!Array.isArray(P.wps)||P.wps.length!==def.wps.length||P.wps.some((q,i)=>q[0]!==def.wps[i][0]))return def;return P;}
function planDraw(){const cv=$('plMap');if(!cv||!cv.offsetParent)return;const B=planBase(),P=B&&planCur();const ok=!!P&&!['train','tanker','duel'].includes(opts.mission)&&!mpg.on;
  $('planner').dataset.off=ok?'':'1';$('plNote').textContent=ok?'':'למשימה הזאת אין מסלול לתכנן.';for(const id of['plAltRow','plWingRow'])$(id).hidden=!ok;if(!ok){const x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);return;}
  const r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);if(cv.width!==Math.round(r.width*d)){cv.width=Math.round(r.width*d);cv.height=Math.round(r.height*d);}const x=cv.getContext('2d');x.setTransform(d,0,0,d,0,0);const w=r.width,h=r.height;
  /* the view: everything on the route, the targets and the start, with a margin; north up */
  const pts=[...P.wps.map(q=>({x:q[1],z:q[2]})),B.player.pos,...B.ground.filter(g=>g.primary).map(g=>g.pos)];let x0=Math.min(...pts.map(q=>q.x)),x1=Math.max(...pts.map(q=>q.x)),z0=Math.min(...pts.map(q=>q.z)),z1=Math.max(...pts.map(q=>q.z));
  const mg=Math.max(x1-x0,z1-z0)*0.12+6000;x0-=mg;x1+=mg;z0-=mg;z1+=mg;const k=Math.min((w-96)/(x1-x0),h/(z1-z0)),cx=(x0+x1)/2,cz=(z0+z1)/2,ox=(w-96)/2,X=v=>ox+(v-cx)*k,Y=v=>h/2+(v-cz)*k;plan.view={X,Y,k,cx,cz,w,h,ox};
  const bg=getMapBg(),T=TER,WX=(T.nx-1)*T.cell,WZ=(T.nz-1)*T.cell;x.fillStyle='#0c1412';x.fillRect(0,0,w,h);x.drawImage(bg,X(T.x0),Y(T.z0),WX*k,WZ*k);
  x.strokeStyle='rgba(255,255,255,0.08)';x.lineWidth=1;const gs=10000;for(let g=Math.ceil((cx-w/2/k)/gs)*gs;g<cx+w/2/k;g+=gs){x.beginPath();x.moveTo(X(g),0);x.lineTo(X(g),h);x.stroke();}for(let g=Math.ceil((cz-h/2/k)/gs)*gs;g<cz+h/2/k;g+=gs){x.beginPath();x.moveTo(0,Y(g));x.lineTo(w,Y(g));x.stroke();}
  /* threats: SAM sites with a rough engagement ring */
  x.strokeStyle='rgba(255,92,79,0.55)';x.setLineDash([4,4]);for(const s of B.sams){if(!s.pos)continue;x.beginPath();x.arc(X(s.pos.x),Y(s.pos.z),Math.max(4,(s.rk>=1?45000:18000)*k*(s.rk||1)),0,7);x.stroke();}x.setLineDash([]);
  /* targets: triangles; number two's one ringed */
  B.ground.forEach((g,i)=>{if(!g.primary)return;const px=X(g.pos.x),py=Y(g.pos.z);x.fillStyle=P.wing===i?'#ffbe55':'#ff7a6e';x.beginPath();x.moveTo(px,py-6);x.lineTo(px+5,py+4);x.lineTo(px-5,py+4);x.closePath();x.fill();if(P.wing===i){x.strokeStyle='#ffbe55';x.beginPath();x.arc(px,py,10,0,7);x.stroke();}});
  /* route */
  x.strokeStyle='#74ff96';x.lineWidth=1.6;x.beginPath();x.moveTo(X(B.player.pos.x),Y(B.player.pos.z));for(const q of P.wps)x.lineTo(X(q[1]),Y(q[2]));x.stroke();
  x.fillStyle='#74ff96';x.beginPath();x.arc(X(B.player.pos.x),Y(B.player.pos.z),4,0,7);x.fill();
  const tot=planTimes(B,P);x.font='600 11px "Share Tech Mono",monospace';x.textBaseline='middle';x.direction='ltr';x.textAlign='left';
  P.wps.forEach((q,i)=>{const px=X(q[1]),py=Y(q[2]),mv=R.PLAN_MOVE.includes(q[0]);x.strokeStyle=i===plan.sel?'#f2f2ea':'#74ff96';x.fillStyle='rgba(6,18,10,0.85)';x.lineWidth=i===plan.sel?2.4:1.6;
    if(mv){x.beginPath();x.arc(px,py,7,0,7);x.fill();x.stroke();}else{x.fillRect(px-6,py-6,12,12);x.strokeRect(px-6,py-6,12,12);}
    const lab=`${q[0]} ${Math.round(q[3]*3.281/1000)}K${tot[i]!=null?' '+mmss(tot[i]):''}`;x.fillStyle='rgba(0,0,0,0.6)';x.fillRect(px+9,py-8,x.measureText(lab).width+6,16);x.fillStyle=i===plan.sel?'#f2f2ea':'#cfeedd';x.fillText(lab,px+12,py);});
  x.fillStyle='rgba(255,255,255,0.6)';x.fillText('N ↑   GRID 10 KM',8,h-10);
  const s=P.wps[plan.sel];$('plSel').textContent=s?`נקודה: ${s[0]} · ${Math.round(s[3]*3.281/100)*100} רגל${R.PLAN_MOVE.includes(s[0])?'':' · קבועה במקום'}`:'נקודה: —';$('plAltD').disabled=$('plAltU').disabled=!s;
  $('plTot').textContent=P.tot>0?mmss(P.tot):'ללא';const g=B.ground[P.wing];$('plWingT').textContent=plan.pick?'לחץ על מטרה במפה':g?(g.name||'מטרה'):'לפי פקודה בטיסה';$('plWing').dataset.on=plan.pick?'1':'';
  $('plWingRow').hidden=!(opts.wing!=='off'&&R.PLANES[opts.plane].spice&&B.ground.some(q=>q.primary));}
/* the times over the points: worked back from the TOT at an even speed, as the game will */
function planTimes(B,P){const ti=P.wps.findIndex(q=>q[0]==='TGT'||q[0]==='FLEET');if(!(P.tot>0)||ti<0)return[];let d=0,q={x:B.player.pos.x,z:B.player.pos.z};const cum=P.wps.map(w=>{d+=Math.hypot(w[1]-q.x,w[2]-q.z);q={x:w[1],z:w[2]};return d;});return P.wps.map((w,i)=>i<=ti?Math.round(P.tot*cum[i]/cum[ti]):null);}
{const cv=$('plMap'),at=e=>{const r=cv.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
  cv.addEventListener('pointerdown',e=>{const V=plan.view,P=planCur();if(!V||!P)return;const m=at(e);
    if(plan.pick){const B=planBase();let bi=-1,bd=22;B.ground.forEach((g,i)=>{if(!g.primary)return;const dd=Math.hypot(V.X(g.pos.x)-m.x,V.Y(g.pos.z)-m.y);if(dd<bd){bd=dd;bi=i;}});plan.pick=false;if(bi>=0){P.wing=bi;planSave(P);}else planDraw();return;}
    let bi=-1,bd=18;P.wps.forEach((q,i)=>{const dd=Math.hypot(V.X(q[1])-m.x,V.Y(q[2])-m.y);if(dd<bd){bd=dd;bi=i;}});plan.sel=bi;plan.drag=bi>=0&&R.PLAN_MOVE.includes(P.wps[bi][0])?bi:-1;plan.P=P;if(plan.drag>=0)try{cv.setPointerCapture(e.pointerId);}catch(_){}planDraw();});
  cv.addEventListener('pointermove',e=>{if(plan.drag<0||!plan.P)return;const V=plan.view,m=at(e),q=plan.P.wps[plan.drag];q[1]=Math.round(V.cx+(m.x-V.ox)/V.k);q[2]=Math.round(V.cz+(m.y-V.h/2)/V.k);opts.plan=plan.P;
    const keep=plan.view;planDraw();plan.view=keep;});
  for(const ev of['pointerup','pointercancel'])cv.addEventListener(ev,()=>{if(plan.drag>=0&&plan.P)planSave(plan.P);plan.drag=-1;});
  const alt=dv=>{const P=planCur(),q=P&&P.wps[plan.sel];if(!q)return;q[3]=clamp(Math.round((q[3]*3.281+dv)/1000)*1000,1000,45000)/3.281|0;planSave(P);};
  $('plAltD').onclick=()=>alt(-1000);$('plAltU').onclick=()=>alt(1000);
  const tt=dv=>{const P=planCur();if(!P)return;if(!(P.tot>0)){const B=planBase(),ti=P.wps.findIndex(q=>q[0]==='TGT'||q[0]==='FLEET');if(ti<0){toast('במשימה הזאת אין נקודת מטרה');return;}let d=0,q={x:B.player.pos.x,z:B.player.pos.z};for(let i=0;i<=ti;i++){d+=Math.hypot(P.wps[i][1]-q.x,P.wps[i][2]-q.z);q={x:P.wps[i][1],z:P.wps[i][2]};}P.tot=Math.round(d/240/30)*30+60;}
    else P.tot=Math.max(0,P.tot+dv);planSave(P);};
  $('plTotD').onclick=()=>tt(-30);$('plTotU').onclick=()=>tt(30);
  $('plWing').onclick=()=>{plan.pick=!plan.pick;planDraw();};$('plReset').onclick=()=>{opts.plan=null;planSave(null);};
  addEventListener('resize',()=>setTimeout(planDraw,50));}
const menuTab=t=>{$('menu').dataset.tab=t;if(t==='prep')setTimeout(planDraw,0);if(t==='camp')setTimeout(()=>{try{showWar();}catch(e){}},0);for(const b of document.querySelectorAll('#tabs button'))b.setAttribute('aria-selected',b.dataset.tab===t?'true':'false');for(const d of document.querySelectorAll('#menu .tab'))d.hidden=d.dataset.tab!==t;$('menu').scrollTop=0;};
for(const b of document.querySelectorAll('#tabs button'))b.onclick=()=>menuTab(b.dataset.tab);
menuTab('fly');
/* mission briefs show the story; the how-to steps open on request */
for(const ol of document.querySelectorAll('#menu .brief ol.steps')){const d=document.createElement('details');d.className='more';d.innerHTML='<summary>איך עושים את זה</summary>';ol.replaceWith(d);d.appendChild(ol);}
$('startRwy').onclick=()=>{war.on=false;camp.on=false;dailyEnd();start(lastMode='runway');};$('startAir').onclick=()=>{war.on=false;camp.on=false;dailyEnd();start(lastMode='air');};$('startCold').onclick=()=>{war.on=false;camp.on=false;dailyEnd();start(lastMode='cold');};
$('ejectBtn').onclick=()=>{resume();if(W.eject()){look.panel=false;mapOn=false;}};$('resume').onclick=resume;$('restart').onclick=()=>start(lastMode);$('quit').onclick=toMenu;$('again').onclick=()=>start(lastMode);$('back').onclick=toMenu;
/* pilot logbook, kept on this device */
function readLog(){try{return Object.assign({n:0,win:0,mig:0,uav:0,tgt:0,t:0,land:0},JSON.parse(localStorage.getItem('haniaflight-log')||'{}'));}catch(e){return{n:0,win:0,mig:0,uav:0,tgt:0,t:0,land:0};}}
function xpOf(L,A){A=A||readAch();return Math.round(L.n*20+L.win*120+L.mig*60+L.uav*20+L.tgt*30+L.land*40+Math.floor(L.t/60)*2+ACH.filter(x=>A[x[0]]).length*50);}
function rankX(xp){let i=0;for(let k=0;k<RANKS.length;k++)if(xp>=RANKS[k][0])i=k;const nx=RANKS[i+1]||null;return{i,name:RANKS[i][1],xp0:RANKS[i][0],next:nx,frac:nx?(xp-RANKS[i][0])/(nx[0]-RANKS[i][0]):1};}
function rankOf(L){return rankX(xpOf(L));}
/* rank insignia, drawn the IDF way in spirit: bars up to captain, fig leaves above, sword and branch for generals */
function drawIns(x,i,cx,cy,s){x.save();x.translate(cx,cy);x.fillStyle=x.strokeStyle='#e2c48c';x.lineCap='round';x.lineJoin='round';
  const bar=n=>{const h=s*0.13,g=s*0.1,tot=n*h+(n-1)*g;for(let k=0;k<n;k++){const y=-tot/2+k*(h+g);x.beginPath();x.roundRect?x.roundRect(-s*0.4,y,s*0.8,h,h/2):x.rect(-s*0.4,y,s*0.8,h);x.fill();}};
  const leaf=(lx,ly,r,sc)=>{x.save();x.translate(lx,ly);x.rotate(r);x.scale(sc,sc);x.beginPath();x.moveTo(0,-s*0.3);x.bezierCurveTo(s*0.2,-s*0.18,s*0.2,s*0.14,0,s*0.3);x.bezierCurveTo(-s*0.2,s*0.14,-s*0.2,-s*0.18,0,-s*0.3);x.fill();x.strokeStyle='rgba(26,20,8,.55)';x.lineWidth=s*0.025;x.beginPath();x.moveTo(0,-s*0.24);x.lineTo(0,s*0.26);x.stroke();x.restore();};
  const sword=()=>{x.lineWidth=s*0.06;x.beginPath();x.moveTo(-s*0.32,s*0.32);x.lineTo(s*0.32,-s*0.32);x.stroke();x.lineWidth=s*0.05;x.beginPath();x.moveTo(-s*0.3,s*0.12);x.lineTo(-s*0.12,s*0.3);x.stroke();};
  if(i===0)bar(2);else if(i===1)bar(3);else if(i<=4){const n=i-1,w=s*0.32;for(let k=0;k<n;k++)leaf((k-(n-1)/2)*w,0,0,n>2?0.8:0.95);}
  else{sword();leaf(s*0.06,-s*0.02,-0.6,0.7);if(i===6)leaf(-s*0.06,s*0.05,0.6,0.7);}
  x.restore();}
const WINGS=[[1,'כנף טייס','#b08d57'],[25,'כנף כסף','#cfd3d8'],[100,'כנף זהב','#e2c48c']];
const wingOf=L=>{let w=null;for(const q of WINGS)if(L.n>=q[0])w=q;return w;};
const wingSvg=c=>`<svg viewBox="0 0 64 24" aria-hidden="true"><path fill="${c}" d="M32 6c3 0 5 3 5 6s-2 6-5 6-5-3-5-6 2-6 5-6zM26 10C18 6 8 5 1 6c6 2 10 4 13 6-3 0-7 1-10 2 6 0 13 0 21-1zM38 10c8-4 18-5 25-4-6 2-10 4-13 6 3 0 7 1 10 2-6 0-13 0-21-1z"/></svg>`;
/* one ribbon per achievement: two stripes in colours of its own */
const RIBC=['#1f4fa3','#c9a564','#9c2f2f','#2f6b4f','#5a4a8a','#c96a2a','#2c7f8f','#8a8f96','#b03a5b','#3e5c2b','#d4b13f'];
const ribbon=k=>{const a=RIBC[k%RIBC.length],b=RIBC[(k*7+3)%RIBC.length];return `<i style="background:linear-gradient(90deg,${a} 0 30%,${b} 30% 42%,${a} 42% 58%,${b} 58% 70%,${a} 70%)"></i>`;};
function showCareer(){const L=readLog(),A=readAch(),xp=xpOf(L,A),rk=rankX(xp),P=readPilot();
  const cv=$('cIns');if(cv){const x=cv.getContext('2d');x.clearRect(0,0,cv.width,cv.height);drawIns(x,rk.i,cv.width/2,cv.height/2,cv.width*0.8);}
  $('cRank').textContent=rk.name+(P.name?' '+P.name:'');$('cBar').style.width=Math.round(rk.frac*100)+'%';
  $('cXp').textContent=`${xp.toLocaleString('en')} נק׳ ניסיון`+(rk.next?` · עוד ${(rk.next[0]-xp).toLocaleString('en')} ל${rk.next[1]}`:' · הדרגה הגבוהה ביותר');
  const w=wingOf(L);$('cWings').innerHTML=w?wingSvg(w[2])+`<span>${w[1]}</span>`:'<span class="note">הכנף הראשונה אחרי הגיחה הראשונה</span>';
  const got=ACH.map((q,k)=>A[q[0]]?k:-1).filter(k=>k>=0);$('cRib').innerHTML=got.length?got.map(k=>ribbon(k).replace('<i ',`<i title="${ACH[k][1]}" `)).join(''):'<span class="note">עיטורים מתקבלים על הישגים</span>';
  const ch=$('rankChip');if(ch){ch.hidden=false;ch.innerHTML=`<canvas width="40" height="40" aria-hidden="true"></canvas><span>${rk.name} · ${xp.toLocaleString('en')} נק׳</span>`;const c2=ch.querySelector('canvas');drawIns(c2.getContext('2d'),rk.i,20,20,30);}}
/* the pilot card: a picture to keep or send, drawn on a canvas */
function pilotCard(){const W0=1080,H0=1350,c=document.createElement('canvas');c.width=W0;c.height=H0;const x=c.getContext('2d'),L=readLog(),A=readAch(),xp=xpOf(L,A),rk=rankX(xp),P=readPilot(),cs=getComputedStyle(document.body),F=n=>cs.getPropertyValue(n);
  let g=x.createRadialGradient(W0/2,380,40,W0/2,380,900);g.addColorStop(0,'#2e2617');g.addColorStop(0.55,'#141314');g.addColorStop(1,'#08090b');x.fillStyle=g;x.fillRect(0,0,W0,H0);
  x.strokeStyle='rgba(226,196,140,.55)';x.lineWidth=3;x.strokeRect(36,36,W0-72,H0-72);
  x.direction='ltr';x.textAlign='left';x.fillStyle='#e2c48c';x.font=`44px ${F('--display')}`;x.fillText('HaniaFlight',80,120);x.direction='rtl';x.textAlign='right';x.font=`600 34px ${F('--body')}`;x.fillStyle='#a99c84';x.fillText('כרטיס טייס',W0-80,120);
  const em=document.createElement('canvas');em.width=em.height=300;drawEmblem(em.getContext('2d'),P.emblem,300);x.drawImage(em,W0/2-150,190);
  drawIns(x,rk.i,W0/2,600,150);
  x.textAlign='center';x.fillStyle='#f1ece2';x.font=`86px ${F('--display')}`;x.fillText(P.name||'טייס',W0/2,770);
  x.font=`600 40px ${F('--body')}`;x.fillStyle='#e2c48c';x.fillText(rk.name+(P.call?` · "${P.call}"`:''),W0/2,830);
  x.font=`32px ${F('--mono')}`;x.fillStyle='#a99c84';x.direction='ltr';x.fillText(`${xp.toLocaleString('en')} XP`,W0/2,882);x.direction='rtl';
  const h=Math.floor(L.t/3600),mi=Math.floor(L.t%3600/60),st=[['גיחות',L.n],['משימות',L.win],['הפלות',L.mig],['מטרות',L.tgt],['נחיתות',L.land],['שעות',`${h}:${String(mi).padStart(2,'0')}`]];
  st.forEach((r,k)=>{const col=k%3,row=k/3|0,cx=W0-190-col*290,cy=960+row*130;x.fillStyle='rgba(255,255,255,.05)';x.fillRect(cx-120,cy-40,240,110);x.fillStyle='#f1ece2';x.font=`52px ${F('--display')}`;x.textAlign='center';x.direction='ltr';x.fillText(String(r[1]),cx,cy+18);x.direction='rtl';x.font=`600 28px ${F('--body')}`;x.fillStyle='#a99c84';x.fillText(r[0],cx,cy+56);});
  const got=ACH.map((q,k)=>A[q[0]]?k:-1).filter(k=>k>=0).slice(0,14),rw=56,rh=18,per=7;got.forEach((k,j)=>{const a=RIBC[k%RIBC.length],b=RIBC[(k*7+3)%RIBC.length],row=j/per|0,n=Math.min(per,got.length-row*per),x0=W0/2-n*(rw+6)/2+(j%per)*(rw+6),y0=1232+row*(rh+6);x.fillStyle=a;x.fillRect(x0,y0,rw,rh);x.fillStyle=b;x.fillRect(x0+rw*0.3,y0,rw*0.12,rh);x.fillRect(x0+rw*0.58,y0,rw*0.12,rh);});
  const w=wingOf(L);if(w){x.fillStyle=w[2];x.font=`600 28px ${F('--body')}`;x.textAlign='center';x.fillText(w[1],W0/2,1208);}
  x.font=`26px ${F('--mono')}`;x.fillStyle='rgba(226,196,140,.6)';x.direction='ltr';x.fillText('flight.hania360.com',W0/2,H0-56);return c;}
function cardOpen(){const c=pilotCard();$('cardImg').src=c.toDataURL('image/png');show('cardBox',true);
  $('cardShare').hidden=!(navigator.canShare&&navigator.share);
  $('cardShare').onclick=()=>c.toBlob(b=>{if(!b)return;const f=new File([b],'pilot-card.png',{type:'image/png'});if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f],title:'כרטיס הטייס שלי ב-HaniaFlight',text:'flight.hania360.com'}).catch(()=>{});else toast('השיתוף לא זמין כאן. אפשר ללחוץ לחיצה ארוכה על התמונה ולשמור.');},'image/png');
  $('cardSave').onclick=()=>{const a=document.createElement('a');a.href=$('cardImg').src;a.download='haniaflight-pilot.png';document.body.appendChild(a);a.click();a.remove();};}
function showPilot(){const P=readPilot(),L=readLog(),rk=rankOf(L),cv=$('pEmblem');if(!cv)return;drawEmblem(cv.getContext('2d'),P.emblem,cv.width);$('pRank').textContent=rk.name+(P.name?' '+P.name:'');try{showCareer();}catch(e){console.warn('career',e);}
  if(document.activeElement!==$('pName'))$('pName').value=P.name;if(document.activeElement!==$('pCall'))$('pCall').value=P.call;$('pEmb').innerHTML=EMBLEMS.map(e=>`<button data-emb="${e[0]}" aria-pressed="${e[0]===P.emblem}">${e[1]}</button>`).join('');}
function savePilot(ch){const P=Object.assign(readPilot(),ch);try{localStorage.setItem('haniaflight-pilot',JSON.stringify(P));}catch(e){}showPilot();}
$('cardBtn').onclick=cardOpen;$('cardClose').onclick=()=>show('cardBox',false);$('rankChip').onclick=()=>menuTab('pilot');
$('pName').onchange=e=>savePilot({name:e.target.value.trim().slice(0,18)});$('pCall').onchange=e=>savePilot({call:e.target.value.trim().slice(0,10)});
$('pEmb').onclick=e=>{const b=e.target.closest('[data-emb]');if(b){savePilot({emblem:b.dataset.emb});if(W&&state==='menu')newGame('runway',true);}};
function showLog(){showPilot();const L=readLog(),el=$('logbook');if(!el)return;const h=Math.floor(L.t/3600),mi=Math.floor(L.t%3600/60),rank=rankOf(L).name;
  el.innerHTML=[['דרגה',rank],['גיחות',L.n],['משימות שהושלמו',L.win],['הפלות מטוסים',L.mig],['כטב"מים וטילי שיוט',L.uav],['מטרות קרקע',L.tgt],['נחיתות',L.land],['שעות טיסה',`${h}:${String(mi).padStart(2,'0')}`]].map(r=>`<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('');}
function writeLog(){const L=readLog(),s=W.stats;L.n++;if(W.over.win)L.win++;L.mig+=s.mig;if(W.missionId!=='train')L.uav+=s.uav;L.tgt+=s.tgt;L.t+=W.time;if(s.sink!=null&&W.player.alive)L.land++;try{localStorage.setItem('haniaflight-log',JSON.stringify(L));}catch(e){}showLog();}
/* flight recorder and replay */
/* every kill of the sortie, with the weapon that made it, for watching it again in slow motion */
const kills=[],myW=[];let ridN=0,lastGunT=-99;
function noteKill(T,ground){if(!T||!T.pos||kills.length>=12)return;const p=W.player;if(T===p||T.side===0&&!ground)return;let best=null,bd=ground?260:400;
  for(const w of myW){if(W.time-w.t0>200)continue;const d=vdist(w.o.pos,T.pos);if(d<bd&&(!w.o.alive||w.o.result==='hit'||d<40)){bd=d;best=w;}}
  if(!best&&!(W.time-lastGunT<3))return;
  const nm=T.name&&!/^(SAM|LNCH)$/.test(T.name)?T.name:T.type==='UAV'?'כטב"ם':T.type==='CM'?'טיל שיוט':T.type||'מטרה';
  kills.push({t:W.time,t0:best?best.t0:Math.max(0,W.time-6),rid:best?best.rid:0,pos:{...T.pos},name:nm,wpn:best?(best.o.s&&best.o.s.name||W.plane.bomb.name||'פצצה'):'תותח'});}
const rp={t:0,i:0,ev:0,play:true,speed:1,az:0.7,el:0.22,dist:70,drag:false,px:0,py:0,pool:[],ui:-1,cam:0,vel:{x:0,y:0,z:-1},fly:null,recd:null};
const RCAM=[['orbit','מצלמה: סיבוב'],['chase','מצלמה: מאחור'],['nose','מצלמה: אף'],['flyby','מצלמה: מעבר'],['weapon','מצלמה: חימוש'],['top','מצלמה: מלמעלה']];
function recFrame(){if(rec.length>36000)return;const p=W.player,o=new Float32Array(recObj.length*8);recObj.forEach((e,i)=>{const k=i*8;o[k]=e.pos.x;o[k+1]=e.pos.y;o[k+2]=e.pos.z;o[k+3]=e.q.x;o[k+4]=e.q.y;o[k+5]=e.q.z;o[k+6]=e.q.w;o[k+7]=e.alive?1:0;});
  const ms=[];for(const L of[W.missiles,W.bombs])for(const m of L)if(m.alive){if(!m._rid){m._rid=++ridN;if(m.owner===p&&!m.ghost)myW.push({rid:m._rid,o:m,t0:W.time});}ms.push(m.pos.x,m.pos.y,m.pos.z,m.vel.x,m.vel.y,m.vel.z,m._rid);}
  rec.push({t:W.time,p:[p.pos.x,p.pos.y,p.pos.z,p.q.x,p.q.y,p.q.z,p.q.w,p.eng,p.gearPos,p.alive?1:0,p.brakePos],o,m:ms});}
const mmss=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
function startReplay(k){if(rec.length<5)return;rp.kill=null;rp.last=null;for(const L of[W.missiles,W.bombs])for(const m of L)m.alive=false;W.bullets=[];emitters.length=0;chute.visible=false;for(const q of P)q.on=false;
  rp.foc=-1;rp.t=rec[0].t;rp.i=0;rp.ev=0;rp.play=true;rp.speed=1;rp.dist=70;rp.ui=-1;rp.cam=0;rp.fly=null;$('rpCam').textContent=RCAM[0][1];state='replay';show('debrief',false);show('replay',true);$('toast').dataset.on='';radioQ.length=0;$('radio').textContent='';$('rpPlay').textContent='השהה';$('rpSpeed').textContent='×1';
  if(k&&k.t){rp.kill=k;rp.t=Math.max(rec[0].t,(k.rid?k.t0:k.t-6)-0.5);rp.cam=k.rid?4:1;$('rpCam').textContent=RCAM[rp.cam][1];while(rp.i<rec.length-2&&rec[rp.i+1].t<=rp.t)rp.i++;}}
function endReplay(){if(rp.recd)rp.recd.stop();for(const m of rp.pool)m.visible=false;state='debrief';show('replay',false);show('debrief',true);}
function nq(a,i,b,j,k){let d=a[i]*b[j]+a[i+1]*b[j+1]+a[i+2]*b[j+2]+a[i+3]*b[j+3],sg=d<0?-1:1,x=lerp(a[i],b[j]*sg,k),y=lerp(a[i+1],b[j+1]*sg,k),z=lerp(a[i+2],b[j+2]*sg,k),w=lerp(a[i+3],b[j+3]*sg,k),l=Math.hypot(x,y,z,w)||1;return{x:x/l,y:y/l,z:z/l,w:w/l};}
function stepReplay(wall){const t1=rec[rec.length-1].t;if(rp.kill){const k=rp.kill;rp.speed=rp.t<k.t-2.5?1.5:0.3;if(rp.t>=k.t+3&&rp.play){rp.play=false;$('rpPlay').textContent='נגן';}$('rpSpeed').textContent='×'+rp.speed;}if(rp.play){rp.t+=wall*rp.speed;if(rp.t>=t1){rp.t=t1;rp.play=false;$('rpPlay').textContent='נגן';}}
  while(rp.i<rec.length-2&&rec[rp.i+1].t<=rp.t)rp.i++;while(rp.i>0&&rec[rp.i].t>rp.t)rp.i--;
  const A=rec[rp.i],B=rec[Math.min(rp.i+1,rec.length-1)],k=B.t>A.t?clamp((rp.t-A.t)/(B.t-A.t),0,1):0,p=W.player;
  {const dtf=Math.max(0.02,B.t-A.t);if(B!==A)rp.vel={x:(B.p[0]-A.p[0])/dtf,y:(B.p[1]-A.p[1])/dtf,z:(B.p[2]-A.p[2])/dtf};}
  p.pos=v3(lerp(A.p[0],B.p[0],k),lerp(A.p[1],B.p[1],k),lerp(A.p[2],B.p[2],k));p.q=nq(A.p,3,B.p,3,k);p.eng=A.p[7];p.gearPos=A.p[8];p.alive=!!A.p[9];p.brakePos=A.p[10];p.agl=p.pos.y-terrainH(p.pos.x,p.pos.z);
  recObj.forEach((e,i)=>{const m=meshOf.get(e),j=i*8;if(j+7>=A.o.length){e.alive=false;if(m)m.visible=false;return;}const al=A.o[j+7]>0,Bo=B.o.length>j+7?B.o:A.o;e.alive=al;if(m)m.visible=al;if(!al)return;
    e.pos=v3(lerp(A.o[j],Bo[j],k),lerp(A.o[j+1],Bo[j+1],k),lerp(A.o[j+2],Bo[j+2],k));e.q=nq(A.o,j+3,Bo,j+3,k);});
  const n=A.m.length/7,dtm=rp.t-A.t;for(let i=0;i<n;i++){let m=rp.pool[i];if(!m){m=new T.Mesh(mslGeo,lam(0xe6e6e0));scene.add(m);rp.pool.push(m);}const j=i*7;m.visible=true;m.userData.rid=A.m[j+6];m.position.set(A.m[j]+A.m[j+3]*dtm,A.m[j+1]+A.m[j+4]*dtm,A.m[j+2]+A.m[j+5]*dtm);aim(m,{x:A.m[j+3],y:A.m[j+4],z:A.m[j+5]});
    if(rp.play&&rnd()<0.5)spawn(m.position,rv(1),1.6,1.5,7,[0.9,0.9,0.9],0.35);}
  for(let i=n;i<rp.pool.length;i++)rp.pool[i].visible=false;
  while(rp.ev>0&&recEv[rp.ev-1].t>rp.t)rp.ev--;while(rp.ev<recEv.length&&recEv[rp.ev].t<=rp.t){const e=recEv[rp.ev++];if(rp.play&&rp.t-e.t<1.5)explosion(e.pos,e.size,e.ground);}
  const ui=rp.t*4|0;if(ui!==rp.ui){rp.ui=ui;const t0=rec[0].t;if(document.activeElement!==$('rpSeek'))$('rpSeek').value=String(Math.round((rp.t-t0)/Math.max(0.1,t1-t0)*1000));$('rpTime').textContent=mmss(rp.t)+' / '+mmss(t1);}}
$('rpCam').onclick=()=>{rp.cam=(rp.cam+1)%RCAM.length;rp.fly=null;$('rpCam').textContent=RCAM[rp.cam][1];};
/* Tacview-style view of the replay: every aircraft and weapon labelled with height and speed, its track for the last 40 seconds,
   a drop line to the ground; tap a label to fly the camera round that one */
function rpFocus(){if(rp.foc>=0){const e=recObj[rp.foc];if(e&&e.alive)return e.pos;}return W.player.pos;}
const tacName=e=>e.type==='TANKER'?'TANKER':e.type==='HELO'?'HELO':e.type==='UAV'?'UAV':e.type==='CM'?'CRUISE':e.label||e.name||e.type||'?';
function drawTac(){const A=rec[rp.i];if(!A)return;const i0=rp.i,step=10,N=40,p=W.player,cp=camera.position;rp.lbl=[];u=clamp(Math.min(vw,vh)/600,0.95,1.3);
  ctx.save();ctx.lineWidth=1.4;ctx.textBaseline='middle';ctx.shadowColor='rgba(0,0,0,0.9)';ctx.shadowBlur=3;
  const vel=(j,o)=>{const B=rec[Math.min(i0+1,rec.length-1)],P=rec[Math.max(0,i0-1)],dt=Math.max(0.05,B.t-P.t),a=o<0?P.p:P.o,b=o<0?B.p:B.o,k=o<0?0:o*8;if(!a||!b||b.length<=k+2)return 0;return Math.hypot(b[k]-a[k],b[k+1]-a[k+1],b[k+2]-a[k+2])/dt;};
  const track=(get,col)=>{ctx.strokeStyle=col;ctx.globalAlpha=0.75;ctx.beginPath();let pen=false;for(let n=N;n>=0;n--){const j=i0-n*step;if(j<0)continue;const q=get(rec[j]);if(!q){pen=false;continue;}const s=proj(q[0],q[1],q[2]);if(!s.ok){pen=false;continue;}if(pen)ctx.lineTo(s.x,s.y);else ctx.moveTo(s.x,s.y);pen=true;}
    const q=get(A);if(q&&pen){const s=proj(q[0],q[1],q[2]);if(s.ok)ctx.lineTo(s.x,s.y);}ctx.stroke();ctx.globalAlpha=1;};
  const tag=(x,y,z,name,col,spd,id)=>{const s=proj(x,y,z);if(!s.ok)return;const g=proj(x,terrainH(x,z),z);ctx.strokeStyle=col;ctx.globalAlpha=0.35;if(g.ok)line(s.x,s.y,g.x,g.y);ctx.globalAlpha=1;
    const r=5;ctx.beginPath();ctx.moveTo(s.x,s.y-r);ctx.lineTo(s.x+r,s.y);ctx.lineTo(s.x,s.y+r);ctx.lineTo(s.x-r,s.y);ctx.closePath();ctx.stroke();
    if(id===rp.foc){ctx.beginPath();ctx.arc(s.x,s.y,11,0,7);ctx.stroke();}
    const d=Math.hypot(x-cp.x,y-cp.y,z-cp.z);txt(name,s.x+9,s.y-8,'left',14,col);txt(`${Math.round(y*FT/100)*100}FT ${Math.round(spd*KT)}KT`+(id!==-1&&id!==-9?` ${(Math.hypot(x-p.pos.x,y-p.pos.y,z-p.pos.z)/NM).toFixed(1)}NM`:''),s.x+9,s.y+8,'left',12,col);
    if(id!==-9)rp.lbl.push({x:s.x,y:s.y,id});};
  const BLUE='#7cc4ff',REDC='#ff7a6e',WHT='#f2f2ea';
  if(p.alive){track(F=>F.p.slice(0,3),BLUE);tag(p.pos.x,p.pos.y,p.pos.z,W.call||'OWN',BLUE,vel(0,-1),-1);}
  recObj.forEach((e,i)=>{if(!e.alive)return;const c=e.side?REDC:BLUE;track(F=>F.o.length>i*8+7&&F.o[i*8+7]>0?[F.o[i*8],F.o[i*8+1],F.o[i*8+2]]:null,c);tag(e.pos.x,e.pos.y,e.pos.z,tacName(e),c,vel(0,i),i);});
  /* weapons: their tracks are found by id in the earlier frames */
  const n=A.m.length/7;for(let k=0;k<n;k++){const rid=A.m[k*7+6];track(F=>{for(let j=0;j<F.m.length;j+=7)if(F.m[j+6]===rid)return[F.m[j],F.m[j+1],F.m[j+2]];return null;},WHT);
    tag(A.m[k*7],A.m[k*7+1],A.m[k*7+2],'WPN',WHT,Math.hypot(A.m[k*7+3],A.m[k*7+4],A.m[k*7+5]),-9);}
  ctx.restore();}
$('rpTac').onclick=()=>{rp.tac=!rp.tac;$('rpTac').dataset.on=rp.tac?'1':'';if(!rp.tac)rp.foc=-1;};
glc.addEventListener('pointerup',e=>{if(state!=='replay'||!rp.tac||!rp.lbl)return;if(Math.hypot(e.clientX-rp.dx0,e.clientY-rp.dy0)>8)return;const r=glc.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
  let b=null,bd=34;for(const l of rp.lbl){const d=Math.hypot(l.x-x,l.y-y);if(d<bd){bd=d;b=l;}}if(b){rp.foc=b.id;if(RCAM[rp.cam][0]!=='orbit'&&RCAM[rp.cam][0]!=='top'){rp.cam=0;$('rpCam').textContent=RCAM[0][1];}}});
/* saving a clip: records the 3D view while the replay plays, where the browser can do it */
const canClip=!NAT&&typeof MediaRecorder!=='undefined'&&!!glc.captureStream;$('rpRec').hidden=!canClip;
$('rpRec').onclick=()=>{if(rp.recd){rp.recd.stop();return;}try{const parts=[],mr=new MediaRecorder(glc.captureStream(30));rp.recd=mr;$('rpRec').textContent='עצור ושמור';$('rpRec').dataset.on='1';
    mr.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};mr.onstop=()=>{rp.recd=null;$('rpRec').textContent='הקלט קטע';$('rpRec').dataset.on='';const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(parts,{type:parts[0]?parts[0].type:'video/webm'}));a.download='haniaflight-replay.webm';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),20000);};mr.start();
  }catch(e){rp.recd=null;$('rpRec').hidden=true;}};
$('watch').onclick=()=>startReplay();$('rpExit').onclick=endReplay;$('rpPlay').onclick=()=>{if(!rp.play&&rp.t>=rec[rec.length-1].t-0.05){rp.t=rec[0].t;rp.ev=0;}rp.play=!rp.play;$('rpPlay').textContent=rp.play?'השהה':'נגן';};
$('rpSpeed').onclick=()=>{rp.speed=rp.speed>=8?1:rp.speed*2;$('rpSpeed').textContent='×'+rp.speed;};$('rpIn').onclick=()=>{rp.dist=Math.max(18,rp.dist*0.7);};$('rpOut').onclick=()=>{rp.dist=Math.min(4000,rp.dist*1.45);};
$('rpSeek').oninput=e=>{const t0=rec[0].t,t1=rec[rec.length-1].t;rp.t=t0+(+e.target.value/1000)*(t1-t0);};
glc.addEventListener('pointerdown',e=>{if(state!=='replay')return;rp.drag=true;rp.dx0=e.clientX;rp.dy0=e.clientY;rp.px=e.clientX;rp.py=e.clientY;try{glc.setPointerCapture(e.pointerId);}catch(_){}});
glc.addEventListener('pointermove',e=>{if(state!=='replay'||!rp.drag)return;rp.az-=(e.clientX-rp.px)*0.006;rp.el=clamp(rp.el+(e.clientY-rp.py)*0.005,-0.3,1.4);rp.px=e.clientX;rp.py=e.clientY;});
for(const ev of['pointerup','pointercancel'])glc.addEventListener(ev,()=>{rp.drag=false;});
glc.addEventListener('wheel',e=>{if(state!=='replay')return;e.preventDefault();rp.dist=clamp(rp.dist*(e.deltaY>0?1.15:0.87),18,4000);},{passive:false});
/* campaigns: linked sorties. What you achieve in one changes the next; a failed stage can be skipped at a price.
   The second, beyond the sea, also keeps a fleet of jets and a stock of weapons from sortie to sortie. */
const CAMP=[
  {id:'intercept',t:'לילה ראשון',b:()=>'מטח משולב חוצה את הגבול: שמונה כטב"מי תקיפה בשני גלים ואחריהם שני טילי שיוט. זו פתיחת המערכה, והיא נפתחת בהגנה.',g:['להפיל את הכטב"מים לפני קו ההגנה','ליירט את טילי השיוט מהחזית','לא יותר משתי חדירות']},
  {id:'duel',foe:'mig29',t:'עליונות אווירית',b:()=>'מטוסי האויב עולים לאוויר כדי להגן על מערך הטילים. ניצחון כאן משאיר את השמיים נקיים לשלבים הבאים: בתקיפה לא יהיו מיירטים, ובליווי יעלה רק זוג אחד.',g:['להפיל את זוג המיג-29','לחזור עם המטוס']},
  {id:'sead',t:'פתיחת מסדרון',b:()=>'שלוש סוללות נ"מ חוסמות את הדרך לאתר השיגור. אם כולן יושמדו, התקיפה בשלב הבא תהיה מול אתר חשוף.',g:['להשמיד את סוללת ה-SA-10','להשמיד את שתי סוללות ה-SA-6','להתמודד עם זוג מיג-21 שיוזנק']},
  {id:'strike',t:'פטיש ברזל',b:c=>'תקיפת אתר השיגור: שני משגרים ובונקר פיקוד. '+(c.sead?'הסוללה שהגנה עליו הושמדה. ':'הסוללה שמגינה עליו עדיין פעילה, טווח 45 ק"מ. ')+(c.air?'אין מיירטים באוויר.':'זוג מיג-29 בכוננות מעל המטרה.'),g:['ליירט ארבעה כטב"מים בדרך','להשמיד שני משגרים ובונקר','לנחות בבסיס']},
  {id:'escort',t:'הגל השני',b:c=>'זוג מטוסי תקיפה יוצא להשלים את ההשמדה, ואתה מלווה אותו. '+(c.air?'אחרי קרב האוויר נשאר לאויב זוג מיירטים אחד.':'האויב עוד מחזיק שני זוגות מיירטים, והם יעלו בזה אחר זה.'),g:['לשמור על המובילים עד לשחרור','לפחות מוביל אחד חוזר']},
  {id:'convoy',t:'מרדף',b:()=>'מה שנשאר מהמערך נסוג בשיירה של שש משאיות, עם סוללה קצרת טווח. המטרות נעות: פצצת לייזר או תותח.',g:['להשמיד את כל שש המשאיות לפני שיגיעו לקו','להיזהר מסוללת ה-SA-8']},
  {id:'duel',foe:'su27',t:'הקרב האחרון',b:()=>'זוג סוחוי-27 מוזנק לנקמה. מכ"ם ארוך יותר משלך, וכפול טילים. זה השלב האחרון.',g:['להפיל את שני הסוחוי']}];
const CAMP2=[
  {id:'stealth',t:'עין בשמיים',b:()=>'לפני שיוצאים מעבר לים, האויב בודק את ההגנה שלנו: כטב"ם חמקן צמוד לקרקע, בין כטב"מי הטעיה. אם הוא עובר, הוא יצלם את הבסיס.',g:['ליירט את הכטב"ם החמקן לפני קו ההגנה','לחסוך טילים: המלאי משותף לכל המערכה']},
  {id:'sead',t:'מסדרון מעל הים',b:()=>'שלוש סוללות על החוף הרחוק חוסמות את הדרך. אם כולן יושמדו, באתר המטרה לא תחכה הסוללה הארוכה.',g:['להשמיד את שלוש הסוללות','הדרך ארוכה: המתדלק מחכה מעל הים']},
  {id:'recon',t:'לפני המכה',b:()=>'צריך תמונות עדכניות של שלושה אתרים לפני התקיפה. בלי חימוש לקרקע, רק הפוד.',g:['לצלם שלושה אתרים','להביא את התמונות הביתה']},
  {id:'csar',t:'אף אחד לא נשאר מאחור',b:()=>'טייס מהגיחה הקודמת נטש מעל הים. מסוק חילוץ יוצא אליו, וזוג מיג-21 יעלה לצוד אותו.',g:['לשמור על המסוק עד שיחזור עם הטייס']},
  {id:'strike',t:'המכה הגדולה',b:c=>'תקיפת אתר השיגור מעבר לים. '+(c.sead?'הסוללה הארוכה שותקה בשלב השני. ':'הסוללה הארוכה עדיין פעילה. ')+'בדרך מחכות ספינת טילים, סוללה נסתרת ומיג שטס נמוך. בלי תדלוק אין חזרה.',g:['להשמיד שני משגרים ובונקר','לתדלק בדרך','לנחות בבסיס']}],camp={on:false,n:1};
/* third campaign: the carrier group. Every sortie launches from the ship and ends only with the hook on a wire. */
const CAMP3=[
  {id:'intercept',t:'הגל הראשון',b:()=>'קבוצת הנושאת הגיעה לחוף האויב, והוא עונה במטח כטב"מים וטילי שיוט לעבר החוף שלנו. משגרים אותך מהקטפולטה ליירט. בסוף הגיחה: נחיתה על הנושאת.',g:['ליירט את המטח','לחזור ולנחות על הנושאת']},
  {id:'recon',t:'עיניים על החוף',b:()=>'לפני שהצי מתקרב, צריך תמונות של שלושה אתרים על החוף. רק הפוד, בלי חימוש לקרקע.',g:['לצלם שלושה אתרים','לנחות על הנושאת עם התמונות']},
  {id:'naval',t:'ספינות הטילים',b:()=>'שלוש ספינות טילים של האויב יוצאות לכיוון הנושאת. טילי ים מבטן המטוס, משיגור מחוץ לטווח ההגנה שלהן.',g:['להטביע את שלוש ספינות הטילים','לנחות על הנושאת']},
  {id:'sead',t:'פתיחת החוף',b:()=>'שלוש סוללות נ"מ חוסמות את הדרך מהים אל אתר השיגור. אם כולן יושמדו, התקיפה בשלב הבא תהיה מול אתר חשוף.',g:['להשמיד את שלוש הסוללות','לנחות על הנושאת']},
  {id:'strike',t:'מכה מהים',b:c=>'תקיפת אתר השיגור, מהנושאת. '+(c.sead?'הסוללות על החוף שותקו. ':'הסוללות עדיין פעילות. ')+'הדרך חזרה ארוכה: תכנן את הדלק לנחיתה.',g:['להשמיד את המשגרים והבונקר','לנחות על הנושאת']},
  {id:'duel',foe:'su27',t:'השמיים מעל הצי',b:()=>'זוג סוחוי-27 יוצא לנקום בנושאת. זה השלב האחרון: להפיל את שניהם, ולחזור הביתה אל הסיפון.',g:['להפיל את שני הסוחוי','לנחות על הנושאת']}];
const CZ={1:{i:0,sead:false,air:false,skipped:0,done:0},3:{i:0,sead:false,air:false,skipped:0,done:0,traps:0,wires:0},2:{i:0,sead:false,air:false,skipped:0,done:0,jets:4,rep:0,faults:[],aam:16,bomb:12}};
const CL=n=>n===2?CAMP2:n===3?CAMP3:CAMP,CK=n=>n===2?'haniaflight-camp2':n===3?'haniaflight-camp3':'haniaflight-camp';
function readCamp(n=camp.n){try{const c=Object.assign({},CZ[n],JSON.parse(localStorage.getItem(CK(n))||'{}'));c.i=clamp(c.i|0,0,CL(n).length-1);return c;}catch(e){return{...CZ[n]};}}
function saveCamp(c,n=camp.n){try{localStorage.setItem(CK(n),JSON.stringify(c));}catch(e){}showCamp();}
const fleetLine=c=>`מטוסים כשירים ${c.jets-c.rep} מתוך ${c.jets}${c.rep?' (אחד בתיקון)':''} · טילי אוויר־אוויר במלאי ${c.aam} · חימוש לקרקע ${c.bomb}`;
function showCamp(){for(const n of[1,2,3]){const c=readCamp(n),L=CL(n),st=L[c.i],x=n>1?String(n):'';$('campStage'+x).textContent=`שלב ${c.i+1} מתוך ${L.length}: ${st.t}`;$('campText'+x).textContent=st.b(c)+(c.done?` המערכה הושלמה ${c.done} פעמים.`:'');}$('campFleet').textContent=fleetLine(readCamp(2));{const c=readCamp(3);$('campTraps').textContent=c.traps?`נחיתות על הנושאת: ${c.traps}, ממוצע כבל ${(c.wires/c.traps).toFixed(1)} (הטוב ביותר: 3).`:'';}}
function campAdvance(c,won,n=camp.n){const L=CL(n),st=L[c.i];if(won){if(st.id==='sead')c.sead=true;if(n===1&&st.id==='duel'&&c.i<3)c.air=true;}else c.skipped++;c.i++;let t;
  if(c.i>=L.length){const sk=c.skipped;t=sk?`המערכה הסתיימה. ${L.length-sk} מתוך ${L.length} שלבים הושלמו.`:`המערכה הושלמה במלואה! כל ${L.length} השלבים מאחוריך.`;Object.assign(c,CZ[n],{done:c.done+(sk?0:1)});if(!sk)unlock(n===2?'campaign2':'campaign');}
  else t=`המערכה: עברת לשלב ${c.i+1}, ${L[c.i].t}.`;saveCamp(c,n);return t;}
/* second campaign, after every sortie: the jet is lost, goes to repair or is ready; spent weapons leave the stock */
function campLogistics(){if(!camp.on||camp.n!==2)return'';const c=readCamp(2),w=W.w,l0=W.load0||{aam:0,bomb:0},lost=!W.player.alive||!!W.ejected;
  c.aam=Math.max(0,c.aam-(lost?l0.aam:l0.aam-(w.aim120+w.python)));c.bomb=Math.max(0,c.bomb-(lost?l0.bomb:l0.bomb-w.spice));let t='';
  if(lost){c.jets--;c.rep=0;c.faults=[];t=`מטוס אבד, נותרו ${c.jets}. `;}else if(W.dmg.length){c.rep=1;c.faults=W.dmg.map(d=>d.t.split(' ')[0]);t='המטוס חזר פגוע ויישאר בתיקון בגיחה הבאה. ';}else{c.rep=0;c.faults=[];}
  if(c.jets<=0){Object.assign(c,CZ[2],{done:c.done});saveCamp(c,2);camp.reset=true;return t+'לא נשארו מטוסים כשירים. המערכה מתחילה מחדש.';}
  saveCamp(c,2);return t+`במלאי: ${c.aam} טילים, ${c.bomb} חימושים לקרקע.`;}
/* ===== 4.0 war room: a live operation on a tactical board. Pick a target, fly it, and the front moves with the result ===== */
const WAR_T=[
  ['sa11','סוללת SA-11','sead','n',0.6,0.17],['hq','מפקדה בהרים','low','n',0.86,0.2],['conv','שיירת אספקה','convoy','n',0.42,0.23],
  ['base','בסיס אוויר T-4','strike','c',0.86,0.43],['ewr','מכ"ם התרעה','sead','c',0.6,0.38],['launch','אתר שיגור','strike','c',0.72,0.56],['line','כוחות בקו','cas','c',0.42,0.5],
  ['port','נמל טילים','naval','s',0.28,0.8],['uav','שדה כטב"מים','stealth','s',0.58,0.75],['depot','מחסני תחמושת','recon','s',0.84,0.88]];
const WAR_S={n:'צפון',c:'מרכז',s:'דרום'},WAR_M={sead:'דיכוי נ"מ',low:'חדירה נמוכה',convoy:'סיור חמוש',strike:'תקיפה',cas:'סיוע קרוב',naval:'תקיפה ימית',stealth:'ציד כטב"ם',recon:'צילום',intercept:'יירוט'};
const war={on:false,sel:null};
function readWar(){try{const w=JSON.parse(localStorage.getItem('haniaflight-war')||'null');if(w&&w.v===1)return w;}catch(e){}return{v:1,dead:{},front:{n:0.3,c:0.3,s:0.3},threat:0,n:0,wins:0,raid:false,log:[]};}
function saveWar(w){try{localStorage.setItem('haniaflight-war',JSON.stringify(w));}catch(e){}}
function warPick(){const w=readWar();if(w.raid)return{id:'raid',name:'גל תקיפה של האויב',m:'intercept',sec:'c',x:0.95,y:0.5};const t=WAR_T.find(q=>q[0]===war.sel&&!w.dead[q[0]])||WAR_T.find(q=>!w.dead[q[0]]);return t?{id:t[0],name:t[1],m:t[2],sec:t[3],x:t[4],y:t[5]}:null;}
function drawWar(){const cv=$('warMap');if(!cv||!cv.offsetWidth)return;const d=Math.min(window.devicePixelRatio||1,2),Wd=cv.offsetWidth,H=Math.round(Wd*0.66);cv.width=Wd*d;cv.height=H*d;cv.style.height=H+'px';const x=cv.getContext('2d');x.setTransform(d,0,0,d,0,0);
  const w=readWar(),G='#46ff8c',X=v=>v*Wd,Y=v=>v*H,mono=getComputedStyle(document.body).getPropertyValue('--mono');x.fillStyle='#030805';x.fillRect(0,0,Wd,H);
  x.strokeStyle='rgba(70,255,140,.07)';x.lineWidth=1;for(let i=1;i<12;i++){x.beginPath();x.moveTo(X(i/12),0);x.lineTo(X(i/12),H);x.stroke();}for(let i=1;i<8;i++){x.beginPath();x.moveTo(0,Y(i/8));x.lineTo(Wd,Y(i/8));x.stroke();}
  /* the sea on the west, the coast wavy */x.fillStyle='rgba(30,90,140,.35)';x.beginPath();x.moveTo(0,0);for(let i=0;i<=20;i++){const yy=i/20;x.lineTo(X(0.1+Math.sin(yy*9)*0.025+yy*0.08),Y(yy));}x.lineTo(0,H);x.fill();
  /* the front, sector by sector: ours to the west of it */const fx=k=>0.3+w.front[k]*0.45,pts=[[fx('n'),0],[fx('n'),0.3],[fx('c'),0.36],[fx('c'),0.64],[fx('s'),0.7],[fx('s'),1]];
  x.fillStyle='rgba(70,255,140,.06)';x.beginPath();x.moveTo(0,0);for(const q of pts)x.lineTo(X(q[0]),Y(q[1]));x.lineTo(0,H);x.fill();x.fillStyle='rgba(255,92,79,.06)';x.beginPath();x.moveTo(Wd,0);for(const q of pts)x.lineTo(X(q[0]),Y(q[1]));x.lineTo(Wd,H);x.fill();
  x.strokeStyle='#ffbe55';x.lineWidth=2;x.setLineDash([8,5]);x.beginPath();pts.forEach((q,i)=>i?x.lineTo(X(q[0]),Y(q[1])):x.moveTo(X(q[0]),Y(q[1])));x.stroke();x.setLineDash([]);
  x.strokeStyle='rgba(70,255,140,.25)';x.setLineDash([3,6]);for(const yy of[1/3,2/3]){x.beginPath();x.moveTo(0,Y(yy));x.lineTo(Wd,Y(yy));x.stroke();}x.setLineDash([]);
  x.font=`11px ${mono}`;x.direction='ltr';x.fillStyle='rgba(70,255,140,.6)';x.textAlign='left';x.fillText('NORTH',6,14);x.fillText('CENTER',6,Y(1/3)+14);x.fillText('SOUTH',6,Y(2/3)+14);x.textAlign='right';x.fillText(`OPS ${w.n}  WIN ${w.wins}  THREAT ${w.threat}`,Wd-6,14);
  const sel=warPick();for(const t of WAR_T){const dead=!!w.dead[t[0]],px=X(t[4]),py=Y(t[5]),on=sel&&sel.id===t[0];
    if(dead){x.strokeStyle='rgba(160,170,165,.6)';x.lineWidth=2;x.beginPath();x.moveTo(px-6,py-6);x.lineTo(px+6,py+6);x.moveTo(px+6,py-6);x.lineTo(px-6,py+6);x.stroke();}
    else{x.fillStyle=on?'#ff5c4f':'rgba(255,92,79,.75)';x.beginPath();x.moveTo(px,py-8);x.lineTo(px+8,py);x.lineTo(px,py+8);x.lineTo(px-8,py);x.closePath();x.fill();}
    if(on){x.strokeStyle=G;x.lineWidth=1.5;const r=16;x.beginPath();for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]]){x.moveTo(px+sx*r,py+sy*r*0.4);x.lineTo(px+sx*r,py+sy*r);x.lineTo(px+sx*r*0.4,py+sy*r);}x.stroke();}
    x.font=`600 ${on?12:10}px ${getComputedStyle(document.body).getPropertyValue('--body')}`;x.direction='rtl';x.textAlign='center';x.fillStyle=dead?'rgba(160,170,165,.6)':on?'#d9ffe6':'rgba(185,255,210,.75)';x.fillText(t[1],px,py+(on?28:22));}
  if(w.raid){const t=(performance.now()/400|0)%2;x.strokeStyle=t?'#ff5c4f':'rgba(255,92,79,.4)';x.lineWidth=2.5;for(const yy of[0.42,0.5,0.58]){x.beginPath();x.moveTo(X(0.98),Y(yy));x.lineTo(X(0.86),Y(yy));x.lineTo(X(0.89),Y(yy)-5);x.moveTo(X(0.86),Y(yy));x.lineTo(X(0.89),Y(yy)+5);x.stroke();}}
  /* our base */x.fillStyle=G;x.beginPath();x.arc(X(0.2),Y(0.5),5,0,7);x.fill();x.font=`11px ${mono}`;x.direction='ltr';x.textAlign='center';x.fillText('BASE',X(0.2),Y(0.5)+17);}
function showWar(){const el=$('warBox');if(!el)return;const w=readWar(),left=WAR_T.filter(t=>!w.dead[t[0]]),sel=warPick();
  $('warStat').textContent=left.length?`${WAR_T.length-left.length} מתוך ${WAR_T.length} יעדים הושמדו`:'המבצע הסתיים בניצחון';
  $('warList').innerHTML=WAR_T.map(t=>`<button data-war="${t[0]}" aria-pressed="${!!(sel&&sel.id===t[0])}"${w.dead[t[0]]||w.raid?' disabled':''}>${t[1]}</button>`).join('');
  $('warSel').innerHTML=sel?(w.raid?`<b class="raid">התרעה: ${sel.name} בדרך לבסיסים. היירוט קודם לכל יעד אחר.</b>`:`<b>${sel.name}</b> · ${WAR_M[sel.m]} · גזרת ${WAR_S[sel.sec]}`)+(w.log.length?`<span class="note">${w.log[w.log.length-1]}</span>`:''):'<b>כל היעדים הושמדו.</b> <span class="note">אפשר לפתוח מבצע חדש.</span>';
  $('warGo').disabled=!sel;$('warGo').textContent=sel?(w.raid?'ליירוט':'טוס למשימה'):'המבצע הושלם';drawWar();}
function warResult(){if(!war.on)return'';war.on=false;const w=readWar(),t=war.cur;if(!t)return'';const win=!!W.over.win;w.n++;let msg;
  if(t.id==='raid'){w.raid=false;if(win){w.threat=0;w.wins++;msg='חדר מלחמה: גל התקיפה נבלם. הלחץ על הבסיסים ירד.';}else{for(const k in w.front)w.front[k]=Math.max(0,w.front[k]-0.17);msg='חדר מלחמה: הגל עבר. הקו נסוג בכל הגזרות.';}}
  else if(win){w.dead[t.id]=1;w.wins++;w.front[t.sec]=Math.min(1,w.front[t.sec]+0.34);w.threat=Math.max(0,w.threat-1);msg=`חדר מלחמה: ${t.name} הושמד. הקו בגזרת ${WAR_S[t.sec]} התקדם.`;}
  else{w.threat++;w.front[t.sec]=Math.max(0,w.front[t.sec]-0.17);msg=`חדר מלחמה: ${t.name} לא הושמד. האויב לוחץ בגזרת ${WAR_S[t.sec]}.`;}
  if(!w.raid&&WAR_T.some(q=>!w.dead[q[0]])&&(w.threat>=3||(w.n%4===0&&t.id!=='raid'))){w.raid=true;msg+=' התרעה: גל תקיפה של האויב בדרך.';}
  if(!WAR_T.some(q=>!w.dead[q[0]])){msg='חדר מלחמה: כל היעדים הושמדו. ניצחון במבצע!';try{unlock('war');}catch(e){}}
  w.log.push(msg);w.log=w.log.slice(-6);saveWar(w);showWar();return msg;}
function warGo(){const t=warPick();if(!t)return;war.cur=t;war.on=true;camp.on=false;daily.on=false;const needS=['sead','low','convoy','strike','cas','naval','recon'].includes(t.m);if(needS&&!R.PLANES[opts.plane].spice)opts.plane='F15I';if(R.PLANES[opts.plane].trainer)opts.plane='F15I';opts.mission=t.m;applyOpts();start(lastMode=t.m==='intercept'||t.m==='stealth'?'air':'runway');war.on=true;}
function campResult(){$('campSkip').hidden=true;if(!camp.on)return'';const lg=campLogistics();if(camp.reset){camp.reset=false;return lg;}const c=readCamp(),id=CL(camp.n)[c.i].id;if(W.missionId!==id)return lg;if(camp.n===3&&W.flags.trap){c.traps++;c.wires+=W.flags.trap;}
  if(!W.over.win){$('campSkip').hidden=false;return(lg?lg+' ':'')+'המערכה: השלב לא הושלם. אפשר לנסות שוב, או להמשיך בלעדיו ולשאת בתוצאות בשלבים הבאים.';}return(lg?lg+' ':'')+campAdvance(c,true);}
$('campSkip').onclick=()=>{$('dCamp').textContent=campAdvance(readCamp(),false);$('campSkip').hidden=true;camp.on=false;};
/* the sortie's settings for World: what the campaign has already achieved, and in the second one, the stock and a jet still under repair */
function campOpts(){if(!camp.on)return{};const c=readCamp();if(camp.n===1)return{noSam:c.sead,noMigs:c.air};if(camp.n===3)return{noSam:c.sead};
  return{noSam:c.sead,stock:{aam:c.aam,bomb:c.bomb},faults:c.rep&&c.jets-c.rep<=0?c.faults:null};}
/* briefing before a campaign sortie: situation, goals and the map with the threats */
function openBrief(n=camp.n){camp.n=n;const c=readCamp(n),st=CL(n)[c.i];let pl=R.PLANES[opts.plane];
  if(n===3&&opts.plane!=='F35C'){opts.plane='F35C';applyOpts();}pl=R.PLANES[opts.plane];
  {const th=n===2?'far':n===3?'south':null;if(th&&opts.theatre!==th){opts.theatre=th;try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));localStorage.setItem('haniaflight-pend','camp'+n);}catch(e){}$('loading').hidden=false;$('loadText').textContent=th==='far'?'טוען את הזירה הרחוקה…':'טוען את זירת הדרום…';location.reload();return;}}
  if(pl.trainer){toast('המערכה טסה במטוסי קרב. בחר רעם, סופה, אדיר או בז.');return;}
  if(!pl.spice&&(st.id==='sead'||st.id==='strike'||st.id==='recon')){toast('לשלב הזה צריך מטוס תקיפה עם פוד. בחר רעם, סופה או אדיר.');$('toast').dataset.on='1';setTimeout(()=>{$('toast').dataset.on='';},3200);return;}
  opts.mission=st.id;if(st.foe)opts.foe=st.foe;applyOpts();
  $('bStage').textContent=`${n===2?'מערכה מעבר לים':n===3?'קבוצת הנושאת':'מערכה'} · שלב ${c.i+1} מתוך ${CL(n).length}`;$('bTitle').textContent=st.t;$('bText').textContent=st.b(c);$('bGoals').innerHTML=st.g.map(x=>`<li>${x}</li>`).join('');
  $('bFleet').hidden=n!==2;$('bFleet').textContent=n===2?fleetLine(c)+(c.rep&&c.jets-c.rep<=0?' · אין מטוס אחר: טסים במטוס הפגוע.':''):'';
  $('bPlane').textContent=pl.name+' · '+(R.GLOBAL?R.globalHome(opts.plane).place:{south:'זירת הדרום',north:'זירת הצפון',far:'הזירה הרחוקה',israel:'מפת ישראל'}[opts.theatre]);const air=st.id==='duel'||st.id==='escort';$('bCold').hidden=air||!!pl.carrier;$('bGo').textContent=air?'לאוויר':pl.carrier?'שיגור מהנושאת':'המראה מהמסלול';
  show('brief',true);
  requestAnimationFrame(()=>{const cv=$('bMap'),r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);cv.width=r.width*d;cv.height=r.height*d;
    const BW=new R.World(Object.assign({start:'air',plane:opts.plane,mission:st.id,foe:st.foe},(camp.on=true,campOpts()))),sW=W,sc=ctx,sv=vw,sh=vh,su=u;camp.on=false;
    try{W=BW;ctx=cv.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.direction='ltr';ctx.textBaseline='middle';vw=r.width;vh=r.height;mapBox=true;drawMap(BW.player,BW.player.euler());}
    finally{W=sW;ctx=sc;vw=sv;vh=sh;u=su;mapBox=false;}});}
$('warGo').onclick=warGo;$('warReset').onclick=()=>{if($('warReset').dataset.sure!=='1'){$('warReset').dataset.sure='1';$('warReset').textContent='בטוח? לחץ שוב';setTimeout(()=>{$('warReset').dataset.sure='';$('warReset').textContent='מבצע חדש';},3000);return;}try{localStorage.removeItem('haniaflight-war');}catch(e){}war.sel=null;$('warReset').dataset.sure='';$('warReset').textContent='מבצע חדש';showWar();};
$('warList').onclick=e=>{const b=e.target.closest('[data-war]');if(b){war.sel=b.dataset.war;showWar();}};$('warMap').onclick=e=>{const r=$('warMap').getBoundingClientRect(),mx=(e.clientX-r.left)/r.width,my=(e.clientY-r.top)/r.height,w=readWar();let best=null,bd=0.08;for(const t of WAR_T){if(w.dead[t[0]])continue;const dd=Math.hypot(t[4]-mx,(t[5]-my)*0.66);if(dd<bd){bd=dd;best=t[0];}}if(best){war.sel=best;showWar();}};
$('campGo').onclick=()=>openBrief(1);$('campGo2').onclick=()=>openBrief(2);$('campGo3').onclick=()=>openBrief(3);$('bBack').onclick=()=>show('brief',false);
$('bGo').onclick=()=>{const st=CL(camp.n)[readCamp().i];show('brief',false);daily.on=false;camp.on=true;start(lastMode=st.id==='duel'||st.id==='escort'?'air':'runway');};
$('bCold').onclick=()=>{show('brief',false);daily.on=false;camp.on=true;start(lastMode='cold');};
$('campReset').onclick=()=>{saveCamp({...CZ[1],done:readCamp(1).done},1);};$('campReset2').onclick=()=>{saveCamp({...CZ[2],done:readCamp(2).done},2);};$('campReset3').onclick=()=>{saveCamp({...CZ[3],done:readCamp(3).done},3);};
/* daily challenge: one sortie a day, the same for everyone on that date, scored */
const MNAME={flyover:'מטס עצמאות',naval:'תקיפה ימית',strike:'פטיש ברזל',intercept:'הגנת שמיים',sead:'דיכוי נ"מ',convoy:'סיור חמוש',escort:'ליווי',duel:'קרב אוויר',csar:'חילוץ',recon:'צילום',stealth:'כטב"ם חמקן',cas:'סיוע קרוב',low:'חדירה נמוכה'};
const daily={on:false,saved:null};
function dailySpec(d=new Date()){const key=d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();let a=key%2147483647;const r=()=>{a=(a*48271)%2147483647;return a/2147483647;};for(let i=0;i<4;i++)r();
  const m=Object.keys(MNAME)[r()*9|0],pls=['F15I','F16I','F35I','F15C'].filter(k=>R.PLANES[k].spice||!['strike','sead','recon','convoy'].includes(m));
  return{key,mission:m,plane:pls[r()*pls.length|0],tod:['day','day','dusk','night'][r()*4|0],wx:['clear','clear','wind','storm','fog'][r()*5|0],diff:['normal','normal','hard'][r()*3|0],fail:r()<0.3?'on':'off',foe:['mig29','su27','mig21'][r()*3|0]};}
function readDaily(){try{return Object.assign({days:{}},JSON.parse(localStorage.getItem('haniaflight-daily')||'{}'));}catch(e){return{days:{}};}}
function dailyScore(){const s=W.stats,o=W.over,p=W.player,win=o.win;let sc=(win?1000:0)+s.mig*150+s.uav*60+s.tgt*120;
  if(win)sc+=Math.max(0,Math.round(600-W.time/2));if(win&&!W.dmg.length)sc+=200;if(p.alive&&!W.ejected&&s.sink!=null&&W.flags.airborne)sc+=s.sink*196.85<200?200:100;if(!p.alive||W.ejected)sc-=300;if(W.diff==='hard')sc=Math.round(sc*1.25);return Math.max(0,sc);}
function showDaily(){const sp=dailySpec(),D=readDaily(),b=D.days[sp.key],pl=R.PLANES[sp.plane];
  $('dailyText').textContent=`${MNAME[sp.mission]} · ${pl.name} · ${{day:'יום',dusk:'שקיעה',night:'לילה'}[sp.tod]} · ${{clear:'בהיר',wind:'רוח צד',storm:'סערה',fog:'ערפל'}[sp.wx]} · ${{normal:'רגיל',hard:'קשה'}[sp.diff]}${sp.fail==='on'?' · עם תקלות':''}`;
  const keys=Object.keys(D.days).sort().reverse().slice(0,7);$('dailyBest').textContent=(b?`השיא שלך היום: ${b.score} נקודות.`:'עוד לא טסת היום.')+(keys.length?' שבוע אחרון: '+keys.map(k=>`${String(k).slice(6)}/${String(k).slice(4,6)}: ${D.days[k].score}${D.days[k].win?'':'✗'}`).join(' · '):'');}
function dailyStart(){const sp=dailySpec();daily.saved=JSON.stringify(opts);Object.assign(opts,{mission:sp.mission,plane:sp.plane,tod:sp.tod,wx:sp.wx,diff:sp.diff,fail:sp.fail,foe:sp.foe,tanks:'0',fuelPct:'80',aam:'full',bomb:'spice'});applyOpts();daily.on=true;camp.on=false;start(lastMode=['duel','escort'].includes(sp.mission)?'air':'runway');}
function dailyResult(){if(!daily.on)return'';const sp=dailySpec(),D=readDaily(),sc=dailyScore(),old=D.days[sp.key];if(!old||sc>old.score)D.days[sp.key]={score:sc,win:!!W.over.win};
  try{localStorage.setItem('haniaflight-daily',JSON.stringify(D));}catch(e){}if(Object.values(D.days).filter(x=>x.win).length>=3)unlock('daily');showDaily();return`אתגר יומי: ${sc} נקודות`+(old?(sc>old.score?` · שיא חדש להיום (קודם ${old.score})`:` · השיא שלך היום ${old.score}`):'');}
function dailyEnd(){if(!daily.saved)return;try{Object.assign(opts,JSON.parse(daily.saved));}catch(e){}daily.saved=null;daily.on=false;applyOpts();}
$('dailyGo').onclick=dailyStart;
/* achievements and personal bests, kept on this device */
const ACH=[['first','טיסה ראשונה','סיימת גיחה'],['kill','הפלה ראשונה','הפלת מטוס אויב'],['ace','אס','חמש הפלות מטוסים במצטבר'],['gun','תותחן','הפלה בתותח'],['butter','נחיתת חמאה','נגיעה בפחות מ-200 רגל לדקה'],
  ['cold','מהדת"ק','המראה אחרי התנעה מלאה מהדת"ק'],['tanker','מחובר','תדלוק אווירי שלם'],['sead','ציד סוללות','כל הסוללות שותקו'],['clean','בלי שריטה','משימה שהושלמה בלי נזק'],
  ['night','ינשוף','משימה שהושלמה בלילה'],['guard','שומר','ליווי ששני המובילים שרדו בו'],['storm','כל מזג אוויר','משימה שהושלמה במזג אוויר סוער'],['campaign','מערכה','כל שבעת שלבי המערכה ברצף'],['eject','כיסא חם','נטשת ונחלצת'],['home','סגירת מעגל','חזרת עם המטוס לתוך הדת"ק'],['school','תלמיד מצטיין','השלמת שיעור הדרכה מתקדם'],
  ['war','חדר מלחמה','ניצחון במבצע חדר המלחמה'],['pair','זוג','נחיתה זוגית עם מספר שתיים'],['rescue','מלאך שומר','חילוץ שהצליח'],['hook','בכבל','עצירה בכבל הבלימה'],['relight','חזרה לחיים','התנעת מנוע באוויר'],['daily','יום אחר יום','השלמת שלושה אתגרים יומיים'],['campaign2','מעבר לים','כל חמשת שלבי המערכה השנייה ברצף']];
function readAch(){try{return JSON.parse(localStorage.getItem('haniaflight-ach')||'{}')||{};}catch(e){return{};}}
const newAch=[];function unlock(id){const a=readAch();if(a[id])return;a[id]=Date.now();try{localStorage.setItem('haniaflight-ach',JSON.stringify(a));}catch(e){}newAch.push(id);showAch();}
function showAch(){const a=readAch(),el=$('achList');if(!el)return;el.innerHTML=ACH.map(x=>`<div class="ach${a[x[0]]?' on':''}"><b>${x[1]}</b><span>${x[2]}</span></div>`).join('');$('achCount').textContent=`${ACH.filter(x=>a[x[0]]).length} מתוך ${ACH.length}`;}
/* records: my own (fastest win per mission, softest touchdown, kills in one sortie, formation, carrier wires, time over target) and
   those of friends met in network rooms, swapped when the room connects */
const RECS=[['sink','נגיעה הרכה ביותר','min',v=>v+' רגל/דקה'],['kills','הכי הרבה הפלות בגיחה','max',v=>String(v)],['form','טיסה במבנה, בעמדה','max',v=>v+'%'],['wire3','כבל 3 בנושאת','max',v=>v+' פעמים'],['tot','דיוק TOT','min',v=>v+' שנ\''],['heli','מסוקים שהופלו בגיחה','max',v=>String(v)]];
function readRec(){try{return JSON.parse(localStorage.getItem('haniaflight-rec')||'{}')||{};}catch(e){return{};}}
function readFrec(){try{return JSON.parse(localStorage.getItem('haniaflight-frec')||'{}')||{};}catch(e){return{};}}
function myRecs(){const r={...readRec()},B=readBest();for(const k in B)r['t:'+k]=B[k].t;return r;}
function noteRecs(){const s=W.stats,p=W.player,r=readRec(),put=(k,v,dir)=>{if(v==null||isNaN(v))return;const o=r[k];if(o==null||(dir==='min'?v<o:v>o))r[k]=v;};
  if(s.sink!=null&&p.alive&&W.flags.airborne)put('sink',Math.round(s.sink*196.85),'min');put('kills',s.mig||0,'max');if(s.form)put('form',s.form.pct,'max');if(s.wire===3)r.wire3=(r.wire3||0)+1;
  if(W.planHit!=null)put('tot',Math.abs(Math.round(W.planHit-W.planTot)),'min');if(s.heli)put('heli',s.heli,'max');try{localStorage.setItem('haniaflight-rec',JSON.stringify(r));}catch(e){}if(mpg.on)mpg.sendRecs();}
function showRecs(){const el=$('recTable');if(!el)return;const me=myRecs(),F=readFrec(),fr=Object.entries(F).sort((a,b)=>(b[1].at||0)-(a[1].at||0)).slice(0,4),cols=[['אני',me],...fr.map(([n,v])=>[n,v.r||{}])];
  const rows=[...Object.keys(MNAME).map(k=>['t:'+k,'ניצחון מהיר: '+MNAME[k],'min',v=>mmss(v)]),...RECS].filter(([k])=>cols.some(c=>c[1][k]!=null));
  if(!rows.length){el.innerHTML='<p class="note">עוד אין שיאים. כל ניצחון, נחיתה וטיסה במבנה נרשמים כאן.</p>';return;}
  el.innerHTML='<table><tr><th></th>'+cols.map(c=>`<th>${esc(c[0])}</th>`).join('')+'</tr>'+rows.map(([k,l,dir,f])=>{const vs=cols.map(c=>c[1][k]),ok=vs.filter(v=>v!=null),b=ok.length>1?(dir==='min'?Math.min(...ok):Math.max(...ok)):null;
    return `<tr><td>${l}</td>`+vs.map(v=>v==null?'<td>—</td>':`<td class="${v===b?'b':''}">${f(v)}${v===b?' ★':''}</td>`).join('')+'</tr>';}).join('')+'</table>';}
function readBest(){try{return JSON.parse(localStorage.getItem('haniaflight-best')||'{}')||{};}catch(e){return{};}}
function judge(){newAch.length=0;const s=W.stats,o=W.over,p=W.player,L=readLog(),id=W.missionId,win=o.win;unlock('first');
  if(s.mig>0)unlock('kill');if(L.mig>=5)unlock('ace');if(s.gunKill)unlock('gun');if(s.sink!=null&&p.alive&&s.sink*196.85<200&&W.flags.airborne)unlock('butter');
  if(s.start==='cold'&&W.flags.airborne)unlock('cold');if(id==='tanker'&&win)unlock('tanker');if(id==='sead'&&win)unlock('sead');if(win&&!W.dmg.length&&id!=='train'&&id!=='tanker')unlock('clean');
  if(win&&tod==='night')unlock('night');if(id==='escort'&&win&&W.strikers.every(k=>k.ac.alive))unlock('guard');if(win&&W.wx==='storm')unlock('storm');if(W.ejected&&W.ejected.safe)unlock('eject');if(s.home)unlock('home');if(id==='train'&&win&&W.lesson!=='basic')unlock('school');if(s.pair)unlock('pair');if(id==='csar'&&win)unlock('rescue');if(p.caught&&p.alive)unlock('hook');if(s.relit)unlock('relight');
  let best=null;if(win){const B=readBest(),k=id+(id==='duel'?'-'+opts.foe:''),old=B[k];if(!old||W.time<old.t){B[k]={t:Math.round(W.time),plane:W.plane.name,diff:W.diff};try{localStorage.setItem('haniaflight-best',JSON.stringify(B));}catch(e){}best={now:true,old};}else best={now:false,old};}
  noteRecs();return best;}
// Hania points: the first win of each mission pays 10 points to the person's Hania360 account
// (signed in at pass.hania360.com; the cookie is shared across hania360.com).
const HP_MISSIONS=['train','strike','intercept','duel','csar','convoy','sead','escort','recon','tanker','stealth','naval','cas','low'];
function hpCsrf(){const c=document.cookie.split(';').map(x=>x.trim()).find(x=>x.startsWith('hp_csrf='));return c?c.slice(8):'';}
function hpAward(){const el=$('dPts');if(!el)return;el.hidden=true;el.textContent='';if(R.GLOBAL)return;
  if(!/(^|\.)hania360\.com$/.test(location.hostname)||!W.over.win||!HP_MISSIONS.includes(W.missionId))return;
  const csrf=hpCsrf();
  if(!csrf){el.innerHTML='כל משימה ראשונה שמנצחים שווה 10 נקודות Hania. <a href="https://pass.hania360.com/?return='+encodeURIComponent(location.href)+'">כניסה ל־Hania360</a>';el.hidden=false;return;}
  fetch('https://pass.hania360.com/api/points/flight',{method:'POST',credentials:'include',headers:{'content-type':'application/json','x-csrf-token':csrf},body:JSON.stringify({mission:W.missionId})})
    .then(r=>r.ok?r.json():null).then(j=>{if(!j)return;el.textContent=j.added?`+${j.added} נקודות Hania · יש לך ${j.balance}`:`נקודות Hania: ${j.balance} (המשימה הזאת כבר זיכתה)`;el.hidden=false;}).catch(()=>{});}
/* the debrief map: the mission area with the path you flew, coloured by height, where you started and the kills */
function drawDebriefMap(){const cv=$('dMap');if(!cv)return;requestAnimationFrame(()=>{const r=cv.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);if(!r.width){cv.hidden=true;return;}cv.hidden=false;cv.width=r.width*d;cv.height=r.height*d;
  const sc=ctx,sv=vw,sh=vh,su=u;try{ctx=cv.getContext('2d');ctx.setTransform(d,0,0,d,0,0);ctx.direction='ltr';ctx.textBaseline='middle';vw=r.width;vh=r.height;mapBox=true;const P=W.player;
    drawMap(P,P.euler(),(X,Y)=>{ctx.lineWidth=2.2;for(let i=1;i<rec.length;i+=2){const a=rec[i-1].p,b=rec[i].p,h=clamp(b[1]/9000,0,1);ctx.strokeStyle=`hsl(${200-h*170},90%,60%)`;ctx.beginPath();ctx.moveTo(X(a[0]),Y(a[2]));ctx.lineTo(X(b[0]),Y(b[2]));ctx.stroke();}
      if(rec.length){const s0=rec[0].p;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(X(s0[0]),Y(s0[2]),4,0,7);ctx.fill();}
      for(const k of kills){const x=X(k.pos.x),y=Y(k.pos.z);ctx.strokeStyle='#ff5c4f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x-5,y-5);ctx.lineTo(x+5,y+5);ctx.moveTo(x+5,y-5);ctx.lineTo(x-5,y+5);ctx.stroke();}});}
  catch(e){}finally{ctx=sc;vw=sv;vh=sh;u=su;mapBox=false;}});}
/* ===== 4.0 kill cam: the last seconds of your own missile or bomb, from right behind it, in slow motion, then the hit ===== */
const kc={on:false,w:null,T:null,t:0,end:0,pos:null,vel:null,hit:false,name:'',seen:new WeakSet(),n:0};
function kcPick(){if(opts.killcam==='off'||kc.on||(mpg&&mpg.on)||xr.on||rear.seat==='wso'||!W||!W.player.alive||walk.on)return;const p=W.player;
  for(const m of W.missiles){if(!m.alive||m.owner!==p||kc.seen.has(m)||m.t<0.8)continue;const T=m.target;if(!T||!T.alive||!T.pos)continue;
    const r=vsub(T.pos,m.pos),d=vlen(r),cl=Math.max(80,vdot(vsub(m.vel,T.vel||v3()),vmul(r,1/Math.max(d,1))));if(d/cl<1.0){kc.seen.add(m);kcGo(m,T,(m.s&&m.s.name)||'טיל');return;}}
  for(const b of W.bombs){if(!b.alive||b.owner!==p||kc.seen.has(b)||b.t<1)continue;const a=b.aim||(b.target&&b.target.pos);if(!a)continue;if(vdist(b.pos,a)/Math.max(60,vlen(b.vel))<1.5){kc.seen.add(b);kcGo(b,b.target,'פצצה');return;}}}
function kcGo(w,T,name){Object.assign(kc,{on:true,w,T,t:0,end:0,w0:W.time,pos:{...w.pos},vel:{...w.vel},hit:false,name});kc.n++;try{Snd.whoosh();}catch(e){}}
function kcStop(){kc.on=false;kc.w=null;kc.T=null;}
/* sim speed while the cam runs: a quarter until the hit, then back to normal over the hold */
const kcScale=()=>!kc.on?1:!kc.end?0.3:clamp(0.3+(kc.t-kc.end)/1.9*0.7,0.3,1);
function kcStep(wall){if(!kc.on)return;kc.t+=wall;const w=kc.w;
  if(w.alive){kc.pos={...w.pos};kc.vel={...w.vel};}else if(!kc.end){kc.end=kc.t;kc.hit=w.result==='hit'||!!(kc.T&&kc.T.alive===false);}
  if((kc.end&&kc.t-kc.end>1.9)||(!kc.end&&W.time-kc.w0>3.5)||kc.t>25||!W.player.alive||state!=='fly')kcStop();}
function kcCam(){const P=kc.pos,V=kc.vel,sp=Math.max(1,vlen(V)),f=vmul(V,1/sp);camera.up.set(0,1,0);
  if(!kc.end){const back=13+Math.min(10,sp*0.012);camera.position.set(P.x-f.x*back,P.y-f.y*back+3.2,P.z-f.z*back);const T=kc.T&&kc.T.pos;
    if(T){const k=0.35;camera.lookAt(P.x+f.x*40*(1-k)+(T.x-P.x)*k*0.2,P.y+f.y*40*(1-k)+(T.y-P.y)*k*0.2,P.z+f.z*40*(1-k)+(T.z-P.z)*k*0.2);}else camera.lookAt(P.x+f.x*40,P.y+f.y*40,P.z+f.z*40);}
  else{const a=(kc.t-kc.end)*0.35+Math.atan2(-f.z,-f.x),r=70,gy=terrainH(P.x,P.z);camera.position.set(P.x+Math.cos(a)*r,Math.max(P.y+22,gy+12),P.z+Math.sin(a)*r);camera.lookAt(P.x,P.y,P.z);}
  cockpit.visible=false;}
function kcHud(){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,vw,vh);const bar=Math.round(vh*0.09);ctx.fillStyle='#000';ctx.fillRect(0,0,vw,bar);ctx.fillRect(0,vh-bar,vw,bar);
  ctx.textBaseline='middle';ctx.font='600 15px '+getComputedStyle(document.body).getPropertyValue('--mono');ctx.fillStyle='#e2c48c';ctx.direction='ltr';ctx.textAlign='left';
  const T=kc.T&&kc.T.pos,d=T?vdist(kc.pos,T):0;ctx.fillText(`KILL CAM  ×${kcScale().toFixed(2)}`,16,bar/2);ctx.textAlign='right';ctx.fillText(kc.end?(kc.hit?'HIT':'MISS'):(T?`${Math.round(d)} m`:''),vw-16,bar/2);
  ctx.textAlign='center';ctx.direction='rtl';ctx.font='700 17px '+getComputedStyle(document.body).getPropertyValue('--body');ctx.fillStyle=kc.end?(kc.hit?'#f0d49b':'#ff8a7a'):'#ebe6d6';
  ctx.fillText(kc.end?(kc.hit?'פגיעה!':'החטאה'):`מצלמת ${kc.name} · נגיעה להמשך`,vw/2,vh-bar/2);
  if(!kc.end&&T){ctx.strokeStyle='rgba(226,196,140,.8)';ctx.lineWidth=1.5;const v=new T3V(T.x,T.y,T.z).project(camera);if(v.z<1){const x=(v.x+1)/2*vw,y=(1-v.y)/2*vh,r=18;ctx.beginPath();for(const[sx,sy]of[[-1,-1],[1,-1],[1,1],[-1,1]]){ctx.moveTo(x+sx*r,y+sy*r*0.45);ctx.lineTo(x+sx*r,y+sy*r);ctx.lineTo(x+sx*r*0.45,y+sy*r);}ctx.stroke();}}}
const T3V=T.Vector3;window.__kc=kc;
addEventListener('pointerdown',()=>{if(kc.on&&!kc.end)kcStop();},true);addEventListener('keydown',e=>{if(kc.on&&!kc.end&&e.code==='Escape')kcStop();},true);
function xpDebrief(){const s=W.stats,el=$('dXp');if(!el)return;const gain=20+(W.over.win?120:0)+s.mig*60+(W.missionId!=='train'?s.uav*20:0)+s.tgt*30+(s.sink!=null&&W.player.alive?40:0)+Math.floor(W.time/60)*2+newAch.length*50;
  const now=xpOf(readLog()),r1=rankX(now),r0=rankX(Math.max(0,now-gain));
  el.innerHTML=`<div class="xprow"><b dir="ltr">+${gain}</b><span>נק׳ ניסיון · ${r1.name}</span></div><div class="xpbar"><i style="width:${Math.round(r1.frac*100)}%"></i></div>`+(r1.i>r0.i?`<div class="rankup"><canvas width="64" height="64" aria-hidden="true"></canvas><span>הועלית לדרגת <b>${r1.name}</b>!</span></div>`:'');
  const c=el.querySelector('.rankup canvas');if(c)drawIns(c.getContext('2d'),r1.i,32,32,48);if(r1.i>r0.i){try{Snd.whoosh();}catch(e){}}showCareer();}
/* flyover smoke: blue from the leader, white from the wings, yours when switched on */
function flySmoke(dt){const A=W.fly,trail=(ac,col)=>{if(!ac||!ac.alive)return;const f=qrot(ac.q,FWD),b=vadd(ac.pos,vmul(f,-9));spawn(b,vmul(ac.vel,0.15),7,2.5,16,col,0.55,{drag:0.6});};
  if(A.smoke){trail(A.lead,[0.22,0.42,0.95]);for(const w of A.wing)trail(w.ac,[0.96,0.96,0.97]);}if(W.player.smoke)trail(W.player,[0.96,0.96,0.97]);}
function debrief(){mpg.end();if(xr.on&&xr.session)xr.session.end().catch(()=>{});hush();state='debrief';writeLog();const best=judge();$('dCamp').textContent=[campResult(),dailyResult(),warResult()].filter(Boolean).join(' · ');hpAward();$('dAch').innerHTML=newAch.map(id=>{const x=ACH.find(q=>q[0]===id);return `<span>הישג חדש: <b>${x[1]}</b> · ${x[2]}</span>`;}).join('');if(rec.length)recFrame();drawDebriefMap();try{xpDebrief();}catch(e){console.warn('xp',e);}{const el=$('dKills');el.innerHTML=kills.length?'<span class="note">צפייה בפגיעה, בהילוך איטי:</span>'+kills.map((k,i)=>`<button data-kill="${i}">${esc(k.name)} · ${esc(k.wpn)}</button>`).join(''):'';for(const b of el.querySelectorAll('[data-kill]'))b.onclick=()=>startReplay(kills[+b.dataset.kill]);}$('watch').hidden=rec.length<20;const o=W.over,s=W.stats,p=W.player,mm=t=>`${Math.floor(t/60)}:${String(Math.floor(t%60)).padStart(2,'0')}`;
  $('dTitle').textContent=o.title;$('dReason').textContent=o.reason||'';$('debrief').dataset.win=o.win?'1':'';
  const rows=W.missionId==='tanker'?[['דלק שהתקבל',`${Math.round(W.ar.taken).toLocaleString('en')} ק"ג`]]:W.missionId==='duel'?[[W.foeName+' שהופלו',`${s.mig} מתוך ${W.migs.length}`]]:W.missionId==='escort'?[['מטוסי תקיפה ששרדו',`${W.strikers.filter(k=>k.ac.alive).length} מתוך ${W.strikers.length}`],['מטרות שהושמדו',`${s.tgt} מתוך ${W.nPrimary}`],['מטוסי אויב שהופלו',`${s.mig} מתוך ${W.migs.length}`]]:W.missionId==='sead'?[['סוללות ששותקו',`${s.tgt} מתוך ${W.nPrimary}`],[W.foeName+' שהופלו',`${s.mig} מתוך ${W.migs.length}`]]:W.missionId==='convoy'?[['כלי רכב שהושמדו',`${s.tgt} מתוך ${W.nPrimary}`],['סוללת הליווי',s.sam?'הושמדה':'לא הושמדה']]:W.missionId==='naval'?[['ספינות שהוטבעו',`${s.tgt} מתוך 3`],['טילים ששוגרו',s.shots]]:W.missionId==='low'?[['המטרה',W.ground.find(g=>g.primary).alive?'לא הושמדה':'הושמדה'],['מול ה-TOT',W.low.hitT!=null?(()=>{const d=Math.round(W.low.hitT-W.tot);return Math.abs(d)<=10?'בזמן ('+(d>=0?'+':'')+d+' ש\')':(d>0?'איחור ':'הקדמה ')+Math.abs(d)+' ש\'';})():'—'],['זוהית במכ"ם',W.low.detected?'כן':'לא']]:W.missionId==='cas'?[['מטרות שהושמדו',`${s.casOk||0} מתוך 3`],['שחרורים בלי אישור',String(W.cas?W.cas.viol:0)],['פגיעה בכוחותינו',s.own?'כן':'לא']]:W.missionId==='csar'?[['המסוק',W.helo.alive?(W.helo.phase==='home'?'חזר עם הטייס':'עדיין באוויר'):'הופל'],[W.foeName+' שהופלו',`${s.mig} מתוך ${W.migs.length}`]]:W.missionId==='recon'?[['אתרים שצולמו',`${s.tgt} מתוך 3`],[W.foeName+' שהופלו',`${s.mig} מתוך ${W.migs.length}`]]:W.missionId==='stealth'?[['הכטב"ם החמקן',W.stealthUav.alive?(W.stealthUav.leaked?'חדר':'לא יורט'):'יורט'],['כטב"מי הטעיה שהופלו',`${s.uav-(W.stealthUav.alive?0:1)} מתוך 3`]]:W.fly?[]:W.missionId==='train'?[['מטרות אימון שהופלו',`${s.uav} מתוך 2`]]:W.missionId==='intercept'?[['איומים שהופלו',`${s.uav} מתוך ${W.nDrone}`],['חדרו',s.leak]]:[['כטב"מים שהופלו',`${s.uav} מתוך 4`+(s.leak?` (${s.leak} חדרו)`:'')],['מיג-29 שהופלו',`${s.mig} מתוך 2`],['מטרות אתר השיגור',`${s.tgt} מתוך 3`],['מכ"ם סוללת הנ"מ',s.sam?'הושמד':'לא הושמד']];
  if(W.atcFull)rows.push(['הפרות מגדל',W.atc.viol.length?W.atc.viol.map(k=>({start:'התנעה',taxi:'הסעה',to:'המראה',land:'נחיתה'})[k]+' ללא אישור').join(', '):'אין']);
  if(W.fly){for(const q of W.fly.passes)rows.push([q.name,`${q.sc} נק׳ · ${q.err} מ' מהעמדה${q.sm?'':' · בלי עשן'}`]);rows.push(['ציון המטס',W.fly.grade!=null?`${W.fly.grade} מתוך 100`:'—']);}
  rows.push(['מטוס',W.plane.name],['רמת קושי',{easy:'קל',normal:'רגיל',hard:'קשה'}[W.diff]],['חימוש ששוגר',s.shots],['נזק',W.dmg.length?W.dmg.map(d=>d.t).join(', '):'אין'],['דלק שנותר',`${Math.round(p.fuel).toLocaleString()} ק"ג`],['זמן משימה',mm(W.time)]);
  if(best)rows.push(['שיא אישי',best.now?(best.old?`חדש! ${mm(W.time)} (קודם ${mm(best.old.t)})`:`נקבע: ${mm(W.time)}`):`${mm(best.old.t)} · ${best.old.plane}`]);
  if(W.form&&!s.form)W.formEnd();if(s.form)rows.push(['טיסה במבנה',`בעמדה ${s.form.pct}% מהזמן · טעות ממוצעת ${s.form.avg} מ' · רצף ארוך ${s.form.best} שנ'`]);if(s.wire)rows.push(['כבל בנושאת',String(s.wire)]);if(W.roe)rows.push(['הוראות פתיחה באש',s.roe?`${s.roe} שיגורים בלי זיהוי`:'נשמרו']);
  if(s.sink!=null&&p.alive)rows.push(['שיעור שקיעה בנגיעה',`${Math.round(s.sink*196.85)} רגל לדקה`]);
  $('dStats').innerHTML=rows.map(r=>`<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('');show('debrief',true);$('again').focus();}
function handleEvents(){const p=W.player,cp=camera.position;
  for(const e of W.events){if(mpg.on)mpg.ev(e);
    if(e.type==='msg')radioQ.push(e.text);
    else if(e.type==='launch'){const m=new T.Mesh(mslGeo,lam(0xe8e8e2));dyn.add(m);meshOf.set(e.m,m);if(e.m.owner===p){Snd.whoosh();buzz(45);}}
    else if(e.type==='release'){beep(160,0.12,0.12,'sine');buzz(45);}
    else if(e.type==='boom'){recEv.push({t:W.time,pos:{...e.pos},size:e.size,ground:e.ground});explosion(e.pos,e.size,e.ground);const d=Math.hypot(e.pos.x-cp.x,e.pos.y-cp.y,e.pos.z-cp.z);blastQ.push({at:clock+d/340,vol:clamp(0.9*e.size*800/(d+300),0.03,0.9),sh:clamp(e.size*700/(d+150),0,1.6)});if(e.ground&&e.size>2)emitters.push({pos:{...e.pos},vel:v3(),until:clock+90,rate:0.12,t:0,smoke:true});}
    else if(e.type==='eject'){const j=W.ejected;chute.userData.sim={pos:{...j.pos},vel:{...j.vel},t:0};chute.visible=true;Snd.boom(0.7);Snd.whoosh();buzz([80,40,160]);shake=1.5;hush();}
    else if(e.type==='join'){lever=W.player.ctl.throttle;beep(1300,0.08,0.06);}
    else if(e.type==='bird'){Snd.boom(0.45);shake=1.4;buzz([60,30,90]);}
    else if(e.type==='photo'){for(let i=0;i<3;i++)setTimeout(()=>beep(2200,0.025,0.05,'square'),i*90);buzz(20);}
    else if(e.type==='fail'){beep(880,0.15,0.09);setTimeout(()=>beep(880,0.15,0.09),260);buzz(80);}
    else if(e.type==='spawn'){recObj.push(e.e);const g=mkDrone(e.e);dyn.add(g);meshOf.set(e.e,g);}
    else if(e.type==='kill'){noteKill(e.e,false);const m=meshOf.get(e.e);if(m)m.visible=false;emitters.push({pos:{...e.e.pos},vel:{...e.e.vel},until:clock+40,rate:0.03,t:0,fall:true});}
    else if(e.type==='gkill'){if(!e.g.own)noteKill(e.g,true);if(e.g===podLast||e.g===W.gtgt)tgpHold={pos:{...e.g.pos},name:e.g.name,until:clock+8,held:true,t0:clock,w:W};const m=meshOf.get(e.g);if(m){m.traverse(o=>{if(o.material)o.material=lam(0x1d1b19);});m.scale.y=0.55;}}
    else if(e.type==='cm'){if(e.ch!==false)for(let i=0;i<5;i++)spawn(vadd(e.pos,rv(4)),vadd(vmul(e.vel,0.35),rv(10)),5,9,30,[0.78,0.8,0.82],0.35);if(e.fl!==false)for(let i=0;i<2;i++)spawn(e.pos,vadd(vmul(e.vel,0.6),v3((rnd()-0.5)*40,-25-rnd()*15,(rnd()-0.5)*40)),2.8,26,10,[1,0.9,0.6],1,{grav:-9,drag:0.5});
      for(let i=0;i<6;i++)spawn(e.pos,vadd(vmul(e.vel,0.5),rv(30)),1.6,5,30,[0.95,0.95,0.95],0.5,{drag:1.5});}
    else if(e.type==='gun'){gunSnd=0.09;if(clock-buzzT>0.09){buzzT=clock;buzz(25);}}
    else if(e.type==='spark')spawn(e.pos,rv(20),0.4,10,22,[1,0.85,0.5],1);
    else if(e.type==='safe'){safeT=clock;beep(300,0.12,0.06);buzz([15,40,15]);}
    else if(e.type==='sw'){click(0.9);if(view!==0)beep(e.on?950:620,0.035,0.05);}
    else if(e.type==='swfail'){toast(e.why);beep(240,0.12,0.06);}
    else if(e.type==='iff'){toast('זיהוי עמית־טורף: המטרה ידידותית. השיגור נחסם.');beep(240,0.2,0.07);}
    else if(e.type==='hurt'){shake=2;buzz([120,60,120]);for(let i=0;i<3;i++)setTimeout(()=>beep(880,0.12,0.09),i*220);}
    else if(e.type==='contact'||e.type==='lock'){beep(1300,0.08,0.06);buzz(30);}
    else if(e.type==='ident'){beep(1500,0.05,0.05);setTimeout(()=>beep(1800,0.05,0.05),90);toast(e.e.civ?`זוהה: מטוס נוסעים ${e.e.name}. אסור לירות.`:`זוהה: ${e.e.type==='UAV'?'כטב"ם עוין':e.e.type==='CM'?'טיל שיוט':e.e.type==='HELI'?'מסוק קרב עוין':(e.e.type||'')+' עוין'}`);}
    else if(e.type==='formcall'){mpVoice.click(true);}
    else if(e.type==='cat'){Snd.whoosh();Snd.boom(0.5);shake=Math.max(shake,1.6);buzz([120,60,200]);}
    else if(e.type==='trap'){Snd.boom(0.6);shake=Math.max(shake,1.8);buzz([90,40,140]);}
    else if(e.type==='bolter'||e.type==='waveoff'){beep(700,0.15,0.08,'square');setTimeout(()=>beep(700,0.15,0.08,'square'),260);}
    else if(e.type==='breakaway'){beep(900,0.12,0.08,'square');setTimeout(()=>beep(900,0.12,0.08,'square'),220);buzz([60,40,60]);}
    else if(e.type==='deny'){beep(220,0.15,0.06);buzz([20,50,20]);}}
  W.events.length=0;}
/* ================= frame ================= */
const tv=new T.Vector3(),tq=new T.Quaternion(),tv2=new T.Vector3(),tq2=new T.Quaternion(),headE=new T.Euler(),HEAD_PITCH=-0.17;let camMode=1,hudM=400;
function setQ(o,q){o.quaternion.set(q.x,q.y,q.z,q.w);}
function aim(o,vel){tv.set(-vel.x,-vel.y,-vel.z).normalize();o.quaternion.setFromUnitVectors(tv2.set(0,0,1),tv);}
/* the boom follows the receiver's receptacle (on the spine, behind the cockpit) when it is close behind; otherwise it trails at rest */
function updBoom(m,k,dt){const B=m.userData.boom,p=W.player,a=W.ar,want=B.rest.clone();
  if(W.sys.arDoor&&p.alive&&a.dist<40){const r=vadd(p.pos,qrot(p.q,v3(0,1.1,-2.5))),l=qrotInv(k.q,vsub(r,k.pos));tv.set(l.x,l.y,l.z).sub(B.piv.position);
    const L=tv.length();if(L>7&&L<22&&tv.z>3){tv.multiplyScalar(Math.min(L,17)/L);tv.x=clamp(tv.x,-0.3*tv.z,0.3*tv.z);want.copy(tv);}}
  B.cur.lerp(want,Math.min(1,dt*(a.state==='contact'?12:2.2)));const L=B.cur.length();
  B.piv.quaternion.setFromUnitVectors(tv2.set(0,0,1),tv.copy(B.cur).normalize());B.inner.position.z=Math.max(4.2,L-4);B.tip.visible=a.state==='contact'||(W.sys.arDoor&&a.dist<40&&(clock*3|0)%2===0);}
function updPdi(m){/* director lights: index 0 is the front of each bar */
      const a=W.ar,on=W.sys.arDoor&&a.dist<500,cell=(v,k)=>clamp(Math.round(v/k),-2,2);const up=on?cell(-a.rel.y,1.6*(a.box||1)):null,fa=on?cell(-a.rel.z,2.6*(a.box||1)):null;
      m.userData.pdi.forEach((bar,b)=>{const c=b?fa:up;bar.forEach((q,i)=>{const lit=c!=null&&(b?i===2-c:i===2-c);q.material.color.setHex(!lit?0x1c1c1c:c===0?0x40ff70:Math.abs(c)===1?0xffc040:0xff4030);});});}
/* aerodynamic effects: vapour over the wings and trails from the tips in a hard pull, contrails high up */
const FXG={F15I:{span:6.4,wz:2.6,eng:[[-0.8,0,9.6],[0.8,0,9.6]]},F15C:{span:6.4,wz:2.6,eng:[[-0.8,0,9.6],[0.8,0,9.6]]},F16I:{span:4.75,wz:2.6,eng:[[0,0,8.3]]},F35I:{span:5.2,wz:2.2,eng:[[0,0,7.6]]},F35C:{span:6.5,wz:2.4,eng:[[0,0,7.6]]},M346:{span:4.8,wz:2.2,eng:[[-0.4,0,6.3],[0.4,0,6.3]]}};
let fxT=0;function airFx(p,dt){const G=FXG[W.plane.type]||FXG.F15I,at=(x,y,z)=>vadd(p.pos,qrot(p.q,v3(x,y,z)));fxT+=dt;
  const wet=p.pos.y<6000?1:0.5,k=clamp((p.g-4)/2.5,0,1)*wet*clamp(p.alpha*R2D/7,0,1);
  if(k>0.05)for(const s of[-1,1])for(let i=0;i<3;i++){if(rnd()>k)continue;const q=at(s*G.span*(0.18+0.24*i+rnd()*0.1),0.45,G.wz-0.6+rnd()*1.4);spawn(q,vmul(p.vel,0.93),0.2,2.4+i*0.5,5,[1,1,1],0.55*k);}
  if(p.g>3.4&&p.V>90)for(const s of[-1,1])spawn(at(s*G.span,0.1,G.wz+0.7),v3(),0.7,0.45,1.1,[0.95,0.96,1],0.35*clamp((p.g-3.4)/2,0,1)*wet);
  /* own contrail: puffs laid every 7 m along the path, so the trail is continuous at any frame rate */
  if(p.pos.y>8400&&p.eng>0.5&&dt>0){const al=0.42*clamp((p.pos.y-8400)/900,0,1);p._ct=p._ct||[];G.eng.forEach((e,i)=>{const q=at(e[0],e[1],e[2]+3),o=p._ct[i];
      if(!o||vdist(o,q)>400){p._ct[i]=q;return;}const d=vdist(o,q),n=Math.floor(d/7);for(let k=1;k<=n;k++){const f=k*7/d;spawn(vadd(o,vmul(vsub(q,o),f)),v3(),9,2,26,[0.97,0.97,0.99],al);}if(n)p._ct[i]=vadd(o,vmul(vsub(q,o),n*7/d));});}else p._ct=null;
  if(fxT>0.05){fxT=0;
    if(!eco)for(const a of[...W.air,...W.friends])if(a.alive&&a.pos&&a.pos.y>8400&&a.q&&a.type!=='HELO'&&rnd()<0.5)spawn(vadd(a.pos,qrot(a.q,v3(0,0,9))),v3(),10,1.6,20,[0.97,0.97,0.99],0.36);}}
function syncScene(dt){
  const p=W.player,ud=pMesh.userData;updCarrier(dt);
  pMesh.position.set(p.pos.x,p.pos.y,p.pos.z);setQ(pMesh,p.q);pMesh.visible=p.alive;const inPit=view===0&&(state==='fly'||state==='pause')&&p.alive&&!W.ejected;updChute(dt);updCrew(dt);updTraffic(dt);updBase(dt);dchute.visible=!!p.dragChute&&state!=='replay';if(dchute.visible){dchute.position.set(p.pos.x,p.pos.y,p.pos.z);setQ(dchute,p.q);}for(const o of ud.front)o.visible=!inPit;
  ud.gear.visible=p.gearPos>0.3;for(const f of ud.ab){f.visible=p.eng>1.02;f.scale.set(1,1,0.5+(p.eng-1)*2.2+rnd()*0.22);}ud.sb.rotation.x=-p.brakePos*0.75;
  if(ud.stabs){const c=p.ctl,pv=state==='fly'?clamp(c.pitch,-1,1):0,rv=state==='fly'?clamp(c.roll,-1,1):0;for(const q of ud.stabs)q.h.rotation.x+=((-pv*0.34+q.side*rv*0.13)-q.h.rotation.x)*0.3;}
  {const fl=state==='fly'||state==='pause',parked=p.onGround&&p.V<1&&(state==='menu'||!W.flags.airborne);animMoving(ud,p,fl?p.ctl:{roll:0,yaw:0},p.flaps,state==='menu'?true:W.sys.canopy>0.3,parked);}
  if(ud.strobe)ud.strobe.visible=(clock%1.3)<0.09&&W.sys.lights;if(ud.tanks)ud.tanks.forEach((t,i)=>t.visible=i<(W.w.tanks||0));
  const w=W.w;ud.bombs.forEach((b,i)=>b.visible=i<w.spice);ud.aams.forEach(b=>b.visible=w[b.userData.k]>b.userData.th);
  let di=0;const cp=camera.position;
  for(const[e,m]of meshOf){
    if(e.kind==='air'){if(!e.alive)continue;m.position.set(e.pos.x,e.pos.y,e.pos.z);setQ(m,e.q);
      if(m.userData.pdi)updPdi(m);if(m.userData.boom)updBoom(m,e,dt);if(m.userData.ab)for(const f of m.userData.ab)f.visible=e.eng>1.02;if(m.userData.rot){m.userData.rot.rotation.y+=dt*27;m.userData.trot.rotation.x+=dt*60;if(dt>0&&e.pos.y-terrainH(e.pos.x,e.pos.z)<40&&rnd()<0.5)spawn(v3(e.pos.x+(rnd()-0.5)*16,terrainH(e.pos.x,e.pos.z)+1,e.pos.z+(rnd()-0.5)*16),v3((rnd()-0.5)*14,2,(rnd()-0.5)*14),2,5,20,terrainH(e.pos.x,e.pos.z)<1?[0.9,0.93,0.95]:[0.72,0.66,0.55],0.25);}if(e.remote&&e.ld&&m.userData.bombs){const ud2=m.userData,L={aim120:e.ld[0],python:e.ld[1]};ud2.bombs.forEach((b,i)=>b.visible=i<e.ld[2]);ud2.aams.forEach(b=>b.visible=(L[b.userData.k]||0)>b.userData.th);if(ud2.tanks)ud2.tanks.forEach((t,i)=>t.visible=i<e.ld[3]);}if(m.userData.wing&&e.gearPos!=null)m.userData.gear.visible=e.gearPos>0.3;
      const d=Math.hypot(e.pos.x-cp.x,e.pos.y-cp.y,e.pos.z-cp.z);if(d>500&&d<(e.type==='UAV'?5000:15000)&&di<16){dp[di*3]=e.pos.x;dp[di*3+1]=e.pos.y;dp[di*3+2]=e.pos.z;di++;}}
    else if(e.kind==='msl'||e.kind==='bomb'){
      if(!e.alive){dyn.remove(m);meshOf.delete(e);continue;}
      m.position.set(e.pos.x,e.pos.y,e.pos.z);aim(m,e.vel);
      if(e.kind==='msl'){const n=e.burning?2:1,sp=vlen(e.vel);for(let i=0;i<n;i++)spawn(vadd(e.pos,vmul(e.vel,-i*dt*timeAcc/n-3/sp)),rv(3),e.burning?5:1.6,e.burning?3:2,e.burning?16:6,[0.93,0.93,0.93],e.burning?0.55:0.2);
        if(e.burning)spawn(vadd(e.pos,vmul(e.vel,-2.5/sp)),v3(),0.06,7,4,[1,0.8,0.4],1);}}
    else if(e.kind==='radar'&&e.alive&&m.userData.dish)m.userData.dish.rotation.y+=dt*2;
    else if((e.kind==='truck'||e.mob)&&e.alive){m.position.set(e.pos.x,e.pos.y,e.pos.z);const mv=Math.abs(e.vel.x)+Math.abs(e.vel.z)>0.3;if(mv)m.rotation.y=Math.atan2(-e.vel.x,-e.vel.z)+(e.kind==='tel'?Math.PI/2:0);if(m.userData.dish)m.userData.dish.rotation.y+=dt*2;
      if(mv&&dt>0&&state==='fly'&&rnd()<0.3){const sp=Math.hypot(e.vel.x,e.vel.z)||1,bx=-e.vel.x/sp,bz=-e.vel.z/sp;if(e.kind==='ship')spawn(v3(e.pos.x+bx*20+(rnd()-0.5)*5,0.6,e.pos.z+bz*20+(rnd()-0.5)*5),v3(bx*2,0.3,bz*2),9,6,22,[0.95,0.97,1],0.5);else spawn(vadd(e.pos,v3(bx*5,0.5,bz*5)),v3(bx*2,2,bz*2),3,3,14,[0.7,0.64,0.52],0.25);}}}
  for(const b of W.bombs)if(!meshOf.has(b)){const m=new T.Mesh(bombGeo,lam(0x565a4c));dyn.add(m);meshOf.set(b,m);m.position.set(b.pos.x,b.pos.y,b.pos.z);}
  for(;di<16;di++){dp[di*3]=0;dp[di*3+1]=-9e5;dp[di*3+2]=0;}dgeo.attributes.position.needsUpdate=true;
  /* tracers */
  let ti=0;for(const b of W.bullets){if(ti>=TM||b.t>2.2)continue;const k=ti*6;tp[k]=b.pos.x;tp[k+1]=b.pos.y;tp[k+2]=b.pos.z;tp[k+3]=b.pos.x-b.vel.x*0.035;tp[k+4]=b.pos.y-b.vel.y*0.035;tp[k+5]=b.pos.z-b.vel.z*0.035;ti++;}
  tgeo.setDrawRange(0,ti*2);tgeo.attributes.position.needsUpdate=true;
  /* emitters */
  for(let i=emitters.length-1;i>=0;i--){const e=emitters[i];if(clock>e.until){emitters.splice(i,1);continue;}
    if(e.fall){e.vel.y-=6*dt;e.pos=vadd(e.pos,vmul(e.vel,dt));if(e.pos.y<terrainH(e.pos.x,e.pos.z)){explosion(e.pos,1.5,true);emitters.splice(i,1);continue;}}
    e.t-=dt;if(e.t<=0&&e.mark){e.t=e.rate;spawn(vadd(e.pos,rv(3)),v3(1.2+rnd()*1.5,5+rnd()*3,rnd()*1.5),24,7,60,[0.93,0.93,0.9],0.7);continue;}
    if(e.t<=0){e.t=e.rate;if(e.smoke&&e.until-clock>35)spawn(vadd(e.pos,rv(9)),v3(rnd()*2,7+rnd()*5,rnd()*2),0.9,20,7,[1,0.62,0.22],0.85);if(e.smoke)spawn(vadd(e.pos,rv(8)),v3(4+rnd()*3,14+rnd()*8,rnd()*3),14,18,130,[0.16,0.15,0.14],0.6);
      else{spawn(e.pos,rv(6),4,6,34,[0.2,0.19,0.18],0.6);spawn(e.pos,rv(4),0.5,9,5,[1,0.6,0.2],0.9);}}}
  /* blast arrivals: the boom and the jolt come at the speed of sound */
  for(let i=blastQ.length-1;i>=0;i--){const b=blastQ[i];if(clock<b.at)continue;blastQ.splice(i,1);Snd.boom(b.vol);shake=Math.max(shake,b.sh);if(b.sh>0.3)buzz(Math.round(40+b.sh*60));}
  for(const s of shells){const d=s.userData;if(d.t>=0.5){if(s.visible)s.visible=false;continue;}d.t+=dt;const k=d.t/0.5;s.scale.setScalar(8+k*95*Math.cbrt(d.s));s.material.opacity=0.22*(1-k)*(1-k);}
  if(p.alive&&state!=='menu')airFx(p,dt);
  /* exhaust heat smoke at mil+ and shadow */
  const sh=opts.q==='high'&&p.alive&&!xr.on;sun.castShadow=sh;if(sh){sun.target.position.set(p.pos.x,p.pos.y,p.pos.z);sun.position.set(p.pos.x+sunDir.x*200,p.pos.y+sunDir.y*200,p.pos.z+sunDir.z*200);}
  shadow.visible=p.alive&&p.agl<500&&!(state==='fly'&&view===0)&&!(sh&&p.agl<12);if(shadow.visible){const off=Math.min(p.agl/Math.max(sunDir.y,0.08),2500),sx=p.pos.x-sunDir.x*off,sz=p.pos.z-sunDir.z*off;shadow.position.set(sx,terrainH(sx,sz)+0.5,sz);const k=1+p.agl/160;shadow.scale.set(k,k,k);shadow.material.opacity=0.36/k;shadow.rotation.z=-p.euler().hdg;}
  for(const r of rings){const d=r.userData;if(d.t<1.5){d.t+=dt;const k=d.t/1.5;r.scale.setScalar(25+k*95*d.s);r.material.opacity=(1-k)*0.5;}else r.material.opacity=0;}
  if(dt>0&&state==='fly'&&p.alive&&W.dmg.length&&rnd()<0.6){const tl=vadd(p.pos,qrot(p.q,v3((rnd()-0.5)*2,0.3,9)));spawn(tl,rv(3),2.2,4,22,[0.2,0.19,0.18],0.45);if(p.fire.some(Boolean))spawn(tl,rv(2),0.35,7,3,[1,0.6,0.2],0.9);}
  if(dt>0&&state==='fly'&&p.alive){const vap=p.g>5.5&&p.V>110?clamp((p.g-5.5)/3,0,1):0;
    if(vap>0&&opts.q==='high')for(const s of[-6.5,6.5])spawn(vadd(p.pos,qrot(p.q,v3(s,0.3,4.6))),vmul(p.vel,0.03),0.5+vap*0.6,1.4,5,[1,1,1],0.3*vap);
    if(p.g>7.2&&rnd()<0.6)spawn(vadd(p.pos,qrot(p.q,v3((rnd()-0.5)*7,1.2,2.5))),vmul(p.vel,0.35),0.22,9,15,[1,1,1],0.14);
    const con=e=>{if(opts.q==='high'&&e.pos.y>8200&&e.eng>0.5)spawn(vadd(e.pos,qrot(e.q,v3(0,0,12))),rv(1.5),15,5,34,[1,1,1],0.3,{drag:0.05});};con(p);for(const mg of W.migs)if(mg.alive)con(mg);
    if(p.onGround&&p.V>25&&rnd()<0.5)spawn(vadd(p.pos,qrot(p.q,v3((rnd()-0.5)*3,-2.2,9))),v3(rnd()*4-2,2+rnd()*2,rnd()*4-2),1.6,4,16,[0.72,0.66,0.55],0.12*clamp(p.eng,0.3,1.3));
    const sk=Math.max(p.onGround?clamp(p.V/90,0,1)*0.12:0,p.alpha>18*D2R?clamp((p.alpha*R2D-18)/10,0,1)*0.3:0,p.eng>1.02?0.05:0,gunSnd>0?0.25:0,p.mach>0.97&&p.mach<1.05?0.2:0);if(sk>shake)shake=sk;}
  shake*=Math.exp(-4*Math.max(dt,0.001));
  /* camera */
  const pq=tq.set(p.q.x,p.q.y,p.q.z,p.q.w);
  if(W.ejected&&chute.userData.sim&&state!=='replay'){const c=chute.userData.sim.pos,a=clock*0.15;camera.up.set(0,1,0);camera.position.set(c.x+Math.cos(a)*26,Math.max(c.y+5,terrainH(c.x+Math.cos(a)*26,c.z+Math.sin(a)*26)+2),c.z+Math.sin(a)*26);camera.lookAt(c.x,c.y+3,c.z);}
  else if(state==='photo'){const a=photo.az,el=photo.el,ce=Math.cos(el),x=p.pos.x+Math.sin(a)*ce*photo.dist,z=p.pos.z+Math.cos(a)*ce*photo.dist;camera.up.set(0,1,0);camera.position.set(x,Math.max(p.pos.y+Math.sin(el)*photo.dist,terrainH(x,z)+1.2),z);camera.lookAt(p.pos.x,p.pos.y,p.pos.z);}
  else if(state==='replay'){const mode=RCAM[rp.cam][0],wm=mode==='weapon'?(rp.kill&&rp.kill.rid?rp.pool.find(m=>m.visible&&m.userData.rid===rp.kill.rid):rp.pool.find(m=>m.visible)):null;camera.up.set(0,1,0);
    const floor=(x,y,z)=>camera.position.set(x,Math.max(y,terrainH(x,z)+2),z);
    if(mode==='chase'){tv.set(0,7,36).applyQuaternion(pq);floor(p.pos.x+tv.x,p.pos.y+tv.y,p.pos.z+tv.z);tv.set(0,1,0).applyQuaternion(pq);camera.up.copy(tv);tv.set(0,0,-80).applyQuaternion(pq);camera.lookAt(p.pos.x+tv.x,p.pos.y+tv.y,p.pos.z+tv.z);}
    else if(mode==='nose'){tv.set(0,1.3,-7).applyQuaternion(pq);camera.position.set(p.pos.x+tv.x,p.pos.y+tv.y,p.pos.z+tv.z);camera.quaternion.copy(pq);}
    else if(mode==='flyby'){const v=rp.vel,sp=Math.hypot(v.x,v.y,v.z)||1;if(!rp.fly||Math.hypot(rp.fly.x-p.pos.x,rp.fly.y-p.pos.y,rp.fly.z-p.pos.z)>Math.max(700,sp*4.5)){const k=3.2,sx=-v.z/sp,sz=v.x/sp;rp.fly={x:p.pos.x+v.x*k+sx*55,y:p.pos.y+v.y*k+12,z:p.pos.z+v.z*k+sz*55};}
      floor(rp.fly.x,rp.fly.y,rp.fly.z);camera.lookAt(p.pos.x,p.pos.y,p.pos.z);}
    else if(wm){tv.set(0,2.5,16).applyQuaternion(wm.quaternion);floor(wm.position.x+tv.x,wm.position.y+tv.y,wm.position.z+tv.z);tv.set(0,0,-200).applyQuaternion(wm.quaternion);camera.lookAt(wm.position.x+tv.x,wm.position.y+tv.y,wm.position.z+tv.z);if(rp.kill)rp.last={x:camera.position.x,y:camera.position.y,z:camera.position.z};}
    /* the weapon has hit: hold the camera where it was and watch the target go */
    else if(mode==='weapon'&&rp.kill&&rp.last&&rp.t>rp.kill.t-1){const L=rp.last,K=rp.kill.pos,dx=L.x-K.x,dy=L.y-K.y,dz=L.z-K.z,d=Math.hypot(dx,dy,dz)||1,r=Math.min(d,140);floor(K.x+dx/d*r,K.y+Math.max(25,dy/d*r),K.z+dz/d*r);camera.lookAt(K.x,K.y+3,K.z);}
    else if(mode==='top'){const f=rpFocus(),h=clamp(rp.dist*45,1500,90000);camera.position.set(f.x,f.y+h,f.z+h*0.02);camera.up.set(0,0,-1);camera.lookAt(f.x,f.y,f.z);}
    else{const f=rpFocus(),a=rp.az,el=rp.el,ce=Math.cos(el),x=f.x+Math.sin(a)*ce*rp.dist,z=f.z+Math.cos(a)*ce*rp.dist;floor(x,f.y+Math.sin(el)*rp.dist,z);camera.lookAt(f.x,f.y,f.z);}}
  else if(state==='menu'){const a=clock*0.12+0.9,rr=vh>vw*1.15?37:34;camera.position.set(p.pos.x+Math.cos(a)*rr,p.pos.y+7+Math.sin(clock*0.2)*2,p.pos.z+Math.sin(a)*rr);camera.up.set(0,1,0);camera.lookAt(p.pos.x,p.pos.y+0.6,p.pos.z);}
  else if(!p.alive){camera.up.set(0,1,0);tv.set(p.pos.x,p.pos.y,p.pos.z);if(camera.position.distanceTo(tv)<60)camera.position.set(p.pos.x-90,p.pos.y+40,p.pos.z+60);camera.lookAt(tv);}
  else if(view===0){const ey=W.plane.eye,e=qrot(p.q,v3(ey[0],ey[1],ey[2])),bob=clamp((p.g-1)*0.006,-0.02,0.05),up=qrot(p.q,UP);
    const pt=padlock&&!look.panel?(W.lock||W.irTgt):null;if(padlock&&!pt&&!look.panel)padlock=false;
    if(pt&&!look.drag){const d=qrotInv(p.q,vsub(pt.pos,p.pos)),ty=clamp(Math.atan2(d.x,-d.z),-2.5,2.5),tp2=clamp(Math.atan2(d.y,Math.hypot(d.x,d.z))-HEAD_PITCH,-0.6,1.35),k=Math.min(1,dt*6);look.yaw+=(ty-look.yaw)*k;look.pitch+=(tp2-look.pitch)*k;}
    else if(!look.drag&&!look.pad){const k=Math.exp(-5*Math.max(dt,0.001)),tp=look.panel?(touchOn?-0.8:-0.56):0;look.yaw*=k;look.pitch=tp+(look.pitch-tp)*k;}
    look.g+=(clamp((p.g-1)*0.021,-0.07,0.16)-look.g)*Math.min(1,dt*3);
    camera.position.set(p.pos.x+e.x-up.x*bob,p.pos.y+e.y-up.y*bob,p.pos.z+e.z-up.z*bob);
    /* the head leans against a roll, is thrown about in rough air and shakes in the buffet near the stall */
    look.r=(look.r||0)+(clamp(-((p.om&&p.om.p)||0)*0.035,-0.07,0.07)-(look.r||0))*Math.min(1,dt*4);
    {const tb=(p.turb||0)*(state==='fly'?1:0),bf=hudWarn.stall?0.6:clamp((p.alpha*R2D-18)/10,0,0.5);if(tb>0.01||bf>0.01){const t=clock;camera.position.y+=((p.gz||0)*0.004+Math.sin(t*23)*0.004*bf)*(1);camera.position.x+=Math.sin(t*17.3)*0.006*tb+Math.sin(t*29)*0.003*bf;}}
    headE.set(HEAD_PITCH+look.pitch+look.g,-look.yaw,look.r,'YXZ');camera.quaternion.copy(pq).multiply(tq2.setFromEuler(headE));
    cockpit.position.set(p.pos.x+e.x,p.pos.y+e.y,p.pos.z+e.z);cockpit.quaternion.copy(pq);const cu=cockpit.userData;
    cu.stick.rotation.x=stick.y*0.24;cu.stick.rotation.z=-stick.x*0.24;cu.thr.position.z=(cu.thrZ!=null?cu.thrZ+0.07:-0.26)-lever/1.3*0.14;cu.caution.material.color.setHex((hudWarn.pull||hudWarn.stall||W.mwarn)&&(clock*4|0)%2?0xffa020:0x2a1500);updCockpit(dt,p,W,cu);if(PILOT.mixer)PILOT.mixer.update(dt);}
  else{camQ.slerp(pq,Math.min(1,dt*5));tv.set(0,W.plane.chase[0],W.plane.chase[1]).applyQuaternion(camQ);camera.position.set(p.pos.x+tv.x,Math.max(p.pos.y+tv.y,terrainH(p.pos.x+tv.x,p.pos.z+tv.z)+1.5),p.pos.z+tv.z);
    tv.set(0,1,0).applyQuaternion(camQ);camera.up.copy(tv);const f=qrot(p.q,FWD);camera.lookAt(p.pos.x+f.x*90+tv.x*11,p.pos.y+f.y*90+tv.y*11,p.pos.z+f.z*90+tv.z*11);}
  if(shake>0.004&&state==='fly'&&p.alive){const a=shake*(view===0?1:0.5);const t=clock,n1=Math.sin(t*31)+Math.sin(t*47.3+1)*0.6,n2=Math.sin(t*37.1+2)+Math.sin(t*53.9)*0.6,k=view===0?0.35:1;camera.position.x+=n1*a*0.016*k;camera.position.y+=n2*a*0.016*k;camera.rotateX(n2*a*0.003);camera.rotateZ(n1*a*0.004);}
  cockpit.visible=inPit;const cm=inPit?(look.panel?2:0):1;if(cm!==camMode){camMode=cm;layout();$('touch').dataset.panel=cm===2?'1':'';$('lookBack').hidden=cm!==2;}
  {const nb=$('nvgBtn'),h=!(state==='fly'&&tod==='night');if(nb.hidden!==h)nb.hidden=h;
    const hb=$('hookBtn'),hh=!(p.gear&&p.alive&&(p.brakeK<1||W.flags.airborne||p.hook)&&(p.agl<1500||p.onGround));if(hb.hidden!==hh)hb.hidden=hh;if(!hh){const t=p.hook?'וו: למטה':'וו בלימה';if(hb.textContent!==t)hb.textContent=t;hb.dataset.on=p.hook?'1':'';}
    {const vis=(id,on,t)=>{const b=$(id);if(b.hidden===on)b.hidden=!on;if(on&&t&&b.textContent!==t)b.textContent=t;};
      vis('padBtn',!!(W.lock&&W.lock.alive!==false)||padlock);vis('mapBtn',mfdPage===1||mfdPageR===3||mapOn,mapOn?'סגור מפה':'מפה מלאה');vis('ecmBtn',mfdPage===3||mfdPageR<=1,W.ecm?'שיבוש: פועל':'שיבוש: כבוי');
      vis('panelBtn',view===0&&!look.panel&&p.alive&&!xr.on);vis('ufcBtn',p.alive&&!xr.on,ufc.on?'סגור UFC':'UFC');vis('lwBtn',p.alive&&!!W.lw&&W.lw.alive,'נאמן: '+({form:'כנף',decoy:'הטעיה',attack:'תקיפה',recon:'צילום'})[W.lw?W.lw.mode:'form']+' ‹');if(!(W.lw&&W.lw.alive)&&!$('lwBox').hidden)$('lwBox').hidden=true;{const fr=mpg.on&&(W.remotes||[]).some(e=>e.alive&&e.side===0);vis('formBtn',p.alive&&!W.formLead&&!W.fly&&(fr||!!W.form),W.form?'צא מהמבנה':'הצטרף למבנה');vis('formKBtn',p.alive&&!!W.form&&!W.formLead&&!W.fly,'מבנה: '+(W.form?R.FORM[W.form.kind].n:''));}{const rs=R.World.RESETTABLE.filter(k=>W.flt[k]),busy=rs.some(k=>W.flt[k].rt!=null);vis('resetBtn',rs.length>0&&p.alive,busy?'ריסט…':'ריסט מערכות');$('resetBtn').disabled=busy;}vis('tiltBtn',opts.tilt==='on'&&touchOn&&p.alive);
      if(opts.tilt==='on'&&touchOn&&state==='fly'&&!tilt.warned&&performance.now()-startedAt>4000&&performance.now()-(tilt.seen||0)>3000){tilt.warned=true;toast('היגוי בהטיה לא מקבל נתונים מהחיישן. לחץ "כיול הטיה" כדי לאשר גישה.');}
      /* the left screen: tap it (touch) or the button under it to change page */
      const hb=$('mfdHit'),mb=$('mfdBtn');if(mfdR){hb.hidden=false;const st=hb.style,v=[mfdR.x,mfdR.y,mfdR.s].map(n=>n+'px');if(st.left!==v[0]||st.top!==v[1]||st.width!==v[2]){st.left=v[0];st.top=v[1];st.width=st.height=v[2];}}else if(!hb.hidden)hb.hidden=true;
      const mt='מסך: '+MFDN[mfdPage]+' ‹';if(mb.textContent!==mt)mb.textContent=mt;
      {const hr=$('mfdHitR');if(mfdRR){hr.hidden=false;const st=hr.style,v=[mfdRR.x,mfdRR.y,mfdRR.s].map(n=>n+'px');if(st.left!==v[0]||st.top!==v[1]||st.width!==v[2]){st.left=v[0];st.top=v[1];st.width=st.height=v[2];}}else if(!hr.hidden)hr.hidden=true;
       const br=$('mfdBtnR'),tr='מסך ימין: '+MFDNR[mfdPageR]+' ‹';br.hidden=!!mfdRR||touchOn;if(br.textContent!==tr)br.textContent=tr;}
      /* touch: landing switches only near the ground or when set up for landing; weapon buttons only in the air */
      /* gear and flaps: near the ground, slow, or already out; once shown they stay 8 s so they do not flicker. The brake (speed brake in the air) always stays. */
      if(p.onGround||p.gearPos>0.05||!!p.flaps||p.agl<1200||p.V<110)lowT=clock;const low=clock-lowT<8;
      for(const id of['tbGear','tbFlaps']){const e=$(id);if(e.classList.contains('off')===low)e.classList.toggle('off',!low);}
      for(const id of['tbPickle','tbGun','tbTgt','tbWpn','tbCm','tbCh']){const e=$(id);if(e.classList.contains('off')!==p.onGround)e.classList.toggle('off',p.onGround);}
      const st=(id,v)=>{const e=$(id),x=v?'1':'';if(e.dataset.st!==x)e.dataset.st=x;};st('tbGear',p.gearPos>0.5);st('tbFlaps',!!p.flaps);st('tbBrk',p.brakePos>0.5);}
    {const sb=$('smokeBtn'),sh=!W.fly;if(sb.hidden!==sh)sb.hidden=sh;if(!sh){const t=W.player.smoke?'עשן: פועל':'עשן';if(sb.textContent!==t)sb.textContent=t;sb.dataset.on=W.player.smoke?'1':'';}}
    {const mb=$('micBtn'),mh=!(opts.voice!=='off'&&voice.ok);if(mb.hidden!==mh)mb.hidden=mh;}{const cb=$('wcamBtn'),ch=!(p.alive&&!!camWpn());if(ch)wcam=null;if(cb.hidden!==ch)cb.hidden=ch;if(!ch){const t=wpnOn(podTgt())?'תעל: מהמטוס':'מצלמת החימוש';if(cb.textContent!==t)cb.textContent=t;}}{const ab=$('atcBtn'),an=W.atcNext(),ah=!an;if(ab.hidden!==ah)ab.hidden=ah;if(an&&ab.textContent!==an.l){ab.textContent=an.l;ab.dataset.k=an.k;}}{const pb2=$('pttBtn'),ph2=!(mpg.on&&MP.live),pv=ph2||opts.radio==='off';if(pb2.hidden!==pv)pb2.hidden=pv;if($('quickBtn').hidden!==ph2)$('quickBtn').hidden=ph2;}{const db=$('doorBtn'),dh=!(W.tanker&&p.alive&&!p.onGround&&!W.sys.arDoor&&(W.missionId==='tanker'||vdist(W.tanker.pos,p.pos)<20000||p.fuel<W.bingo*1.5));if(db.hidden!==dh)db.hidden=dh;}const jb=$('joinBtn'),jh=!(W.tanker&&W.sys.arDoor&&p.alive&&!p.onGround&&W.ar.state!=='contact'&&(W.arJoin||W.ar.dist>45));if(jb.hidden!==jh)jb.hidden=jh;if(!jh){const t=W.arJoin?'מתקרב… (ביטול)':'התקרבות אוטומטית';if(jb.textContent!==t)jb.textContent=t;}
    const rb=$('relightBtn'),rh=!(p.alive&&!p.onGround&&p.flame&&p.flame.some(Boolean));if(rb.hidden!==rh)rb.hidden=rh;const ch=$('chips'),hc=state!=='fly'||cm===2;if(ch.hidden!==hc)ch.hidden=hc;{const wb=$('wingBtn'),hw=!(W&&W.wing);if(wb.hidden!==hw)wb.hidden=hw;if(!hw){const t='שתיים: '+{form:'במבנה',attack:'תוקף',cover:'ציד חופשי'}[W.wing.mode];if(wb.textContent!==t)wb.textContent=t;}}if(W&&(!!W.ecm)!==($('ecmBtn').dataset.on==='1'))$('ecmBtn').dataset.on=W.ecm?'1':'';if(padlock!==($('padBtn').dataset.on==='1'))$('padBtn').dataset.on=padlock?'1':'';if(state!=='fly'&&nvg)setNVG(false);}
  if(inPit){const cs=cockpit.userData.sw;for(const id in cs){const v=swState(id),o=cs[id],k=o.kind,ease=Math.min(1,Math.max(dt,0.016)*14),since=clock-o.clickT;
      if(k==='push'||k==='tap'){const tz=(k==='push'&&v)||since<0.18?0.006:0.012;o.lev.position.z+=(tz-o.lev.position.z)*ease*1.6;}
      else if(k==='knob'){const ta=o.ins?(v===1?0.8:v===2?0:-0.8):(v?0.8:-0.8);o.a+=(ta-o.a)*ease;o.lev.rotation.z=-o.a;}
      else if(k==='pull'){const tz=since<1.1?0.04:0.014;o.lev.position.z+=(tz-o.lev.position.z)*ease;}
      else{const ta=v?-0.45:0.45;o.a+=(ta-o.a)*ease;o.lev.rotation.x=o.a;if(o.g.userData.guard)o.g.userData.guard.rotation.x=v?-1.1:0;}
      o.lamp.material.color.setHex(v===1?0x39e06a:v===2?((clock*3|0)%2?0xffb040:0x4a3410):v===3?((clock*4|0)%2?0xff4030:0x501410):0x202422);}}
  /* lights: the landing light under the nose, navigation lights, strobes on friendly jets, PAPI colours and the runway strobe */
  {const lit=tod!=='day'&&p.alive&&!!W.sys.lights&&p.gear&&p.gearPos>0.9&&opts.q!=='eco'&&state!=='menu';landLight.intensity=lit?2.6:0;landGlow.visible=lit&&!(view===0&&(state==='fly'||state==='pause'));
    if(lit){const f=qrot(p.q,FWD),u2=qrot(p.q,UP);landLight.position.set(p.pos.x+f.x*7-u2.x*1.2,p.pos.y+f.y*7-u2.y*1.2,p.pos.z+f.z*7-u2.z*1.2);landLight.target.position.set(p.pos.x+f.x*300-u2.x*40,p.pos.y+f.y*300-u2.y*40,p.pos.z+f.z*300-u2.z*40);landGlow.position.copy(landLight.position);}
    if(!landGlow.material.map){landGlow.material.map=glowTex;landGlow.material.needsUpdate=true;}
    const lon=!!W.sys.lights;for(const n of navSprites){const m=n.parent;n.visible=!!n.userData.on&&(m!==pMesh||lon)&&!(m===pMesh&&view===0&&(state==='fly'||state==='pause'));}
    for(const[e,m]of meshOf)if(m.userData.strobe&&e.alive)m.userData.strobe.visible=e.side===0&&((clock+e.pos.x*0.001)%1.3)<0.09;
    for(const g of glowMats){g.uniforms.t.value=clock;g.uniforms.fd.value=scene.fog.density;g.uniforms.pr.value=renderer.getPixelRatio();}
    if(papi.pts){const c=papi.pts.geometry.attributes.col,cp2=camera.position;let k=0;for(const[x,z0,sd]of papi.units){for(let j=0;j<4;j++){const z=z0+sd*(3-j)*9,a=Math.atan2(cp2.y-BY,Math.hypot(cp2.x-x,cp2.z-z))*R2D,wht=a>[2.5,2.83,3.17,3.5][j];c.setXYZ(k++,1,wht?0.95:0.12,wht?0.85:0.08);}}c.needsUpdate=true;}}
  for(const L of placeLabels){const cp3=camera.position,d=Math.hypot(L.position.x-cp3.x,L.position.z-cp3.z),r=L.userData.r;L.visible=d<r;if(L.visible)L.material.opacity=clamp((r-d)/(r*0.35),0,1)*(view===0&&state==='fly'?0.85:1);}
  if(seaMat&&seaMat.userData.U){const S=seaMat.userData.U;S.t.value=clock;S.on.value=opts.q==='eco'?0:1;}
  sky.position.copy(camera.position);sunSp.position.copy(camera.position).addScaledVector(sunDir,280000);sunHalo.position.copy(sunSp.position);
}
/* camera lens and the HUD glass: the 3D combiner frame is sized to enclose the HUD symbology */
function layout(){const pit=camMode!==1;camera.near=pit?0.12:0.8;camera.fov=camMode===2?(vw<vh?70:touchOn?36:50):vw<vh?78:pit?66:62;camera.userData.fov0=camera.fov;dynFov.f=camera.fov;camera.updateProjectionMatrix();
  const rpx=renderer.getPixelRatio(),f=vh/2/Math.tan(camera.fov*D2R/2);pmat.uniforms.scale.value=vh*rpx/(2*Math.tan(camera.fov*D2R/2));
  hudM=clamp(Math.min(vw,vh)*0.62,300,560);const cu=cockpit.userData,hw=0.62*0.46*hudM/f,top=0.62*0.5*hudM/f,bot=-0.235,hh=top-bot;
  cu.postL.position.set(-hw,bot+hh/2,-0.62);cu.postR.position.set(hw,bot+hh/2,-0.62);cu.postL.scale.y=cu.postR.scale.y=hh;cu.bar.position.set(0,top,-0.62);cu.bar.scale.x=hw*2;
  cu.glass.position.set(0,bot+hh/2,-0.621);cu.glass.scale.set(hw*2,hh,1);cu.postL.visible=cu.postR.visible=cu.bar.visible=cu.glass.visible=!cu.helmet;}
function resize(){const r=$('app').getBoundingClientRect();vw=Math.max(200,r.width);vh=Math.max(200,r.height);dpr=Math.min(window.devicePixelRatio||1,2);
  const rp=opts.q==='eco'?Math.min(dpr,0.75):opts.q==='low'?Math.min(dpr,1):dpr;renderer.setPixelRatio(rp);renderer.setSize(vw,vh,false);camera.aspect=vw/vh;hudc.width=vw*dpr;hudc.height=vh*dpr;layout();}
addEventListener('resize',resize);
let last=performance.now();
let slowT=0;
function frame(now){if(!xr.on)requestAnimationFrame(frame);if(eco&&now-last<31&&!xr.on)return;if(state!=='fly')readPad(0);const wall=Math.min(1,(now-last)/1000),dt=Math.min(0.05,Math.max(0.001,(now-last)/1000));last=now;clock+=dt;
  if(state==='fly'&&opts.q!=='eco'){slowT=wall>(opts.q==='high'?1/24:1/18)?slowT+wall:Math.max(0,slowT-wall*2);if(slowT>(opts.q==='high'?5:8)){slowT=0;const hi=opts.q==='high';opts.q=hi?'low':'eco';applyOpts();radioQ.push(hi?'המחשב: הגרפיקה הועברה למצב חסכוני כדי לשפר את הקצב.':'המחשב: עדיין איטי, עברתי למצב חיסכון סוללה.');}}
  if(state==='fly'&&walk.on)walkStep(Math.min(dt,0.1));if(state==='maint'&&typeof maintStep==='function')maintStep(Math.min(dt,0.1));
  if(state==='fly'&&!tour.on&&!walk.on){
    readInput(dt);if(W.mwarn&&timeAcc>1)timeAcc=1;
    kcPick();kcStep(wall);simAcc+=dt*timeAcc*kcScale();const h=1/120;let n=0;
    while(simAcc>=h&&n<48){if(rear.seat==='wso')W.trigger(false,false,h);else W.trigger(trigG,trigP,h);if(trigG&&W.w.sel==='GUN')lastGunT=W.time;if(W.cmHeld){W.cmT-=h;if(W.cmT<=0){W.cmT=0.3;W.dispense(W.player,W.cmKind);}}else W.cmT=0;W.step(h);simAcc-=h;n++;}
    if(n===48)simAcc=0;if(n>0)tap.gun=tap.pickle=tap.cm=tap.ch=false;
    handleEvents();recT+=dt*timeAcc;if(recT>=0.1){recT=0;recFrame();}
    const p=W.player;gAcc=clamp(gAcc+(Math.max(0,p.g-6.5)*0.1-(p.g<5?0.3:0))*dt*timeAcc,0,1);
    if(W.over){overT+=wall;if(overT>(p.alive?1.5:4))debrief();}
  }
  if(state==='replay')stepReplay(wall);
  const sdt=state==='fly'&&!tour.on?dt*timeAcc*kcScale():state==='pause'||state==='photo'?0:dt;
  mpg.tick(dt);rear.tick(dt);ufcTick(dt);if(sdt>0)updParticles(sdt);syncScene(sdt);updWx();updRadio(dt);updCheck(dt);updAudio(dt);
  if(xr.on&&W){const p=W.player;view=0;look.panel=false;xr.rig.position.copy(camera.position);xr.rig.quaternion.set(p.q.x,p.q.y,p.q.z,p.q.w);camera.position.set(0,0,0);camera.quaternion.identity();
    const vis=state==='fly'||state==='pause';vrHud.m.visible=vrHud.m2.visible=vis&&p.alive;if(vis&&p.alive){vrHud.m.position.set(0,0.02,-0.62);vrHud.m2.position.set(0,-0.3,-0.55);vrHud.m2.rotation.x=-0.5;drawVrHud();}}
  if(walk.on)walkCam();if(state==='maint'&&typeof maintCam==='function')maintCam();
  if(window.__cam)try{window.__cam(camera,W,T);}catch(e){}
  {const k=kc.on&&state==='fly'?'1':'';if($('app').dataset.kc!==k)$('app').dataset.kc=k;}if(kc.on&&state==='fly')kcCam();
  if(W&&W.fly&&state==='fly'&&sdt>0)flySmoke(sdt);
  {/* menu on a portrait phone: the jet sits in the clear top of the screen, above the cards */const mh=state==='menu'&&!$('menu').hidden,port=vh>vw*1.15,off=mh&&(port||vw>760),cv=camera.view;if(off){const oy=port?Math.round(vh*0.3):0,ox=port?0:Math.round(Math.min($('menu').offsetWidth,vw*0.6)/2);if(!cv||!cv.enabled||cv.offsetY!==oy||cv.offsetX!==ox||cv.fullWidth!==vw||cv.fullHeight!==vh)camera.setViewOffset(vw,vh,ox,oy,vw,vh);}else if(cv&&cv.enabled)camera.clearViewOffset();}
  dynFovStep(wall);cityStep();cloudStep();
  if(postOn())postRender();else renderer.render(scene,camera);renderTgp();drawHUD();}
/* ================= HUD ================= */
const HUDC='#74ff96',AMB='#ffbe55',RED='#ff5c4f',hudWarn={pull:false,stall:false,coll:false};let u=1;
function proj(x,y,z){tv.set(x,y,z).project(camera);const b=tv.z>1;return{x:(tv.x*0.5+0.5)*vw,y:(-tv.y*0.5+0.5)*vh,ok:!b&&tv.z>-1,b};}
const projD=d=>proj(camera.position.x+d.x*9000,camera.position.y+d.y*9000,camera.position.z+d.z*9000);
function font(s,b){ctx.font=`${b?'700 ':''}${Math.round(s*u)}px "Share Tech Mono",ui-monospace,Menlo,Consolas,monospace`;}
function txt(s,x,y,al,sz,col){font(sz||15);ctx.textAlign=al||'left';ctx.fillStyle=col||HUDC;ctx.fillText(s,x,y);}
function line(...a){ctx.beginPath();ctx.moveTo(a[0],a[1]);for(let i=2;i<a.length;i+=2)ctx.lineTo(a[i],a[i+1]);ctx.stroke();}
const dirAE=(az,el)=>v3(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
/* tactical map: north up, the whole theatre. Shows only what the pilot would know. */
let mapBox=false;
function getMapBg(){const{nx,nz,cell,x0,z0}=TER,WX=(nx-1)*cell,WZ=(nz-1)*cell;
  if(!mapBg){const BW=WX>=WZ?312:400,BH=WX>=WZ?180:800;mapBg=document.createElement('canvas');mapBg.width=BW;mapBg.height=BH;const x=mapBg.getContext('2d'),im=x.createImageData(BW,BH),d=im.data;
    for(let j=0;j<BH;j++)for(let i=0;i<BW;i++){const px=x0+i/(BW-1)*WX,pz=z0+j/(BH-1)*WZ,h=terrainH(px,pz),hr=terrainH(x0+(i+1)/(BW-1)*WX,pz),k=(j*BW+i)*4,t=clamp(h/1500,0,1),sh=clamp((h-hr)/90,-1,1)*26;
      if(R.isWater(px,pz)){d[k]=20;d[k+1]=46;d[k+2]=66;}else{d[k]=70+t*62+sh;d[k+1]=68+t*44+sh;d[k+2]=50+t*26+sh;}d[k+3]=255;}x.putImageData(im,0,0);}return mapBg;}
/* the release envelope of the selected air-to-ground weapon at the jet's present height and speed: a ring around the target
   from the minimum to the maximum release range; inside it (and pointed at the target) the weapon reaches */
function relEnv(){if(!W||W.w.sel!=='SPICE'||!W.w.spice)return null;const b=W.bombSol(),g=W.gtgt;if(!b||b.dumb||!g||!g.alive||!(b.rmax>0))return null;
  return{g,rmax:b.rmax,rmin:Math.min(b.rmin||0,b.rmax),inside:b.hd<b.rmax&&b.hd>(b.rmin||0),ok:b.ok};}
function mapEnv(X,Y,s,k){const ev=relEnv();if(!ev)return;const x=X(ev.g.pos.x),y=Y(ev.g.pos.z),c=ev.inside?'116,255,150':'255,190,85';ctx.save();
  ctx.fillStyle=`rgba(${c},0.12)`;ctx.beginPath();ctx.arc(x,y,ev.rmax*s,0,7);if(ev.rmin>0){ctx.moveTo(x+ev.rmin*s,y);ctx.arc(x,y,ev.rmin*s,0,7,true);}ctx.fill('evenodd');
  ctx.strokeStyle=`rgb(${c})`;ctx.lineWidth=1.4;ctx.beginPath();ctx.arc(x,y,ev.rmax*s,0,7);ctx.stroke();if(ev.rmin>0){ctx.setLineDash([4,4]);ctx.beginPath();ctx.arc(x,y,ev.rmin*s,0,7);ctx.stroke();ctx.setLineDash([]);}
  txt('REL '+(ev.rmax/NM).toFixed(0)+' NM',x,y-ev.rmax*s-8*k,'center',Math.round(10*k)+0,`rgb(${c})`);ctx.restore();}
/* players in network play on a map: an arrow along their heading and their call sign; an opponent only while the radar sees it */
function mapPeers(X,Y,k){if(!W.remotes.length)return;ctx.save();ctx.direction='rtl';ctx.textAlign='center';ctx.font=`700 ${Math.round(11*k)}px Assistant,Arial,sans-serif`;
  for(const r of W.remotes){if(!r.alive)continue;const foe=r.side===1;if(foe&&!W.contacts.some(c=>c.e===r))continue;const x=X(r.pos.x),y=Y(r.pos.z),h=Math.atan2(r.vel.x||0,-(r.vel.z||-1)),c=foe?RED:'#7fdcff';
    ctx.save();ctx.translate(x,y);ctx.rotate(h);ctx.fillStyle=c;ctx.strokeStyle='#04140a';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,-8*k);ctx.lineTo(5*k,6*k);ctx.lineTo(0,3*k);ctx.lineTo(-5*k,6*k);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
    const n=String(r.label||r.name||'');ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,0.75)';ctx.strokeText(n,x,y-11*k);ctx.fillStyle=c;ctx.fillText(n,x,y-11*k);}
  ctx.restore();}
function drawMap(p,e,after){if(W.flt.map){ctx.save();ctx.fillStyle='rgba(2,6,8,0.7)';ctx.fillRect(0,0,vw,vh);txt('NO MAP DATA',vw/2,vh/2,'center',18,AMB);ctx.restore();return;}const{nx,nz,cell,x0,z0}=TER,WX=(nx-1)*cell,WZ=(nz-1)*cell;getMapBg();
  const top=mapBox?2:touchOn?8:46,bot=mapBox?2:touchOn?(opts.ui==='large'?166:136):20,AW=vw-24,AH=vh-top-bot;
  /* the whole country is too tall for a landscape screen: on the real map, show the area of the mission (you, the route and the threats) */
  let vx0=x0,vz0=z0,VW=WX,VZ=WZ;if(theatre0==='israel'){const P=[[p.pos.x,p.pos.z],[0,0],...W.wps.map(q=>[q.x,q.z]),...W.sams.filter(q=>q.alive&&!(q.silent&&!q.awake)).map(q=>[q.pos.x,q.pos.z])];
    let a=Math.min(...P.map(q=>q[0]))-25000,b=Math.max(...P.map(q=>q[0]))+25000,c=Math.min(...P.map(q=>q[1]))-25000,d=Math.max(...P.map(q=>q[1]))+25000;let w=b-a,h=d-c;const ar=AW/AH;
    if(w/h<ar){const nw=h*ar;a-=(nw-w)/2;w=nw;}else{const nh=w/ar;c-=(nh-h)/2;h=nh;}if(w>WX){a=x0;w=WX;}if(h>WZ){c=z0;h=WZ;}a=clamp(a,x0,x0+WX-w);c=clamp(c,z0,z0+WZ-h);vx0=a;vz0=c;VW=w;VZ=h;}
  const s=Math.min(AW/VW,AH/VZ),mw=VW*s,mh2=VZ*s,ox=(vw-mw)/2,oy=top+(AH-mh2)/2,X=x=>ox+(x-vx0)*s,Y=z=>oy+(z-vz0)*s,su=u;u=clamp(vw/900,0.7,1.1);
  ctx.save();ctx.shadowBlur=0;ctx.fillStyle='rgba(2,6,8,0.6)';ctx.fillRect(0,0,vw,vh);ctx.globalAlpha=0.93;ctx.imageSmoothingEnabled=true;
  ctx.drawImage(mapBg,(vx0-x0)/WX*mapBg.width,(vz0-z0)/WZ*mapBg.height,VW/WX*mapBg.width,VZ/WZ*mapBg.height,ox,oy,mw,mh2);ctx.globalAlpha=1;
  ctx.lineWidth=1.3;ctx.strokeStyle='rgba(235,230,214,0.6)';ctx.strokeRect(ox+0.5,oy+0.5,mw-1,mh2-1);ctx.beginPath();ctx.rect(ox,oy,mw,mh2);ctx.clip();
  ctx.strokeStyle='rgba(235,230,214,0.12)';for(let gx=Math.ceil(vx0/50000)*50000;gx<vx0+VW;gx+=50000)line(X(gx),oy,X(gx),oy+mh2);for(let gz=Math.ceil(vz0/50000)*50000;gz<vz0+VZ;gz+=50000)line(ox,Y(gz),ox+mw,Y(gz));
  const SND='#d2b47c';
  if(theatre0==='israel'){ctx.save();ctx.direction='rtl';ctx.textAlign='center';const fs=Math.round(10*u);ctx.font=`600 ${fs}px Assistant,Arial,sans-serif`;const used=[],free=(x,y,w)=>{const r=[x-w/2-2,y-fs,x+w/2+2,y+3];if(used.some(q=>r[0]<q[2]&&r[2]>q[0]&&r[1]<q[3]&&r[3]>q[1]))return false;used.push(r);return true;};
    for(const b of R.ISR.alt){const x=X(b.x),y=Y(b.z);ctx.fillStyle='#ffd98a';ctx.fillRect(x-3,y-1.5,6,3);if(free(x,y+11,ctx.measureText(b.name).width))ctx.fillText(b.name,x,y+11);}
    for(const[n,la,lo,k]of PLACES){if(k===3)continue;const q=R.ISR.xy(la,lo),x=X(q.x),y=Y(q.z);if(x<ox||x>ox+mw||y<oy||y>oy+mh2)continue;if(!free(x,y-6,ctx.measureText(n).width))continue;ctx.fillStyle=k===1?'rgba(246,240,222,0.7)':'rgba(191,230,255,0.7)';if(k===1){ctx.beginPath();ctx.arc(x,y,1.6,0,7);ctx.fill();}ctx.fillText(n,x,y-6);}ctx.restore();}
  if((W.missionId==='strike'||W.missionId==='intercept'||W.missionId==='stealth')&&theatre0!=='israel'){ctx.strokeStyle=AMB;ctx.setLineDash([5,5]);line(X(16000),oy,X(16000),oy+mh2);ctx.setLineDash([]);txt('DEFENCE LINE',X(16000)+5,oy+12,'left',10,AMB);}
  for(const q of W.sams){if(!q.alive||(q.silent&&!q.awake))continue;const r=Math.min(W.d.samR*q.rk,60000*W.sig*Math.min(1.25,q.rk+0.25))*s;ctx.strokeStyle=RED;ctx.fillStyle='rgba(255,92,79,0.13)';ctx.beginPath();ctx.arc(X(q.pos.x),Y(q.pos.z),r,0,7);ctx.fill();ctx.stroke();txt(q.sym==='SA'?'SAM':'SA-'+q.sym,X(q.pos.x),Y(q.pos.z)-r-8,'center',10,RED);}
  for(const g of W.ground){if(!g.alive||g.kind==='launcher'||g.hid)continue;ctx.strokeStyle=g.kind==='radar'?RED:AMB;ctx.strokeRect(X(g.pos.x)-3,Y(g.pos.z)-3,6,6);}
  for(const g of W.ground)if(g.kind==='ewr'&&g.alive){ctx.strokeStyle=AMB;ctx.setLineDash([6,5]);ctx.beginPath();ctx.arc(X(g.pos.x),Y(g.pos.z),48000*s,0,7);ctx.stroke();ctx.setLineDash([]);txt('EW',X(g.pos.x),Y(g.pos.z)-10,'center',10,AMB);}
  mapEnv(X,Y,s,1);
  if(W.cas){const c=W.cas.smoke;ctx.fillStyle='#7fb8ff';ctx.beginPath();ctx.arc(X(c.x),Y(c.z),4,0,7);ctx.fill();txt('OWN',X(c.x),Y(c.z)+12,'center',10,'#7fb8ff');}

  ctx.strokeStyle=SND;ctx.setLineDash([7,5]);ctx.beginPath();const NPm=W.navPos();ctx.moveTo(X(NPm.x),Y(NPm.z));for(let i=W.wp;i<W.wps.length;i++)ctx.lineTo(X(W.wps[i].x),Y(W.wps[i].z));ctx.stroke();ctx.setLineDash([]);
  W.wps.forEach((q,i)=>{const cur=i===W.wp;ctx.strokeStyle=cur?HUDC:SND;ctx.lineWidth=cur?2:1.3;ctx.beginPath();ctx.arc(X(q.x),Y(q.z),5,0,7);ctx.stroke();txt(q.n,X(q.x),Y(q.z)-13,'center',11,cur?HUDC:SND);});ctx.lineWidth=1.3;
  ctx.fillStyle=SND;ctx.fillRect(X(RWY.x1),Y(0)-1.5,Math.max(8,(RWY.x2-RWY.x1)*s),3);
  if(W.carrier){const c=W.carrier,cx2=X(c.pos.x),cy2=Y(c.pos.z),f=c.f;ctx.strokeStyle=HUDC;ctx.beginPath();ctx.moveTo(cx2+f.x*8,cy2+f.z*8);ctx.lineTo(cx2-f.x*7+f.z*4,cy2-f.z*7-f.x*4);ctx.lineTo(cx2-f.x*7-f.z*4,cy2-f.z*7+f.x*4);ctx.closePath();ctx.stroke();txt('CVN',cx2,cy2+14,'center',10);}
  for(const k of W.friends){if(!k.alive||k.remote)continue;ctx.strokeStyle=HUDC;ctx.beginPath();ctx.arc(X(k.pos.x),Y(k.pos.z),5,0,7);ctx.stroke();if(k.type==='HELO'){ctx.strokeStyle=HUDC;ctx.beginPath();ctx.arc(X(W.csarP.x),Y(W.csarP.z),4,0,7);ctx.stroke();}txt(k.type==='TANKER'?'TANKER':k.label||'2',X(k.pos.x),Y(k.pos.z)+14,'center',10);}
  for(const c of W.contacts){if(c.fr)continue;ctx.fillStyle=RED;ctx.fillRect(X(c.e.pos.x)-4,Y(c.e.pos.z)-2,8,4);if(c.e===W.lock){ctx.strokeStyle=RED;ctx.beginPath();ctx.arc(X(c.e.pos.x),Y(c.e.pos.z),8,0,7);ctx.stroke();}}
  mapPeers(X,Y,u);if(after)after(X,Y,s);ctx.translate(X(p.pos.x),Y(p.pos.z));ctx.rotate(e.hdg);ctx.fillStyle=HUDC;ctx.strokeStyle='#04140a';ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(7,8);ctx.lineTo(0,4);ctx.lineTo(-7,8);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.restore();ctx.shadowBlur=0;const wp=W.wps[W.wp],np0=W.navPos(),dw=Math.hypot(wp.x-np0.x,wp.z-np0.z),bw=(Math.atan2(wp.x-np0.x,-(wp.z-np0.z))*R2D+360)%360;
  txt(`MAP · N UP · GRID 50 KM`,ox+6,oy+mh2-10,'left',11,'#ebe6d6');txt(`${wp.n}  ${String(Math.round(bw)%360).padStart(3,'0')}° / ${(dw/NM).toFixed(0)} NM`,ox+mw-6,oy+mh2-10,'right',12,HUDC);u=su;}
/* targeting pod picture: a second, zoomed camera drawn into a corner of the view */
let tgpR=null;const tgpCam=new T.PerspectiveCamera(3,1,20,260000),tgpFx=document.createElement('div');
tgpFx.style.cssText='position:absolute;pointer-events:none;display:none;backdrop-filter:grayscale(1) contrast(1.3) brightness(0.82);-webkit-backdrop-filter:grayscale(1) contrast(1.3) brightness(0.82)';hudc.parentNode.insertBefore(tgpFx,hudc);
/* what the targeting pod shows: the live target, or for a few seconds after it dies the spot where it was, so the hit can be seen */
let tgpHold=null,podLast=null,wcam=null,lowT=-99,mfdPage=0,mfdR=null;let mfdPageR=0,mfdRR=null,mfdAuto={sel:null,mw:false,thr:0};const MFDPR=['TEWS','EW','RDR','MAP','WPN'],MFDNR=['איומים','ל"א','מכ"ם','מפה','חימוש'];const MFDP=['RDR','MAP','WPN','EW','POD','SAR'],MFDN=['מכ"ם','מפה','חימוש','ל"א','פוד','מכ"ם קרקע'];
function camWpn(){const p=W.player;for(const b of W.bombs)if(b.alive&&b.owner===p&&!b.lgb&&!b.gps)return b;for(const m of W.missiles)if(m.alive&&m.cruise&&m.owner===p)return m;return null;}
/* the targeting pod can be flown by hand: slew it (drag on its window), zoom, track a point or an aircraft, lase, change the picture */
const pod={free:false,dir:null,zoom:1,trk:null,mode:0,big:false,laser:false},PODZ=[22,6,1.6],PODM=['TV','WHT','BHT'],PODF=['grayscale(1) contrast(1.3) brightness(0.82)','grayscale(1) contrast(1.9) brightness(0.62)','grayscale(1) invert(1) contrast(1.6) brightness(0.92)'];
function groundHit(o,d,max){let t=0,st=40;for(let i=0;i<600&&t<max;i++){t+=st;st=Math.min(500,st*1.05);const x=o.x+d.x*t,y=o.y+d.y*t,z=o.z+d.z*t;if(y<terrainH(x,z)){let a=t-st,b=t;for(let k=0;k<10;k++){const mm=(a+b)/2;if(o.y+d.y*mm<terrainH(o.x+d.x*mm,o.z+d.z*mm))b=mm;else a=mm;}const hx=o.x+d.x*b,hz=o.z+d.z*b;return{x:hx,y:terrainH(hx,hz),z:hz};}}return null;}
function podAim(){const p=W.player;
  if(pod.trk){const e=pod.trk.e;if(e){if(e.alive===false)pod.trk=null;else return{pos:e.pos,name:e.label||e.name||e.type||'TGT',alive:true,pod:true,lab:e.kind==='air'?'AIR TRK':'PT TRK',obj:e,vel:e.vel||v3()};}
    else return{pos:pod.trk.p,name:'POINT',alive:true,pod:true,lab:'PT TRK',vel:v3()};}
  if(pod.free&&pod.dir){const h=groundHit(p.pos,pod.dir,70000);return{pos:h||vadd(p.pos,vmul(pod.dir,15000)),name:'',alive:true,pod:true,lab:h?'AREA':'SKY',sky:!h,vel:v3()};}
  return null;}
function podTgt(){if(tgpHold&&(tgpHold.w!==W||clock>tgpHold.until))tgpHold=null;if(tgpHold)return tgpHold;const a=podAim();if(a)return a;const g=W.gtgt;return g&&g.alive?g:null;}
/* take the pod off automatic: keep looking where it looks now */
function podCanSee(g){if(!g||!W.power||!W.player.alive)return false;if(!g.pod)return g.held?W.podSees({alive:true,pos:g.pos}):W.podSees(g);const p=W.player,r=vsub(g.pos,p.pos),R=vlen(r),d=qrotInv(p.q,r);if(d.y/R>0.35)return false;return g.sky||W.los(p.pos,vadd(g.pos,v3(0,6,0)));}
/* every frame: where the laser spot is (ours), and a friend's spot to drop on when we have no target of our own */
function podFrame(){const g=podTgt();W.laserSpot=pod.laser&&g&&!g.sky&&!g.held&&podCanSee(g)?{...g.pos}:null;
  const nl=W.netLasers||[];if(W.plane.bomb.lgb&&W.w.sel==='SPICE'&&nl.length){const p=W.player;let b=null,bd=45000;for(const q of nl){const d=vdist(q,p.pos);if(d<bd){bd=d;b=q;}}
    if(b&&(!W.gtgt||W.gtgt.buddy))W.gtgt=Object.assign(W.gtgt&&W.gtgt.buddy?W.gtgt:{alive:true,name:'BUDDY LASE',kind:'pt',vel:v3(),pt:true,buddy:true},{pos:{...b}});}
  else if(W.gtgt&&W.gtgt.buddy)W.gtgt=null;}
function podManual(){if(pod.free||pod.trk)return;const g=podTgt(),p=W.player;if(g&&!g.held&&!g.pod){pod.trk={e:g};return;}
  const f=qrot(p.q,FWD);pod.dir=vnorm(v3(f.x,f.y-0.35,f.z));pod.free=true;}
function podDir(){const g=podTgt(),p=W.player;if(g)return vnorm(vsub(g.pos,p.pos));const f=qrot(p.q,FWD);return vnorm(v3(f.x,f.y-0.35,f.z));}
function podSlew(dx,dy,size){const d=podDir();pod.trk=null;pod.free=true;const f=PODZ[pod.zoom]*D2R;let az=Math.atan2(d.x,-d.z)+dx/size*f,el=Math.asin(clamp(d.y,-1,1))-dy/size*f;el=clamp(el,-1.55,0.7);pod.dir=v3(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));}
/* track: an aircraft or a ground object near the cross, otherwise the ground point under it */
function podTrack(){if(pod.trk){pod.dir=podDir();pod.trk=null;pod.free=true;return;}const p=W.player,d=podDir(),lim=Math.max(PODZ[pod.zoom]*D2R*0.3,0.004);let best=null,bd=lim;
  for(const e of[...W.air,...W.friends,...W.ground]){if(!e||e.alive===false||e.hid||!e.pos)continue;const r=vsub(e.pos,p.pos),R=vlen(r);if(R<50||R>60000)continue;const a=Math.acos(clamp(vdot(r,d)/R,-1,1));if(a<bd){bd=a;best=e;}}
  if(best){pod.trk={e:best};if(W.ground.includes(best)&&W.w.sel==='SPICE')W.gtgt=best;beep(1300,0.04);return;}
  const h=groundHit(p.pos,d,70000);if(!h){toast('הפוד מסתכל לשמיים: אין נקודה לנעול');return;}pod.trk={p:h};
  if(W.w.sel==='SPICE')W.gtgt={pos:{...h},alive:true,name:'POINT',kind:'pt',vel:v3(),pt:true};beep(1300,0.04);}
function podAct(a){if(!W||state!=='fly')return;if(a==='auto'){pod.free=false;pod.trk=null;pod.dir=null;toast('הפוד חזר למטרה האוטומטית');return;}
  if(a==='zoom'){podManual();pod.zoom=(pod.zoom+1)%PODZ.length;}else if(a==='trk')podTrack();else if(a==='laser'){pod.laser=!pod.laser;toast(pod.laser?'לייזר: מסמן את מה שהפוד רואה':'לייזר כבוי');}
  else if(a==='mode'){pod.mode=(pod.mode+1)%PODM.length;}else if(a==='big')pod.big=!pod.big;beep(1000,0.03);podBarSync();}
function podBarSync(){const b=$('podBar');for(const x of b.querySelectorAll('button')){const a=x.dataset.pod,t={zoom:'זום '+['רחב','בינוני','צר'][pod.zoom],trk:pod.trk?'שחרר':'נעל',laser:pod.laser?'לייזר: פועל':'לייזר',mode:PODM[pod.mode],big:pod.big?'הקטן':'הגדל',auto:'אוטומטי'}[a];if(x.textContent!==t)x.textContent=t;x.dataset.on=(a==='laser'&&pod.laser)||(a==='trk'&&pod.trk)?'1':'';}}

/* which picture the pod window shows: wcam null = automatic (the weapon's camera only when the jet's own pod cannot see the target), true = weapon, false = jet */
function wpnOn(g){const wc=camWpn();if(!wc||wcam===false)return null;if(wcam===true)return wc;return g&&!g.held&&wc.cruise&&!W.podSees(g)?wc:null;}
function podView(g){const p=W.player,wc=wpnOn(g);
  if(wc){const lk=wc.kind==='bomb'?wc.aim:(wc.last||g.pos),far=vdist(lk,wc.pos)>6000;
    /* far from the target the weapon's camera looks ahead along its path; close in it locks on and zooms */
    return{src:wc.pos,look:far?vadd(wc.pos,vmul(vnorm(wc.vel),1000)):lk,fwd:far,lab:(wc.cruise?wc.s.name:'SPICE')+' CAM',wpn:wc};}
  if(g.pod)return{src:p.pos,look:g.pos,lab:g.lab,wpn:null,fov:PODZ[pod.zoom],man:true};
  return{src:p.pos,look:g.pos,lab:g.held?'TGP  BDA':'TGP',wpn:null};}
/* seconds until the first of the player's weapons in flight reaches this target */
function tofOf(g){const p=W.player;let t=1e9;if(!g||g.held)return null;
  for(const b of W.bombs)if(b.alive&&b.owner===p&&b.target===g)t=Math.min(t,vdist(b.pos,b.aim)/Math.max(vlen(b.vel),60));
  for(const m of W.missiles)if(m.alive&&m.cruise&&m.owner===p&&m.target===g)t=Math.min(t,vdist(m.pos,g.pos)/Math.max(m.s.spd,vlen(m.vel),60));
  return t<1e9?t:null;}
function renderTgp(){const g=podTgt(),on=!!tgpR&&state==='fly'&&!!g&&!xr.on;tgpFx.style.display=on?'block':'none';if(!on)return;const p=W.player,r=tgpR,v=podView(g),src=v.src,lk=v.look,R0=Math.max(vdist(lk,src),1),dn=v.wpn?v3(0,0,0):qrot(p.q,UP);
  tgpFx.style.left=r.x+'px';tgpFx.style.top=r.y+'px';tgpFx.style.width=tgpFx.style.height=r.s+'px';
  tgpFx.style.backdropFilter=tgpFx.style.webkitBackdropFilter=v.wpn?PODF[0]:PODF[pod.mode];tgpCam.near=v.wpn?1:20;tgpCam.fov=v.fov?v.fov:v.fwd?30:clamp(2*Math.atan((g.held?160:110)/R0)*R2D,v.wpn?3:0.35,v.wpn?40:14);tgpCam.updateProjectionMatrix();tgpCam.position.set(src.x-dn.x*2.5,src.y-dn.y*2.5,src.z-dn.z*2.5);tgpCam.up.set(0,1,0);tgpCam.lookAt(lk.x,lk.y+(v.fwd||v.man?0:3),lk.z);
  /* the particle shader sizes points for the main camera; resize them for the pod's narrow lens so fire and smoke look right */
  const ps=pmat.uniforms.scale.value;pmat.uniforms.scale.value=r.s*renderer.getPixelRatio()/(2*Math.tan(tgpCam.fov*D2R/2));
  /* a weapon close to the lens would fill the narrow view, so it is left out of this one picture */
  const hid=[];for(const L of[W.bombs,W.missiles])for(const q of L){const m=meshOf.get(q);if(m&&m.visible&&(q===v.wpn||vdist(q.pos,src)<600)){m.visible=false;hid.push(m);}}
  const cv=cockpit.visible,pv=pMesh.visible,y=vh-r.y-r.s;cockpit.visible=false;pMesh.visible=false;renderer.setScissorTest(true);renderer.setScissor(r.x,y,r.s,r.s);renderer.setViewport(r.x,y,r.s,r.s);renderer.render(scene,tgpCam);
  renderer.setScissorTest(false);renderer.setViewport(0,0,vw,vh);cockpit.visible=cv;pMesh.visible=pv;for(const m of hid)m.visible=true;pmat.uniforms.scale.value=ps;}
/* SAR: the radar paints a picture of the ground, through cloud and in the dark. One shot images a square patch (10, 5 or 2.5 km)
   around the target, or 20 km ahead; the beam must look at least 10 degrees off the nose (straight ahead there is no Doppler
   spread to make the picture from). Slopes facing the jet return brightly, water and radar shadow are dark, vehicles and
   buildings are bright points. Tapping the picture designates that point: it becomes the target and the pod looks there. */
const sar={img:null,at:0,S:10000,zi:0,busy:0,msg:''},SARZ=[10000,5000,2500];
function sarShoot(){const p=W.player,g=W.gtgt&&W.gtgt.alive?W.gtgt.pos:null,f=qrot(p.q,FWD),fh=vnorm(v3(f.x,0,f.z));
  if(!W.sys.radar||W.dmgRadar){sar.msg='RADAR OFF';return;}
  const c=g?{x:g.x,z:g.z}:{x:p.pos.x+fh.x*20000,z:p.pos.z+fh.z*20000},dx=c.x-p.pos.x,dz=c.z-p.pos.z,Rg=Math.hypot(dx,dz);
  if(Rg>80000){sar.msg='OUT OF RANGE';return;}const sq=Math.acos(clamp((dx*fh.x+dz*fh.z)/(Rg||1),-1,1))*R2D;
  /* line of sight is "up" in the picture */
  const ux=dx/(Rg||1),uz=dz/(Rg||1),N=128,S=SARZ[sar.zi],cv=document.createElement('canvas');cv.width=cv.height=N;const x2=cv.getContext('2d'),im=x2.createImageData(N,N),d=im.data,blur=sq<10;
  const hy=p.pos.y;for(let j=0;j<N;j++)for(let i=0;i<N;i++){const a=(i/(N-1)-0.5)*S,b=(0.5-j/(N-1))*S,wx=c.x+ux*b-uz*a,wz=c.z+uz*b+ux*a,h=terrainH(wx,wz),k=(j*N+i)*4;
      let v;if(R.isWater(wx,wz))v=8+Math.random()*10;else{const e=6,hx=terrainH(wx+e,wz)-terrainH(wx-e,wz),hz=terrainH(wx,wz+e)-terrainH(wx,wz-e),nx=-hx/(2*e),nz=-hz/(2*e),nl=Math.hypot(nx,1,nz),
        lx=p.pos.x-wx,ly=hy-h,lz=p.pos.z-wz,ll=Math.hypot(lx,ly,lz),cosI=(nx*lx+ly+nz*lz)/(nl*ll);v=clamp(30+Math.pow(Math.max(0,cosI),0.7)*180+(Math.random()-0.5)*34,0,225);
        /* radar shadow: a ridge between the jet and this point */
        const t=0.985,sx=wx+lx*(1-t),sz=wz+lz*(1-t);if(terrainH(sx,sz)>h+ly*(1-t)+3)v*=0.15;}
      if(blur)v=v*0.3+60+Math.random()*40;d[k]=v*0.82;d[k+1]=v;d[k+2]=v*0.86;d[k+3]=255;}
  x2.putImageData(im,0,0);
  /* hard returns: anything man-made in the patch */
  const pts=[];if(!blur){x2.fillStyle='#f4fff4';for(const o of[...W.ground,...(W.troops||[])]){if(!o.alive||!o.pos)continue;const rx=o.pos.x-c.x,rz=o.pos.z-c.z,a=-uz*rx+ux*rz,b=ux*rx+uz*rz;if(Math.abs(a)>S/2||Math.abs(b)>S/2)continue;
      const px=(a/S+0.5)*(N-1),py=(0.5-b/S)*(N-1),r=Math.max(1.6,(o.kind==='site'?90:o.kind==='ship'?60:18)/S*N);x2.fillStyle='rgba(244,255,244,0.35)';x2.fillRect(px-r*2,py-r*2,4*r,4*r);x2.fillStyle='#f8fff8';x2.fillRect(px-r,py-r,2*r,2*r);pts.push({o,px,py});}}
  sar.img={cv,c,ux,uz,S,N,t:W.time,blur,pts,R:Rg};sar.msg=blur?'NOTCH: TURN 10° OFF':'';}
function sarTap(fx,fy){const I=sar.img;if(!I){sar.busy=performance.now()/1000+1.6;return;}const a=(fx-0.5)*I.S,b=(0.5-fy)*I.S,wx=I.c.x+I.ux*b-I.uz*a,wz=I.c.z+I.uz*b+I.ux*a;
  let best=null,bd=I.S/40+40;for(const q of I.pts){const d=vdist(q.o.pos,{x:wx,y:q.o.pos.y,z:wz});if(d<bd){bd=d;best=q.o;}}
  const pos=best?best.pos:{x:wx,y:terrainH(wx,wz),z:wz};if(best&&W.w.sel==='SPICE')W.gtgt=best;else W.gtgt={pos:{...pos},alive:true,name:'SAR PT',kind:'pt',vel:v3(),pt:true};
  pod.trk=best?{e:best}:{p:{...pos}};pod.free=true;ufc.e=+(pos.x/1000).toFixed(1);ufc.n=+(-pos.z/1000).toFixed(1);beep(1300,0.05);toast(best?'מכ"ם קרקע: מטרה סומנה, הפוד מכוון אליה':'מכ"ם קרקע: נקודה סומנה, הפוד מכוון אליה');}
/* ================= walk-around =================
   Before a start from the shelter: on foot round the jet, as the pilot does. Five points to look at (the pitot and the nose, the left
   main wheel, the intake, the weapons and their pins, the tail); each one is ticked off by walking up to it. Then the ladder, and up into
   the cockpit. Stick or WASD to walk, drag to look round; "to the cockpit" skips it. */
const walk={on:false,pos:null,yaw:0,pitch:-0.08,pts:[],i:0,marks:[],drag:null};window.__walk=walk;
const WALKL={F15I:19.4,F15C:19.4,F16I:15,F35I:15.7,F35C:15.7,M346:11.5};
function walkBegin(){const L=WALKL[W.plane.type]||16,m=pMesh,h=L/2,P=W.player;m.position.set(P.pos.x,P.pos.y,P.pos.z);setQ(m,P.q);walk.on=true;view=1;look.panel=false;
  const pts=[['nose','כיסוי פיטו וחרטום',0,-1.2,-h*0.92],['wheel','גלגל ראשי וכן נסע',-1.8,-1.6,h*0.08],['intake','כניסת אוויר: נקייה',-1.9,-0.6,-h*0.25],['pins','חימוש ופיני ביטחון',-3.4,-1.2,h*0.12],['tail','זנב והגאים',0,0.4,h*1.02],['ladder','הסולם: עלה לתא',-1.6,-1.6,-h*0.42]];
  walk.pts=pts.map(q=>({k:q[0],n:q[1],o:new T.Vector3(q[2],q[3],q[4]),done:false}));walk.i=0;
  for(const mk of walk.marks)scene.remove(mk);walk.marks=walk.pts.map((q,i)=>{const g=new T.Mesh(new T.TorusGeometry(0.55,0.06,8,24),new T.MeshBasicMaterial({color:i===5?0x7fb8ff:0xffbe55,transparent:true,opacity:0.85,depthTest:false}));g.rotation.x=Math.PI/2;g.renderOrder=9;scene.add(g);return g;});
  m.updateMatrixWorld(true);const st=m.localToWorld(new T.Vector3(-2.5,0,-h-7));walk.pos=new T.Vector3(st.x,terrainH(st.x,st.z)+1.7,st.z);const c=m.localToWorld(new T.Vector3(0,0,0));walk.yaw=Math.atan2(c.x-st.x,-(c.z-st.z));walk.pitch=-0.08;
  $('walkBar').hidden=false;$('app').dataset.walk='1';radioQ.push('סיור לפני טיסה: עבור על הנקודות המסומנות סביב המטוס, ואז עלה בסולם.');}
function walkEnd(){walk.on=false;view=0;for(const mk of walk.marks)scene.remove(mk);walk.marks=[];$('walkBar').hidden=true;$('app').dataset.walk='';W.stats.walk=walk.pts.slice(0,5).filter(q=>q.done).length;toast(W.stats.walk===5?'סיור הושלם. בתא: התחל בהתנעה.':'בתא. התחל בהתנעה.');}
function walkStep(dt){const k=keys,fw=((k.KeyW||k.ArrowUp)?1:0)-((k.KeyS||k.ArrowDown)?1:0)-(touch.held?touch.y:0),sd=((k.KeyD||k.ArrowRight)?1:0)-((k.KeyA||k.ArrowLeft)?1:0)+(touch.held?touch.x:0),sp=(k.ShiftLeft?3.2:1.8)*dt;
  const f=new T.Vector3(Math.sin(walk.yaw),0,-Math.cos(walk.yaw)),r=new T.Vector3(Math.cos(walk.yaw),0,Math.sin(walk.yaw));walk.pos.addScaledVector(f,clamp(fw,-1,1)*sp).addScaledVector(r,clamp(sd,-1,1)*sp);
  /* not through the jet: pushed out of a box round the fuselage */
  pMesh.updateMatrixWorld(true);const L=(WALKL[W.plane.type]||16)/2,lp=pMesh.worldToLocal(walk.pos.clone());if(Math.abs(lp.z)<L&&Math.abs(lp.x)<1.3){lp.x=Math.sign(lp.x||1)*1.3;walk.pos.copy(pMesh.localToWorld(lp));}
  walk.pos.y=terrainH(walk.pos.x,walk.pos.z)+1.7;
  walk.pts.forEach((q,i)=>{const w=pMesh.localToWorld(q.o.clone()),mk=walk.marks[i];mk.position.copy(w);mk.position.y=Math.max(w.y,terrainH(w.x,w.z)+0.15);mk.visible=!q.done&&(i<5||walk.pts.slice(0,5).every(x=>x.done));mk.rotation.z+=dt*1.5;
    if(!q.done&&mk.visible&&Math.hypot(walk.pos.x-w.x,walk.pos.z-w.z)<2.4){q.done=true;click(1);beep(1300,0.05,0.05);if(i===5){walkEnd();return;}toast('✓ '+q.n);}});}
function walkCam(){camera.position.copy(walk.pos);camera.up.set(0,1,0);camera.lookAt(walk.pos.x+Math.sin(walk.yaw)*Math.cos(walk.pitch),walk.pos.y+Math.sin(walk.pitch),walk.pos.z-Math.cos(walk.yaw)*Math.cos(walk.pitch));}
function walkHud(){ctx.direction='rtl';ctx.textAlign='right';ctx.textBaseline='middle';ctx.font='600 15px Assistant,Arial,sans-serif';const x0=vw-16,y0=70;ctx.fillStyle='rgba(8,12,14,0.72)';ctx.fillRect(vw-250,y0-22,234,walk.pts.length*22+30);
  ctx.fillStyle='#f1ead8';ctx.fillText('סיור לפני טיסה',x0-8,y0-6);walk.pts.forEach((q,i)=>{ctx.fillStyle=q.done?'#74ff96':i===5?'#7fb8ff':'#d9d2c0';ctx.font=(q.done?'':'')+'14px Assistant,Arial,sans-serif';ctx.fillText((q.done?'✓ ':'○ ')+q.n,x0-8,y0+18+i*22);});
  ctx.strokeStyle='rgba(255,255,255,0.7)';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(vw/2,vh/2,3,0,7);ctx.stroke();}
glc.addEventListener('pointerdown',e=>{if(!walk.on||state!=='fly')return;walk.drag={x:e.clientX,y:e.clientY};});
glc.addEventListener('pointermove',e=>{if(!walk.drag)return;walk.yaw+=(e.clientX-walk.drag.x)*0.006;walk.pitch=clamp(walk.pitch-(e.clientY-walk.drag.y)*0.005,-1.2,1.0);walk.drag={x:e.clientX,y:e.clientY};});
for(const ev of['pointerup','pointercancel'])glc.addEventListener(ev,()=>{walk.drag=null;});
function drawHUD(){if(kc.on&&state==='fly'){kcHud();return;}tgpR=null;if(walk.on&&state==='fly'){ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,vw,vh);walkHud();return;}mfdR=null;mfdRR=null;if(W&&W.gtgt&&!W.gtgt.pt)podLast=W.gtgt;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.direction='ltr';ctx.clearRect(0,0,vw,vh);if(state==='replay'&&rp.tac&&W)drawTac();if(state!=='fly'&&state!=='pause'||!W){if(!$('podBar').hidden)$('podBar').hidden=true;return;}podFrame();
  const p=W.player,w=W.w,m=Math.min(vw,vh),cx=vw/2,cy=vh/2;u=clamp(m/700,touchOn?0.72:0.62,1.3);
  const e=p.euler(),kcas=p.V*Math.sqrt((p.rho||1.225)/1.225)*KT,altF=p.pos.y*FT,blink=(clock*4|0)%2===0;
  {const pb=placeBelow(p);if(pb&&!mapOn){ctx.save();ctx.direction='rtl';ctx.font=`600 ${Math.round(15*u)}px Assistant,Arial,sans-serif`;ctx.textAlign='center';ctx.fillStyle='rgba(241,234,216,0.9)';ctx.shadowColor='rgba(0,0,0,0.8)';ctx.shadowBlur=4;ctx.fillText('מעל '+pb,cx,touchOn?92*u:108*u);ctx.restore();}}
  if(p.bird&&view===0&&!look.panel){/* the canopy cracked by the bird: a star of cracks off to one side */
    ctx.save();ctx.strokeStyle='rgba(235,240,245,0.55)';ctx.lineWidth=1.2;const ox=vw*0.24,oy=vh*0.3,k=Math.min(vw,vh);let sd=7;const r=()=>{sd=(sd*9301+49297)%233280;return sd/233280;};
    for(let i=0;i<11;i++){let a=i/11*6.283+r()*0.4,x=ox,y=oy;ctx.beginPath();ctx.moveTo(x,y);for(let j=0;j<5;j++){a+=(r()-0.5)*0.7;const l=k*(0.03+r()*0.06);x+=Math.cos(a)*l;y+=Math.sin(a)*l;ctx.lineTo(x,y);}ctx.stroke();}
    ctx.fillStyle='rgba(235,240,245,0.12)';ctx.beginPath();ctx.arc(ox,oy,k*0.025,0,7);ctx.fill();ctx.restore();}
  ctx.lineWidth=1.6*u;ctx.strokeStyle=HUDC;ctx.fillStyle=HUDC;ctx.textBaseline='middle';ctx.shadowColor='rgba(0,25,5,0.85)';ctx.shadowBlur=3;
  if(!p.alive||W.ejected){ctx.shadowBlur=0;return;}
  const pw=W.power,sy=W.sys;
  /* the HUD is collimated: in the cockpit it stays on the aircraft boresight and inside the combiner glass as the head moves */
  const ms=clamp(m*0.27,104,230),bs=projD(qrot(p.q,FWD));let hx=cx,hy=cy,mh=m,hudOn=true,mfdSolid=false;
  if(view===0&&cockpit.userData.helmet){hy=cy-m*0.09;mh=hudM;u=clamp(hudM*1.3/700,touchOn?0.72:0.62,1.3);ctx.lineWidth=1.6*u;}
  else if(view===0){hx=bs.x;hy=bs.y;mh=hudM;hudOn=bs.ok;u=clamp(hudM*1.3/700,touchOn?0.72:0.62,1.3);ctx.lineWidth=1.6*u;}
  if(!pw)hudOn=false;   /* no electrical power: the HUD and the displays stay dark */
  ctx.save();ctx.beginPath();if(!hudOn)ctx.rect(0,0,0,0);else if(view===0)ctx.rect(hx-mh*0.46,hy-mh*0.5,mh*0.92,mh*0.98);else ctx.rect(0,0,vw,vh);ctx.clip();
  /* pitch ladder */
  const fw=qrot(p.q,FWD),vhat=p.V>15?vmul(p.vel,1/p.V):fw;
  ctx.save();ctx.beginPath();ctx.arc(hx,hy-mh*0.02,mh*0.33,0,7);ctx.clip();
  const pd=e.pitch*R2D;
  for(let a=-90;a<=90;a+=5){if(Math.abs(a-pd)>23)continue;const el=a*D2R,ce=Math.max(0.05,Math.cos(el)),o=(a===0?17:7.5)*D2R/ce,gp=2.4*D2R/ce;
    const l1=projD(dirAE(e.hdg-o,el)),l2=projD(dirAE(e.hdg-gp,el)),r1=projD(dirAE(e.hdg+gp,el)),r2=projD(dirAE(e.hdg+o,el));
    if(!l1.ok||!r2.ok)continue;ctx.setLineDash(a<0?[7*u,5*u]:[]);line(l1.x,l1.y,l2.x,l2.y);line(r1.x,r1.y,r2.x,r2.y);ctx.setLineDash([]);
    if(a!==0){const dx=r2.x-l1.x,dy=r2.y-l1.y,L=Math.hypot(dx,dy)||1,nx=-dy/L,ny=dx/L,s=(a>0?1:-1)*7*u;line(l1.x,l1.y,l1.x+nx*s,l1.y+ny*s);line(r2.x,r2.y,r2.x+nx*s,r2.y+ny*s);
      txt(String(Math.abs(a)),l1.x-dx/L*14*u,l1.y-dy/L*14*u,'center',12);txt(String(Math.abs(a)),r2.x+dx/L*14*u,r2.y+dy/L*14*u,'center',12);}}
  ctx.restore();
  /* waterline and flight path marker */
  const wl=projD(fw);if(wl.ok){const s=6*u;line(wl.x-3*s,wl.y,wl.x-s,wl.y,wl.x-s/2,wl.y+s,wl.x,wl.y,wl.x+s/2,wl.y+s,wl.x+s,wl.y,wl.x+3*s,wl.y);}
  const fp=projD(vhat);if(fp.ok&&p.V>15){const r=7*u;ctx.beginPath();ctx.arc(fp.x,fp.y,r,0,7);ctx.stroke();line(fp.x-r,fp.y,fp.x-r*2.8,fp.y);line(fp.x+r,fp.y,fp.x+r*2.8,fp.y);line(fp.x,fp.y-r,fp.x,fp.y-r*2);}
  /* heading tape */
  const ty=Math.max(34*u,hy-mh*0.41),ppd=5.2*u,hd=e.hdg*R2D;
  ctx.save();ctx.beginPath();ctx.rect(hx-22*ppd,ty-22*u,44*ppd,44*u);ctx.clip();
  for(let d=Math.floor((hd-24)/5)*5;d<=hd+24;d+=5){const x=hx+(d-hd)*ppd,dd=((d%360)+360)%360;line(x,ty,x,ty+(dd%10?5:9)*u);if(dd%10===0)txt(String(dd/10).padStart(2,'0'),x,ty-10*u,'center',14);}
  ctx.restore();line(hx-6*u,ty+20*u,hx,ty+11*u,hx+6*u,ty+20*u);
  const wp=W.wps[W.wp],np1=W.navPos(),wb=Math.atan2(wp.x-np1.x,-(wp.z-np1.z)),wd=Math.hypot(wp.x-np1.x,wp.z-np1.z);
  let rb=((wb-e.hdg)*R2D+540)%360-180;const wx=hx+clamp(rb,-21,21)*ppd;ctx.strokeStyle=ctx.fillStyle=HUDC;line(wx,ty+10*u,wx-5*u,ty+19*u,wx+5*u,ty+19*u,wx,ty+10*u);line(wx,ty+19*u,wx,ty+26*u);
  /* speed / altitude */
  const sx=hx-mh*0.33,ax=hx+mh*0.33;
  ctx.strokeRect(sx-34*u,hy-13*u,68*u,26*u);txt(String(Math.round(kcas)),sx+28*u,hy+1,'right',20);
  txt('M '+p.mach.toFixed(2),sx-34*u,hy+30*u,'left',14);txt('G '+p.g.toFixed(1),sx-34*u,hy+48*u,'left',14,p.g>8.5?AMB:HUDC);txt('α '+(p.alpha*R2D).toFixed(1),sx-34*u,hy+66*u,'left',14,p.alpha>24*D2R?AMB:HUDC);
  ctx.strokeRect(ax-40*u,hy-13*u,80*u,26*u);txt(String(Math.round(altF/10)*10),ax+34*u,hy+1,'right',20);
  if(p.agl<1500)txt('R '+Math.round(p.agl*FT/10)*10,ax+40*u,hy+30*u,'right',14);txt('VS '+Math.round(p.vel.y*196.85/100)*100,ax+40*u,hy+48*u,'right',14);
  /* nav */
  const by=hy+mh*0.27,eta=wd/Math.max(p.V,30);
  /* timed route: time over target, early or late at the next point, and the ground speed needed to make it */
  if((W.missionId==='low'&&W.wp<=4||W.planTot)&&W.wps[W.wp]&&W.wps[W.wp].tot&&!(W.planHit!=null)){const w2=W.wps[W.wp],gs=Math.max(30,Math.hypot(p.vel.x,p.vel.z)),eta2=W.time+wd/gs,dl=Math.round(eta2-w2.tot),left=w2.tot-W.time,req=left>1?wd/left*KT:0,x2=sx-34*u,y2=hy+86*u;
    txt('TOT '+mmss(W.tot),x2,y2,'left',14);txt(w2.n+' '+(dl>0?'+':'')+dl+'s',x2,y2+17*u,'left',14,Math.abs(dl)<=10?HUDC:AMB);if(req)txt('REQ '+Math.round(req)+' KT',x2,y2+34*u,'left',13,req>620?AMB:HUDC);
    if(W.exposed&&blink)txt('RADAR EXPOSED',hx,hy-mh*0.2,'center',16,AMB);}
  if(sy.ins<1){txt('INS ALIGN',ax+40*u,by,'right',14,AMB);txt(Math.round(sy.ins*100)+'%',ax+40*u,by+18*u,'right',14,AMB);}
  else{txt(`WP${W.wp+1} ${wp.n}`,ax+40*u,by,'right',14);txt(`${(wd/NM).toFixed(1)}NM  ${Math.floor(eta/60)}:${String(Math.floor(eta%60)).padStart(2,'0')}`,ax+40*u,by+18*u,'right',14);}
  const names={AIM120:'MRM '+W.mrm.name.replace(/[CD]$/,''),PYTHON:'SRM '+W.srm.name,GUN:'GUN M61',SPICE:W.missionId==='recon'?'POD  PHOTO':'A/G '+W.plane.bomb.name},cnt={AIM120:w.aim120,PYTHON:w.python,GUN:w.gun,SPICE:w.spice};
  /* on a phone the touch buttons cover the lower left, so the weapon lines move to the middle */
  {const wx0=touchOn?hx:sx-34*u,al=touchOn?'center':'left',wy=touchOn?by+12*u:by;txt(names[w.sel],wx0,wy,al,14);if(W.missionId==='recon'&&w.sel==='SPICE')txt(`${W.stats.tgt}/3 SITES`,wx0,wy+18*u,al,14);else txt('×'+cnt[w.sel]+(!cnt[w.sel]?'  EMPTY':W.arm?'  ARM':'  SAFE'),wx0,wy+18*u,al,14,cnt[w.sel]&&W.arm?HUDC:AMB);}
  /* target symbology */
  const bar=(R0,rmax,rne,label)=>{const x=hx+mh*0.24,y0=hy-mh*0.15,y1=hy+mh*0.15,top=Math.max(rmax*1.25,R0*1.08,1),Y=r=>y1-(y1-y0)*clamp(r/top,0,1);
    line(x,y0,x,y1);line(x,Y(rmax),x+10*u,Y(rmax));if(rne)line(x,Y(rne),x+7*u,Y(rne));const yc=Y(R0);line(x-11*u,yc-5*u,x-2*u,yc,x-11*u,yc+5*u);txt(label,x-14*u,yc,'right',13);};
  const locate=(s)=>{let dx=s.x-hx,dy=s.y-hy;if(s.b){dx=-dx;dy=-dy;}const L=Math.hypot(dx,dy)||1;if(s.ok&&s.x>0&&s.x<vw&&s.y>0&&s.y<vh)return true;
    const rr=mh*0.2;line(hx+dx/L*rr*0.5,hy+dy/L*rr*0.5,hx+dx/L*rr,hy+dy/L*rr);ctx.beginPath();ctx.arc(hx+dx/L*rr,hy+dy/L*rr,3*u,0,7);ctx.fill();return false;};
  const L=W.lock;
  if(w.sel!=='SPICE'){
    if(L&&L.alive){const s=proj(L.pos.x,L.pos.y,L.pos.z),r=vsub(L.pos,p.pos),Rg=vlen(r),vc=-vdot(vsub(L.vel,p.vel),vmul(r,1/Rg));
      if(locate(s)){const b=12*u;ctx.strokeRect(s.x-b,s.y-b,2*b,2*b);}
      const ix=ax+40*u,iy=hy+78*u;txt(W.ident(L,Rg)+(W.roe&&!L.idd?(Rg<46000?' · ID '+Math.max(0,3-(L.idT||0)).toFixed(1):' · ID >25NM'):''),ix,iy,'right',14,W.roe&&!L.idd?AMB:L.civ?'#e8eef2':HUDC);txt((Rg/NM).toFixed(1)+' NM',ix,iy+17*u,'right',14);txt('VC '+Math.round(vc*KT),ix,iy+34*u,'right',14);txt('ALT '+(L.pos.y*FT/1000).toFixed(1)+'K',ix,iy+51*u,'right',14);
      if(w.sel==='AIM120'&&W.dlz){const z=W.dlz;bar(Rg,z.rmax,z.rmax*0.42,(Rg/NM).toFixed(1));
        if(Rg<z.rmax&&w.aim120>0&&!p.onGround&&(Rg<z.rmax*0.42||blink))txt('SHOOT',hx,hy+mh*0.2,'center',20);if(z.tof)txt('TOF '+Math.round(z.tof),hx+mh*0.24,hy+mh*0.15+14*u,'center',13);}}
    if(w.sel==='PYTHON'){const I=W.irTgt;if(I){const s=proj(I.pos.x,I.pos.y,I.pos.z);if(s.ok){ctx.beginPath();ctx.arc(s.x,s.y,17*u,0,7);ctx.stroke();}
        const Rg=vdist(I.pos,p.pos);if(W.dlz){bar(Rg,W.dlz.rmax,W.dlz.rmax*0.5,(Rg/NM).toFixed(1));if(Rg<W.dlz.rmax&&w.python>0&&blink)txt('SHOOT',hx,hy+mh*0.2,'center',20);}}
      else{ctx.setLineDash([4*u,6*u]);ctx.beginPath();ctx.arc(wl.x,wl.y,mh*0.2,0,7);ctx.stroke();ctx.setLineDash([]);}}
    if(w.sel==='GUN'){let tof=0.55,tvl=v3();if(L&&L.alive){const Rg=vdist(L.pos,p.pos);if(Rg<3500){tof=Rg/(1030+Math.max(0,-vdot(vsub(L.vel,p.vel),vnorm(vsub(L.pos,p.pos)))));tvl=L.vel;}}
      const bp=vadd(vadd(camera.position,vmul(vadd(vsub(p.vel,tvl),vmul(fw,1030)),tof)),v3(0,-4.9*tof*tof,0)),s=proj(bp.x,bp.y,bp.z);
      if(s.ok){ctx.beginPath();ctx.arc(s.x,s.y,15*u,0,7);ctx.stroke();ctx.beginPath();ctx.arc(s.x,s.y,1.6*u,0,7);ctx.fill();if(wl.ok){ctx.setLineDash([3*u,5*u]);line(wl.x,wl.y,s.x,s.y);ctx.setLineDash([]);}}}
    if(!L&&W.contacts.length&&blink&&w.sel!=='GUN')txt('CONTACT  T = LOCK',hx,hy+mh*0.2,'center',13);
  }else{const g=W.gtgt,b=W.bombSol();
    /* free-fall bomb: the CCIP pipper is where the bomb would hit if released now; put it on the target and release */
    if(b&&b.dumb){if(g&&g.alive){const s=proj(g.pos.x,g.pos.y+4,g.pos.z);if(locate(s)){const d=11*u;line(s.x,s.y-d,s.x+d,s.y,s.x,s.y+d,s.x-d,s.y,s.x,s.y-d);}}
      if(b.ccip){const s=proj(b.ccip.x,b.ccip.y,b.ccip.z);if(s.ok){ctx.beginPath();ctx.arc(s.x,s.y,10*u,0,7);ctx.stroke();ctx.beginPath();ctx.arc(s.x,s.y,1.8*u,0,7);ctx.fill();if(fp.ok){ctx.setLineDash([4*u,4*u]);line(fp.x,fp.y,s.x,s.y);ctx.setLineDash([]);}}
        else txt('CCIP ↓ DIVE',hx,hy+mh*0.13,'center',13,AMB);txt('TOF '+Math.round(b.ccip.t),hx+mh*0.24,hy+mh*0.15+14*u,'center',13);}
      const on=b.miss!=null&&b.miss<22;txt(b.low?'TOO LOW':b.miss!=null?(on?'ON TGT  REL':'MISS '+Math.round(b.miss)+' M'):'CCIP',hx,hy+mh*0.2,'center',on?20:15,on||b.miss==null&&!b.low?HUDC:AMB);}
    else if(g&&b){const s=proj(g.pos.x,g.pos.y+4,g.pos.z);if(locate(s)){const d=11*u;line(s.x,s.y-d,s.x+d,s.y,s.x,s.y+d,s.x-d,s.y,s.x,s.y-d);}
      const tf=tofOf(g),ix=ax+40*u,tfs=tf!=null?'TOF '+Math.max(0,Math.ceil(tf)):null,tfc=tf!=null&&tf<5&&blink?AMB:HUDC;
      /* the phone HUD is short, so the target block is packed into two lines that sit above the waypoint lines */
      if(touchOn){const iy=Math.min(hy+78*u,by-33*u);txt(g.name+'  '+(b.hd/NM).toFixed(1)+' NM',ix,iy,'right',14);txt(tfs||'MAX '+(b.rmax/NM).toFixed(1),ix,iy+17*u,'right',14,tfs?tfc:HUDC);}
      else{const iy=Math.min(hy+78*u,by-16*u-(tfs?51:34)*u);txt(g.name,ix,iy,'right',14);txt((b.hd/NM).toFixed(1)+' NM',ix,iy+17*u,'right',14);txt('MAX '+(b.rmax/NM).toFixed(1),ix,iy+34*u,'right',14);if(tfs)txt(tfs,ix,iy+51*u,'right',14,tfc);}
      if(W.missionId==='recon'){const sees=W.podSees(g)&&b.hd<32000;txt(g.shot?'PHOTO DONE':sees?'POD TRACK':'POD MASKED',hx,hy+mh*0.2,'center',15,g.shot||sees?HUDC:AMB);}
      else{/* release envelope as a 'bathtub' on the left: the box is the band of ranges from which the weapon reaches, the caret is the range now; inside the box, inside the envelope */
        {const x=sx+48*u,w=10*u,y0=hy-mh*0.15,y1=hy+mh*0.15,top=Math.max(b.rmax*1.25,b.hd*1.08,1),Y=r=>y1-(y1-y0)*clamp(r/top,0,1),ya=Y(b.rmax),yb=Y(b.rmin||0),inn=b.hd<b.rmax&&b.hd>(b.rmin||0),col=inn?HUDC:AMB;
          ctx.save();ctx.strokeStyle=col;line(x+w/2,y0,x+w/2,y1);if(inn){ctx.fillStyle='rgba(116,255,150,0.28)';ctx.fillRect(x,ya,w,yb-ya);}ctx.lineWidth=2*u;ctx.strokeRect(x,ya,w,yb-ya);ctx.lineWidth=1.6*u;
          const yc=Y(b.hd);ctx.strokeStyle=HUDC;line(x-10*u,yc-5*u,x-1*u,yc,x-10*u,yc+5*u);txt('REL',x+w/2,y0-9*u,'center',11,col);txt((b.hd/NM).toFixed(1),x+w/2,y1+10*u,'center',12,col);ctx.restore();}
      txt(b.ok?'IN RNG':b.wrong?(W.plane.bomb.cruise==='AGM84'?'SHIPS ONLY':'LAND TGT ONLY'):b.emit===false?'NO EMISSION':b.hd>b.rmax?'OUT RNG':b.hd<b.rmin?'TOO CLOSE':'STEER TO TGT',hx,hy+mh*0.2,'center',b.ok?20:15,b.ok?HUDC:AMB);}}
    else txt('NO TARGET',hx,hy+mh*0.2,'center',15,AMB);
    for(const b2 of W.bombs){const s=proj(b2.pos.x,b2.pos.y,b2.pos.z);if(s.ok){ctx.beginPath();ctx.arc(s.x,s.y,3*u,0,7);ctx.stroke();}}}
  /* waypoint marker */
  {const s=proj(wp.x,W.wp===3?BY:Math.max(terrainH(wp.x,wp.z),wp.alt||0),wp.z);if(s.ok&&wd>3000){ctx.beginPath();ctx.arc(s.x,s.y,5*u,0,7);ctx.stroke();txt(String(W.wp+1),s.x+9*u,s.y-9*u,'left',12);}}
  /* ILS */
  /* ILS: localizer (vertical needle, 1.25 degrees a dot) and glide slope (horizontal needle, 0.35 degrees a dot), distance, the 3 degree
     glide path line on the pitch ladder and, with the gear down, the angle-of-attack bracket beside the flight path marker */
  const IL=!W.carrier&&!p.onGround&&((W.wps[W.wp]||{}).n==='BASE'||p.gear||W.lesson==='ils')?W.ils():null;
  if(IL){const D=20*u,gx=hx+clamp(IL.loc/1.25,-2.4,2.4)*D,gy=hy+clamp((IL.gs-3)/0.35,-2.4,2.4)*D;ctx.fillStyle=HUDC;
    for(const i of[-2,-1,1,2]){ctx.beginPath();ctx.arc(hx+i*D,hy+2.6*D,2*u,0,7);ctx.stroke();ctx.beginPath();ctx.arc(hx+2.6*D,hy+i*D,2*u,0,7);ctx.stroke();}
    ctx.strokeStyle=AMB;ctx.lineWidth=2.2*u;line(gx,hy-2.3*D,gx,hy+2.3*D);line(hx-2.3*D,gy,hx+2.3*D,gy);ctx.lineWidth=1.6*u;ctx.strokeStyle=HUDC;
    txt(`ILS ${IL.rwy}  DME ${IL.dme.toFixed(1)}`,hx,hy+mh*0.27,'center',13,AMB);txt(`GS ${IL.gs.toFixed(1)}°`,hx,hy+mh*0.27+16*u,'center',13,Math.abs(IL.gs-3)<0.35?HUDC:AMB);
    {ctx.setLineDash([9*u,6*u]);const a1=projD(dirAE(e.hdg-9*D2R,-3*D2R)),a2=projD(dirAE(e.hdg-3*D2R,-3*D2R)),b1=projD(dirAE(e.hdg+3*D2R,-3*D2R)),b2=projD(dirAE(e.hdg+9*D2R,-3*D2R));if(a1.ok&&b2.ok){line(a1.x,a1.y,a2.x,a2.y);line(b1.x,b1.y,b2.x,b2.y);}ctx.setLineDash([]);}
    if(p.gear&&fp.ok){const a=p.alpha*R2D,aT=W.plane.type==='F16I'||/^F35/.test(W.plane.type)?13:W.plane.type==='M346'?7:11;const o=clamp((a-aT)/2,-1.6,1.6)*9*u,bx=fp.x-17*u,by=fp.y+o;line(bx+4*u,by-9*u,bx,by-9*u,bx,by+9*u,bx+4*u,by+9*u);ctx.beginPath();ctx.arc(bx,by,1.8*u,0,7);ctx.fill();
      txt(Math.abs(a-aT)<2?'':a>aT?'SLOW':'FAST',bx-6*u,fp.y,'right',12,AMB);}
    const east=IL.east;const c=[[RWY.x1,-30],[RWY.x2,-30],[RWY.x2,30],[RWY.x1,30]].map(q=>proj(q[0],BY+0.4,q[1]));if(c.every(q=>q.ok)&&(W.wx!=='fog'||p.agl<75)){ctx.beginPath();c.forEach((q,i)=>i?ctx.lineTo(q.x,q.y):ctx.moveTo(q.x,q.y));ctx.closePath();ctx.stroke();}}
  /* formation: a box where number two's slot is, and which way to move, in metres */
  if(W.form&&W.form.err){const F=W.form,E=F.err,S=R.FORM[F.kind],col=E.lvl===2?HUDC:E.lvl===1?AMB:RED,sp=proj(E.slot.x,E.slot.y,E.slot.z);ctx.save();ctx.strokeStyle=col;
    if(sp.ok){const bx=clamp(16*u*40/Math.max(40,E.d),6*u,16*u);ctx.strokeRect(sp.x-bx,sp.y-bx,2*bx,2*bx);}
    const n=v=>Math.round(Math.abs(v)),parts=[],k=S.g*0.5;if(Math.abs(E.z)>k)parts.push((E.z>0?'FWD ':'AFT ')+n(E.z));if(Math.abs(E.x)>k)parts.push((E.x>0?'LEFT ':'RIGHT ')+n(E.x));if(Math.abs(E.y)>k)parts.push((E.y>0?'DOWN ':'UP ')+n(E.y));
    txt(`${({wing:'WING',trail:'TRAIL',spread:'SPREAD'})[F.kind]}  ${F.t>0?Math.round(F.inT/F.t*100):0}%`,hx,hy+mh*0.33,'center',13,col);txt(parts.join('  ')||'IN POSITION',hx,hy+mh*0.33+16*u,'center',13,col);ctx.restore();}
  /* carrier: on the catapult, how to launch; on the approach, the ball (as the lens shows it) and the line-up */
  if(W.cat)txt(W.cat.phase==='hold'?'CAT 1  ·  MIL/AB TO LAUNCH '+(W.cat.t>0?Math.max(0,2-W.cat.t).toFixed(1):''):'LAUNCH',hx,hy-mh*0.3,'center',15,AMB);
  if(W.carrier&&W.cvGS){const g=W.cvGS,bx=hx-mh*0.36,by2=hy+mh*0.05,ch=9*u,k=g.deg>0.5?0:g.deg>0.2?1:g.deg>-0.2?2:g.deg>-0.45?3:4;
    ctx.strokeRect(bx-7*u,by2-ch*2.5,14*u,ch*5);ctx.save();ctx.fillStyle=k===4?RED:AMB;ctx.beginPath();ctx.arc(bx,by2+(k-2)*ch,4.5*u,0,7);ctx.fill();ctx.restore();
    line(bx-20*u,by2,bx-10*u,by2);line(bx+10*u,by2,bx+20*u,by2);txt('BALL',bx,by2-ch*2.5-9*u,'center',10);
    const lu=clamp(-g.lu/15,-1,1)*22*u;line(bx-22*u,by2+ch*2.5+12*u,bx+22*u,by2+ch*2.5+12*u);ctx.fillRect(bx+lu-1.5*u,by2+ch*2.5+7*u,3*u,10*u);
    txt((g.d/NM).toFixed(2)+' NM',bx,by2+ch*2.5+28*u,'center',11);}
  /* refuelling: steering to the tanker, then a director box showing where the contact position is */
  if(sy.arDoor&&W.tanker){const a=W.ar,k=W.tanker,sp=proj(k.pos.x,k.pos.y,k.pos.z),far=a.range>500;if(locate(sp)&&far){ctx.beginPath();ctx.arc(sp.x,sp.y,9*u,0,7);ctx.stroke();}
    txt(a.state==='contact'?'CONTACT  +'+Math.round(a.taken)+' KG':far?'TANKER '+(a.range/NM).toFixed(1)+' NM':'PRE-CONTACT '+Math.round(a.dist)+' M',hx,hy-mh*0.3,'center',15,a.state==='contact'?HUDC:AMB);
    if(!far){const bx=hx-mh*0.19,by2=hy+mh*0.13,r=30*u,dx=clamp(-a.rel.x/15,-1,1)*r,dy=clamp(a.rel.y/15,-1,1)*r,dz=clamp(a.rel.z/40,-1,1)*r;
      ctx.strokeRect(bx-r,by2-r,2*r,2*r);line(bx-6*u,by2,bx+6*u,by2);line(bx,by2-6*u,bx,by2+6*u);ctx.beginPath();ctx.arc(bx+dx,by2+dy,5*u,0,7);ctx.fill();
      line(bx+r+10*u,by2-r,bx+r+10*u,by2+r);line(bx+r+5*u,by2,bx+r+15*u,by2);ctx.fillRect(bx+r+6*u,by2+dz-2*u,8*u,4*u);txt('FWD',bx+r+10*u,by2-r-9*u,'center',10);txt('AFT',bx+r+10*u,by2+r+9*u,'center',10);
      /* spoken-style commands, the same as the director lights: which way and how many metres */
      if(a.state!=='contact'){const c=[],m=v=>Math.abs(Math.round(v));if(Math.abs(a.rel.y)>1.5)c.push((a.rel.y<0?'UP ':'DOWN ')+m(a.rel.y));if(Math.abs(a.rel.z)>2)c.push((a.rel.z>0?'FWD ':'BACK ')+m(a.rel.z));if(Math.abs(a.rel.x)>1.5)c.push((a.rel.x>0?'LEFT ':'RIGHT ')+m(a.rel.x));txt(c.length?c.join('  '):'HOLD',bx,by2+r+24*u,'center',13,c.length?AMB:HUDC);}}
    if(W.arJoin)txt('AUTO JOIN',hx,hy-mh*0.3+18*u,'center',13,HUDC);}
  ctx.restore();
  /* warnings */
  const ahead=terrainH(p.pos.x+p.vel.x*5,p.pos.z+p.vel.z*5);
  hudWarn.pull=!p.onGround&&p.gearPos<0.5&&p.pos.y+p.vel.y*5<ahead+40;hudWarn.stall=!p.onGround&&(p.alpha>26.5*D2R||kcas<105&&p.gearPos<0.5);
  const wr=[];for(const d of W.dmg)if(d.lvl<2||blink)wr.push([d.t,d.lvl===2?RED:AMB]);if(sy.canopy>0.05&&pw)wr.push(['CANOPY',AMB]);if(sy.pins&&W.arm&&pw)wr.push(['WEAPON PINS IN',AMB]);if(p.dragChute)wr.push(['DRAG CHUTE',HUDC]);if(p.hook)wr.push([p.caught?'CABLE ENGAGED':'HOOK DOWN',HUDC]);if(W.photo!=null)wr.push(['PHOTO '+Math.round(W.photo*100)+'%',HUDC]);if(sy.pbrake&&lever>0.25)wr.push(['PARKING BRAKE',AMB]);
  if(W.mwarn){const mw=W.mwarn,oc=((Math.round(mw.brg*R2D/30)+12)%12)||12;wr.push([`${mw.name} ${mw.ir?'IR':'RADAR'}  ${oc} O'CLOCK  ${(mw.R/1000).toFixed(1)}KM`,RED]);wr.push([mw.ir?'FLARES! (C)':"CHAFF! (')",AMB]);}
  if(hudWarn.pull)wr.push(['PULL UP',RED]);if(hudWarn.coll)wr.push(['COLLISION',RED]);if(hudWarn.stall)wr.push(['STALL',AMB]);
  if(!p.onGround&&p.gearPos<0.5&&p.agl<260&&kcas<210)wr.push(['GEAR',AMB]);if(W.fuelShown<W.bingo)wr.push(['BINGO FUEL',AMB]);if(p.gearPos>0.5&&kcas>300)wr.push(['GEAR SPEED',AMB]);
  if(clock-safeT<1.8)wr.push(['MASTER ARM SAFE — M',AMB]);
  if(p.onGround&&W.time<25&&lever<0.05&&W.stats.start==='runway')wr.push(['HOLD SHIFT — THROTTLE UP',HUDC]);
  if(pw||touchOn||view===1)wr.forEach((q,i)=>{if(q[1]!==RED||blink)txt(q[0],cx,cy-m*0.25+i*24*u,'center',19,q[1]);});
  if(timeAcc>1)txt('TIME ×'+timeAcc,cx,cy-m*0.33,'center',14,AMB);if(ap.on)txt('AP  ALT '+Math.round(ap.alt*FT/100)*100+'  HDG '+String(Math.round(ap.hdg*R2D)%360).padStart(3,'0'),cx,cy-m*0.33+18*u,'center',14);
  /* displays: drawn into the cockpit panel's screens, and as an overlay in the chase view and on touch devices */
  ctx.shadowBlur=0;
  const thr=p.eng>1.01?'AB '+Math.round((p.eng-1)/0.3*100)+'%':Math.round(p.eng*100)+'%';
  const bg=(x,y0,bw,bh,title)=>{ctx.fillStyle=mfdSolid?'#020a06':'rgba(4,14,9,0.78)';ctx.fillRect(x,y0,bw,bh);ctx.strokeStyle='rgba(116,255,150,0.55)';ctx.lineWidth=1.2*u;ctx.strokeRect(x+0.5,y0+0.5,bw-1,bh-1);if(title)txt(title,x+5*u,y0+10*u,'left',11);};
  const dark=(x,y0,bw,bh)=>{ctx.fillStyle='#030504';ctx.fillRect(x,y0,bw,bh);ctx.strokeStyle='rgba(116,255,150,0.2)';ctx.lineWidth=1.2*u;ctx.strokeRect(x+0.5,y0+0.5,bw-1,bh-1);};
  const mfdRadar=(x,y0,ms)=>{if(!pw)return dark(x,y0,ms,ms);const rd=W.radar,sc=rd.rng,Rm=sc*NM,on=W.radarOn;bg(x,y0,ms,ms,(on?rd.mode:W.dmgRadar?'FAIL':'OFF')+' '+sc+'NM');
    const X=az=>x+ms/2+az/(60*D2R)*(ms/2-7*u),Y=r=>y0+ms-8*u-clamp(r/Rm,0,1)*(ms-26*u);
    ctx.strokeStyle='rgba(116,255,150,0.22)';for(const f of[0.25,0.5,0.75,1])line(x+4,Y(Rm*f),x+ms-4,Y(Rm*f));for(const a of[-30,0,30])line(X(a*D2R),Y(0),X(a*D2R),Y(Rm));
    if(!on){txt(W.dmgRadar?'RADAR FAIL':'RADAR OFF',x+ms/2,y0+ms/2,'center',14,AMB);return;}
    ctx.strokeStyle=ctx.fillStyle=HUDC;const lim=rd.mode==='ACM'?30:60,sw=((clock*(rd.mode==='ACM'?3:1.3))%2),sa=(sw<1?sw*2-1:3-sw*2)*lim*D2R;ctx.globalAlpha=0.4;line(X(sa),Y(0),X(sa),Y(Rm));ctx.globalAlpha=1;
    if(rd.mode==='ACM'){ctx.setLineDash([3*u,4*u]);line(X(-30*D2R),Y(0),X(-30*D2R),Y(10*NM),X(30*D2R),Y(10*NM),X(30*D2R),Y(0));ctx.setLineDash([]);}
    /* hostile and unknown contacts are filled bricks, friendly ones are open circles; the locked one carries a velocity stick */
    for(const c of W.contacts){if(c.R>Rm||Math.abs(c.az)>60*D2R)continue;const px=X(c.az),py=Y(c.R);
      if(c.fr){ctx.beginPath();ctx.arc(px,py,4.5*u,0,7);ctx.stroke();}else{if(c.id==='CIVIL'){ctx.save();ctx.fillStyle='#e8eef2';ctx.fillRect(px-4*u,py-2*u,8*u,4*u);ctx.restore();}else if(W.roe&&c.id==='UNKNOWN'){ctx.save();ctx.fillStyle=AMB;ctx.fillRect(px-4*u,py-2*u,8*u,4*u);ctx.restore();}else ctx.fillRect(px-4*u,py-2*u,8*u,4*u);}
      if(c.e===L){ctx.beginPath();ctx.arc(px,py,8*u,0,7);ctx.stroke();const a=Math.atan2(c.vel.x,-c.vel.z)-e.hdg;line(px,py,px+Math.sin(a)*15*u,py-Math.cos(a)*15*u);txt(c.id+' '+Math.round(c.e.pos.y*FT/1000),px,py+15*u,'center',10);}}
    const gb=(pos)=>{const az=((Math.atan2(pos.x-p.pos.x,-(pos.z-p.pos.z))-e.hdg)+9*Math.PI)%(2*Math.PI)-Math.PI,r=Math.hypot(pos.x-p.pos.x,pos.z-p.pos.z);return Math.abs(az)<60*D2R&&r<Rm?[X(az),Y(r)]:null;};
    for(const g of W.ground){if(!g.alive||g.kind==='launcher'||g.hid)continue;const q=gb(g.pos);if(!q)continue;ctx.strokeStyle=g.kind==='radar'?RED:AMB;const d=4*u;ctx.strokeRect(q[0]-d,q[1]-d,2*d,2*d);if(g===W.gtgt&&w.sel==='SPICE'){ctx.beginPath();ctx.arc(q[0],q[1],8*u,0,7);ctx.stroke();}}
    ctx.strokeStyle=HUDC;const q=gb(wp);if(q&&sy.ins>=1){ctx.beginPath();ctx.arc(q[0],q[1],4*u,0,7);ctx.stroke();}};
  const mfdRwr=(x,y0,ms)=>{if(!pw||(W.flt.mfd&&W.flt.mfd.s==='R'))return dark(x,y0,ms,ms);bg(x,y0,ms,ms,W.dmgRwr?'TEWS FAIL':'TEWS');const ox=x+ms/2,oy=y0+ms/2+4*u,rr=ms/2-12*u;ctx.strokeStyle='rgba(116,255,150,0.3)';ctx.beginPath();ctx.arc(ox,oy,rr,0,7);ctx.stroke();ctx.beginPath();ctx.arc(ox,oy,rr*0.5,0,7);ctx.stroke();line(ox,oy-6*u,ox,oy+6*u);line(ox-6*u,oy,ox+6*u,oy);
    for(const t of W.threats||[]){const r=rr*[0.86,0.66,0.46,0.3][t.lvl],px=ox+Math.sin(t.brg)*r,py=oy-Math.cos(t.brg)*r,col=t.lvl>=3?RED:t.lvl===2?RED:t.lvl===1?AMB:HUDC;
      if(t.lvl>=2&&!blink&&t.sym!=='M')continue;txt(t.sym==='M'?(t.ir?'M·IR':'M·R'):t.sym,px,py,'center',13,col);ctx.strokeStyle=col;if(t.lvl>=1){const d=10*u;line(px,py-d,px+d,py,px,py+d,px-d,py,px,py-d);}}
    txt('CH '+w.chaff,x+5*u,y0+ms-9*u,'left',11);txt('FL '+w.flare,x+ms-5*u,y0+ms-9*u,'right',11);};
  const mfdEng=(x,y0,bw,bh)=>{if(!pw||(W.flt.mfd&&W.flt.mfd.s==='C'))return dark(x,y0,bw,bh);bg(x,y0,bw,bh);const xc=x+bw/2,r=bh/5,wide=bw>205*u;
    txt(`FUEL ${Math.round(W.fuelShown)} KG`+(wide?`  FF ${(p.ff*3.6).toFixed(1)}`:''),xc,y0+r*0.55,'center',13,W.fuelShown<W.bingo?AMB:HUDC);txt('THR '+thr+'   RPM '+p.rpm.map(v=>Math.round(v*100)).join('/'),xc,y0+r*1.5,'center',wide?14:12,p.eng>1.01?AMB:HUDC);
    let tx=xc-bw*0.36;for(const q of[['GEAR',p.gearPos>0.9,p.gearPos>0.05&&p.gearPos<=0.9],['FLAPS',p.flaps],['BRK',p.brakePos>0.5]]){txt(q[0],tx,y0+r*2.45,'left',13,q[2]?AMB:q[1]?HUDC:'rgba(116,255,150,0.28)');tx+=bw*0.27;}
    txt('MASTER '+(W.arm?'ARM':'SAFE')+(W.ecm?'  ECM':'')+(ap.on?'  AP':'')+(sy.pbrake?'  PBRK':'')+(sy.arDoor?'  AR':''),xc,y0+r*3.4,'center',13,W.arm?RED:HUDC);
    let s2='';for(const k of WSEL)s2+=(k===w.sel?'>':' ')+{AIM120:'120',PYTHON:'PY5',GUN:'GUN',SPICE:'SPC'}[k]+' '+cnt[k]+' ';if(wide)txt(s2.trim(),xc,y0+r*4.35,'center',12);};
  /* the left screen has four pages: radar, a moving map of the theatre, the stores and the electronic warfare page */
  const tabs=(x,y0,ms)=>{const n=MFDP.length,bw=ms/n;ctx.fillStyle='rgba(0,0,0,0.45)';ctx.fillRect(x+1,y0+ms-15*u,ms-2,14*u);for(let i=0;i<n;i++)txt(MFDP[i],x+bw*(i+0.5),y0+ms-8*u,'center',10,i===mfdPage?'#f2f2ea':'rgba(116,255,150,0.45)');};
  const mfdMap=(x,y0,ms)=>{if(!pw)return dark(x,y0,ms,ms);if(W.flt.map){bg(x,y0,ms,ms,'MAP');txt('NO MAP DATA',x+ms/2,y0+ms/2,'center',13,AMB);return;}const B=getMapBg(),{nx,nz,cell,x0,z0}=TER,WX=(nx-1)*cell,WZ=(nz-1)*cell,Rm=W.radar.rng*NM*0.75,s=(ms-4)/(2*Rm),cxm=x+ms/2,cym=y0+ms/2,NP=W.navPos(),X=v=>cxm+(v-NP.x)*s,Y=v=>cym+(v-NP.z)*s;
    bg(x,y0,ms,ms,'MAP '+Math.round(Rm/NM)+'NM');ctx.save();ctx.beginPath();ctx.rect(x+1,y0+13*u,ms-2,ms-14*u);ctx.clip();
    /* the source rectangle is clamped to the image: Safari draws nothing when it reaches outside */
    {const ax=Math.max(x0,NP.x-Rm),bx=Math.min(x0+WX,NP.x+Rm),az=Math.max(z0,NP.z-Rm),bz=Math.min(z0+WZ,NP.z+Rm);if(bx>ax&&bz>az){ctx.globalAlpha=0.8;ctx.drawImage(B,(ax-x0)/WX*B.width,(az-z0)/WZ*B.height,(bx-ax)/WX*B.width,(bz-az)/WZ*B.height,X(ax),Y(az),(bx-ax)*s,(bz-az)*s);ctx.globalAlpha=1;}}
    ctx.fillStyle='rgba(2,10,6,0.25)';ctx.fillRect(x,y0,ms,ms);
    if(theatre0==='israel'){ctx.save();ctx.direction='rtl';ctx.textAlign='center';ctx.font=`600 ${Math.round(9*u)}px Assistant,Arial,sans-serif`;ctx.fillStyle='rgba(246,240,222,0.75)';for(const[n,la,lo,k]of PLACES){if(k!==1)continue;const q=R.ISR.xy(la,lo),px=X(q.x),py=Y(q.z);if(px<x||px>x+ms||py<y0||py>y0+ms)continue;ctx.beginPath();ctx.arc(px,py,1.4,0,7);ctx.fill();ctx.fillText(n,px,py-4);}
      for(const b of R.ISR.alt){const px=X(b.x),py=Y(b.z);ctx.fillStyle='#ffd98a';ctx.fillRect(px-3,py-1,6,2);}ctx.restore();}
    ctx.fillStyle='#d2b47c';ctx.fillRect(X(RWY.x1),Y(0)-1.5,Math.max(5,(RWY.x2-RWY.x1)*s),3);
    for(const q of W.sams){if(!q.alive||(q.silent&&!q.awake))continue;ctx.strokeStyle=RED;ctx.fillStyle='rgba(255,92,79,0.12)';ctx.beginPath();ctx.arc(X(q.pos.x),Y(q.pos.z),W.d.samR*q.rk*s,0,7);ctx.fill();ctx.stroke();}
    for(const g of W.ground){if(!g.alive||g.kind==='launcher'||g.hid)continue;ctx.strokeStyle=g.kind==='radar'?RED:AMB;const d=3*u;ctx.strokeRect(X(g.pos.x)-d,Y(g.pos.z)-d,2*d,2*d);}mapEnv(X,Y,s,u);if(W.cas){const c=W.cas.smoke;ctx.fillStyle='#7fb8ff';ctx.beginPath();ctx.arc(X(c.x),Y(c.z),3*u,0,7);ctx.fill();}
    ctx.strokeStyle='#d2b47c';ctx.setLineDash([5*u,4*u]);ctx.beginPath();ctx.moveTo(cxm,cym);for(let i=W.wp;i<W.wps.length;i++)ctx.lineTo(X(W.wps[i].x),Y(W.wps[i].z));ctx.stroke();ctx.setLineDash([]);
    W.wps.forEach((q,i)=>{ctx.strokeStyle=i===W.wp?HUDC:'#d2b47c';ctx.beginPath();ctx.arc(X(q.x),Y(q.z),4*u,0,7);ctx.stroke();});
    for(const k of W.friends){if(!k.alive||k.remote)continue;ctx.strokeStyle=HUDC;ctx.beginPath();ctx.arc(X(k.pos.x),Y(k.pos.z),4*u,0,7);ctx.stroke();}mapPeers(X,Y,u*0.85);
    for(const c of W.contacts){if(c.fr)continue;ctx.fillStyle=RED;ctx.fillRect(X(c.e.pos.x)-4*u,Y(c.e.pos.z)-2*u,8*u,4*u);if(c.e===W.lock){ctx.strokeStyle=RED;ctx.beginPath();ctx.arc(X(c.e.pos.x),Y(c.e.pos.z),7*u,0,7);ctx.stroke();}}
    ctx.restore();ctx.save();ctx.translate(cxm,cym);ctx.rotate(e.hdg);ctx.fillStyle=HUDC;ctx.beginPath();ctx.moveTo(0,-8*u);ctx.lineTo(5*u,6*u);ctx.lineTo(0,3*u);ctx.lineTo(-5*u,6*u);ctx.closePath();ctx.fill();ctx.restore();
    txt('N',x+ms-9*u,y0+24*u,'center',10,'rgba(116,255,150,0.7)');};
  const mfdWpn=(x,y0,ms)=>{if(!pw)return dark(x,y0,ms,ms);bg(x,y0,ms,ms,'STORES');const L=[],nm={AIM120:(W.mrm&&W.mrm.name)||'AIM-120',PYTHON:(W.srm&&W.srm.name)||'PYTHON-5',GUN:'GUN',SPICE:W.plane.bomb.name};
    for(const k of WSEL){if(k==='SPICE'&&!W.plane.spice)continue;if(k==='PYTHON'&&!W.plane.python&&!w.python)continue;L.push([k===w.sel?'>':' ',nm[k],cnt[k]]);}
    if(w.tanks)L.push([' ','TANKS',w.tanks]);const lh=Math.min(17*u,(ms-60*u)/(L.length+1));let yy=y0+30*u;
    for(const r of L){txt(r[0]+' '+r[1],x+8*u,yy,'left',12,r[0]==='>'?'#f2f2ea':HUDC);txt(String(r[2]),x+ms-8*u,yy,'right',12,r[2]?HUDC:AMB);yy+=lh;}
    txt('FLARE '+w.flare+'   CHAFF '+w.chaff,x+ms/2,y0+ms-34*u,'center',11);txt(W.arm?'MASTER ARM':'MASTER SAFE',x+ms/2,y0+ms-21*u,'center',12,W.arm?RED:HUDC);};
  const mfdEw=(x,y0,ms)=>{if(!pw)return dark(x,y0,ms,ms);bg(x,y0,ms,ms,'EW');txt('ECM '+(W.ecm?'ON':'OFF'),x+ms/2,y0+30*u,'center',16,W.ecm?AMB:HUDC);
    txt('FLARE '+w.flare,x+ms*0.27,y0+50*u,'center',12,w.flare<10?AMB:HUDC);txt('CHAFF '+w.chaff,x+ms*0.73,y0+50*u,'center',12,w.chaff<10?AMB:HUDC);
    let yy=y0+70*u;for(const m of (W.inbound||[]).slice(0,3)){txt(m.name,x+8*u,yy,'left',11,RED);txt(m.ir?'IR':'RDR',x+ms*0.6,yy,'center',11,AMB);txt((m.R/NM).toFixed(1),x+ms-8*u,yy,'right',11,RED);yy+=16*u;}
    const th=[...(W.threats||[])].filter(t=>t.sym!=='M').sort((a,b)=>b.lvl-a.lvl||a.R-b.R).slice(0,Math.max(1,Math.floor((y0+ms-yy-18*u)/(15*u))));
    for(const t of th){txt(t.sym,x+10*u,yy,'left',12,t.lvl>=2?RED:t.lvl===1?AMB:HUDC);txt(['SEARCH','TRACK','LAUNCH','LAUNCH'][t.lvl]||'',x+ms*0.42,yy,'center',11,t.lvl>=2?RED:t.lvl===1?AMB:HUDC);txt((t.R/NM).toFixed(0)+' NM',x+ms-10*u,yy,'right',11);yy+=15*u;}
    if(!th.length&&!W.mwarn)txt('NO THREATS',x+ms/2,yy+6*u,'center',11,'rgba(116,255,150,0.5)');};
  const deadS=k=>W.flt.mfd&&W.flt.mfd.s===k;
  const tabsR=(x,y0,ms)=>{const n=MFDPR.length,bw=ms/n;ctx.fillStyle='rgba(0,0,0,0.45)';ctx.fillRect(x+1,y0+ms-15*u,ms-2,14*u);for(let i=0;i<n;i++)txt(MFDPR[i],x+bw*(i+0.5),y0+ms-8*u,'center',9,i===mfdPageR?'#f2f2ea':'rgba(116,255,150,0.45)');};
  const mfdRight=(x,y0,ms)=>{if(deadS('R'))return dark(x,y0,ms,ms);[mfdRwr,mfdEw,mfdRadar,mfdMap,mfdWpn][mfdPageR](x,y0,ms);if(pw&&mfdPageR!==0)tabsR(x,y0,ms);};
  const mfdSar=(x,y0,ms)=>{if(!pw||!W.sys.radar||W.dmgRadar){dark(x,y0,ms,ms);txt('SAR · RADAR OFF',x+ms/2,y0+ms/2,'center',11,AMB);return;}bg(x,y0,ms,ms,'SAR '+SARZ[sar.zi]/1000+' KM');
    if(sar.busy){if(performance.now()/1000<sar.busy){txt('PROCESSING',x+ms/2,y0+ms/2,'center',12,AMB);return;}sar.busy=0;sarShoot();}
    const I=sar.img;if(!I){txt('TAP TO MAP',x+ms/2,y0+ms/2,'center',12);if(sar.msg)txt(sar.msg,x+ms/2,y0+ms/2+16*u,'center',11,AMB);return;}
    const m=ms-34*u,ix=x+(ms-m)/2,iy=y0+17*u;ctx.imageSmoothingEnabled=true;ctx.drawImage(I.cv,ix,iy,m,m);if(!mfdSolid)sar.rect={x:ix,y:iy,m};
    ctx.strokeStyle='rgba(116,255,150,0.35)';for(let k=1;k<4;k++){line(ix+m*k/4,iy,ix+m*k/4,iy+m);line(ix,iy+m*k/4,ix+m,iy+m*k/4);}
    const g=W.gtgt;if(g&&g.alive){const rx=g.pos.x-I.c.x,rz=g.pos.z-I.c.z,a=-I.uz*rx+I.ux*rz,b=I.ux*rx+I.uz*rz;if(Math.abs(a)<I.S/2&&Math.abs(b)<I.S/2){const px=ix+(a/I.S+0.5)*m,py=iy+(0.5-b/I.S)*m;ctx.strokeStyle='#f2f2ea';ctx.strokeRect(px-5*u,py-5*u,10*u,10*u);}}
    txt('AGE '+mmss(W.time-I.t),x+ms-5*u,y0+10*u,'right',10);if(sar.msg)txt(sar.msg,x+ms/2,iy+m/2,'center',12,AMB);};
  const mfdLeft=(x,y0,ms)=>{if(deadS('L'))return dark(x,y0,ms,ms);if(mfdPage===5){mfdSar(x,y0,ms);if(pw)tabs(x,y0,ms);return;}if(mfdPage===4){bg(x,y0,ms,ms,'POD');txt('VIDEO ON HUD',x+ms/2,y0+ms/2,'center',12);}else [mfdRadar,mfdMap,mfdWpn,mfdEw][mfdPage](x,y0,ms);if(pw)tabs(x,y0,ms);};
  if(mfdPage===4&&!podTgt())podManual();
  /* screens follow what is happening: air-to-ground selected puts the pod up on the left; a launch or a new radar threat puts the threat display up on the right */
  if(w.sel!==mfdAuto.sel){if(w.sel==='SPICE'&&mfdAuto.sel!=null)mfdPage=4;else if(mfdAuto.sel==='SPICE'&&mfdPage===4&&!pod.free&&!pod.trk)mfdPage=0;mfdAuto.sel=w.sel;}
  {const nt=(W.threats||[]).filter(t=>t.lvl>=1&&t.sym!=='M').length;if((W.mwarn&&!mfdAuto.mw)||nt>mfdAuto.thr){if(mfdPageR>1)mfdPageR=0;}mfdAuto.mw=!!W.mwarn;mfdAuto.thr=nt;}
  if(tgpHold&&mfdPage!==4&&!mfdAuto.held){mfdPage=4;}mfdAuto.held=!!tgpHold;
  const pt=podTgt(),ag=pw&&!!pt&&mfdPage===4;let podShown=null;
  /* the targeting pod, in the manner of the LANTIRN (AN/AAQ-14) display: field of view, sensor and track mode across the top, laser
     code and the firing L, time to impact; the pod's pointing cue (where it looks relative to the nose) with azimuth and depression; slant
     and ground range; the coordinates and elevation of the point under the cross; MASK when the jet's own body is in the way */
  const mfdTgp=(x,y0,ms)=>{const g=podTgt(),v=podView(g),sees=!!v.wpn||podCanSee(g),c0=x+ms/2,c1=y0+ms/2,W2='#f2f2ea',k=ms/230,fs=n=>Math.max(8,n*k);
    ctx.clearRect(x,y0,ms,ms);if(sees)tgpR={x,y:y0,s:ms};else{ctx.fillStyle='#050706';ctx.fillRect(x,y0,ms,ms);}
    ctx.save();ctx.lineWidth=Math.max(1,1.3*k);ctx.strokeStyle='rgba(242,242,234,0.55)';ctx.strokeRect(x+0.5,y0+0.5,ms-1,ms-1);
    const T2=(t,xx,yy,al,sz,col)=>{ctx.font=`600 ${Math.round(fs(sz))}px "Share Tech Mono",ui-monospace,Menlo,Consolas,monospace`;ctx.textAlign=al;ctx.textBaseline='middle';ctx.lineWidth=3;ctx.strokeStyle='rgba(0,0,0,0.75)';ctx.strokeText(t,xx,yy);ctx.fillStyle=col||W2;ctx.fillText(t,xx,yy);};
    const p=W.player,trk=pod.trk?(pod.trk.e?'POINT':'AREA'):pod.free?'RATES':g.pod?'AREA':g.held?'AREA':'POINT',fov=['WIDE','NARO','NARO 2X'][pod.zoom],snsr=['TV','WHOT','BHOT'][pod.mode];
    /* the cross: open in the middle; a gate round the target in POINT track */
    ctx.strokeStyle=W2;ctx.lineWidth=Math.max(1,1.2*k);const gp=ms*0.05,ln=ms*0.22;line(c0-ln,c1,c0-gp,c1);line(c0+gp,c1,c0+ln,c1);line(c0,c1-ln*0.8,c0,c1-gp);line(c0,c1+gp,c0,c1+ln*0.8);
    for(const s2 of[-1,1]){line(c0+s2*ln,c1-4*k,c0+s2*ln,c1+4*k);line(c0-4*k,c1+s2*ln*0.8,c0+4*k,c1+s2*ln*0.8);}
    if(trk==='POINT'&&sees){const gb=ms*0.045;ctx.strokeRect(c0-gb,c1-gb,2*gb,2*gb);}
    /* top lines */
    ctx.fillStyle='rgba(0,0,0,0.35)';ctx.fillRect(x+1,y0+1,ms-2,32*k);ctx.fillRect(x+1,y0+ms-34*k,ms-2,33*k);
    T2(fov,x+5*k,y0+9*k,'left',10);T2(v.wpn?'WPN':snsr,c0,y0+9*k,'center',10);T2(v.wpn?(v.fwd?'NAV':'SKR'):trk,x+ms-5*k,y0+9*k,'right',10);
    const lz=pod.laser&&sees&&!g.sky,lgb=W.plane.bomb.lgb,falling=W.bombs.some(b=>b.alive&&b.owner===p);
    T2(String(W.laserCode||1688),x+5*k,y0+23*k,'left',10,lgb?W2:'rgba(242,242,234,0.6)');if(lz||lgb&&falling&&sees){if(blink||!lz)T2('L',c0,y0+23*k,'center',13,lz?W2:AMB);}
    const tf=tofOf(g);if(tf!=null)T2('TTI '+String(Math.max(0,Math.ceil(tf))).padStart(2,'0'),x+ms-5*k,y0+23*k,'right',10,tf<5&&blink?RED:W2);
    /* pod pointing cue: a box for the field of regard (azimuth across, depression down), a dot for where the pod looks */
    const src=v.src||p.pos,r=vsub(g.pos,p.pos),d=qrotInv(p.q,r),Rs=vlen(r),az=Math.atan2(d.x,-d.z)*R2D,el=Math.atan2(d.y,Math.hypot(d.x,d.z))*R2D,bx=x+6*k,by=y0+40*k,bw=40*k,bh=30*k;
    ctx.strokeStyle='rgba(242,242,234,0.7)';ctx.lineWidth=Math.max(1,k);ctx.strokeRect(bx,by,bw,bh);line(bx+bw/2,by,bx+bw/2,by+3*k);
    const px=bx+bw/2+clamp(az/180,-1,1)*bw/2,py=by+clamp((10-el)/160,0,1)*bh;ctx.fillStyle=W2;ctx.fillRect(px-2*k,py-2*k,4*k,4*k);
    T2(`${String(Math.abs(Math.round(az))).padStart(3,'0')}${az<0?'L':'R'}`,bx,by+bh+8*k,'left',9);T2(`${String(Math.abs(Math.round(el))).padStart(2,'0')}${el<0?'D':'U'}`,bx+bw,by+bh+8*k,'right',9);
    /* ranges, heading */
    const sr=vdist(g.pos,src)/NM,gr=Math.hypot(g.pos.x-src.x,g.pos.z-src.z)/NM,e2=p.euler();
    T2('SR '+sr.toFixed(1),x+ms-5*k,y0+44*k,'right',10);T2('GR '+gr.toFixed(1),x+ms-5*k,y0+57*k,'right',10);T2('HDG '+String(Math.round((e2.hdg*R2D+360)%360)).padStart(3,'0'),x+ms-5*k,y0+70*k,'right',9,'rgba(242,242,234,0.75)');
    /* the point under the cross */
    if(!g.sky){const L2=R.llOf(g.pos.x,g.pos.z),dm=(vv,pos,neg,w)=>{const a2=Math.abs(vv),dd=Math.floor(a2),mi=(a2-dd)*60;return(vv>=0?pos:neg)+String(dd).padStart(w,'0')+'°'+mi.toFixed(3).padStart(6,'0');};
      T2(dm(L2.lat,'N','S',2)+'  '+dm(L2.lon,'E','W',3),c0,y0+ms-25*k,'center',9);T2('ELEV '+Math.round(g.pos.y*FT)+' FT',x+5*k,y0+ms-10*k,'left',9);}
    if(g.held){const dt=clock-g.t0;T2(dt<2.5&&blink?'IMPACT':'DESTROYED',x+ms-5*k,y0+ms-10*k,'right',9,dt<2.5?RED:W2);}
    else T2((g.name||'').slice(0,10),x+ms-5*k,y0+ms-10*k,'right',9);
    if(!sees&&!g.held){const masked=!!(g.pod||g)&&(()=>{const dd=qrotInv(p.q,vsub(g.pos,p.pos));return dd.y/vlen(dd)>0.35;})();if(blink||!masked)T2(masked?'MASK':'NO LOS',c0,c1-ms*0.12,'center',13,AMB);}
    ctx.restore();};
  const podBig=()=>{const S=touchOn?Math.min(vh-140,vw*0.45):Math.min(vw*0.45,vh*0.62);return{x:touchOn&&ufc.on?Math.max(8,vw*0.5-S-8):(vw-S)/2,y:touchOn?4:vh*0.06,s:S};};
  if(pw&&!!pt&&pod.big&&!deadS('L')){const B=podBig();mfdR=B;podShown=B;mfdTgp(B.x,B.y,B.s);}
  else if(mfdPage===5&&pw&&view===0&&!touchOn&&!deadS('L')){const S=clamp(m*0.3,120,250),B={x:10*u,y:vh-S-10*u,s:S};mfdR=B;mfdSar(B.x,B.y,S);tabs(B.x,B.y,S);}
  else if(ag&&view===0&&!touchOn){const S=clamp(m*0.27,104,230),B={x:10*u,y:vh-S-10*u,s:S};mfdR=B;podShown=B;mfdTgp(B.x,B.y,S);}
  if(view===0&&(opts.q==='high'||(clock*30|0)%(eco?3:2)===0)){const main=ctx,su=u,cv=cockpit.userData.cv;mfdSolid=true;u=1.3;
    if(cv.w){ctx=cv.w.ctx;mfdLeft(0,0,256);mfdEng(256,0,256,256);mfdRight(512,0,256);cv.w.tex.needsUpdate=true;}
    else{ctx=cv.r.ctx;mfdLeft(0,0,256);cv.r.tex.needsUpdate=true;ctx=cv.t.ctx;mfdRight(0,0,256);cv.t.tex.needsUpdate=true;ctx=cv.e.ctx;mfdEng(0,0,256,160);cv.e.tex.needsUpdate=true;}
    ctx=main;u=su;mfdSolid=false;}
  if(view===1||touchOn){const pad=10*u,y0=touchOn?pad+2+(document.fullscreenElement||fsMode?0:22):vh-ms-pad;if(!podShown){mfdR={x:pad,y:y0,s:ms};const pv=ag&&!deadS('L');if(pv)podShown=mfdR;(pv?mfdTgp:mfdLeft)(pad,y0,ms);}mfdRR={x:vw-ms-pad,y:y0,s:ms};mfdRight(vw-ms-pad,y0,ms);
    if(touchOn){const ty2=y0+ms+16*u;ctx.fillStyle='rgba(4,14,9,0.62)';if(!podShown)ctx.fillRect(pad-4*u,ty2-10*u,ms+8*u,19*u);ctx.fillRect(vw-pad-ms-4*u,ty2-10*u,ms+8*u,19*u);
      /* one line under each screen: throttle, and fuel; gear, flaps and brake show on their own buttons */
      if(!podShown)txt('THR '+thr+(p.gearPos>0.05&&p.gearPos<0.9?'  GEAR':''),pad,ty2,'left',13,p.eng>1.01||(p.gearPos>0.05&&p.gearPos<0.9)?AMB:HUDC);
      txt('FUEL '+Math.round(W.fuelShown),vw-pad,ty2,'right',13,W.fuelShown<W.bingo?AMB:HUDC);}
    else{const bw=Math.min(340*u,vw-2*(ms+pad)-16*u);if(bw>150*u)mfdEng(cx-bw/2,vh-pad-80*u,bw,80*u);}}
  {const pb=$('podBar'),sh=!!podShown;if(pb.hidden===sh)pb.hidden=!sh;if(sh){const nar=podShown.s<170,bh=nar?72:50,below=podShown.y+podShown.s+4+bh<vh-4,st=pb.style,L=podShown.x+'px',Tp=(below?podShown.y+podShown.s+4:podShown.y-bh-4)+'px',Wd=podShown.s+'px';pb.dataset.nar=nar?'1':'';if(st.left!==L)st.left=L;if(st.top!==Tp)st.top=Tp;if(st.width!==Wd)st.width=Wd;if((clock*4|0)!==pb.t){pb.t=clock*4|0;podBarSync();}}}
  if(touchOn&&(clock*4|0)!==drawHUD.a){drawHUD.a=clock*4|0;$('tbArm').dataset.on=W.arm?'1':'';}
  /* sun glare: looking towards the sun washes the view out */
  if(tod!=='night'&&!mapOn){const sp=projD(sunDir);tv.set(0,0,-1).applyQuaternion(camera.quaternion);const k=Math.pow(Math.max(0,tv.x*sunDir.x+tv.y*sunDir.y+tv.z*sunDir.z),6);
    if(sp.ok&&k>0.02){const r=m*(0.5+k*0.9),g=ctx.createRadialGradient(sp.x,sp.y,0,sp.x,sp.y,r),c=tod==='dusk'?'255,190,120':'255,248,225';g.addColorStop(0,`rgba(${c},${0.55*k})`);g.addColorStop(0.25,`rgba(${c},${0.22*k})`);g.addColorStop(1,`rgba(${c},0)`);ctx.fillStyle=g;ctx.fillRect(0,0,vw,vh);}}
  if(W.wx==='storm'&&view===0&&camera.position.y<DECK+150){/* rain streaks running back over the canopy */
    const sp=clamp(p.V/160,0.15,1.6),n=touchOn?34:60;ctx.strokeStyle='rgba(205,220,235,0.2)';ctx.lineWidth=1.1;ctx.beginPath();
    for(let i=0;i<n;i++){const a=(i*0.6180339)%1*6.283,ph=((clock*(0.7+sp*1.5)+i*0.137)%1),r0=m*(0.1+ph*0.8),len=m*(0.02+0.07*sp)*(0.4+ph);ctx.moveTo(cx+Math.cos(a)*r0,cy-m*0.1+Math.sin(a)*r0);ctx.lineTo(cx+Math.cos(a)*(r0+len),cy-m*0.1+Math.sin(a)*(r0+len));}ctx.stroke();
    if(clock-flashT<0.12){ctx.fillStyle='rgba(235,240,255,0.22)';ctx.fillRect(0,0,vw,vh);}}
  if(mapOn)drawMap(p,e);
  /* g vignette */
  if(gAcc>0.02){const g=ctx.createRadialGradient(cx,cy,m*(0.75-gAcc*0.62),cx,cy,m*(0.95-gAcc*0.4));g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,`rgba(0,0,0,${Math.min(1,gAcc*1.5)})`);ctx.fillStyle=g;ctx.fillRect(0,0,vw,vh);}
  /* objectives */
  if((clock*2|0)!==drawHUD.t){drawHUD.t=clock*2|0;const s=W.stats;$('obj').textContent=W.fly?(W.fly.i<W.fly.g.length?`מטס · מעבר ${W.fly.i+1} מתוך ${W.fly.g.length} · ${W.fly.g[W.fly.i].name}`:'מטס · סיום'):W.missionId==='tanker'?`דלק שהתקבל ${Math.round(W.ar.taken)} ק"ג`:W.missionId==='duel'?`הפלות ${s.mig}/${W.migs.length}`:W.missionId==='escort'?`מובילים ${W.strikers.filter(k=>k.ac.alive).length}/${W.strikers.length} · מטרות ${s.tgt}/${W.nPrimary} · הפלות ${s.mig}/${W.migs.length}`:W.missionId==='sead'?`סוללות ${s.tgt}/${W.nPrimary}`:W.missionId==='convoy'?`כלי רכב ${s.tgt}/${W.nPrimary}`:W.missionId==='train'?`הדרכה · שלב ${Math.min((W.trainStep||0)+1,W.trainN||6)} מתוך ${W.trainN||6}`:W.missionId==='intercept'?`הופלו ${s.uav}/${W.nDrone} · חדרו ${s.leak}`:W.missionId==='naval'?`ספינות ${s.tgt}/3`:W.missionId==='low'?(W.low.detected?'זוהית':'לא זוהית')+' · TOT '+mmss(W.tot):W.missionId==='cas'?`מטרות ${s.casOk||0}/3`+(W.cas&&W.cas.cleared?' · רשאי לתקוף':''):W.missionId==='csar'?`מסוק: ${W.helo.alive?{out:'בדרך לטייס',hover:'אוסף את הטייס',home:'חוזר עם הטייס'}[W.helo.phase]:'הופל'} · הפלות ${s.mig}/${W.migs.length}`:W.missionId==='recon'?`צולמו ${s.tgt}/3`+(W.photo!=null?` · צילום ${Math.round(W.photo*100)}%`:''):W.missionId==='stealth'?`חמקן: ${W.stealthUav.alive?'באוויר':'יורט'} · הטעיות ${s.uav-(W.stealthUav.alive?0:1)}/3`:`כטב"מים ${s.uav}/4 · מטרות ${s.tgt}/3 · מיגים ${s.mig}/2`;}
}
const touchOn=matchMedia('(pointer:coarse)').matches,fsMode=matchMedia('(display-mode: fullscreen)').matches||!!window.HFNative;
$('voiceTest').onclick=()=>{Snd.init();if(Snd.ac&&Snd.ac.state==='suspended')Snd.ac.resume();if(!Voice.v)pickVoice();if(!say('בקר: פטיש אחת, שומע אותך חמש על חמש.'))pickVoice();};
const opts={diff:'normal',tod:'day',q:touchOn?'low':'high',plane:'F15I',mission:'strike',sens:'normal',inv:'off',tilt:'off',ui:'normal',betty:'on',wx:'clear',fail:'off',bomb:'spice',theatre:theatre0,foe:'mig29',wing:'on',lesson:'basic',fuelPct:'80',tanks:'0',aam:'full',voice:'off',vr:'off',isrBase:'ramatdavid',hand:'left',radio:'on',chatter:'on',atc:'simple',awacs:'on',breath:'on',killcam:'on',post:'on',vclouds:'on',wxdyn:'off',walk:'on',lw:'off',civ:'on'};
let qMine=false;try{const o=JSON.parse(localStorage.getItem('haniaflight-opts')||'{}');for(const k in opts)if(typeof o[k]==='string')opts[k]=o[k];if(o.plan&&typeof o.plan==='object')opts.plan=o.plan;qMine=!!o.q&&o.q!==(touchOn?'low':'high');}catch(e){}
if(!['spice','lgb','jdam','delilah','sdb','bunker','rampage','mk84'].includes(opts.bomb))opts.bomb='spice';if(!['off','button','always'].includes(opts.voice))opts.voice='off';if(!R.ISR.BASES.some(b=>b[0]===opts.isrBase))opts.isrBase='ramatdavid';if(!R.PLANES[opts.plane])opts.plane='F15I';if(!['strike','intercept','sead','convoy','escort','duel','tanker','train','csar','recon','stealth','naval','cas','low','flyover'].includes(opts.mission))opts.mission='strike';if(!TOD[opts.tod])opts.tod='day';if(!R.DIFF[opts.diff])opts.diff='normal';if(!['high','low','eco'].includes(opts.q))opts.q='low';
if(!['low','normal','high'].includes(opts.sens))opts.sens='normal';for(const k of['inv','tilt'])if(opts[k]!=='on')opts[k]='off';if(opts.betty!=='off')opts.betty='on';if(opts.radio!=='off')opts.radio='on';if(opts.hand!=='right')opts.hand='left';if(opts.chatter!=='off')opts.chatter='on';if(opts.breath!=='off')opts.breath='on';if(opts.killcam!=='off')opts.killcam='on';if(opts.post!=='off')opts.post='on';if(opts.vclouds!=='off')opts.vclouds='on';if(opts.wxdyn!=='on')opts.wxdyn='off';if(opts.walk!=='off')opts.walk='on';if(opts.lw!=='on')opts.lw='off';if(opts.atc!=='full')opts.atc='simple';if(opts.awacs!=='off')opts.awacs='on';if(opts.ui!=='large')opts.ui='normal';if(opts.fail!=='on')opts.fail='off';opts.theatre=theatre0;if(!['mig29','su27','mig21'].includes(opts.foe))opts.foe='mig29';if(opts.wing!=='off')opts.wing='on';if(!['basic','land','ils','refuel','ground','evade','carrier','form'].includes(opts.lesson))opts.lesson='basic';if(!['60','80','100'].includes(opts.fuelPct))opts.fuelPct='80';if(!['0','1','2','3'].includes(opts.tanks))opts.tanks='0';if(opts.aam!=='light')opts.aam='full';if(!['clear','wind','storm','fog'].includes(opts.wx))opts.wx='clear';
/* weapon stations, plane by plane: each option is what hangs there; the first one is the standard load */
const SO={aa:{aim120:1,python:1,l:'AMRAAM + פייתון',c:'AA'},py:{python:1,l:'פייתון',c:'P'},py2:{python:2,l:'2 × פייתון',c:'2P'},amr:{aim120:1,l:'AMRAAM',c:'A'},amr2:{aim120:2,l:'2 × AMRAAM',c:'2A'},amr4:{aim120:4,l:'4 × AMRAAM',c:'4A'},
  ag:{ag:1,l:'חימוש לקרקע',c:'G'},ag2:{ag:2,l:'2 × חימוש לקרקע',c:'2G'},mix:{aim120:1,ag:1,l:'AMRAAM + חימוש לקרקע',c:'AG'},tank:{tank:1,l:'מכל דלק',c:'T'},py2t:{python:2,tank:1,l:'2 × פייתון + מכל',c:'2PT'},none:{l:'ריק',c:'—'}};
const STN={F15I:[['WTL','קצה כנף שמאל',36,128,['aa','py','amr','none']],['WPL','כנף שמאל',86,118,['ag','tank','none']],['CFL','מכל צמוד שמאל',138,100,['mix','ag2','amr2','none']],['CL','מרכז',160,132,['none','tank','ag']],['CFR','מכל צמוד ימין',182,100,['mix','ag2','amr2','none']],['WPR','כנף ימין',234,118,['ag','tank','none']],['WTR','קצה כנף ימין',284,128,['aa','py','amr','none']]],
  F16I:[['TL','קצה כנף שמאל',40,132,['amr','py','none']],['OL','כנף חיצונית שמאל',72,124,['py','amr','none']],['ML','כנף אמצע שמאל',102,116,['ag','none']],['IL','כנף פנימית שמאל',130,108,['ag','tank','none']],['IR','כנף פנימית ימין',190,108,['ag','tank','none']],['MR','כנף אמצע ימין',218,116,['ag','none']],['OR','כנף חיצונית ימין',248,124,['py','amr','none']],['TR','קצה כנף ימין',280,132,['amr','py','none']]],
  F35I:[['BL','תא חימוש שמאל',138,110,['mix','amr2','ag2']],['BR','תא חימוש ימין',182,110,['mix','amr2','ag2']]],
  F35C:[['BL','תא חימוש שמאל',138,110,['mix','amr2','ag2']],['BR','תא חימוש ימין',182,110,['mix','amr2','ag2']]],
  F15C:[['WL','כנף שמאל',80,120,['py2','py2t','none']],['FUS','גוף',160,96,['amr4','amr2','none']],['CL','מרכז',160,136,['none','tank']],['WR','כנף ימין',240,120,['py2','py2t','none']]],
  M346:[['TL','קצה כנף שמאל',44,130,['py','none']],['TR','קצה כנף ימין',276,130,['py','none']]]};
/* the canard deltas of the world edition: tips, wings, the belly of the twin-engine pair and a centre tank */
STN.RAFALE=STN.TYPHOON=[['TL','קצה כנף שמאל',40,132,['py','none']],['OL','כנף חיצונית שמאל',76,124,['amr','py','none']],['IL','כנף פנימית שמאל',118,112,['ag','tank','none']],['FL','גוף',146,100,['amr','none']],
  ['CL','מרכז',160,132,['none','tank']],['FR','גוף',174,100,['amr','none']],['IR','כנף פנימית ימין',202,112,['ag','tank','none']],['OR','כנף חיצונית ימין',244,124,['amr','py','none']],['TR','קצה כנף ימין',280,132,['py','none']]];
STN.GRIPEN=[['TL','קצה כנף שמאל',44,132,['py','none']],['OL','כנף חיצונית שמאל',80,124,['amr','py','none']],['IL','כנף פנימית שמאל',120,112,['ag','tank','none']],['CL','מרכז',160,132,['none','tank']],
  ['IR','כנף פנימית ימין',200,112,['ag','tank','none']],['OR','כנף חיצונית ימין',240,124,['amr','py','none']],['TR','קצה כנף ימין',276,132,['py','none']]];
function agPer(pl,m){if(m==='sead'||m==='naval')return 1;const b=opts.bomb;if(pl.internal)return b==='jdam'?1:4;return b==='lgb'?2:b==='sdb'?4:1;}
function readLoad(){try{return JSON.parse(localStorage.getItem('haniaflight-load')||'{}');}catch(e){return{};}}
function loadSel(type){const L=readLoad()[type]||{};return(STN[type]||[]).map(s=>L[s[0]]&&s[4].includes(L[s[0]])?L[s[0]]:s[4][0]);}
function loadSum(type){const S=STN[type]||[],sel=loadSel(type),pl=R.PLANES[type],a={aim120:0,python:0,ag:0,tanks:0,slots:0};
  S.forEach((s,i)=>{const o=SO[sel[i]];a.aim120+=o.aim120||0;a.python+=o.python||0;a.slots+=o.ag||0;a.tanks+=o.tank||0;});a.tanks=Math.min(a.tanks,pl.maxTanks||0);
  a.ag=a.slots*agPer(pl,opts.mission);if(opts.bomb==='bunker'&&opts.mission!=='sead')a.ag=Math.min(a.ag,2);a.custom=sel.some((v,i)=>v!==S[i][4][0]);return a;}
function stCycle(type,i){const S=STN[type][i],L=readLoad(),cur=loadSel(type)[i],nx=S[4][(S[4].indexOf(cur)+1)%S[4].length];
  if(nx==='tank'&&loadSum(type).tanks>=(R.PLANES[type].maxTanks||0)){const n2=S[4][(S[4].indexOf(nx)+1)%S[4].length];(L[type]=L[type]||{})[S[0]]=n2;}else(L[type]=L[type]||{})[S[0]]=nx;
  try{localStorage.setItem('haniaflight-load',JSON.stringify(L));}catch(e){}applyOpts();}
function drawStations(){const type=opts.plane,S=STN[type]||[],sel=loadSel(type),sv=$('stSvg');if(!sv)return;const tr=R.PLANES[type].trainer,f35=/^F35/.test(type),f16=type==='F16I';
  /* a simple top view: fuselage, swept wings, tailplanes */
  const body=f16?'M160 14 L170 60 L174 150 L190 196 L130 196 L146 150 L150 60 Z':'M160 12 L172 54 L176 160 L186 198 L134 198 L144 160 L148 54 Z',
    wing=f35?'M150 84 L40 132 L40 146 L150 132 L170 132 L280 146 L280 132 L170 84 Z':f16?'M150 82 L34 132 L34 142 L150 124 L170 124 L286 142 L286 132 L170 82 Z':'M150 78 L28 124 L28 140 L150 128 L170 128 L292 140 L292 124 L170 78 Z',
    tail='M148 168 L104 196 L148 190 Z M172 168 L216 196 L172 190 Z';
  let h=`<path d="${wing}" fill="rgba(210,180,124,.12)" stroke="rgba(235,230,214,.55)"/><path d="${tail}" fill="rgba(210,180,124,.12)" stroke="rgba(235,230,214,.55)"/><path d="${body}" fill="rgba(210,180,124,.2)" stroke="rgba(235,230,214,.7)"/>`;
  S.forEach((s,i)=>{const o=SO[sel[i]],c=o.tank?'#7fb8ff':o.ag?'#ffbe55':o.aim120||o.python?'#74ff96':'#888';h+=`<g class="st" data-st="${i}" tabindex="0" role="button" aria-label="${s[1]}: ${o.l}"><circle cx="${s[2]}" cy="${s[3]}" r="13" fill="rgba(0,0,0,.55)" stroke="${c}" stroke-width="2"/><text x="${s[2]}" y="${s[3]+4}" text-anchor="middle" font-size="10" font-family="monospace" fill="${c}">${o.c}</text></g>`;});
  sv.innerHTML=h;for(const g of sv.querySelectorAll('[data-st]')){g.onclick=()=>stCycle(type,+g.dataset.st);g.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();stCycle(type,+g.dataset.st);}};}
  const a=loadSum(type),bn=R.PLANES[type].spice?(opts.bomb==='spice'?R.PLANES[type].bomb.name:({lgb:'GBU-12',jdam:'JDAM',delilah:'דלילה',sdb:'GBU-39',bunker:'GBU-28',rampage:'רמפייג\'',mk84:'MK-84'})[opts.bomb]||''):'';
  $('stList').innerHTML=S.map((s,i)=>`<button data-sl="${i}">${s[1]}: <b>${SO[sel[i]].l}</b></button>`).join('')+`<p class="note" style="grid-column:1/-1;margin:4px 0 0">סך הכול: ${a.aim120} AMRAAM · ${a.python} פייתון${a.ag?` · ${a.ag} × ${bn||'חימוש לקרקע'}`:''}${a.tanks?` · ${a.tanks} מכלים`:''}${a.custom?' · <b>תצורה אישית</b>':''}${R.PLANES[type].spice&&!a.ag&&['strike','sead','naval','convoy','cas','low'].includes(opts.mission)?' · <b style="color:var(--red)">אין חימוש לקרקע, והמשימה צריכה אותו</b>':''}</p>`;
  for(const b of $('stList').querySelectorAll('[data-sl]'))b.onclick=()=>stCycle(type,+b.dataset.sl);$('stReset').hidden=!a.custom;}
$('stReset').onclick=()=>{const L=readLoad();delete L[opts.plane];try{localStorage.setItem('haniaflight-load',JSON.stringify(L));}catch(e){}applyOpts();};
function bombOk(v,pl,m){if(pl.internal&&['lgb','delilah','sdb','bunker','rampage','mk84'].includes(v))return false;if(v==='bunker'&&pl.type!=='F15I')return false;if(m==='convoy'&&['jdam','sdb','bunker'].includes(v))return false;return true;}
function fillBrief(){const pl=R.PLANES[opts.plane];
  /* the Lavi trainer flies the lessons and a dogfight only */
  if(pl.trainer&&!['train','duel','flyover'].includes(opts.mission))opts.mission='train';for(const id of['mIcpt','mConvoy','mEscort','mCsar','mStealth','mTanker','mCas','mLow'])$(id).disabled=!!pl.trainer;if(!pl.spice&&opts.mission==='strike')opts.mission='intercept';$('mStrike').disabled=!pl.spice;if(!pl.spice&&opts.mission==='sead')opts.mission='intercept';$('mSead').disabled=!pl.spice;if(!pl.spice&&opts.mission==='recon')opts.mission='intercept';$('mRecon').disabled=!pl.spice;if(!pl.spice&&opts.mission==='naval')opts.mission='intercept';$('mNaval').disabled=!pl.spice;if(!pl.spice&&opts.mission==='cas')opts.mission='intercept';$('mCas').disabled=!pl.spice||!!pl.trainer;if(!pl.spice&&opts.mission==='low')opts.mission='intercept';$('mLow').disabled=!pl.spice||!!pl.trainer;const m=opts.mission,air=m==='duel'||m==='tanker'||m==='train'||m==='escort'||m==='flyover';if(m==='train'&&opts.lesson==='ground'&&!pl.spice)opts.lesson='basic';if(opts.lesson==='carrier'&&!pl.carrier)opts.lesson='basic';{const b=document.querySelector('[data-opt=lesson][data-val=carrier]');if(b)b.disabled=!pl.carrier;}$('foeRow').hidden=m!=='duel';$('lessonRow').hidden=m!=='train';$('lessonText').textContent=m==='train'?{basic:'טיסה ראשונה עם מדריך ברדיו, בלי אויב: טיפוס, פנייה לכיוון, נעילת מכ"ם, שיגור טיל, ירי בתותח ונצירת הנשק. כעשר דקות.',ils:'לילה וערפל כבד. מתחילים עשרה מייל מהמסלול, בצד ומתחת למדרון. נוחתים רק לפי ה-ILS בתצוגה העילית: קו אנכי לציר, קו אופקי למדרון. המסלול נראה רק במינימום, 200 רגל.',land:'מתחילים שבעה מייל מהמסלול, מיושרים. המדריך מוביל שלב אחר שלב: כן נסע ומדפים, האטה, גישה לפי ה-ILS, נגיעה ועצירה.',refuel:'מתחילים שני קילומטר מאחורי המתדלק. המדריך מסביר איך להתקרב, להחזיק את המטוס בריבוע ההכוונה, לקבל דלק ולהתנתק.',ground:'מטרה לדוגמה במרחק 42 קילומטר, בלי נ"מ. בחירת חימוש, נעילה, קריאת סרגל הטווח, שחרור ופגיעה.',evade:'טיל אימון משוגר אליך מלפנים. לומדים לשבור כך שהטיל יהיה בצד, ולשחרר נורים ומוץ. פעם עם הנחיות ופעם לבד. המטוס לא נהרס בשיעור הזה.',carrier:'גישה לנושאת מטוסים ונחיתה על הסיפון הזוויתי: הכדור, הקו המרכזי, וו נחיתה וכבל. מה-F-35C בלבד.',form:'אתה מספר שתיים אחרי מוביל: כנף צמודה, שובל ומבנה רחב, בפניות, טיפוס וירידה. בסוף ציון: כמה מהזמן היית בעמדה.'}[opts.lesson]:'';$('wingRow').hidden=m==='tanker'||m==='train';
  $('unit').textContent=pl.name+' · '+pl.unit;for(const[k,id]of[['strike','briefStrike'],['duel','briefDuel'],['tanker','briefTanker'],['intercept','briefIcpt'],['train','briefTrain'],['sead','briefSead'],['convoy','briefConvoy'],['escort','briefEscort'],['csar','briefCsar'],['cas','briefCas'],['low','briefLow'],['recon','briefRecon'],['stealth','briefStealth'],['naval','briefNaval'],['flyover','briefFly']])$(id).hidden=m!==k;$('startRwy').hidden=$('startCold').hidden=air;if(pl.carrier)$('startCold').hidden=true;$('startRwy').textContent=pl.carrier?'שיגור מהנושאת':'המראה מהמסלול';
  $('startAir').classList.toggle('go',air);$('startAir').textContent=m==='flyover'?'למבנה':m==='duel'?'לקרב':m==='tanker'?'אל המתדלק':m==='train'?'להדרכה':m==='escort'?'אל המבנה':'התחלה באוויר';
  const LS=loadSum(opts.plane),na=LS.custom?LS.aim120:pl.aim120,np=LS.custom?LS.python:pl.python;const rows=na?[['טילי אוויר־אוויר מכ"מיים',na+' × '+R.MSL[pl.mrm||'AIM120'].name]]:[];if(pl.trainer)rows.push(['מטוס הדרכה','בלי מבער אחורי · שולי ביטחון רחבים מהזדקרות']);if(np)rows.push(['טילי אוויר־אוויר תרמיים',np+' × '+R.MSL[pl.srm||'PYTHON5'].name]);
  $('bombRow').hidden=(m!=='strike'&&m!=='convoy'&&m!=='cas'&&m!=='low')||!pl.spice;for(const b of document.querySelectorAll('[data-opt="bomb"]')){const v=b.dataset.val;b.disabled=!bombOk(v,pl,m);}
  if(!bombOk(opts.bomb,pl,m))opts.bomb='spice';
  if(pl.spice&&['strike','convoy','sead','naval','cas','low'].includes(m)){const PW=new R.World({plane:opts.plane,mission:m,bomb:opts.bomb,start:'air',load:LS}),bn=PW.plane.bomb;rows.push([bn.cruise==='AGM84'?'טילי ים':bn.cruise==='RAMPAGE'?'טילים על־קוליים':bn.cruise?'טילי שיוט':bn.dumb?'פצצות לא מונחות (CCIP)':bn.name==='GBU-28'?'פצצות חודרות בונקרים, מונחות לייזר':bn.arm?'טילים נגד מכ"ם':bn.lgb?'פצצות מונחות לייזר':bn.gps?'פצצות JDAM מונחות לוויין':'פצצות מונחות',PW.w.spice+' × '+bn.name]);}if(m==='recon')rows.push(['פוד ציון וצילום','LITENING · זום ×20']);if(pl.internal)rows.push(['חתימת מכ"ם','נמוכה מאוד · חימוש פנימי']);if(+opts.tanks)rows.push(['מכלים נתיקים',opts.tanks+' × '+pl.tankKg.toLocaleString('en')+' kg']);rows.push(['תותח',(pl.internal?'GAU-22 · ':'M61A1 · ')+(pl.gun||510)],['דלק',(m==='tanker'?Math.round(R.TYPES[pl.type].fuelMax*0.3):air?pl.fuelAir:pl.fuelRwy).toLocaleString('en')+' kg']);
  $('loadout').innerHTML=rows.map(r=>`<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('');}
/* ===== 4.0 menu look: icon tabs, mission and plane cards, the big fly-now button, read-outs around the jet ===== */
const ICO={fly:'<path d="M2 14l20-6-6 12-3-5z"/><path d="M13 15l-3 4"/>',camp:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16M3 12h18"/>',prep:'<path d="M9 4h6v3H9z"/><rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 12h6M9 16h4"/>',set:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',pilot:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',help:'<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>',
  tgt:'<circle cx="12" cy="12" r="8"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',shield:'<path d="M12 3l8 4v5c0 5-4 8-8 9-4-1-8-4-8-9V7z"/>',radar:'<path d="M12 12L19 5"/><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>',road:'<path d="M8 21l3-18M16 21l-3-18M12 7v2M12 13v2"/>',wing:'<path d="M2 12l10-3 10 3-10 3z"/><path d="M12 9V4M12 15v5"/>',cross:'<path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z"/>',helmet:'<path d="M4 15a8 8 0 0116 0v3H4z"/><path d="M12 7v8"/>',low:'<path d="M2 18l5-5 4 3 5-7 6 4"/><path d="M2 21h20"/>',cam:'<rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 7l2-3h4l2 3"/>',ghost:'<path d="M5 20V10a7 7 0 0114 0v10l-3-2-2 2-2-2-2 2-2-2z"/>',ship:'<path d="M3 15h18l-3 5H6z"/><path d="M7 15V9h10v6M12 9V4"/>',duel:'<path d="M4 20L14 10M20 4L10 14"/><path d="M14 4h6v6M4 14v6h6"/>',fuel:'<path d="M6 21V5a2 2 0 012-2h6a2 2 0 012 2v16z"/><path d="M16 9h2a2 2 0 012 2v6a2 2 0 01-2 2"/><path d="M9 7h4"/>',book:'<path d="M12 6c-2-2-6-2-8-1v14c2-1 6-1 8 1 2-2 6-2 8-1V5c-2-1-6-1-8 1z"/><path d="M12 6v14"/>',
  flag:'<path d="M5 21V4"/><path d="M5 4h12l-2 4 2 4H5"/>',team:'<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2 20c1-3 3-5 6-5s5 2 6 5M12 20c1-3 2-5 4-5 3 0 5 2 6 5"/>'};
const svgI=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICO[k]||''}</svg>`;
const MMETA={flyover:['flag','מטס מעל הקהל · חדש'],strike:['tgt','תקיפה בעומק'],intercept:['shield','יירוט'],sead:['radar','השמדת נ"מ'],convoy:['road','ציד שיירות'],escort:['wing','ליווי מבנה'],csar:['cross','הגנה על חילוץ'],cas:['helmet','סיוע לכוחות'],low:['low','מתחת למכ"ם'],recon:['cam','מעבר צילום'],stealth:['ghost','ציד כטב"ם'],naval:['ship','תקיפת ספינות'],duel:['duel','אחד על אחד'],tanker:['fuel','מתדלק באוויר'],train:['book','שיעורים']};
const PMETA=R.GLOBAL?{F15I:['USA','strike'],F16I:['USA','multirole'],F35I:['Norway','stealth'],F35C:['US Navy','carrier'],F15C:['Japan','air superiority'],M346:['Italy','trainer'],RAFALE:['France','multirole'],TYPHOON:['UK','multirole'],GRIPEN:['Sweden','light fighter']}
  :{F15I:['רעם','תקיפה ועליונות'],F16I:['סופה','רב־משימתי'],F35I:['אדיר','חמקן'],F35C:['ברק','מנושאת'],F15C:['בז','עליונות אווירית'],M346:['לביא','הדרכה']};
const THN={south:'דרום',north:'צפון',far:'רחוק',israel:'ישראל'};
function menuDeco(){if(menuDeco.done)return;menuDeco.done=true;
  for(const b of document.querySelectorAll('#tabs button'))b.innerHTML=svgI(b.dataset.tab)+`<span>${b.textContent}</span>`;
  const rowH=(seg,t,n)=>{const h=document.createElement('h3');h.className='rowh';h.innerHTML=`<span>${t}</span><small>${n}</small>`;seg.before(h);};
  const ms=$('mStrike').parentNode;ms.classList.add('cards');rowH(ms,'משימה',ms.querySelectorAll('button').length+' · החלק לצד');
  for(const b of ms.querySelectorAll('button')){const m=MMETA[b.dataset.val]||['tgt',''];b.innerHTML=svgI(m[0])+`<span><b>${b.textContent}</b><small>${m[1]}</small></span>`;}
  const ps=$('pF15').parentNode;ps.classList.add('cards','planes');rowH(ps,'מטוס','');
  for(const b of ps.querySelectorAll('button')){const v=b.dataset.val,m=PMETA[v]||['',''],nm=b.textContent.split(' ')[0];b.innerHTML=`<img src="img/planes/${v}.webp" alt="" loading="lazy" onerror="this.remove()"><span><b dir="ltr">${nm}</b><small>${m[0]} · ${m[1]}</small></span>`;}
  const th=document.querySelector('[data-opt="theatre"]');if(th){th.parentNode.classList.add('chips');rowH(th.parentNode,'זירה','');if(R.GLOBAL){th.parentNode.hidden=true;th.parentNode.previousElementSibling.hidden=true;}}
  $('mpBtn').innerHTML=svgI('team')+'<span>משחק עם חברים</span>';}
function goDeco(){const air=$('startAir').classList.contains('go'),g=air?$('startAir'):$('startRwy');
  for(const b of[$('startAir'),$('startRwy')])if(b!==g&&b.querySelector('b'))b.textContent=b.dataset.lbl||b.textContent;
  const lbl=g.querySelector('b')?g.dataset.lbl:g.textContent;g.dataset.lbl=lbl;const pl=R.PLANES[opts.plane],pm=PMETA[opts.plane]||[''];
  g.innerHTML=`<b>טוס עכשיו</b><small>${[MNAME[opts.mission],R.GLOBAL?pl.name:pm[0]||pl.name,R.GLOBAL?R.globalHome(opts.plane).place:THN[opts.theatre],lbl==='המראה מהמסלול'?'':lbl].filter(Boolean).join(' · ')}</small>`;
  const ld=[...document.querySelectorAll('#loadout dd')].slice(0,2).map(d=>d.textContent.replace(/\s+/g,' ').trim());
  $('heroRd').innerHTML=[pl.name.split(' ')[0],(pl.unit||'').split('·')[0].trim()].filter(Boolean).map(x=>`<div>${x}</div>`).join('');
  $('heroRd2').innerHTML=ld.map(x=>`<div>${x}</div>`).join('');}
function applyOpts(){try{cityQ();}catch(e){}if(TERR.mesh){const m=hiQ()?TERR.hi:TERR.lo;if(TERR.mesh.material!==m)TERR.mesh.material=m;}fillBrief();setTimeout(planDraw,0);if(W&&state==='menu'&&(W.plane.type!==opts.plane||W.wx!==opts.wx))newGame('runway',true);
for(const b of document.querySelectorAll('[data-opt]'))b.setAttribute('aria-pressed',String(opts[b.dataset.opt]===b.dataset.val));
  if(tod!==opts.tod||!applyOpts.done)setTOD(opts.tod);applyOpts.done=true;$('touch').dataset.big=opts.ui==='large'?'1':'';$('touch').dataset.swap=opts.hand==='right'?'1':'';$('handRow').hidden=!touchOn;$('app').dataset.big=opts.ui==='large'&&touchOn?'1':'';$('tiltRow').hidden=!touchOn;$('baseRow').hidden=theatre0!=='israel';$('voiceRow').hidden=!voice.ok;$('uiRow').hidden=!touchOn;showLog();
  {/* take-off weight for the chosen configuration */
    const pl=R.PLANES[opts.plane],T0=R.TYPES[pl.type],mx=pl.maxTanks||0;opts.aam='full';opts.tanks=String(Math.min(mx,loadSum(opts.plane).tanks));drawStations();for(const b of document.querySelectorAll('[data-opt="tanks"]')){b.disabled=+b.dataset.val>mx;b.setAttribute('aria-pressed',String(opts.tanks===b.dataset.val));}
    const TW=new R.World({plane:opts.plane,mission:opts.mission,bomb:opts.bomb,start:'runway',fuelPct:+opts.fuelPct,tanks:+opts.tanks,aam:opts.aam,load:loadSum(opts.plane)}),fuel=TW.player.fuel,tow=TW.player.mass,tw=T0.Tab/(tow*9.81);
    $('towLine').innerHTML=`משקל המראה <b dir="ltr">${Math.round(tow).toLocaleString('en')} kg</b> מתוך <span dir="ltr">${pl.mtow.toLocaleString('en')}</span> · דלק <b dir="ltr">${Math.round(fuel).toLocaleString('en')} kg</b> · יחס דחף למשקל <b dir="ltr">${tw.toFixed(2)}</b>`+(tow>pl.mtow?' · <b style="color:var(--red)">מעל המשקל המרבי: ריצת ההמראה תתארך מאוד</b>':'');}
showCamp();showDaily();showAch();showRecs();{const B=readBest(),k=opts.mission+(opts.mission==='duel'?'-'+opts.foe:''),b=B[k];$('bestLine').textContent=b?`שיא אישי במשימה: ${Math.floor(b.t/60)}:${String(b.t%60).padStart(2,'0')} · ${b.plane}`:'';}eco=opts.q==='eco';cloudSp.forEach((c,i)=>c.visible=opts.q==='high'||i%(eco?4:2)===0);landLight.visible=tod!=='day'&&!eco;resize();
  try{menuDeco();goDeco();}catch(e){console.warn('menuDeco',e);}
  try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));}catch(e){}}
document.addEventListener('click',e=>{const b=e.target&&e.target.closest&&e.target.closest('[data-opt]');if(b&&MP.live)setTimeout(()=>{mpg.sendRoom();MP.send({t:'me',plane:opts.plane,call:readPilot().call||'',team:mpg.myTeam()},true);mpUi.room();},0);});
for(const b of document.querySelectorAll('[data-opt]'))b.onclick=()=>{const prevBase=opts.isrBase;opts[b.dataset.opt]=b.dataset.val;if(b.dataset.opt==='q')try{localStorage.setItem('haniaflight-qset','1');}catch(e){}if(R.GLOBAL&&b.dataset.opt==='plane'&&R.globalHome(b.dataset.val).base!==R.THEATRE.base){opts.theatre=R.globalHome(b.dataset.val).th;try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));}catch(e){}$('loadText')&&($('loading').hidden=false,$('loadText').textContent='טוען את הזירה…');location.reload();return;}
  if(b.dataset.opt==='theatre'&&b.dataset.val!==theatre0||b.dataset.opt==='isrBase'&&theatre0==='israel'&&b.dataset.val!==prevBase){try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));}catch(e){}$('loadText')&&($('loading').hidden=false,$('loadText').textContent='טוען את הזירה…');location.reload();return;}if(b.dataset.opt==='tilt'&&b.dataset.val==='on')tiltOn(true);applyOpts();};if(opts.tilt==='on')tiltOn(false);
/* Android back button, called by the app shell: pause a flight, resume from pause, otherwise let the app close */
window.__hfBack=()=>{if(state==='fly'){pause();return true;}if(state==='pause'){resume();return true;}if(state==='debrief'){toMenu();return true;}return false;};
/* on Android the native app opens faster than a browser-installed one, so offer that instead */
/* the world edition has no install button and no Android link */
const android=/Android/i.test(navigator.userAgent)&&!window.HFNative;if($('apk'))$('apk').hidden=!android;
let instEv=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();if(android||!$('install'))return;instEv=e;$('install').hidden=false;});
if($('install'))$('install').onclick=()=>{if(instEv){instEv.prompt();instEv=null;$('install').hidden=true;}};
await prog(0.96);
try{baseLife.parkJets&&baseLife.parkJets();}catch(e){console.error('parkJets',e);}loadPilot();applyOpts();newGame('runway',true);requestAnimationFrame(frame);
try{const pd=localStorage.getItem('haniaflight-pend');if(pd==='camp2'||pd==='camp3'){localStorage.removeItem('haniaflight-pend');setTimeout(()=>openBrief(+pd.slice(4)),400);}}catch(e){}
{const n=$('loadMs');if(n)n.textContent=(performance.now()/1000).toFixed(1);}
window.__mpPeers=()=>MP.peers.values();window.__mpMic=()=>({mic:!!MP.mic,live:MP.mic?MP.mic.readyState:null,on:mpg.on});window.__raam={get pMesh(){return pMesh;},ff:s=>{for(let i=0;i<s*120;i++){W.trigger(trigG,trigP,1/120);W.step(1/120);if(i%6===0)handleEvents();if(i%12===0)recFrame();}handleEvents();},kills:()=>kills,parts:()=>P.filter(q=>q.on).map(q=>[Math.round(q.x),Math.round(q.y),Math.round(q.z),+q.s0.toFixed(1),+q.a.toFixed(2)]),look,pod,podAct,podSlew:(dx,dy)=>podSlew(dx,dy,200),dbgBetty:()=>({bufs:Object.keys(Betty.buf),last:Betty.last,coll:hudWarn.coll,pull:hudWarn.pull}),dbg:()=>({cb:[cloudBall.visible,cloudBall.material.opacity,cloudBall.material.color.r,cloudIn(camera.position,W&&W.wx==='storm')],tgp:tgpR,fx:tgpFx.style.display,fov:tgpCam.fov,ll:landLight.visible,li:landLight.intensity,glow:nightGlow.map(g=>g.visible),tod,eco}),get W(){return W;},start,keys,setTOD,get cockpit(){return cockpit;},camera,act,opts,get state(){return state;},ready:true};
if(demFail){opts.theatre='south';try{localStorage.setItem('haniaflight-opts',JSON.stringify(opts));}catch(e){}toast('מפת ישראל לא נטענה (אין חיבור?). חזרתי לזירת הדרום.');}
$('loading').hidden=true;$('guide2').innerHTML=$('guide').innerHTML;
/* first run: time a few frames of the menu scene and pick the graphics level that this device can hold; never over a choice the player made */
setTimeout(()=>{let set=null;try{set=localStorage.getItem('haniaflight-qset')||localStorage.getItem('haniaflight-qauto');}catch(e){}if(set||qMine||state!=='menu'||xr.on)return;
  const gl=renderer.getContext(),px=new Uint8Array(4),q0=opts.q;opts.q='high';applyOpts();const ts=[];
  for(let i=0;i<14;i++){const t0=performance.now();renderer.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);ts.push(performance.now()-t0);}
  ts.sort((a,b)=>a-b);const med=ts[7],mem=navigator.deviceMemory||8,cores=navigator.hardwareConcurrency||4;
  let q=med<9&&mem>=4&&cores>=4?'high':med<26&&mem>=2?'low':'eco';if(touchOn&&q==='high'&&med>5)q='low';
  opts.q=q;applyOpts();try{localStorage.setItem('haniaflight-qauto',q+' '+med.toFixed(1));}catch(e){}
  if(q!==q0)toast('הגרפיקה הותאמה למכשיר: '+{high:'איכות מלאה',low:'חסכונית',eco:'חיסכון סוללה'}[q]+'. אפשר לשנות בהגדרות.',5000);},1800);
/* a start button tapped while the world was still loading starts the flight now */
{const q=window.__hfQueue&&window.__hfQueue();if(q&&!$(q).hidden)start(lastMode={startAir:'air',startRwy:'runway',startCold:'cold'}[q]);}
addEventListener('pointerdown',()=>{if(Snd.ac&&Snd.ac.state==='suspended')Snd.ac.resume();},true);
})();
