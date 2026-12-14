/* the world edition: every jet takes off and fights, and the northern map has lakes but keeps them off the airfield and the targets */
globalThis.HF_GLOBAL=true;
const R=require('../src/core.js');const {World,apSteer,vsub,vnorm,vlen,v3,MSL,terrainH,isWater,SITES}=R;
const h=R.globalHome('GRIPEN');R.setTheatre(h.th);R.setBase(h.base,h.lat,h.lon,h.snow);
const run=(W,t,f)=>{for(let i=0;i<t*60&&!W.over;i++){if(f)f(i/60);W.step(1/60);}};
let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m);}};
R.buildTerrain&&R.buildTerrain();
// lakes: count water cells inland, and none at the sites
{let wet=0,n=0;for(let x=5000;x<80000;x+=1000)for(let z=-60000;z<60000;z+=1000){n++;if(isWater(x,z))wet++;}
  console.log('nordic inland water',Math.round(wet/n*100)+'%');ok(wet/n>0.03&&wet/n<0.35,'lake share');
  for(const k of['base','tgt','sam'])ok(!isWater(SITES[k].x,SITES[k].z)&&terrainH(SITES[k].x,SITES[k].z)>5,'site dry '+k);
  console.log('base',R.THEATRE.base,'tgt h',Math.round(terrainH(SITES.tgt.x,SITES.tgt.z)),'ll',JSON.stringify(R.llOf(0,0)));ok(R.THEATRE.base==='Lulea','base name');}
for(const k of Object.keys(R.PLANES)){const W=new World({plane:k,start:'runway',mission:'intercept'});const p=W.player;
  run(W,70,()=>{const e=p.euler();p.ctl.throttle=1.3;p.ctl.pitch=p.V>82&&e.pitch<10*R.D2R?0.5:0;if(!p.onGround&&p.agl>30)p.gear=false;});
  console.log(k.padEnd(8),R.PLANES[k].name.padEnd(22),'alt',Math.round(p.pos.y),'kt',Math.round(p.V*1.944),'mrm',W.mrm.name,'srm',W.srm.name,'bomb',W.plane.bomb.name,'stores',W.w.aim120,W.w.python,W.w.spice);
  ok(p.alive&&p.pos.y>300,k+' takeoff');}
// a duel in each new jet: the helper pilot points at the enemy and fires; the jet must stay alive and the missile must fly
for(const k of['RAFALE','TYPHOON','GRIPEN']){const W=new World({plane:k,start:'air',mission:'duel'});const p=W.player;let shots=0,cd=0;
  run(W,240,()=>{const m=W.migs.find(q=>q.alive);if(!m)return;const r=vsub(m.pos,p.pos);apSteer(p,vnorm(r),0.8);p.ctl.throttle=1.1;cd-=1/60;if(vlen(r)<15000&&cd<=0&&shots<4){W.launch(W.mrm,p,m);shots++;cd=8;}});
  console.log(k,'duel:',W.over&&W.over.title||'running','foes left',W.migs.filter(q=>q.alive).length,'shots',shots);ok(shots>0&&W.time>30,k+' fought');}
// bomb names never show the Israeli ones
for(const b of['spice','delilah','rampage']){const W=new World({plane:'F15I',start:'air',mission:'strike',bomb:b});console.log('F-15E',b,'->',W.plane.bomb.name);ok(!/SPICE|DELILAH|RAMPAGE/.test(W.plane.bomb.name),'bomb name '+b);}
console.log(bad?bad+' FAILED':'global: all ok');process.exitCode=bad?1:0;
