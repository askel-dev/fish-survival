import { staged, hunter, hex, REEF, BLOOD, prop } from '../../mockups/art-pose';
import { flowers } from '../../mockups/art-scenes';
import { Clay, sculpt, STRIDE } from '../../src/film-mesh';
import { PART, fish, flesh, smin, jawOf, RIG } from '../../src/film-sculpt';
import { add, scale, unit } from '../../src/film-space';

const {sin,cos,exp}=Math;
const clip=x=>Math.min(1,Math.max(0,x));
const ease=x=>clip(x)**2*(3-2*clip(x));
const roll=i=>(sin(17.231*i+45)*8421.73%1+1)%1;
const film=document.createElement('canvas');
const stage=await staged(film);
stage.fit(1080,1920);
stage.fit(1080,1920,1080/film.width);

// Keep the cinematic fish's jaw, fins and eyes. Sculpt a round belly under
// its chin and move the tail and crest out to the new silhouette.
function balloon() {
  const clay=new Clay();
  sculpt(clay,(x,y,z)=>smin(flesh(x,y,z), Math.hypot(x+.38,y+.27,z)-.94,.145),
    {from:[-1.5,-1.4,-1.1],to:[1.2,.9,1.1],cell:.027},PART.body,jawOf(RIG.fish,.3));
  const skin=clay.done(), fins=fish(), offset=skin.corners.length/STRIDE;
  const corners=new Float32Array(skin.corners.length+fins.corners.length);
  corners.set(skin.corners);
  for(let i=0;i<fins.corners.length;i+=STRIDE) {
    const a=fins.corners;
    if(a[i+6]!==PART.fin) continue;
    if(a[i]<-.8) {a[i]=-.8+(a[i]+.8)*.72-.16;a[i+1]-=.24}
    if(Math.abs(a[i+2])>.25) a[i+2]*=1.28;
  }
  corners.set(fins.corners,skin.corners.length);
  return {corners,faces:new Uint32Array([...skin.faces,...fins.faces.filter(i=>fins.corners[i*STRIDE+6]!==PART.body).map(i=>i+offset)])};
}
// Repaint her scales with the same tintable material as the key art's flowers.
function bride() {
  const mesh=fish(),a=mesh.corners;
  for(let i=0;i<a.length;i+=STRIDE) {
    if(a[i+6]===PART.body) {
      a[i+6]=PART.coral;
      a[i+9]=a[i+1]<-.21?.92:.3;
    } else if(a[i+6]===PART.fin) {
      a[i+6]=PART.fryTail;
      if(a[i]<-.86)a[i]=-.86+(a[i]+.86)*.54;
      a[i+1]*=.72;
    }
  }
  return mesh;
}
stage.add('full',balloon());
stage.add('bride',bride());

function wife(t,at,size,last=false) {
  const mood=ease((t-6.3)*9), aim=unit([-1,.07*sin(8*t),last?.85:.22]);
  const nod=last?.06*sin(6*t):.06*sin(21*t);
  const flower=add(at,scale([-.25,.62,.23],size));
  const speaks=last && t>6.36 && t<7.22;
  return [
    prop('bride',at,{like:'fish',hue:hex('#ff3799'),size,aim,roll:nod,swim:[t*14,.45,.06,.02],flutter:.6,
      jaw:speaks?.1+.65*Math.abs(sin(12*(t-6.36))):last?.04:.58+.18*sin(16*t),
      pop:[.47,.36],eyes:[last?.29:.21,last?.25:.12,.98,last?.09+.39*mood:.06],brow:[.45*mood,0]}),
    prop('petals',flower,{size:size*.345,hue:hex('#fffdf3')}),
    prop('heart',flower,{size:size*.40,hue:hex('#ffc229'),seed:1}),
    prop('bow',add(at,scale([.12,.52,-.04],size)),{size:size*.49,hue:hex('#fa084f'),seed:2,roll:.2})
  ];
}

const reef={...REEF,top:hex('#bcfff5'),mid:hex('#12bad5'),low:hex('#09438b'),near:19,far:48,
  lamp:[-.4,.85,.7],sun:[-.13,.34,-.9],wet:.25,rays:.92,disc:.5};
