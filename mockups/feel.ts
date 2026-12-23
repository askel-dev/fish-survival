import { DualSenses, Finger, GRIPS, LIGHTS, Lamp, SLACK, airGrip, chargeGrip, isDualSense, type Grip } from '../src/dualsense';
import { shaking, shakingName } from '../src/prompts';
import { Phone } from '../src/phone';
import { FEELS, Heart, RATE, Rumble, type Feel, type Level } from '../src/rumble';
import { strength, turnStrength } from '../src/touch';

/*
 * Where what is felt is tuned. Press one to feel it, hold one of the second row, slide to move it from hand to hand, and
 * from light to heavy, and pick how the right trigger pushes back. The last row is the light, and `escape` a hammerhead that comes, pulls and goes away again. On an Android phone, the phone plays it. Change a number in rumble.ts or dualsense.ts, and the page has it at once.
 * Letting a page speak to a DualSense here lets the game do so too, on the same address.
 */
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const side = $<HTMLInputElement>('#side'), heft = $<HTMLInputElement>('#heft'), phone = new Phone(), wave = $<HTMLCanvasElement>('#wave').getContext('2d')!, fine = new DualSenses(), rumble = new Rumble(), shown = new Rumble();
const HUMS: Readonly<Record<string, Partial<Level>>> = { 'pull, weak': { low: .4, grain: .45 }, 'pull, strong': { low: .9, grain: 1 }, 'lunge going by': { low: .9, grain: 1 }, 'hard turn': { wash: .45 } };
/** The trigger as it is in the game, by what is going on. */
const PULLS: Readonly<Record<string, Grip>> = {
  slack: SLACK, '4 bubbles': airGrip(4, 4), '3 bubbles': airGrip(3, 4), '2 bubbles': airGrip(2, 4), '1 bubble': airGrip(1, 4), 'no bubbles': airGrip(0, 4),
  'aim at nothing': GRIPS.mush, 'aim at the fish': GRIPS.ready, 'draw in': chargeGrip(0), 'about to go': chargeGrip(1), lunge: GRIPS.ride,
};
const finger = new Finger(), lamp = new Lamp(), heart = new Heart();
/** Whose light it is, and seconds since the hammerhead came. */
let whose: 1 | 2 = 1, hunted = Infinity;
let grip = SLACK, hum: Partial<Level> | null = null;

const button = (to: string, name: string): HTMLButtonElement => { const b = document.createElement('button'); b.textContent = name; $(to).append(b); return b; };
for (const what of Object.keys(FEELS) as Feel[]) button('#feels', what).onclick = () => { for (const r of [rumble, shown]) r.play(what, 1, Number(side.value), Number(heft.value)); finger.feel(what); lamp.feel(what); if (matchMedia('(pointer: coarse)').matches) phone.play(what, 1, Number(heft.value)); };
for (const [name, level] of Object.entries(HUMS)) {
  const b = button('#hums', name);
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); hum = level; };
  b.onlostpointercapture = () => { hum = null; };
}
for (const [name, g] of Object.entries(PULLS)) {
  const b = button('#grips', name);
  b.classList.toggle('on', g === grip);
  b.onclick = () => { grip = g; for (const other of $('#grips').children) other.classList.toggle('on', other === b); };
}
for (const n of [1, 2] as const) button('#lights', `player ${n}`).onclick = () => { whose = n; };
button('#lights', 'escape').onclick = () => { hunted = 0; heart.rest(); };
/** How near it is by now, 0 to 1: closer for two seconds, a pull of one, and gone. */
const nearness = (): number => (hunted < 3 ? Math.min(1, hunted / 2) : 0);
$('#pair').onclick = () => void fine.ask();
const felt = (): void => { $('#strength').ariaLabel = shakingName(strength()); $('#strength span').replaceChildren(shaking(strength()), ` ${strength() * 100}%`); };
$('#strength').onclick = () => { turnStrength(); felt(); };
felt();

/** What is drawn is a second one of the same, since making a waveform uses it up. */
let line: number[] = [];
function draw(dt: number): void {
  const n = Math.round(dt * RATE), out = new Int8Array(n * 2), { width: w, height: h } = wave.canvas;
  shown.tick(dt, null, { plays: true, play: r => r.render(out) });
  line.push(...out);
  line = line.slice(-RATE * 2 * 1.5);
  wave.clearRect(0, 0, w, h);
  for (const hand of [0, 1]) {
    wave.fillStyle = hand ? '#f3a3e0' : '#ffbe70';
    for (let x = 0; x < w; x++) {
      const from = Math.floor(x / w * RATE * 1.5), to = Math.floor((x + 1) / w * RATE * 1.5);
      let most = 0;
      for (let i = from; i <= to; i++) most = Math.max(most, Math.abs(line[i * 2 + hand] ?? 0));
      const tall = Math.max(1, most / 127 * (h / 2 - 4));
      wave.fillRect(x, h * (hand ? .75 : .25) - tall / 2, 1, tall);
    }
  }
}
let last = performance.now();
requestAnimationFrame(function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.08, (now - last) / 1000), pads = navigator.getGamepads().filter(p => !!p), pad = pads.find(p => isDualSense(p.id)) ?? pads[0];
  last = now;
  fine.match(pads);
  const one = fine.of(pad);
  if (hum) for (const r of [rumble, shown]) r.hum(hum, Number(side.value));
  const pulled = hunted > 2 && hunted < 3;
  hunted += dt;
  if (pulled) for (const r of [rumble, shown]) r.hum(HUMS['pull, strong']);
  heart.tick(dt, nearness(), k => { if (!pulled) { for (const r of [rumble, shown]) r.play('heart', k); lamp.feel('heart', k); } });
  lamp.own(LIGHTS[whose]); lamp.dread(heart.fear, pulled);
  lamp.tick(dt, one);
  rumble.tick(dt, pad, one);
  finger.resist(grip);
  finger.tick(dt, one);
  draw(dt);
  $('#pair').hidden = !fine.can || fine.count > 0;
  $('#how').textContent = !pad ? 'Press a button on the controller' : one?.plays ? 'Waveforms and triggers, wireless' : one ? 'Triggers, and plain rumble by cable' : pad.vibrationActuator ? 'Plain rumble' : 'No rumble in this browser';
});
