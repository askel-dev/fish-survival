import { hex, type RGB } from './color';
import { clamp, lerp, smooth } from './grid';

/*
 * The hour's light, laid over the daylight colours a pixel at a time at the very end (finish.ts, screen.ts). The low sun
 * turns lights to gold and shades to violet, so each channel has a curve of its own (what black and white become). By
 * moonlight, and in the wet, the middle tones sink and only the lights stay up (`bend`), so an edge that faces the moon
 * is drawn in silver. Lamps fall off smoothly, red at their edge and gold in their middle.
 */
interface Key {
  h: number;
  /** What black and white become in the sun. */
  lo: string; hi: string;
  /** What white becomes in the shade. */
  shade: string;
  /** Crests of the waves take the sky's colour, this much. */
  sheen: string; sheenBy: number;
  glint: string;
  /** What white becomes over deep water, where it isn't `hi`: the low sun's gold would turn teal to mud. */
  water?: string;
  /** Where a shadow's tip falls for each row of height: east, and south. */
  sx: number; sy: number;
  lamp: number;
  /** How far the middle tones sink towards the dark: 1 not at all. */
  bend?: number;
  /** How far every colour goes towards grey before the hour is laid on it, as eyes lose them by moonlight: 0 not at all. */
  grey?: number;
}
/** Deep blue and violet, with the shapes left in it: it is dark so that what shines by itself (glow.ts) and the lamps carry. */
const NIGHT = { lo: '#070823', hi: '#525baa', shade: '#262a6c', sheen: '#7c8bd4', sheenBy: .28, glint: '#8495d8', water: '#3e4d9e', sy: .24, lamp: 1, bend: 1.4, grey: .5 } as const;
const KEYS: readonly Key[] = [
  { h: 0, ...NIGHT, sx: .1 },
  { h: 4.2, ...NIGHT, sx: -.5 },
  { h: 5.6, lo: '#1a0f38', hi: '#e096b4', shade: '#7e66a6', sheen: '#ffaeb6', sheenBy: .7, glint: '#ffdcd6', water: '#c0a0d2', sx: -2.1, sy: .3, lamp: .7, bend: 1.06 },
  { h: 6.3, lo: '#1a0f34', hi: '#ffc4c4', shade: '#9a80bc', sheen: '#ffc8d0', sheenBy: .62, glint: '#fff0ec', water: '#dccde2', sx: -1.7, sy: .31, lamp: .2 },
  { h: 7.2, lo: '#140f2a', hi: '#ffdacb', shade: '#968abc', sheen: '#ffdcd4', sheenBy: .42, glint: '#fff6e4', water: '#e2ece6', sx: -1.25, sy: .32, lamp: 0 },
  { h: 9.5, lo: '#080c18', hi: '#fff6e0', shade: '#8e9fc4', sheen: '#d8f6f0', sheenBy: .25, glint: '#ffffff', sx: -.7, sy: .3, lamp: 0 },
  { h: 13, lo: '#05080f', hi: '#ffffff', shade: '#8fa6c8', sheen: '#d8f8f4', sheenBy: .25, glint: '#ffffff', sx: .25, sy: .28, lamp: 0 },
  { h: 16.4, lo: '#0c0d1c', hi: '#fff0cc', shade: '#8a93be', sheen: '#fbe9c0', sheenBy: .3, glint: '#fffbe6', water: '#f8f2e6', sx: .95, sy: .3, lamp: 0 },
  { h: 18.4, lo: '#1c0f30', hi: '#ffc987', shade: '#8f70a4', sheen: '#ffc27a', sheenBy: .8, glint: '#fff0c0', water: '#dcbcd0', sx: 1.9, sy: .32, lamp: .25 },
  { h: 19.6, lo: '#1d0f3a', hi: '#ef8f86', shade: '#74589c', sheen: '#ff9c86', sheenBy: .8, glint: '#ffd0a0', water: '#b392cc', sx: 2.4, sy: .32, lamp: .85 },
  { h: 20.6, lo: '#100f34', hi: '#8078c4', shade: '#464590', sheen: '#a88ccc', sheenBy: .46, glint: '#cfc4f4', water: '#6c74c4', sx: 1.1, sy: .26, lamp: 1, bend: 1.14, grey: .2 },
  { h: 21.7, ...NIGHT, sx: .5 },
  { h: 24, ...NIGHT, sx: .1 },
];

/** Furthest reach per pixel of height over a full day. */
export const maxShadow = { x: Math.max(...KEYS.map(k => Math.abs(k.sx))), y: Math.max(...KEYS.map(k => k.sy)) };

export interface Env {
  hour: number;
  lo: RGB; hi: RGB; shade: RGB; sheen: RGB; sheenBy: number; glint: RGB; water: RGB;
  sx: number; sy: number;
  /** How far the lamps are lit, 0 to 1. */
  lamp: number;
  rain: number; fog: number;
  /** How dark it is, 0 at noon to 1 at midnight. */
  night: number;
  /** How far on the night is, 0 till the sun is well down to 1 from about half past nine until four: what shines by itself (glow.ts) goes by it. */
  dark: number;
  /** How far the middle tones sink, 1 not at all; and how far every colour goes towards grey, 0 not at all. */
  bend: number; grey: number;
  /** How low the sun is on the water, 0 by day and by night to 1 as it touches the sea. */
  low: number;
  /** How thick the mist lies, 0 to 1: every dawn's own, or the day's fog. */
  mist: number;
  /** The moon's path on the sea: where it stands across the view (0 left, 1 right), and how bright it is. */
  moonX: number; moon: number;
}

