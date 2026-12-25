import { shot } from './cast.js';
import { shoot } from './bite.js';

const canvas=document.createElement('canvas');
canvas.width=1080; canvas.height=1920;
const g=canvas.getContext('2d');
g.scale(2,2);
g.lineJoin=g.lineCap='round';
const logo=new Image();
logo.src='/mockups/art/logo-wide.png';
await logo.decode();
const bite=shoot();
const ink='#160f2b', paper='#fffdf6', tau=2*Math.PI;
const {sin,cos,exp}=Math;
const clip=x=>Math.min(1,Math.max(0,x));
const ease=x=>clip(x)**2*(3-2*clip(x));
const pop=x=>x<0?0:1-exp(-11*x)*cos(x*19);
const rand=i=>(sin(17.231*i+45)*8421.73%1+1)%1;
function group(x,y,s,r,paint,sy=s) {
  g.save();g.translate(x,y);g.rotate(r);g.scale(s,sy);paint();g.restore();
}
function fill(p,c,w=0,line=ink) {
  if(c){g.fillStyle=c;g.fill(p)}
  if(w){g.lineWidth=w;g.strokeStyle=line;g.stroke(p)}
  return p;
}
const path=(d,...a)=>fill(new Path2D(d),...a);
const stroke=(d,w,c=ink)=>path(d,null,w,c);
function oval(x,y,rx,ry,c,w=0,line=ink,r=0) {
  const p=new Path2D();p.ellipse(x,y,rx,ry,r,0,tau);return fill(p,c,w,line);
}
function box(x,y,w,h,r,c,l=0,k=ink) {
  const p=new Path2D();p.roundRect(x,y,w,h,r);return fill(p,c,l,k);
}
function shades(gradient,colors) {
  colors.forEach((v,i)=>gradient.addColorStop(i/(colors.length-1),v));
  return gradient;
}
const grad=(a,b,...c)=>shades(g.createLinearGradient(0,a,0,b),c);
function label(str,x,y,size,color=ink,width=0,border=ink,max=500) {
  g.textAlign='center';g.textBaseline='middle';
  g.font=size+'px "Arial Black", sans-serif';
  if(width){g.lineWidth=width;g.strokeStyle=border;g.strokeText(str,x,y,max)}
  g.fillStyle=color;g.fillText(str,x,y,max);
}
function speech(t,end) {
  const scale=end?pop(t-6.38):1+.02*sin(6*t);
  if(scale<=0)return;
  group(end?139:378,end?490:145,scale,end?.045:-.055,()=>{
    const shape=end?'M-110 -17 Q-107 -61 0 -60 Q117 -64 111 -4 Q111 32 68 45 L108 79 L27 56 Q-102 75 -110 9Z':
      'M-117 4 Q-133 -60 -18 -64 Q112 -72 120 -9 Q138 59 12 61 Q-18 61 -44 56 L-98 59 L-75 38 Q-117 35 -117 4Z';
    group(2,5,1,0,()=>path(shape,ink,6));
    path(shape,paper,5);
    label(end?'PUT ME':"THAT’S MY",0,-21,32,ink,0,ink,196);
    label(end?'BACK.':'WIFE!',0,23,48,'#ff334d',3,ink,181);
  });
}
function button(green,down,t) {
  const x=green?140:400;
  const hover=green?ease((t-1.9)*5):ease((t-.35)*4)*(1-ease((t-1.55)*5));
  const color=green?['#c2ff4b','#4bec13','#14ac18']:['#ff8974','#ff4032','#e7052b'];
  group(x,701,1+hover*.035*cos(t*10)-down*.048,0,()=>{
    box(-118,-45,236,108,27,ink,6);
    box(-116,-44,232,100,23,green?'#05751c':'#a2082e',4);
    group(0,down*11,1,0,()=>{
      box(-116,-48,232,92,24,grad(-46,44,...color),5);
      box(-110,-42,220,78,19,null,3,'#ffffff77');
      stroke('M-97 -32 Q-93 -36 -85 -36 L-69 -36',5,paper);
      label(green?'SWALLOW':'SPIT',0,4,43,ink,8,ink,207);
      label(green?'SWALLOW':'SPIT',0,0,43,paper,5,ink,207);
    });
  });
}
function glove(x,y,r,s) {
  group(x,y,s,r,()=>{
    const shape='M-11 84 L-12 15 Q-10 -5 5 1 Q15 3 15 14 L16 53 C22 40 39 44 42 57 C49 48 65 54 67 66 Q88 60 90 81 L87 121 Q85 138 73 148 L73 162 L5 162 L4 150 Q-7 141 -13 128 L-41 95 Q-51 82 -40 74 Q-32 66 -21 76Z';
    group(4,8,1,0,()=>path(shape,'#12143066',6,'#12143066'));
    path(shape,grad(60,151,'#fff','#fff','#cbc2ef'),6);
    stroke('M16 53 L17 75 M42 57 L42 75 M67 66 L66 81 M-11 84 Q3 85 10 101',4);
    box(-2,148,83,27,10,'#fff',6);
    stroke('M62 166 h10',4,'#aaa4ce');
  });
}
function controls(t) {
  const click=2.33,dt=t-click;
  const press=ease((dt+.09)*12)*(1-ease((dt-.11)*10));
  group(0,ease((dt-.25)*5)*350,1,0,()=>{
    button(true,press,t);button(false,0,t);
  });
  const a=Math.floor(t*12)/12;
  const travel=ease((a-1.55)*2.1);
  const x=408-270*travel+6*sin(8*a);
  const y=731+225*(1-ease((a-.08)*2.3))-sin(a*10)*10-31*sin(travel*Math.PI)-42*press+ease((dt-.14)*4)*330;
  if(dt>0&&dt<.32)group(139,695,1,0,()=>{
    g.globalAlpha=1-dt/.32;
    oval(0,0,26+dt*202,26+dt*202,null,6,paper);
    for(let i=0;i<9;i++)group(0,0,1,i*tau/9,()=>stroke('M0 -46 v-27',7,'#fff427'));
  });
  glove(x,y,-.4+.12*sin(7*a),1.12-press*.18);
}
function fail(t) {
  const age=t-2.67;
  if(age<=0)return;
  group(270,709,pop(age),-.13,()=>{
    box(-143,-51,286,102,12,'#b10025',9,paper);
    box(-137,-45,274,90,8,'#ff1535',4,paper);
    label('FAIL!',0,4,80,paper,6,ink,231);
  });
}
function player(at,name,color) {
  group(at[0],at[1],1,0,()=>{
    path('M-14 -9 H14 L0 7Z',color,4);
    label(name,0,-29,32,color,7,ink);
  });
}
function duel(t) {
  const {fish,shark,age,events}=bite(g,t);
  if(age<0) {
    player([fish[0],fish[1]-90+4*sin(11*t)],'P1','#ffbc28');
    player([shark[0]-25,shark[1]-122+4*cos(11*t)],'P2','#79ffff');
  } else if(age<.4) {
    group(270,366,1,age,()=>{
      g.globalAlpha=1-ease(age*2.5);
      for(let i=0;i<21;i++)group(0,0,1,i*tau/21,()=>{
        const r=80+age*(380+rand(i)*320);
        path('M-5 '+r+' l5 58 l5 -58Z',i%2?'#ffeb66':paper,2);
      });
    });
    if(age<.05){g.fillStyle='#fffded99';g.fillRect(0,0,540,960)}
  }
  return events;
}
export const duration=9.5;
export function draw(t) {
  if(t>=4&&t<6.2) return {canvas,events:duel(t-4)};
  shot(g,t);
  if(t<3.23) {
    if(t<2.66)speech(t,false);
    if(t>.12 && t<2.4)group(92,336+sin(t*12)*6,.8*pop(t-.12),-.22,()=>{
      const arrow='M39 -50 Q-20 -37 -13 14 L-34 3 L-10 55 L28 11 L5 17 Q-4 -15 39 -50Z';
      path(arrow,'#ff1730',10,paper);
      path(arrow,null,4);
    });
    if(t<2.92)controls(t);
    fail(t);
  } else if(t>=6.2) {
    speech(t,true);
    if(t>7.23 && t<7.93)group(271,167,pop(t-7.23),-.045,()=>label('...',0,0,66,paper,9));
    if(t>7.93) {
      group(265,165,pop(t-7.93)*.94,0,()=>{
        g.drawImage(logo,-232,-67,464,135);
      });
    }
  }
  return {canvas,events:[]};
}
