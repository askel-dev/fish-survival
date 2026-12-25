// Choreograph a two-player turn. Feed the orange fish as in tests/spill, then
// release the hammerhead's aim. The duel resolves the hit and the flight.
import { Duel } from '../../src/duel';
import { Balloon } from '../../src/balloon-art';
import { drawHammerhead, CURVE } from '../../src/cast';
import { Gaze } from '../../src/gaze';
import { envAt } from '../../src/light';
import { ripples, Tear } from '../../src/lane';
import { bubbles } from '../../src/bubbles';
import { Screen } from '../../src/screen';

const idle = { x: 0, y: 0, fast: false };
export function shoot() {
  const sea = document.createElement('canvas');
  const view = new Screen(sea).fit(144,256,1,1);
  const d = new Duel(), {fish:f, hunter:h, shoals} = d;
  const ball = new Balloon(f.length), gaze = new Gaze(), wake = new Tear();
  let tick = 0, hit = Infinity;
  const events = [];
  function step(press) {
    d.tick(1/60,idle,{...idle, fast:press});
    ball.tick(1/60,f,d.meals,d.gold,false);
    gaze.tick(1/60,{x:h.x,y:h.y,h:h.heading},f,h.stage==='spent'?'calm':'set',h.jaws);
    wake.tick(1/60,h.bursting?h:undefined);
  }
  Object.assign(f,{x:1200,y:1110,heading:0});
  for(let k=0;k<12;k++) {
    const meal = shoals.schools.flatMap(s=>s.fish).find(m=>m.above.len<f.length);
    for(let i=0;i<12 && d.eaten<=k;i++) {
      Object.assign(meal,{x:f.x+9,y:f.y});
      f.deep=meal.deep;
      step(false);
    }
  }
  Object.assign(h,{x:1168,y:1210,heading:Math.atan2(-100,32)});
  const origin = {x:f.x,y:f.y};
  return (g,t) => {
    while(tick<Math.round(t*60)) {
      step(tick<15);
      tick++;
      for(const e of d.events) {
        if(e.kind==='bitten') hit=tick/60;
        events.push([tick/60,e.kind]);
      }
    }
    const age=t-hit;
    const lock = Math.min(1,Math.max(0,age-.04)*3.9);
    const x=Math.round(origin.x-85+(f.x-origin.x)*lock);
    const y=Math.round(origin.y-86+(f.y-origin.y)*lock);
    const shark={x:h.x,y:h.y,h:h.heading,beat:h.phase,bend:h.bend*CURVE,deep:Math.min(9,h.deep),charge:.15};
    view.paint({x,y,t:t+7,env:envAt(14),glows:[],reefFade:.18,
      under(v) {
        shoals.draw(v,0,d.gold);
        bubbles(v,t,false);
        drawHammerhead(v,shark);
        gaze.draw(v,shark,false);
        ball.draw(v,f,5,false);
      },
      surface(v) {
        bubbles(v,t,true);
        if(d.lane) ripples(v,d.lane,false);
        wake.draw(v);
        ball.surface(v,false);
      }, over(){} });
    g.imageSmoothingEnabled=false;
    g.drawImage(sea,0,0,540,960);
    g.imageSmoothingEnabled=true;
    const at = b => [(b.x-x)*3.75,(b.y-y)*3.75];
    return {fish:at(f),shark:at(h),age,events:events.splice(0)};
  };
}
