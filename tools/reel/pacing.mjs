// Animatic time and playback time, in seconds. Linger on decisions and
// reactions, but keep the gulp, bite and end-card pop quick.
const beats = [
  [0,0], [.35,.42], [1.55,2.7], [2.33,3.7], [2.68,4.1], [3.23,4.97],
  [4,5.9], [4.72,6.95], [4.93,7.17], [5.26,7.78], [6.2,8.8],
  [6.38,9.08], [6.55,9.25], [7.23,10.22], [7.93,11.2], [9.5,12.9],
];
function time(t, from) {
  const to = 1-from;
  const i = beats.findIndex(b => b[from] >= t);
  if (i<0) return beats.at(-1)[to] + t-beats.at(-1)[from];
  if (!i) return t;
  const a=beats[i-1], b=beats[i];
  return a[to]+(b[to]-a[to])*(t-a[from])/(b[from]-a[from]);
}
export const playback = t => time(t,0);
export const scene = t => time(t,1);