function set(t) {
  const bodies=[prop('sand',[0,-6,0],{size:120,hue:hex('#ffd67b')})];
  for(let i=0;i<24;i++) {
    const side=i%2?1:-1, z=-1-roll(i)*11,x=side*(3.45+roll(i+2)*2),y=-5.4+roll(i+8)*1.8;
    bodies.push(prop('rock'+i%2,[x,y,z],{size:.7+roll(i)*1.15,hue:hex('#4990a4'),seed:i}));
    bodies.push(prop('coral'+(i>>1)%2,[x,y+1,z],{size:.6+roll(i+9),hue:hex(['#fb5070','#febd56','#ad63ee'][i%3]),seed:i}));
    bodies.push(prop('kelp',[x,-5,z],{size:1.14+roll(i+3)*1.3,hue:hex('#06bba2'),seed:i*.12}));
  }
  for(let i=0;i<18;i++) bodies.push(prop('fry',[(t*.75+i*.61)%13-7,1.12+sin(i*18)*.9+cos(t+i)*.15,-7-roll(i)*4],
    {aim:[1,.11*sin(t*4+i),.2],swim:[i+t*7,1,.1,0],size:.19+roll(i)*.12,hue:hex('#55f4ff')}));
  return bodies;
}
function water(t) {
  return Array.from({length:110},(_,i)=>({kind:i<22?'bubble':'speck',
    at:[roll(i*6)*10-5+.15*sin(t*3+i),((roll(i)*15+t*(i<22?.8:.21))%15)-7.5,roll(i+4)*8-6],
    size:i<22?.04+.14*roll(i+1):.019,hue:hex('#e2ffff')}));
}
function husband(t,head,width,aim,expression) {
  const size=width/5.6;
  return hunter({at:add(head,scale(unit(aim),-3.78*size)),aim,fin:1.04,size,
    swim:[t*5,.28,.05,.01], ...expression});
}
function setup(t) {
  const gulp=ease((t-2.36)/.3),swollen=ease((t-2.55)/.2);
  const wobble=sin((t-2.59)*26)*exp(-Math.max(0,t-2.59)*4)*swollen;
  const at=[.20-.16*swollen,.51+.065*sin(t*4)+.13*swollen,0];
  const panic=ease((t-2.64)*10);
  const watch=ease((t-1.6)*6),rage=ease((t-2.67)*7);
  const look=s=>({eyes:[.14*s,-.22,.92,.07+rage*.23],brow:.6*rage,glow:rage});
  return [...set(t),
    ...husband(t,[-1.12+.04*sin(t*5),2.48+.085*sin(5*t),-1.1],2.63+.21*rage,[.28,-.35,1],
      {left:look(1),right:look(-1),jaw:.53+.18*sin(t*19)+.2*rage,pop:[1.34+.48*rage,1]}),
    prop('full',at,{like:'fish',aim:[-1,.04+.03*sin(t*5),.44+.06*sin(t*3)],size:1.44+.25*swollen,
      long:.95+.022*sin(7*t)+.18*wobble,swim:[t*5,.16,.03,.015],
      jaw:(.82+.04*sin(13*t))*(1-gulp)+.1*panic,
      eyes:[.25-.36*watch,.23-.54*watch,.95-.51*panic,.06+.95*sin(gulp*Math.PI)],
      pop:[.77+.47*panic,.36],brow:[-.24,0],flutter:.75}),
    ...(gulp<1?wife(t,add(at,[-1.71+.99*gulp,-.24+.04*sin(18*t),.62]),.54*(1-.91*gulp)):[]),
    ...['drop','gleam'].map((m,i)=>prop(m,add(at,[.22,.58-.32*(t%1),1.48]),
      {aim:[0,0,1],size:.116+.03*sin(5*t),hue:hex(i?'#ffffff':'#41deff')}))
  ];
}
function outrage(t) {
  const k=ease((t-3.23)/.57);
  const look={eyes:[0,0,.7,.21],brow:.86,glow:1};
  return husband(t,[sin(t*81)*.05,.51+.06*sin(72*t),k*3],4.13,[0,0,1],
    {left:look,jaw:.23+.76*k,pop:[1.27+.54*k,1]});
}
function after(t) {
  const beat=ease((t-7.12)*7),blink=ease((t-7.25)*16)-ease((t-7.36)*16);
  const look=s=>({eyes:[s*.31*(1-beat),-.35+.35*beat,1.2-.48*beat,.1+.21*beat+blink]});
  return [...set(t),
    ...husband(t,[-.19,1.15+.06*sin(t*5),-.7],4.42,[.12-.12*beat,-.14+.14*beat,1],
      {left:look(1),right:look(-1),pop:[1.03+.16*beat,1],jaw:.38-.33*beat,sorry:[.49*beat,.047,.05,.1]}),
    ...wife(t,[.59+.09*cos(t*4),-1.62+.1*sin(t*6),1.4],1.01,true)];
}
export function shot(g,t) {
  const mad=t>=3.23 && t<4;
  const view={from:[0,0,16],to:[0,0,0],fov:33.4,look:mad?BLOOD:reef,
    bodies:mad?outrage(t):t<4?setup(t):after(t),bits:water(t)};
  stage.draw({views:[view],lens:mad?{lines:[.5,.5,.9,.13],split:.0015}:{}},t);
  g.drawImage(film,0,0,540,960);
}
export function endCard(g,t) {
  // Reframe the vertical "flowers" key art cleanly for 9:16 with room at the bottom for logo + Steam CTA.
  const base=flowers((t+1.4)%6);
  const push=ease(t/3.8);
  const view={...base,from:[1.95,0.82,19.1-1.3*push],to:[1.95,1.15,0],fov:52.5};
  stage.draw({views:[view],lens:{}},t);
  g.drawImage(film,0,0,540,960);
}
