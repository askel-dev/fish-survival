import { playback } from './pacing.mjs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';

// A tiny cartoon voice, an arcade buzzer and a couple of punctuation marks.
function stings(seconds,paced) {
  const hz=48000, out=new Float32Array(seconds*hz);
  const sine=n=>Math.sin(2*Math.PI*n);
  function note(at,len,hz0,hz1,volume,voice) {
    if(paced && voice==='talk' && at<1) return;
    if(paced) at=playback(at);
    let phase=0;
    for(let i=0;i<len*hz;i++) {
      const t=i/hz,u=t/len;
      const freq=hz0+(hz1-hz0)*u;
      phase+=freq/hz;
      const env=Math.min(1,t*120,(len-t)*48);
      let v=sine(phase);
      if(voice==='talk') v=(.7*v+.35*sine(2*phase)+.47*sine(3*phase)+.29*sine(5*phase)+.11*sine(6*phase))*Math.sin(u*Math.PI)**.45;
      if(voice==='wrong') v=Math.tanh(5*(v+.42*sine(3*phase)+.16*sine(2*phase)))*(.8+.2*sine(t*33));
      if(voice==='boop') v*=Math.exp(-u*4);
      out[Math.round(at*hz)+i]+=env*v*volume;
    }
  }
  for(const [at,len,a,b] of [[.06,.124,170,290],[.198,.14,205,340],[.37,.32,330,135],[6.4,.15,660,490],[6.57,.14,503,600],[6.76,.29,650,290]]) note(at,len,a,b,.21,'talk');
  note(1.46,.13,680,820,.14,'boop');
  note(2.33,.12,950,1270,.24,'boop');
  note(2.68,.17,157,120,.18,'wrong');
  note(2.88,.27,132,88,.19,'wrong');
  note(3.23,.73,105,34,.42);
  note(4.93,.36,165,36,.57,'boop');
  note(7.36,.1,540,125,.16,'boop');
  for(const [i,n] of [392,494,587,784].entries())note(7.94+.079*i,.53,n,n,.18,'boop');
  return out;
}

export function mix(temp,duration,paced) {
  const synth=join(temp,'score.f32');
  writeFileSync(synth,stings(duration,paced));
  const args=['-v','error','-i',join(temp,'picture.mp4'),'-f','f32le','-ar','48000','-ac','1','-i',synth];
  const filters=['[1:a]aformat=channel_layouts=stereo[a1]'];
  function sound(name,at,gain,speed=1,length=2,start=0) {
    if(paced) {
      if(name.startsWith('music-') || name==='sea-waves') length=playback(at+length)-playback(at);
      if(at<2.2) gain*=.55;
      if(name==='warn-beast') gain*=.28;
      if(name==='balloon-long') speed=.89;
      at=playback(at);
    }
    const n=filters.length+1, ms=Math.round(1000*at);
    args.push('-i',(name==='music-stage-select'?'tools/reel/':'public/sounds/')+name+(name.startsWith('music-')?'.ogg':'.mp3'));
    filters.push('['+n+':a]aresample=48000,asetrate='+Math.round(48000*speed)+',aresample=48000,aformat=channel_layouts=stereo,'+
      'atrim=start='+start+':duration='+length+',asetpts=PTS-STARTPTS,afade=t=out:st='+(length-.04)+':d=0.04,volume='+gain+',adelay='+ms+':all=1[a'+n+']');
  }
  sound('music-stage-select',0,.46,1.06,2.38);
  sound('join-bubble',0,.55,1.16);
  sound('join-drip',.38,.54,1.4);
  sound('clock-tick',.71,.56);
  sound('clock-tock',1.14,.55);
  sound('clock-tick',1.58,.65);
  sound('join-cork',2.31,.86,1.2);
  sound('eat-gulp-2',2.42,1.28,.73);
  sound('balloon-burp',2.6,.6,1.02);
  sound('warn-beast',3.24,.8,.82);
  sound('music-boss-fight',4,.41,1,2.2);
  sound('lunge-torpedo',4.34,.68,1.04,.67);
  sound('bite-hit',4.92,1);
  sound('balloon-pop',4.96,.6);
  sound('balloon-long',5.04,.63,1.01);
  sound('join-drip',6.2,.6,1.42);
  sound('sea-waves',6.2,.13,1,3.3);
  sound('join-bubble',7.94,.72,1.32);
  sound('music-stage-select',7.94,.34,1.06,1.56,2.38);
  if(paced) {
    // Let each interjection finish before the next one starts.
    for(const [name,ms,rate] of [['hey',0,1.02],['thats-my-wife',845,.96],['huh',2410,1.12],['nooo',4890,1.06]]) {
      const n=filters.length+1;
      args.push('-i','marketing/reactions/'+name+'.wav');
      filters.push('['+n+':a]aresample=48000,asetrate='+Math.round(48000*rate)+',aresample=48000,highpass=f=180,lowpass=f=6400,'+
        'acompressor=threshold=0.16:ratio=4:attack=4:release=60:makeup=1.5,adelay='+ms+':all=1[a'+n+']');
    }
  }
  const tracks=filters.map((_,i)=>'[a'+(i+1)+']').join('');
  const mix=tracks+'amix=inputs='+filters.length+':normalize=0,volume=1.5,alimiter=limit=0.88:level=0:latency=1[out]';
  const ff=spawnSync('ffmpeg',[...args,'-filter_complex',[...filters,mix].join(';'),'-map','0:v','-map','[out]',
    '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart','-t',String(duration),join(temp,'ad.mp4')],{stdio:'inherit'});
  if(ff.status)throw Error('Sound mix failed: '+temp);
}
