// Independence Day flyover: a diamond of four, five passes over the crowd, scored on the slot and the smoke.
const R=require('../src/core.js');let bad=0;const ok=(c,m)=>{if(!c){bad++;console.log('FAIL',m);}else console.log('ok  ',m);};
/* the map is set once per process: the Israel run goes in a child process */
const th=process.argv[2]==='israel'?'israel':'south';{
  if(th==='israel'){const fs=require('fs');const buf=fs.readFileSync(__dirname+'/../data/israel-dem.bin');R.setTheatre('israel',new Int16Array(buf.buffer,buf.byteOffset,buf.length/2));}else R.setTheatre('south');
  const W=new R.World({mission:'flyover',plane:'F16I'}),p=W.player,A=W.fly;
  ok(A&&A.lead&&A.wing.length===2&&W.form&&W.form.lead===A.lead&&!p.onGround,th+': leader and two wingmen up, pilot in the right slot, airborne');
  ok(A.g.length===5&&A.g.every(g=>g.y>300),th+': five passes, '+A.g.map(g=>g.name).join(', '));
  /* hold the slot with smoke on until the end */
  p.smoke=true;let t=0;while(!W.over&&t<900){const s=W.formSlot(W.form);p.pos={...s};p.vel={...A.lead.vel};p.q=A.lead.q;W.step(1/60);t+=1/60;W.events.length=0;}
  ok(W.over&&W.over.win&&A.passes.length===5,th+': flown in '+Math.round(t)+' s, passes '+A.passes.map(q=>q.sc).join('/')+', grade '+A.grade);
  ok(A.passes.every(q=>q.sc>=90),th+': tight slot with smoke scores high');
  ok(A.wing.every(w=>R.vdist(w.ac.pos,A.lead.pos)<140),th+': wingmen stay in the diamond');}
/* sloppy: 80 m out and no smoke */
if(th==='south'){const W=new R.World({mission:'flyover',plane:'F15I'}),p=W.player,A=W.fly;let t=0;
  while(!W.over&&t<900){const s=W.formSlot(W.form);p.pos=R.vadd(s,R.v3(0,0,80));p.vel={...A.lead.vel};p.q=A.lead.q;W.step(1/60);t+=1/60;W.events.length=0;}
  ok(W.over&&!W.over.win&&A.grade<60,'80 m out of the slot, no smoke: fails, grade '+A.grade);}
if(th==='south'){const r=require('child_process').spawnSync(process.execPath,[__filename,'israel'],{stdio:'inherit'});if(r.status)bad++;}
process.exit(bad?1:0);
