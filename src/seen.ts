import { gardenAt, tableAt, type Pt } from './map';

/** A garden includes the coral that spills over the rim onto the ledges below it. */
export function coralAt(x: number, y: number): boolean {
  const bed = gardenAt(x, y, tableAt(x, y) > 0 ? 0 : 38);
  return (bed?.how ?? 0) > .08;
}

export const STARTS: readonly { at: Pt; heading: number }[] = [
  { at: [1266, 1198], heading: -.25 }, // The home beach.
  { at: [1715, 440], heading: .4 }, // The reef's key.
  { at: [836, 1108], heading: .5 }, // The wreck.
  { at: [655, 318], heading: -.5 }, // The sunken steps.
  { at: [330, 960], heading: -1.9 }, // Under the lone pine.
  { at: [1668, 1262], heading: .8 }, // The lighthouse.
];
