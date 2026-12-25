import { TAU, clamp, hash } from './grid';

/** All the sounds of a lap. The splash carries on under the camera as it dives. */
export type ChaseSound = 'roll' | 'creak' | 'school' | 'bell' | 'off' | 'hop' | 'lurk' | 'bolt' | 'land' | 'sink';
const seconds = { roll: .13, creak: .81, school: .62, bell: .9, off: .32, hop: .28, lurk: .19, bolt: .22, land: .63, sink: .84 };
const wave = (cycles: number) => Math.sin(TAU * cycles);
const decay = (t: number, time: number) => Math.exp(-t / time);

/** A struck, hollow note. The little upward scoop at the start is a bubble popping. */
function drop(t: number, hz: number, tail: number): number {
  if (t <= 0) return 0;
  const phase = hz * (t - .0028 * (1 - decay(t, .008)));
  return (wave(phase) * decay(t, tail) + .42 * wave(phase * 2.01) * decay(t, tail * .55)
    + .26 * wave(phase * 3.94) * decay(t, .014)) * clamp(t / .0018);
}

/** Draw each short sample once. Noise through two low passes gives the spray a soft edge. */
export function chaseBuffer(c: BaseAudioContext, what: ChaseSound): AudioBuffer {
  const hz = c.sampleRate, buffer = c.createBuffer(1, Math.ceil(hz * seconds[what]), hz), out = buffer.getChannelData(0);
  let low = 0, high = 0;
  const a = 1 - decay(TAU * 350, hz), b = 1 - decay(TAU * 2800, hz);
  for (let i = 0; i < out.length; i++) {
    const t = i / hz, noise = hash(i, 87) * 2 - 1;
    low += a * (noise - low);
    high += b * (noise - high);
    const spray = high - low;
    switch (what) {
      case 'roll':
        out[i] = (wave(115 * t + 2.8 * (1 - decay(t, .018))) + .6 * spray) * decay(t, .029);
        break;
      case 'creak': {
        const wood = 142 * t - 47 * t * t + .13 * wave(4 * t);
        out[i] = (wave(wood) + .55 * wave(wood * 3.03) + .45 * low) * (.65 + .35 * wave(wood * .33))
          * Math.sin(Math.PI * t / seconds.creak) ** 2 + .75 * drop(t - .41, 83, .06);
        break;
      }
      case 'school':
        out[i] = spray * Math.sin(Math.PI * t / seconds.school);
        for (let n = 0; n < 8; n++) out[i] += .64 * drop(t - n * .057, 524 + 540 * hash(n, 6), .026);
        break;
      case 'bell':
        out[i] = drop(t, 784, .23) + .3 * drop(t, 1864, .11) + .56 * drop(t - .24, 1175, .15);
        break;
      case 'off':
        out[i] = spray * Math.sin(Math.PI * t / seconds.off) + .34 * drop(t, 196, .05) + .21 * drop(t - .046, 294, .04);
        break;
      case 'hop':
        out[i] = drop(t, 392, .048) + .55 * spray * decay(t, .006);
        break;
      case 'lurk':
        out[i] = (.75 * wave(85 * t + 210 * t * t) + spray) * Math.sin(Math.PI * t / seconds.lurk) ** 2;
        break;
      case 'bolt':
        out[i] = wave(260 * t + 2350 * t * t) * decay(t, .052) + 1.4 * spray * decay(t, .044);
        break;
      case 'land':
        // Resolve on G, with a low knock and two glints just behind it.
        out[i] = 1.65 * wave(49 * t + 3.6 * (1 - decay(t, .024))) * decay(t, .14)
          + .86 * drop(t, 392, .104) + .54 * drop(t, 196, .095) + .62 * drop(t - .048, 587.33, .115)
          + .55 * drop(t - .092, 784, .125) + .52 * spray * decay(t, .012);
        break;
      case 'sink': {
        const thump = wave(63 * t + 4.5 * (1 - decay(t, .032))) * decay(t, .115);
        out[i] = thump + spray * 1.45 * decay(t, .126) + low * 4 * Math.sin(Math.PI * t / seconds.sink) * decay(t, .55);
        break;
      }
    }
  }
  // Scattered air pockets after the hammerhead breaks the surface.
  if (what === 'sink') for (let j = 0; j < 31; j++) {
    const start = Math.floor((.025 + hash(j, 5) ** 2 * .64) * hz), pitch = 240 + hash(j, 8) * 930;
    for (let i = start; i < Math.min(out.length, start + hz * .14); i++) {
      const t = (i - start) / hz;
      out[i] += .22 * wave(pitch * t * (1 + t * 5)) * decay(t, .023) * clamp(t / .003);
    }
  }
  return buffer;
}
