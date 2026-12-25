/*
 * The icon for where it is no bigger than a fingernail: what `icon` in mockups/art-scenes.ts has in it, but drawn with a fat
 * pen, and with four teeth where that has a row of them.
 */
const INK = '#090d24', BONE = '#fffaf0', FISH = '#ff9a24';
const MOUTH = 'M3 13H61V42Q59 61 32 61Q5 61 3 42Z';
/** A tooth that hangs from `y`. */
const tooth = (x: number, y: number, wide: number, long: number): string => `M${x - wide} ${y}L${x} ${y + long}L${x + wide} ${y}Z`;

export const SMALL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="1024" height="1024" role="img" aria-label="Sorry I Ate You"><clipPath id="mouth"><path d="' + MOUTH + '"/></clipPath><rect width="64" height="64" fill="#1fa3b8"/>'
  + `<g stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round">`
  // The mouth, and who is in it: a snout, an eye and a stripe.
  + `<path d="${MOUTH}" fill="#8c1d3a"/><g clip-path="url(#mouth)"><path d="M11 41Q16 22 38 20Q54 20 63 30V56H26Q14 54 11 41Z" fill="${FISH}"/><path d="M45.500 20.500Q51 38 46 57H54Q59 38 54 22.500Z" fill="${BONE}"/><path d="M11 42.500L23 44.500" fill="none"/></g><path d="${MOUTH}" fill="none"/>`
  + `<circle cx="31" cy="35" r="9.500" fill="#fff"/></g><circle cx="30" cy="35" r="6.300" fill="${INK}"/><circle cx="27.800" cy="32.400" r="2.200" fill="#fff"/>`
  // The lower jaw is all teeth.
  + `<g stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" fill="${BONE}"><path d="M3 44L10 52L18 47L25 53.500L32 48L39 53.500L46 47L54 52L61 44Q60 62 32 62Q4 62 3 44Z"/>`
  + `<path d="${tooth(9, 14, 5.5, 14) + tooth(20, 15, 5.5, 14) + tooth(43, 15, 5.5, 19) + tooth(55, 14, 5.5, 14)}"/>`
  // Its snout, over the roots of its teeth.
  + '<path d="M-3 -3H67V13Q32 19 -3 13Z" fill="#7f8ad2"/></g><path d="M-3 -3H67V4.500Q32 9.500 -3 4.500Z" fill="#33475f"/></svg>';
