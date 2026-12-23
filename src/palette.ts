import { ink, type Color } from './kit';

/*
 * The island's colours, each material a ramp from its deepest shade to its brightest light. They are daylight's: the
 * hour, the shade and the lamps are laid over them afterwards (light.ts), so nothing here is ever picked for the night.
 */
const ramp = (...s: string[]): readonly Color[] => s.map(ink);

export const P = {
  /** Meadow turf, cool in its shade and yellow in the sun. */
  grass: ramp('#1f4a48', '#2b6450', '#3f8250', '#61a054', '#8cbc5c', '#bcd672'),
  /** The forest's floor: old needles and moss. */
  moss: ramp('#22403f', '#305646', '#466e4a', '#64864e', '#8a9e58'),
  sand: ramp('#9c7258', '#bd9068', '#d8b27e', '#eacb94', '#f5dfb0', '#fdf0cf'),
  /** Mud around the pond and shade under the banks. */
  earth: ramp('#6b4a40', '#8c6550', '#ae8462', '#c9a276', '#dfbf92'),
  rock: ramp('#2f3350', '#474c68', '#666b80', '#8a8c96', '#b1aeab', '#d6cebf', '#efe6d2'),
  /** Pine and spruce needles. */
  pine: ramp('#0f2b33', '#173f42', '#22564c', '#347054', '#528c5a', '#7cac66', '#aeca7c'),
  /** Birch and bush leaves. */
  leaf: ramp('#1f5146', '#2f6e48', '#4c8f4a', '#76af50', '#a6cb5e', '#d7e486'),
  willow: ramp('#2c4f3e', '#446c42', '#668b48', '#8fab54', '#b9c868', '#e0e08c'),
  bark: ramp('#2b1f2e', '#48303a', '#694843', '#8d6751', '#b38b69'),
  birch: ramp('#5a5468', '#8e8792', '#c4bbb4', '#ebe2d0', '#fff8e6'),
  /** Warm orange timber. */
  wood: ramp('#3f2530', '#643a34', '#8c533a', '#b37146', '#d69558', '#efbc7a', '#fbdca2'),
  /** Boards bleached by salt: the fence, the old boat. */
  grey: ramp('#4a4452', '#6d6568', '#94897f', '#b9ac98', '#dbcfb4', '#f3e9cf'),
  shingle: ramp('#4b3f4c', '#6b5a5c', '#8e7b6e', '#b09b82', '#cfbb98', '#e8d8b4'),
  /** The shop's paint, the oilskins, anything teal. */
  teal: ramp('#173c4c', '#235868', '#33777f', '#529a98', '#83bdb0', '#b9dcc8'),
  red: ramp('#5e1f34', '#8e2c38', '#c0413c', '#e0644c', '#f29370', '#fbc3a0'),
  gold: ramp('#7a4a24', '#a86a28', '#d8962e', '#f4bf48', '#fde084', '#fff4c4'),
  blue: ramp('#1f2750', '#2f3e74', '#465a98', '#6b82bc', '#9cb0d8', '#cfdcf0'),
  heather: ramp('#3e2b56', '#64407a', '#915a9a', '#ba7cb6', '#dea6d0', '#f6d4ea'),
  pink: ramp('#7c2f56', '#b04a6c', '#dc7488', '#f3a3a4', '#fcd0c2'),
  cream: ramp('#8a7664', '#b49f80', '#dcc9a0', '#f4e6c2', '#fff8e4'),
  skin: ramp('#8e5548', '#bd7f62', '#e2aa82', '#f8cfa6'),
  /** Biscuit's fur. */
  ginger: ramp('#7a4a3a', '#a86f4c', '#cf9a68', '#ecc392', '#fbe2ba'),
  /** Overalls. */
  indigo: ramp('#1f2446', '#303a66', '#48568a', '#6a7aae', '#93a3cc'),
  /** Dr. Gloop. */
  frog: ramp('#1f4438', '#2f6640', '#569048', '#8cbe56', '#c4e47c'),
  /** Water from the shallows down to the deep. */
  sea: ramp('#9ce8d2', '#6fd8ca', '#48c0be', '#2fa4b0', '#23869f', '#1e6a8c', '#1b5078', '#183b63', '#142a4c'),
  foam: ramp('#a8ded8', '#d4f4ea', '#fbfff4'),
  coral: ramp('#7c2f56', '#c84a6a', '#f07a78', '#f9ae8c', '#fde0b4'),
  weed: ramp('#1c4a4a', '#286450', '#418050', '#6da05a', '#a8c46c'),
  /** Writing and the darkest line anywhere. */
  ink: ramp('#1d2748', '#315866'),
  /** A lamp's glass, a window with someone home. */
  lamp: ramp('#c86a2c', '#f2a23c', '#fdd068', '#fff0b0'),
} as const;
export type Ramp = keyof typeof P;

/** The bright spots of a meadow. */
export const FLOWERS: readonly (readonly [Color, Color])[] = [
  [ink('#fbf3df'), ink('#f4bf48')], [ink('#f4bf48'), ink('#d8962e')], [ink('#e0644c'), ink('#8e2c38')],
  [ink('#9cb0d8'), ink('#465a98')], [ink('#dea6d0'), ink('#915a9a')],
];