const mix = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const keyed = KEYS.map(k => ({ ...k, lo: hex(k.lo), hi: hex(k.hi), shade: hex(k.shade), sheen: hex(k.sheen), glint: hex(k.glint), water: hex(k.water ?? k.hi), bend: k.bend ?? 1, grey: k.grey ?? 0 }));

export function envAt(hour: number, rain = 0, fog = 0): Env {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i + 2 < keyed.length && keyed[i + 1].h <= h) i++;
  const a = keyed[i], b = keyed[i + 1], t = clamp((h - a.h) / (b.h - a.h));
  // Rain takes the gold out of the light and closes sun and shade together: darker and wetter, not paler.
  const night = smooth(clamp((h < 12 ? 7 - h : h - 18.2) / 2.6));
  const wet: RGB = mix([146, 170, 186], [70, 84, 146], night), pale: RGB = mix([206, 214, 218], [96, 108, 164], night);
  const dim = (c: RGB, by: number): RGB => mix(mix(c, wet, rain * by), pale, fog * by * .6);
  const since = (h + 24 - 20) % 24, low = Math.max(clamp(1 - Math.abs(h - 18.9) / 1.5), clamp(1 - Math.abs(h - 6.2) / 1.3) * .3);
  return {
    hour: h, lo: mix(a.lo, b.lo, t), hi: dim(mix(a.hi, b.hi, t), .62), shade: dim(mix(a.shade, b.shade, t), .4),
    sheen: dim(mix(a.sheen, b.sheen, t), .8), sheenBy: lerp(a.sheenBy, b.sheenBy, t), glint: mix(a.glint, b.glint, t),
    water: dim(mix(a.water, b.water, t), .62),
    sx: lerp(a.sx, b.sx, t), sy: lerp(a.sy, b.sy, t), lamp: clamp(lerp(a.lamp, b.lamp, t) + rain * .3), rain, fog, night,
    dark: smooth(clamp(h < 12 ? (5.9 - h) / 1.6 : (h - 19.4) / 2.1)), bend: lerp(a.bend, b.bend, t) + rain * .24 * (1 - night), grey: lerp(a.grey, b.grey, t), low: low * (1 - rain * .8),
    mist: Math.max(fog, .62 * smooth(clamp((h - 4.4) / 1.1)) * smooth(clamp((8.1 - h) / 1.7))) * (1 - rain * .7),
    moonX: .3 + .42 * clamp(since / 9), moon: smooth(clamp(Math.min(since - .5, 9.4 - since) / 1.1)) * (1 - rain * .85) * (1 - fog * .7),
  };
}

/** The same for every moment that looks the same: an eighth of a minute of the day, a step of rain or fog. Tables made from an `Env` keep to it. Any coarser, and the whole sea is seen to change its shade at once at dusk. */
export const envKey = (e: Env): string => `${Math.round(e.hour * 480)} ${Math.round(e.rain * 192)} ${Math.round(e.fog * 192)}`;

/* ------------------------------------------------------------------ laid over a picture */

/**
 * How a pixel takes the light, in `View.shade`. Nothing set: the ground and the water, with whatever shadow lies there.
 * `Raised` is something that stands, which keeps the light it was given (`View.tone`): `Figure`, someone in the shade,
 * who keeps more of their colour than the ground does, or `Leafy`, sun coming down on them through a tree. `Free` is
 * over everything: a drop, a spark.
 */
export const enum Lit { Figure = 1, Leafy = 2, Raised = 8, Free = 16 }

/** What white becomes in each light, and what else the light needs, red, green and blue from 0 to 255. */
export interface Inks { lo: RGB; hi: RGB; deep: RGB; sea: RGB; figure: RGB; spot: RGB; bend: number; grey: number; lamp: number }
const dusk = (c: RGB, by: number): RGB => [c[0] * by, c[1] * by, c[2] * by];
/** A shadow lying on water stays the water's own colour; a spot of sun under a tree is brighter for the shade round it. */
export const inksOf = (e: Env): Inks => ({
  lo: e.lo, hi: e.hi, deep: e.shade, sea: mix(dusk(e.hi, .6), e.shade, .44 - .18 * Math.max(e.low, e.night)), figure: mix(dusk(e.hi, .78), e.shade, .26),
  spot: [Math.min(296, e.hi[0] * 1.2), Math.min(280, e.hi[1] * 1.13), e.hi[2] * .97], bend: e.bend, grey: e.grey, lamp: e.lamp,
});
/** How far a cloud takes the sun towards the shade. */
export const CLOUD_BY = .4;
/** What a lamp makes of black and of white, at the edge of its light and right under it. */
export const LAMP: Readonly<Record<'edgeHi' | 'edgeLo' | 'coreHi' | 'coreLo', RGB>> = { edgeHi: [206, 118, 92], edgeLo: [30, 12, 30], coreHi: [255, 226, 152], coreLo: [64, 26, 16] };
/** On the water most of a lamp's light goes to the broken bars of it (sea.ts), and the bed is lit only close by: this much is taken off. */
export const LAMP_WET = 3 / 7;
