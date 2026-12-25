// switched/src/grid.ts
const TAU = Math.PI * 2;
const clamp$1 = (n, lo = 0, hi = 1) => n < lo ? lo : n > hi ? hi : n;
const lerp$1 = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
	const k = clamp$1(t);
	return k * k * (3 - 2 * k);
};
/** A stable hash of two integers into [0, 1). */
function hash(ix, iy) {
	let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) | 0;
	h = Math.imul(h ^ h >>> 13, 0x4bf19f61);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}
/** Smooth value noise in [0, 1). */
function noise(x, y) {
	const ix = Math.floor(x), iy = Math.floor(y);
	const fx = x - ix, fy = y - iy;
	const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
	const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
	return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function overlaps(a, b) {
	return a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
}
/** Static world bounds, exclusive on the right and bottom. Only occupied cells exist. */
var Chunks = class {
	rows = /* @__PURE__ */ new Map();
	count = 0;
	query = 0;
	add(value, bounds) {
		const { x0, y0, x1, y1 } = bounds;
		if (x1 <= x0 || y1 <= y0) return;
		const entry = {
			bounds,
			value,
			order: this.count++,
			lastQuery: 0
		};
		for (let y = Math.floor(y0 / 128); y < y1 / 128; y++) {
			let row = this.rows.get(y);
			if (!row) this.rows.set(y, row = /* @__PURE__ */ new Map());
			for (let x = Math.floor(x0 / 128); x < x1 / 128; x++) {
				let cell = row.get(x);
				if (!cell) row.set(x, cell = []);
				cell.push(entry);
			}
		}
	}
	visible(view) {
		const { x0, y0, x1, y1 } = view;
		const found = [], id = ++this.query;
		if (x1 <= x0 || y1 <= y0) return [];
		for (let y = Math.floor(y0 / 128); y < y1 / 128; y++) {
			const row = this.rows.get(y);
			if (!row) continue;
			for (let x = Math.floor(x0 / 128); x < x1 / 128; x++) {
				const cell = row.get(x);
				if (!cell) continue;
				for (const entry of cell) {
					if (entry.lastQuery === id) continue;
					entry.lastQuery = id;
					if (overlaps(view, entry.bounds)) found.push(entry);
				}
			}
		}
		return found.sort((a, b) => a.order - b.order).map((e) => e.value);
	}
};
// switched/src/field.ts
/** A closed smooth line through `pts` (Catmull-Rom), as many short straight ones. */
function closed(pts) {
	const out = [], n = pts.length;
	for (let i = 0; i < n; i++) {
		const [a, b, c, d] = [
			pts[(i + n - 1) % n],
			pts[i],
			pts[(i + 1) % n],
			pts[(i + 2) % n]
		];
		for (let k = 0; k < 10; k++) {
			const t = k / 10, t2 = t * t, t3 = t2 * t;
			const q = (j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
			out.push([q(0), q(1)]);
		}
	}
	return out;
}
/** Fills the shape into a field's mask. */
function fill(mask, { x0, y0, w, h }, shape) {
	const n = shape.length, px = Float64Array.from(shape, (p) => p[0]), py = Float64Array.from(shape, (p) => p[1]);
	for (let y = 0; y < h; y++) {
		const wy = (y + y0) * 2 + 1, xs = [];
		for (let i = 0; i < n; i++) {
			const j = i + 1 < n ? i + 1 : 0, ay = py[i], by = py[j];
			if (ay <= wy !== by <= wy) xs.push(px[i] + (wy - ay) / (by - ay) * (px[j] - px[i]));
		}
		xs.sort((a, b) => a - b);
		for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] / 2) - x0); x <= Math.min(w - 1, Math.floor(xs[k + 1] / 2) - x0); x++) mask[y * w + x] = 1;
	}
}
/**
* How far every cell is from the nearest one holding `value`, up to `far` cells: past that the number is only sure to be more.
* First straight up and down each column, then along each row over what the columns found (Felzenszwalb).
*/
function distanceTo(mask, value, w, h, far) {
	const NONE = 1e4, up = new Int32Array(w * h).fill(NONE), out = new Float32Array(w * h).fill(far * 2 + 2);
	for (let i = 0; i < w * h; i++) up[i] = mask[i] === value ? 0 : i < w ? NONE : up[i - w] + 1;
	for (let i = w * (h - 1) - 1; i >= 0; i--) if (up[i + w] + 1 < up[i]) up[i] = up[i + w] + 1;
	const v = new Int32Array(w), f = new Float64Array(w), z = new Float64Array(w + 1);
	for (let y = 0; y < h; y++) {
		const row = y * w;
		if (!mask.subarray(row, row + w).includes(value ? 0 : 1)) {
			out.fill(0, row, row + w);
			continue;
		}
		let k = -1;
		for (let q = 0; q < w; q++) {
			const d = up[row + q];
			if (d > far) continue;
			let s = -1e400;
			for (; k >= 0; k--) {
				s = (d * d + q * q - (f[k] + v[k] * v[k])) / (2 * q - 2 * v[k]);
				if (s > z[k]) break;
			}
			if (k < 0) s = -1e400;
			k++;
			v[k] = q;
			f[k] = d * d;
			z[k] = s;
			z[k + 1] = 1e400;
		}
		if (k < 0) continue;
		k = 0;
		for (let q = 0; q < w; q++) {
			while (z[k + 1] < q) k++;
			out[row + q] = Math.sqrt((q - v[k]) ** 2 + f[k]) * 2;
		}
	}
	return out;
}
/** The fields of some shapes, good for `past` pixels round them. Those near each other share one. */
function signed(shapes, past) {
	let near = shapes.map((shape) => {
		const line = closed(shape), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
		return {
			lines: [line],
			x0: Math.min(...xs) - past,
			y0: Math.min(...ys) - past,
			x1: Math.max(...xs) + past,
			y1: Math.max(...ys) + past
		};
	});
	for (let met = true; met;) {
		met = false;
		for (let i = 0; i < near.length && !met; i++) for (let j = i + 1; j < near.length && !met; j++) {
			const a = near[i], b = near[j];
			if (a.x0 > b.x1 + 4 || b.x0 > a.x1 + 4 || a.y0 > b.y1 + 4 || b.y0 > a.y1 + 4) continue;
			near = near.filter((q) => q !== a && q !== b);
			near.push({
				lines: [...a.lines, ...b.lines],
				x0: Math.min(a.x0, b.x0),
				y0: Math.min(a.y0, b.y0),
				x1: Math.max(a.x1, b.x1),
				y1: Math.max(a.y1, b.y1)
			});
			met = true;
		}
	}
	return {
		past,
		all: near.map(({ lines, ...b }) => {
			const x0 = Math.floor(b.x0 / 2), y0 = Math.floor(b.y0 / 2), f = {
				x0,
				y0,
				w: Math.ceil(b.x1 / 2) - x0 + 1,
				h: Math.ceil(b.y1 / 2) - y0 + 1,
				d: /* @__PURE__ */ new Float32Array(0)
			}, mask = new Uint8Array(f.w * f.h);
			for (const l of lines) fill(mask, f, l);
			f.d = distanceTo(mask, 1, f.w, f.h, past / 2 + 4);
			const inside = distanceTo(mask, 0, f.w, f.h, Math.max(f.w, f.h));
			for (let i = 0; i < inside.length; i++) f.d[i] = inside[i] > 0 ? inside[i] : -f.d[i];
			return f;
		})
	};
}
/** How far in a spot is: −`past` anywhere past that. */
function sample({ past, all }, x, y) {
	const fx = x / 2 - .5, fy = y / 2 - .5, ix = Math.floor(fx), iy = Math.floor(fy);
	for (const { x0, y0, w, h, d } of all) {
		const i = ix - x0, j = iy - y0;
		if (i < 0 || j < 0 || i >= w - 1 || j >= h - 1) continue;
		const u = fx - ix, v = fy - iy, k = j * w + i, a = lerp$1(lerp$1(d[k], d[k + 1], u), lerp$1(d[k + w], d[k + w + 1], u), v);
		return a < -past ? -past : a;
	}
	return -past;
}
/** Smooth noise about 0, −1 to 1. */
const wobble = (x, y, size, seed = 0) => noise(x / size + seed * 17.3, y / size + seed * 9.1) * 2 - 1;
/** Rolling noise 0 to 1 with no grain of its own: two turned lattices, so no patch has a straight side. */
const soft = (x, y, size, seed = 0) => {
	const v = (noise((x * .82 + y * .57) / size + seed * 7.7, (y * .82 - x * .57) / size + seed * 3.1) + noise((x * .39 - y * .92) / (size * .83) + seed * 5.3 + 40, (y * .39 + x * .92) / (size * .83) + seed * 2.9 + 40) - 1) * .72 + .5;
	return v < 0 ? 0 : v > 1 ? 1 : v;
};
const SHUT = -1e8;
let blockX = SHUT;
let blockY = SHUT;
let opened = 0;
/** Opens the block with its top left at a whole pixel. */
function openBlock(x, y) {
	if (x === blockX && y === blockY) return;
	blockX = x;
	blockY = y;
	opened++;
}
function octave({ spot, row }) {
	const grid = /* @__PURE__ */ new Float64Array(2100), done = /* @__PURE__ */ new Int32Array(60);
	return (x, y) => {
		const wx = x | 0, wy = y | 0, i = wx - blockX, j = wy - blockY;
		if (i < 0 || i >= 35 || j < 0 || j >= 60 || wx !== x || wy !== y) return spot(x, y);
		if (done[j] !== opened) {
			done[j] = opened;
			row(grid, j * 35, blockX, wy);
		}
		return grid[j * 35 + i];
	};
}
/** `noise(x / w + ox, y / h + oy)`, times `by` and `plus` something. */
function grain(w, h, ox = 0, oy = 0, by = 1, plus = 0) {
	const cell = /* @__PURE__ */ new Int32Array(35), ease = /* @__PURE__ */ new Float64Array(35);
	let from = NaN;
	return {
		spot: (x, y) => noise(x / w + ox, y / h + oy) * by + plus,
		row(out, at, x0, y0) {
			if (from !== x0) {
				from = x0;
				for (let i = 0; i < 35; i++) {
					const x = (x0 + i) / w + ox, ix = Math.floor(x), f = x - ix;
					cell[i] = ix;
					ease[i] = f * f * (3 - 2 * f);
				}
			}
			const y = y0 / h + oy, iy = Math.floor(y), fy = y - iy, sy = fy * fy * (3 - 2 * fy);
			for (let i = 0; i < 35;) {
				const ix = cell[i], a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1), right = b - a, down = (c - a) * sy, both = a - b - c + d;
				for (; i < 35 && cell[i] === ix; i++) out[at + i] = (a + right * ease[i] + down + both * ease[i] * sy) * by + plus;
			}
		}
	};
}
/** `wobble(x, y, size, seed)`. */
const wobbly = (size, seed = 0) => grain(size, size, seed * 17.3, seed * 9.1, 2, -1);
/** One turned lattice along a row: `noise((x * c + y * s) / size + ox + more, (y * c - x * s) / size + oy + more)`, added to what is there. */
function turned(out, at, x0, y, c, s, size, ox, oy, more) {
	const across = y * s, along = y * c;
	let ix = NaN, iy = NaN, a = 0, right = 0, down = 0, both = 0;
	for (let i = 0; i < 35; i++) {
		const wx = x0 + i, u = (wx * c + across) / size + ox + more, v = (along - wx * s) / size + oy + more;
		let fx = u - ix, fy = v - iy;
		if (!(fx >= 0 && fx < 1 && fy >= 0 && fy < 1)) {
			ix = Math.floor(u);
			iy = Math.floor(v);
			fx = u - ix;
			fy = v - iy;
			const b = hash(ix + 1, iy), q = hash(ix, iy + 1);
			a = hash(ix, iy);
			right = b - a;
			down = q - a;
			both = a - b - q + hash(ix + 1, iy + 1);
		}
		const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
		out[at + i] += a + right * sx + down * sy + both * sx * sy;
	}
}
/** `soft(x + y * lean, y * tall, size, seed)`. */
const rolling = (size, seed = 0, tall = 1, lean = 0) => ({
	spot: (x, y) => soft(x + y * lean, y * tall, size, seed),
	row(out, at, x0, y0) {
		const x = x0 + y0 * lean, y = y0 * tall, end = at + 35;
		out.fill(0, at, end);
		turned(out, at, x, y, .82, .57, size, seed * 7.7, seed * 3.1, 0);
		turned(out, at, x, y, .39, -.92, size * .83, seed * 5.3, seed * 2.9, 40);
		for (let i = at; i < end; i++) {
			const v = (out[i] - 1) * .72 + .5;
			out[i] = v < 0 ? 0 : v > 1 ? 1 : v;
		}
	}
});
/** `base` and so much of each grain, added up in that order. */
function mix$1(base, ...parts) {
	const one = /* @__PURE__ */ new Float64Array(35);
	return octave({
		spot(x, y) {
			let sum = base;
			for (const [much, of] of parts) sum += of.spot(x, y) * much;
			return sum;
		},
		row(out, at, x, y) {
			out.fill(base, at, at + 35);
			for (const [much, of] of parts) {
				of.row(one, 0, x, y);
				for (let i = 0; i < 35; i++) out[at + i] += one[i] * much;
			}
		}
	});
}
/** `sample` of some fields. */
const drawn = (fields) => ({
	spot: (x, y) => sample(fields, x, y),
	row(out, at, wx, wy) {
		const { past, all } = fields, iy = Math.floor(wy / 2 - .5), v = wy / 2 - .5 - iy;
		out.fill(-past, at, at + 35);
		for (let q = all.length - 1; q >= 0; q--) {
			const { x0, y0, w, h, d } = all[q], j = iy - y0;
			if (j < 0 || j >= h - 1) continue;
			for (let i = Math.max(0, x0 * 2 + 1 - wx), end = Math.min(35, (x0 + w - 1) * 2 + 1 - wx); i < end; i++) {
				const fx = (wx + i) / 2 - .5, ix = Math.floor(fx), u = fx - ix, k = j * w + ix - x0, a = lerp$1(lerp$1(d[k], d[k + 1], u), lerp$1(d[k + w], d[k + w + 1], u), v);
				out[at + i] = a < -past ? -past : a;
			}
		}
	}
});
// switched/src/color.ts
const hex = (s) => [
	1,
	3,
	5
].map((i) => parseInt(s.slice(i, i + 2), 16));
/** An sRGB channel (0–255) as linear light (0–1), and back. */
const toLinear = (c) => {
	const v = c / 255;
	return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
};
const toSrgb = (v) => {
	const c = v <= .0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - .055;
	return Math.max(0, Math.min(255, Math.round(c * 255)));
};
function toLab([r8, g8, b8]) {
	const r = toLinear(r8), g = toLinear(g8), b = toLinear(b8);
	const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
	const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
	const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
	return [
		.2104542553 * l + .793617785 * m - .0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
		.0259040371 * l + .7827717662 * m - .808675766 * s
	];
}
function fromLab([L, A, B]) {
	const l = (L + .3963377774 * A + .2158037573 * B) ** 3;
	const m = (L - .1055613458 * A - .0638541728 * B) ** 3;
	const s = (L - .0894841775 * A - 1.291485548 * B) ** 3;
	return [
		toSrgb(4.0767416621 * l - 3.3077115913 * m + .2309699292 * s),
		toSrgb(-1.2684380046 * l + 2.6097574011 * m - .3413193965 * s),
		toSrgb(-.0041960863 * l - .7034186147 * m + 1.707614701 * s)
	];
}
const lerp = (a, b, t) => a + (b - a) * t;
const mixLab = (a, b, t) => [
	lerp(a[0], b[0], t),
	lerp(a[1], b[1], t),
	lerp(a[2], b[2], t)
];
/** `a` toward `b` by `t`, through OKLab. */
const mix = (a, b, t) => t <= 0 ? a : t >= 1 ? b : fromLab(mixLab(toLab(a), toLab(b), t));
const pack = ([r, g, b]) => (255 << 24 | b << 16 | g << 8 | r) >>> 0;
// switched/src/kit.ts
/** A packed colour from `#rrggbb`. */
const ink = (s) => pack(hex(s));
/** The same colour, glowing by itself after dark: a window, a lamp's glass. */
const lit = (c) => (c & 0xffffff | 254 << 24) >>> 0;
const rgbOf = (c) => [
	c & 255,
	c >> 8 & 255,
	c >> 16 & 255
];
const moving = (frames, rate, first = 0) => ({
	frames,
	rate,
	first
});
/** All the pictures of what stands still or moves. */
const framesOf = (s) => "frames" in s ? s.frames : [s];
function sprite(w, h, ax = w >> 1, ay = h - 1, extra = {}) {
	return {
		w,
		h,
		ax,
		ay,
		px: new Uint32Array(w * h),
		...extra
	};
}
/** A sprite from rows of characters, each a colour in `key`; '.' and ' ' are clear. */
function fromMap(rows, key, ax, ay, extra) {
	const h = rows.length, w = Math.max(...rows.map((r) => r.length));
	const s = sprite(w, h, ax, ay, extra);
	rows.forEach((row, y) => {
		for (let x = 0; x < row.length; x++) {
			const c = row[x];
			if (c === "." || c === " ") continue;
			const v = key[c];
			if (v === void 0) throw new Error(`No colour for '${c}' in a map (row ${y}: ${row})`);
			s.px[y * w + x] = v;
		}
	});
	return s;
}
const put = (s, x, y, c) => {
	if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.px[y * s.w + x] = c;
};
const at = (s, x, y) => x >= 0 && y >= 0 && x < s.w && y < s.h ? s.px[y * s.w + x] : 0;
function rect(s, x, y, w, h, c) {
	for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(s, i, j, c);
}
/** Every pixel of an ellipse, with where it is in it: (-1…1, -1…1). */
function ellipse(cx, cy, rx, ry, f) {
	for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
		const u = (x - cx) / rx, v = (y - cy) / ry;
		if (u * u + v * v <= 1) f(x, y, u, v);
	}
}
/** `from` drawn onto `to` with its top left at (x, y). */
function stamp(to, from, x, y) {
	for (let j = 0; j < from.h; j++) for (let i = 0; i < from.w; i++) {
		const c = from.px[j * from.w + i];
		if (c) put(to, x + i, y + j, c);
	}
}
/** The clear rows and columns round a sprite's edge cut off, its foot still where it was. */
function trim(s) {
	let x0 = s.w, y0 = s.h, x1 = -1, y1 = -1;
	for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (s.px[y * s.w + x]) {
		if (x < x0) x0 = x;
		if (x > x1) x1 = x;
		if (y < y0) y0 = y;
		if (y > y1) y1 = y;
	}
	if (x1 < 0) return s;
	const out = sprite(x1 - x0 + 1, y1 - y0 + 1, s.ax - x0, s.ay - y0, {
		flat: s.flat,
		box: s.box && {
			...s.box,
			x0: s.box.x0 - x0,
			x1: s.box.x1 - x0
		}
	});
	for (let y = 0; y < out.h; y++) for (let x = 0; x < out.w; x++) out.px[y * out.w + x] = s.px[(y + y0) * s.w + x + x0];
	return out;
}
/** A stream of numbers 0–1, the same for the same seed. */
function dice(seed) {
	let k = 0;
	return () => hash(seed * 7919 + 13, ++k * 31 + seed);
}
const between = (r, a, b) => a + (b - a) * r();
const pickOf = (r, list) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];
// switched/src/palette.ts
const ramp$4 = (...s) => s.map(ink);
const P = {
	/** Meadow turf, cool in its shade and yellow in the sun. */
	grass: ramp$4("#1f4a48", "#2b6450", "#3f8250", "#61a054", "#8cbc5c", "#bcd672"),
	/** The forest's floor: old needles and moss. */
	moss: ramp$4("#22403f", "#305646", "#466e4a", "#64864e", "#8a9e58"),
	sand: ramp$4("#9c7258", "#bd9068", "#d8b27e", "#eacb94", "#f5dfb0", "#fdf0cf"),
	/** Mud around the pond and shade under the banks. */
	earth: ramp$4("#6b4a40", "#8c6550", "#ae8462", "#c9a276", "#dfbf92"),
	rock: ramp$4("#2f3350", "#474c68", "#666b80", "#8a8c96", "#b1aeab", "#d6cebf", "#efe6d2"),
	/** Pine and spruce needles. */
	pine: ramp$4("#0f2b33", "#173f42", "#22564c", "#347054", "#528c5a", "#7cac66", "#aeca7c"),
	/** Birch and bush leaves. */
	leaf: ramp$4("#1f5146", "#2f6e48", "#4c8f4a", "#76af50", "#a6cb5e", "#d7e486"),
	willow: ramp$4("#2c4f3e", "#446c42", "#668b48", "#8fab54", "#b9c868", "#e0e08c"),
	bark: ramp$4("#2b1f2e", "#48303a", "#694843", "#8d6751", "#b38b69"),
	birch: ramp$4("#5a5468", "#8e8792", "#c4bbb4", "#ebe2d0", "#fff8e6"),
	/** Warm orange timber. */
	wood: ramp$4("#3f2530", "#643a34", "#8c533a", "#b37146", "#d69558", "#efbc7a", "#fbdca2"),
	/** Boards bleached by salt. */
	grey: ramp$4("#4a4452", "#6d6568", "#94897f", "#b9ac98", "#dbcfb4", "#f3e9cf"),
	shingle: ramp$4("#4b3f4c", "#6b5a5c", "#8e7b6e", "#b09b82", "#cfbb98", "#e8d8b4"),
	/** Anything painted teal. */
	teal: ramp$4("#173c4c", "#235868", "#33777f", "#529a98", "#83bdb0", "#b9dcc8"),
	red: ramp$4("#5e1f34", "#8e2c38", "#c0413c", "#e0644c", "#f29370", "#fbc3a0"),
	gold: ramp$4("#7a4a24", "#a86a28", "#d8962e", "#f4bf48", "#fde084", "#fff4c4"),
	blue: ramp$4("#1f2750", "#2f3e74", "#465a98", "#6b82bc", "#9cb0d8", "#cfdcf0"),
	heather: ramp$4("#3e2b56", "#64407a", "#915a9a", "#ba7cb6", "#dea6d0", "#f6d4ea"),
	pink: ramp$4("#7c2f56", "#b04a6c", "#dc7488", "#f3a3a4", "#fcd0c2"),
	cream: ramp$4("#8a7664", "#b49f80", "#dcc9a0", "#f4e6c2", "#fff8e4"),
	/** Water from the shallows down to the deep. */
	sea: ramp$4("#9ce8d2", "#6fd8ca", "#48c0be", "#2fa4b0", "#23869f", "#1e6a8c", "#1b5078", "#183b63", "#142a4c"),
	foam: ramp$4("#a8ded8", "#d4f4ea", "#fbfff4"),
	coral: ramp$4("#7c2f56", "#c84a6a", "#f07a78", "#f9ae8c", "#fde0b4"),
	weed: ramp$4("#1c4a4a", "#286450", "#418050", "#6da05a", "#a8c46c"),
	/** The darkest line anywhere. */
	ink: ramp$4("#1d2748", "#315866"),
	/** A lamp's glass, a lit window. */
	lamp: ramp$4("#c86a2c", "#f2a23c", "#fdd068", "#fff0b0")
};
/** The bright spots of a meadow. */
const FLOWERS = [
	[ink("#fbf3df"), ink("#f4bf48")],
	[ink("#f4bf48"), ink("#d8962e")],
	[ink("#e0644c"), ink("#8e2c38")],
	[ink("#9cb0d8"), ink("#465a98")],
	[ink("#dea6d0"), ink("#915a9a")]
];
// switched/src/map.ts
/**
* The ends of the world, in whole tiles of ground (128 pixels). It can grow any way, below 0 too: nothing may count on it
* beginning at 0/0, and nothing may be made that is as big as it is. HOME is the island and the sea round it, which is
* what is sown over (scene.ts). Past that is the open sea.
*/
const WORLD = {
	x0: 0,
	y0: 0,
	x1: 3712,
	y1: 2944
};
const HOME = {
	x0: 0,
	y0: 0,
	x1: 2048,
	y1: 1536
};
const MAIN = [
	[536, 600],
	[566, 500],
	[650, 420],
	[780, 388],
	[920, 372],
	[1060, 366],
	[1200, 388],
	[1330, 440],
	[1430, 520],
	[1496, 610],
	[1486, 690],
	[1420, 730],
	[1392, 790],
	[1420, 850],
	[1500, 872],
	[1560, 900],
	[1552, 956],
	[1470, 976],
	[1370, 950],
	[1290, 946],
	[1210, 976],
	[1120, 1006],
	[1e3, 1022],
	[880, 1006],
	[790, 1030],
	[690, 1016],
	[610, 950],
	[530, 910],
	[480, 830],
	[490, 720]
];
/** The islets: the lighthouse's, the lone pine's, the reef's sandy key, rocks off the north, and one palm's a long way out. */
const ISLETS = [
	[
		[1690, 1150],
		[1740, 1112],
		[1810, 1124],
		[1836, 1176],
		[1800, 1228],
		[1726, 1230],
		[1684, 1196]
	],
	[
		[232, 1090],
		[280, 1062],
		[340, 1076],
		[356, 1124],
		[312, 1160],
		[250, 1150]
	],
	[
		[1752, 470],
		[1806, 446],
		[1858, 470],
		[1852, 512],
		[1796, 528],
		[1750, 506]
	],
	[
		[980, 206],
		[1010, 196],
		[1036, 212],
		[1020, 234],
		[988, 232]
	],
	[
		[618, 1396],
		[636, 1384],
		[658, 1388],
		[664, 1404],
		[648, 1416],
		[626, 1413]
	]
];
const TERRACES = [[
	[606, 596],
	[640, 500],
	[740, 448],
	[900, 428],
	[1060, 424],
	[1200, 446],
	[1310, 494],
	[1396, 566],
	[1420, 630],
	[1370, 668],
	[1280, 656],
	[1210, 690],
	[1110, 676],
	[1020, 700],
	[930, 690],
	[850, 712],
	[770, 690],
	[690, 706],
	[630, 670]
], [
	[664, 580],
	[690, 520],
	[752, 496],
	[816, 512],
	[842, 562],
	[812, 608],
	[746, 622],
	[690, 614]
]];
const TABLES = [
	[
		[1716, 456],
		[1764, 420],
		[1832, 412],
		[1892, 442],
		[1908, 500],
		[1878, 550],
		[1812, 574],
		[1746, 560],
		[1706, 512]
	],
	[
		[1652, 618],
		[1722, 602],
		[1796, 622],
		[1832, 658],
		[1786, 694],
		[1702, 698],
		[1642, 668]
	],
	[
		[1628, 356],
		[1684, 334],
		[1746, 346],
		[1752, 378],
		[1694, 398],
		[1636, 390]
	],
	[
		[1880, 612],
		[1928, 602],
		[1954, 640],
		[1916, 668],
		[1872, 650]
	],
	[
		[1286, 1160],
		[1352, 1138],
		[1420, 1152],
		[1444, 1196],
		[1392, 1226],
		[1308, 1216]
	],
	[
		[868, 1176],
		[930, 1156],
		[984, 1180],
		[978, 1222],
		[906, 1238],
		[854, 1212]
	],
	[
		[640, 1146],
		[690, 1136],
		[716, 1170],
		[676, 1194],
		[630, 1178]
	],
	[
		[244, 850],
		[304, 826],
		[352, 850],
		[348, 900],
		[288, 920],
		[238, 894]
	],
	[
		[690, 236],
		[752, 214],
		[806, 232],
		[796, 272],
		[730, 286],
		[680, 266]
	],
	[
		[1196, 212],
		[1252, 192],
		[1306, 214],
		[1290, 254],
		[1226, 262],
		[1186, 242]
	],
	[
		[1652, 1300],
		[1716, 1284],
		[1772, 1306],
		[1752, 1348],
		[1684, 1354],
		[1640, 1330]
	]
];
/** The pond by the willow: its middle and half sizes. */
const POND = {
	x: 752,
	y: 862,
	rx: 63,
	ry: 35
};
const PLACES = {
	willow: [668, 836],
	lighthouse: [1762, 1174],
	lonePine: [294, 1112],
	key: [1802, 488],
	onePalm: [640, 1402]
};
/** How far out the depth still goes by the coast: 336 pixels (`depthAt`), and the 30 its noise can take off. */
const COAST = 380;
const mainIn = octave(drawn(signed([MAIN], COAST)));
const isletIn = octave(drawn(signed(ISLETS, COAST)));
const tableIn = octave(drawn(signed(TABLES, 60)));
const terraceFields = TERRACES.map((t) => signed([t], 40));
const terraces = terraceFields.map((f, k) => mix$1(0, [1, drawn(f)], [5, wobbly(20, 5 + k)], [1.6, wobbly(7, 8 + k)]));
const shore = mix$1(0, [7, wobbly(26, 1)], [2.4, wobbly(9, 2)]);
/** How far inland (positive) or out to sea a spot is, in pixels, with the coast roughened. */
function coastAt(x, y) {
	const main = mainIn(x, y), islet = isletIn(x, y);
	if (main === -380 && islet === -380) return -380;
	const rough = shore(x, y);
	const land = Math.max(main + rough, islet + rough * .8);
	return Math.min(land, streamAt(x, y) + rough * .22);
}
/** The brook from the grotto's fall over the sand to the lagoon: from its foot, widening as it goes. */
const BROOK = [
	[1462, 679],
	[1465, 690],
	[1475, 698],
	[1489, 705]
];
/** How far a spot is from the running water; a long way, anywhere else on the map. */
function streamAt(x, y) {
	if (x < 1420 || x > 1530 || y < 640 || y > 750) return 1e9;
	let best = 1e9;
	for (let i = 0; i + 1 < BROOK.length; i++) {
		const [ax, ay] = BROOK[i], vx = BROOK[i + 1][0] - ax, vy = BROOK[i + 1][1] - ay, t = clamp$1(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy));
		best = Math.min(best, Math.hypot(x - ax - vx * t, (y - ay - vy * t) * 1.2) - 5.5 - (i + t) * 1.8);
	}
	return best;
}
/** The same without the noise and with the islets' slopes steep, for the depth. */
const outAt = (x, y) => Math.min(-mainIn(x, y), -isletIn(x, y) * 2.1);
/** How far inside terrace `k` a spot is, roughened. */
const terraceAt = (k, x, y) => terraces[k](x, y);
const TERRACE_COUNT = TERRACES.length;
const reefEdge = octave(wobbly(46, 21));
/** How much a spot is in the reef's waters: 0 to 1. */
function reefAt(x, y) {
	if (Math.abs(y - 510) > 241 || Math.abs(x - 1744) > 290) return 0;
	const d = Math.hypot((x - 1744) / 1.2, y - 510);
	return d > 240 ? 0 : smooth((212 - (d + reefEdge(x, y) * 20)) / 50);
}
/** How far a table's edge strays from its line. */
const tableRough = mix$1(0, [15, wobbly(44, 60)], [6, wobbly(19, 61)], [1.7, wobbly(7, 62)]);
/** How far onto a reef table's flat top a spot is, in pixels; negative off it. */
const tableAt = (x, y) => {
	const d = tableIn(x, y);
	return d < -40 ? d : d + tableRough(x, y);
};
/** How deep each ledge lies, the highest first. A small table has fewer, with more of a step between. */
const LEDGES = [
	38,
	54,
	71,
	89,
	109,
	131,
	156
];
const deepOf = (d, k) => LEDGES[Math.round(k * (LEDGES.length - 1) / Math.max(1, d.ledges - 1))];
let drops = null;
/** Every table's drop. */
function dropsOf() {
	return drops ??= TABLES.map((table) => {
		const line = closed(table), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
		const [x0, x1, y0, y1] = [
			Math.min(...xs),
			Math.max(...xs),
			Math.min(...ys),
			Math.max(...ys)
		], x = (x0 + x1) / 2, y = (y0 + y1) / 2;
		const reach = clamp$1((x1 - x0 + y1 - y0) * .455, 52, 112) * (reefAt(x, y) > .5 ? .6 : 1);
		const far = reach * 1.9 + 24;
		let dx = 0, dy = 0, all = 0;
		for (let k = 0; k < 16; k++) {
			const a = k / 16 * Math.PI * 2, z = depthAt(x + Math.cos(a) * ((x1 - x0) / 2 + reach * .7), y + Math.sin(a) * ((y1 - y0) / 2 + reach * .7));
			dx += Math.cos(a) * z;
			dy += Math.sin(a) * z;
			all += z;
		}
		return {
			line,
			net: null,
			x,
			y,
			reach,
			ledges: clamp$1(Math.round(reach / 16), 3, LEDGES.length),
			dx: Math.cos(Math.atan2(dy, dx)),
			dy: Math.sin(Math.atan2(dy, dx)),
			leans: Math.min(.38, Math.hypot(dx, dy) / Math.max(1, all) * 2.4),
			x0: x0 - far,
			x1: x1 + far,
			y0: y0 - far,
			y1: y1 + far
		};
	});
}
const NET = 4;
/**
* How far outside a drop's closed line every fourth pixel is, negative inside it. It goes by squares of 8 x 8 of them: only
* the few pieces of the line that can be the nearest to something in a square are looked at there.
*/
function netOf(d, w, h) {
	const net = new Float32Array(w * h), n = d.line.length, SQUARE = 8, half = 14, reach = half * Math.SQRT2 * 2 + .01;
	const ax = new Float64Array(n), ay = new Float64Array(n), vx = new Float64Array(n), vy = new Float64Array(n), away = new Float64Array(n), near = new Int32Array(n);
	d.line.forEach(([x, y], i) => {
		const [bx, by] = d.line[(i + 1) % n];
		ax[i] = x;
		ay[i] = y;
		vx[i] = bx - x;
		vy[i] = by - y;
	});
	const squared = (i, x, y) => {
		const t = clamp$1(((x - ax[i]) * vx[i] + (y - ay[i]) * vy[i]) / (vx[i] * vx[i] + vy[i] * vy[i] || 1));
		return (x - ax[i] - vx[i] * t) ** 2 + (y - ay[i] - vy[i] * t) ** 2;
	};
	for (let sj = 0; sj < h; sj += SQUARE) for (let si = 0; si < w; si += SQUARE) {
		const cx = d.x0 + si * NET + half, cy = d.y0 + sj * NET + half;
		let least = 1e400, many = 0;
		for (let i = 0; i < n; i++) {
			away[i] = Math.sqrt(squared(i, cx, cy));
			least = Math.min(least, away[i]);
		}
		for (let i = 0; i < n; i++) if (away[i] <= least + reach) near[many++] = i;
		for (let j = sj; j < Math.min(h, sj + SQUARE); j++) for (let i = si; i < Math.min(w, si + SQUARE); i++) {
			let best = 1e9;
			for (let k = 0; k < many; k++) best = Math.min(best, squared(near[k], d.x0 + i * NET, d.y0 + j * NET));
			net[j * w + i] = Math.sqrt(best);
		}
	}
	for (let j = 0; j < h; j++) {
		const y = d.y0 + j * NET, over = [];
		for (let i = 0; i < n; i++) {
			const by = d.line[(i + 1) % n][1];
			if (ay[i] > y !== by > y) over.push(ax[i] + (y - ay[i]) / (by - ay[i]) * vx[i]);
		}
		if (over.length) for (let i = 0; i < w; i++) {
			let inn = false;
			for (const x of over) if (d.x0 + i * NET < x) inn = !inn;
			if (inn) net[j * w + i] *= -1;
		}
	}
	return net;
}
function outOf(d, x, y) {
	const w = Math.ceil((d.x1 - d.x0) / NET) + 2, net = d.net ??= netOf(d, w, Math.ceil((d.y1 - d.y0) / NET) + 2);
	const fx = (x - d.x0) / NET, fy = (y - d.y0) / NET, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, k = j * w + i;
	return lerp$1(lerp$1(net[k], net[k + 1], u), lerp$1(net[k + w], net[k + w + 1], u), v);
}
const spurs = octave(rolling(46, 72, 1.15));
const steps = octave(rolling(21, 73));
const stepsFine = octave(rolling(13, 74));
/** Whether anything that stands up, a table, a ledge or a terrace, can be in a box. */
const steepNear = (x0, y0, x1, y1) => dropsOf().some((d) => x0 <= d.x1 && x1 >= d.x0 && y0 <= d.y1 && y1 >= d.y0) || terraceFields.some((t) => t.all.some((f) => x0 <= (f.x0 + f.w) * 2 && x1 >= f.x0 * 2 && y0 <= (f.y0 + f.h) * 2 && y1 >= f.y0 * 2));
/** How deep the top of the highest ledge at a spot lies, or 0 where there is none: on a table itself, round what lies sunk, and past the last of them. */
function ledgeAt(x, y) {
	let top = 0;
	for (const d of dropsOf()) {
		if (x < d.x0 || x > d.x1 || y < d.y0 || y > d.y1) continue;
		const far = outOf(d, x, y);
		if (far - 24 > d.reach * 1.81) continue;
		const wx = x - d.x, wy = y - d.y, way = d.reach * (1 - d.leans + d.leans * (wx * d.dx + wy * d.dy) / Math.sqrt(wx * wx + wy * wy));
		if (far - 24 > way * 1.8) continue;
		const out = far - tableRough(x, y);
		if (out <= 0) return 0;
		const wide = way * (.42 + 1.16 * spurs(x, y)) * openAt(x, y);
		if (out > wide * 1.2) continue;
		const k = Math.floor(out / wide * d.ledges + (steps(x, y) - .5) * 1.7 + (stepsFine(x, y) - .5) * .7);
		if (k < d.ledges) {
			const z = deepOf(d, Math.max(0, k));
			if (!top || z < top) top = z;
		}
	}
	return top;
}
/** The kinds that go together (`coral` in nature-reef.ts), and the plates that go with them (nature-plates.ts). */
const PAIRS = [
	[
		4,
		0,
		1
	],
	[
		1,
		3,
		0
	],
	[
		0,
		2,
		3
	],
	[
		2,
		4,
		2
	],
	[
		3,
		1,
		0
	],
	[
		5,
		4,
		1
	]
];
let gardens = null;
function gardensOf() {
	return gardens ??= dropsOf().flatMap((d, n) => {
		const xs = d.line.map((p) => p[0]), ys = d.line.map((p) => p[1]), w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
		const many = clamp$1(Math.round((w + h) / 115), 1, 3), [kind, other, plate] = PAIRS[n % PAIRS.length], from = Math.PI * (.25 + hash(n, 81) * .5);
		return Array.from({ length: many }, (_, k) => {
			const a = from + (k / many + (k && (hash(n * 7 + k, 82) - .5) * .16)) * Math.PI * 2, swap = k === 1;
			return {
				x: d.x + Math.cos(a) * w * .4,
				y: d.y + Math.sin(a) * h * .4,
				r: (k ? 25 : 35) + hash(n * 7 + k, 83) * 9,
				kind: swap ? other : kind,
				other: swap ? kind : other,
				plate
			};
		});
	});
}
const patch = octave(wobbly(17, 84));
/** The garden a spot is in and how thick it grows there, 0 to 1. Down a drop (`z` deep) it reaches further out and thins. */
function gardenAt(x, y, z = 0) {
	let best = null;
	for (const g of gardensOf()) {
		const r = g.r * (1 + z / 110), far = Math.hypot(x - g.x, (y - g.y) * 1.2);
		if (far > r * 1.5) continue;
		const how = clamp$1((1.12 - (far + patch(x, y) * 9) / r) * 3) * (1 - z / 260);
		if (how > (best?.how ?? 0)) best = {
			garden: g,
			how
		};
	}
	return best;
}
/** What lies on the bed to be found: the steps in the kelp off the north shore, the wreck between the southern reefs. */
const RUIN = [592, 336];
const WRECK = [806, 1138];
const beyond = (x, y, [px, py], r) => Math.abs(x - px) > r || Math.abs(y - py) > r;
/** How much room a ledge has: none round what lies sunk, so nothing buries it. */
const openAt = (x, y) => beyond(x, y, RUIN, 99) && beyond(x, y, WRECK, 125) ? 1 : smooth(clamp$1((Math.min(Math.hypot((x - RUIN[0]) / 66, (y - RUIN[1] + 4) / 50), Math.hypot((x - WRECK[0] - 6) / 78, (y - WRECK[1] - 8) / 52)) - 1) / .5));
const fall = octave(wobbly(70, 11));
const fallFine = octave(wobbly(24, 12));
const lagoonBed = octave(wobbly(30, 14));
const soundBed = octave(wobbly(60, 15));
/** How deep the water is, 0 at the shore to 255 in the deep. */
function depthAt(x, y, coast = coastAt(x, y)) {
	const pond = pondAt(x, y);
	if (pond > 0) return Math.min(74, 10 + pond * 4.4);
	if (coast > 0) return 0;
	const out = outAt(x, y);
	const d = out > 366.5 ? out : Math.max(-coast, out + fall(x, y) * 24 + fallFine(x, y) * 6);
	let z = d >= 336 ? 255 : d < 70 ? lerp$1(2, 58, (d / 70) ** .85) : d < 178 ? lerp$1(58, 112, (d - 70) / 108) : d < 226 ? lerp$1(112, 200, smooth((d - 178) / 48)) : lerp$1(200, 255, clamp$1((d - 226) / 110));
	if (Math.abs(x - 1490) < 157 && Math.abs(y - 792) < 131) {
		const lagoon = smooth((130 - Math.hypot((x - 1490) / 1.2, y - 792)) / 60);
		z = lerp$1(z, Math.min(z, 34 + lagoonBed(x, y) * 8), lagoon);
	}
	const reef = reefAt(x, y);
	if (reef > 0) z = lerp$1(z, Math.min(z, 138 + soundBed(x, y) * 26), reef);
	const past = openSea(x, y);
	if (past > 0) z = Math.min(z, lerp$1(255, openFloor(x, y), past));
	return clamp$1(z, 1, 255);
}
const swell = mix$1(60, [120, rolling(940, 33)], [135, rolling(250, 34, 1.5, .5)], [66, rolling(84, 35, 1.5, .5)]);
const openFloor = (x, y) => Math.max(170, swell(x, y));
const seaEdge = octave(wobbly(190, 31));
/** How much a spot is open sea, where there is next to nothing: 0 in the island's waters, 1 from some 350 pixels past HOME's end, which comes and goes so that no line shows. */
function openSea(x, y) {
	const out = Math.max(HOME.x0 - x, x - HOME.x1, HOME.y0 - y, y - HOME.y1);
	return out <= 0 ? 0 : out >= 420 ? 1 : smooth((out - 70 + seaEdge(x, y) * 70) / 280);
}
const pondEdge = octave(wobbly(15, 31));
/** How far inside the pond a spot is. */
function pondAt(x, y) {
	if (Math.abs(x - POND.x) > POND.rx * 1.61 || Math.abs(y - POND.y) > POND.ry * 1.61) return -30;
	const r = Math.hypot((x - POND.x) / POND.rx, (y - POND.y) / POND.ry);
	return r > 1.6 ? -30 : (1 - r) * POND.ry + pondEdge(x, y) * 3.4;
}
const topBed = octave(wobbly(30, 63));
/** How deep a table's top lies, and its side `d` rows under its lip. */
const topDepth = (x, y) => 19 + topBed(x, y) * 7;
const sideDepth = (d, floor) => Math.min(floor, lerp$1(16, Math.max(58, floor * .62), (d / 17) ** 1.3));
/** The zone the water at a spot belongs to, or null on land. */
function zoneOf(x, y, depth) {
	if (depth <= 0) return null;
	if (reefAt(x, y) > .5) return "reef";
	if (tableAt(x, y) > 0) return "shelf";
	if (depth < 202 && (ledgeAt(x, y) || ledgeAt(x, y - 6) || ledgeAt(x, y - 13))) {
		const floor = depthAt(x, y);
		let side = 1;
		while (side <= 17 && tableAt(x, y - side) <= 0) side++;
		depth = side <= 17 ? Math.round(sideDepth(side, floor)) : floor;
	}
	return depth < 58 ? "shallows" : depth < 114 ? "shelf" : depth < 202 ? "dropoff" : "deep";
}
const weeds = rolling(50, 12, 1.25);
/** How thick the weed grows on a spot of the bed, 0 to 1: over .58 it is a meadow. */
const weedAt = octave(weeds);
/** A number for a cell, always the same: where things stand. */
const cellDice = (cx, cy, k) => hash(cx * 131 + k * 17, cy * 197 + k * 5);
// switched/src/ground.ts
const TILE = 32;
const IN = 31;
var M = /* @__PURE__ */ function(M) {
	M[M["Sea"] = 0] = "Sea";
	M[M["Pond"] = 1] = "Pond";
	M[M["Sand"] = 2] = "Sand";
	M[M["Grass"] = 3] = "Grass";
	M[M["Moss"] = 4] = "Moss";
	M[M["Rock"] = 5] = "Rock";
	M[M["Face"] = 6] = "Face";
	M[M["Mud"] = 7] = "Mud";
	M[M["Table"] = 8] = "Table";
	M[M["TableRim"] = 9] = "TableRim";
	M[M["Ledge"] = 10] = "Ledge";
	M[M["Side"] = 11] = "Side";
	M[M["GrassEdge"] = 12] = "GrassEdge";
	M[M["SandEdge"] = 13] = "SandEdge";
	M[M["RockEdge"] = 14] = "RockEdge";
	M[M["EarthEdge"] = 15] = "EarthEdge";
	return M;
}(M || {});
const area = 1024;
/** A tile whose arrays all lie in one buffer, so a worker can hand it over whole. */
const tileOn = (x0, y0, all = new ArrayBuffer(area * 12), painted = 0) => ({
	x0,
	y0,
	used: 0,
	painted,
	col: new Uint32Array(all, 0, area),
	detail: new Float32Array(all, area * 4, area),
	depth: new Uint8Array(all, area * 8, area),
	shore: new Int8Array(all, area * 9, area),
	kind: new Uint8Array(all, area * 10, area),
	material: new Uint8Array(all, area * 11, area)
});
/** A spot's place in its tile's arrays. */
const inTile = (x, y) => (Math.floor(y) & IN) * TILE + (Math.floor(x) & IN);
/** A tile is worked out with some of what is round it: as far up as a cliff's foot can be from its lip, two rows below, and to the left. */
const PAD = 26;
const LEFT = 3;
const TW = 35;
/** Which terraces a spot is on, a bit for each. */
const risen = /* @__PURE__ */ new Uint8Array(2100);
const mat = /* @__PURE__ */ new Uint8Array(2100);
const tableF = /* @__PURE__ */ new Float32Array(2100);
const sideD = /* @__PURE__ */ new Uint8Array(2100);
const coastF = /* @__PURE__ */ new Float32Array(2100);
const faceD = /* @__PURE__ */ new Uint8Array(2100);
const lipF = /* @__PURE__ */ new Float32Array(2100);
/** A drop's ledges: how deep the top at a spot is (0: none); and where a ledge's south side shows, how many rows under its lip, of how many, and how deep that lip. */
const ledgeZ = /* @__PURE__ */ new Uint8Array(2100);
const wallD = /* @__PURE__ */ new Uint8Array(2100);
const wallN = /* @__PURE__ */ new Uint8Array(2100);
const wallZ = /* @__PURE__ */ new Uint8Array(2100);
P.grass;
P.sand;
const rock$1 = P.rock;
P.moss;
P.earth;
P.weed;
[
	[
		"#357849",
		"#3f8250",
		"#56985a"
	],
	[
		"#3f8250",
		"#4a8e52",
		"#61a259"
	],
	[
		"#4a8e52",
		"#569a54",
		"#76b05c"
	],
	[
		"#569a54",
		"#66a857",
		"#8cbc5c"
	],
	[
		"#66a857",
		"#7ab45a",
		"#a4cb66"
	]
].map((t) => t.map(ink));
[
	[
		"#5f8a44",
		"#71994a",
		"#93b356"
	],
	[
		"#83994a",
		"#98a850",
		"#b9c264"
	],
	[
		"#a89a4c",
		"#bda857",
		"#d6c272"
	]
].map((t) => t.map(ink));
const beachEdge = octave(wobbly(40, 41));
const beachFine = octave(wobbly(8, 42));
/** How wide the beach is at a spot: broad to the south and in the cove, a strip of stones to the north. */
function beachWidth(x, y) {
	const south = clamp$1((y - 760) / 180), cove = clamp$1((170 - Math.hypot(x - 1420, y - 790)) / 80), west = clamp$1((620 - x) / 90) * clamp$1((y - 640) / 80);
	const islet = x < 420 || y > 1040 || x > 1600 ? .75 : 0;
	return 7 + Math.max(south * .9, cove, west * .55, islet) * 40 + beachEdge(x, y) * 9 + beachFine(x, y) * 2.5;
}
mix$1(0, [.65, rolling(40, 5, 1.6)], [.35, rolling(12, 6, 1.6)]);
octave(rolling(46, 7));
octave(grain(16, 16));
octave(grain(13, 8, 70));
octave(grain(5, 4, 0, 30));
octave(grain(17, 11, 5, 5));
mix$1(0, [.6, rolling(24, 21, 1.2)], [.4, rolling(8, 22, 1.2)]);
mix$1(0, [.6, rolling(22, 24, 1.2)], [.4, rolling(7, 25, 1.2)]);
octave(rolling(11, 23, 1.6));
octave(grain(22, 22, 0, 0, 20));
mix$1(0, [.65, rolling(34, 8, 1.3)], [.35, rolling(11, 9, 1.3)]);
mix$1(0, [.74, weeds], [.26, rolling(12, 13)]);
octave(grain(2.2, 4.6));
octave(rolling(25, 14, 1.2));
octave(grain(6, 4));
const shingly = octave(rolling(24, 17));
const woods = mix$1(0, [.7, rolling(74, 15, 1.3)], [.3, rolling(20, 16, 1.3)]);
const ragged = octave(grain(6, 6));
const low = (m) => m !== 3 && m !== 4 && m !== 6;
const high = (m) => m === 3 || m === 4;
/** What a spot on land is made of, before the banks' faces are cut into it. */
function landAt(x, y, coast, pond, level) {
	if (pond > 0) return 1;
	if (pond > -3.4) return 7;
	if (level === 0 && coast < beachWidth(x, y)) return y < 640 && x > 460 && x < 1530 && shingly(x, y) > .3 ? 5 : 2;
	return level > 0 && woods(x, y) > .42 ? 4 : 3;
}
/** Most of the world is open water with nothing standing in it, where what is round a tile can't matter. */
const steepIn = (x0, y0) => steepNear(x0 - LEFT, y0 - PAD, x0 + TILE, y0 + TILE + 2);
/** Builds a tile's terrain, all but its colours, with a margin for cliff faces and neighbours across its edges. */
function prepare(to) {
	const steep = steepIn(to.x0, to.y0);
	openBlock(to.x0 - LEFT, to.y0 - PAD);
	build(to, steep, 0, TILE, 0, TILE);
}
/** Builds columns `i0` to `i1` and rows `j0` to `j1` of it. */
function build(to, steep, i0, i1, j0, j1) {
	const ox = to.x0 - LEFT, oy = to.y0 - PAD, wide = i1 + LEFT, tall = j1 + PAD + 2;
	let ledges = false;
	for (let j = steep ? 0 : j0 + PAD - 2; j < tall; j++) for (let i = i0; i < wide; i++) {
		const x = ox + i, y = oy + j, k = j * TW + i, coast = coastAt(x, y), table = steep && coast < 0 ? tableAt(x, y) : -99, ledge = steep && coast < 0 && table <= 0 ? ledgeAt(x, y) : 0;
		tableF[k] = table;
		ledgeZ[k] = ledge;
		faceD[k] = 0;
		if (ledge) ledges = true;
		let level = 0, lip = 99, on = 0;
		if (steep && coast > 0) for (let q = 0; q < TERRACE_COUNT; q++) {
			const t = terraceAt(q, x, y);
			if (t > 0) {
				level = q + 1;
				lip = t;
				on |= 1 << q;
			} else lip = Math.min(lip, -t);
		}
		lipF[k] = lip;
		risen[k] = on;
		if (coast <= 0 || j < 24) {
			coastF[k] = coast;
			mat[k] = coast <= 0 ? 0 : 3;
			continue;
		}
		const pond = pondAt(x, y);
		coastF[k] = pond > -8 ? -pond : coast;
		mat[k] = landAt(x, y, coast, pond, level);
	}
	if (steep) cutFaces(ledges, i0, wide, tall);
	else {
		sideD.fill(0);
		wallD.fill(0);
	}
	for (let j = j0 + PAD; j < j1 + PAD; j++) for (let i = i0 + LEFT; i < wide; i++) settle(to, ox + i, oy + j, j * TW + i, (j - PAD) * TILE + i - LEFT);
}
/** Finds the south sides of whatever stands up: tables, ledges, terraces. */
function cutFaces(ledges, left, right, tall) {
	for (let i = left; i < right; i++) {
		let d = 99;
		for (let j = 0; j < tall; j++) {
			const k = j * TW + i;
			if (tableF[k] > 0) d = 0;
			else if (d < 99) d++;
			sideD[k] = d > 0 && d <= 22 ? d : 0;
		}
	}
	wallD.fill(0);
	if (ledges) for (let i = left; i < right; i++) {
		let d = 0, rows = 0, lip = 0, was = 255;
		for (let j = 0; j < tall; j++) {
			const k = j * TW + i, now = tableF[k] > 0 ? 0 : ledgeZ[k] || 240;
			if (was > 0 && now > was + 6) {
				const n = Math.round(clamp$1((now - was) * .3, 5, 13));
				if (n > rows - d) {
					d = 0;
					rows = n;
					lip = was;
				}
			}
			if (now <= lip) rows = 0;
			if (d < rows) {
				d++;
				if (sideD[k] === 0 || sideD[k] > 17) {
					wallD[k] = d;
					wallN[k] = rows;
					wallZ[k] = lip;
				}
			}
			was = now;
		}
	}
	for (let q = 0; q < TERRACE_COUNT; q++) for (let i = left; i < right; i++) {
		let d = 99;
		for (let j = 0; j < tall; j++) {
			const k = j * TW + i;
			if (mat[k] === 0) {
				d = 99;
				continue;
			}
			if (risen[k] >> q & 1) d = 0;
			else if (d < 99) d++;
			if (d > 0 && d <= 20) {
				faceD[k] = d;
				mat[k] = 6;
			} else if (d > 20 && d <= 25 && !faceD[k]) faceD[k] = 100 + d - 20;
		}
	}
}
/** Settles pixel `w` of a tile, which is `k` with the margin, from what is round it. */
function settle(to, x, y, k, w) {
	const m = mat[k], coast = coastF[k];
	const below = mat[k + TW], below2 = mat[k + 70], above = mat[k - TW], above2 = mat[k - 70];
	const turf = m === 3 || m === 4;
	let material = m, detail = coast, z = 0;
	if (m === 0 || m === 1) {
		z = Math.round(depthAt(x, y, m === 0 ? coast : 1));
		const side = sideD[k], ledge = ledgeZ[k] && ledgeZ[k] < z ? ledgeZ[k] : 0, floor = ledge || z;
		if (m === 0 && z > 40 && tableF[k] > 0) {
			z = Math.round(Math.min(z, topDepth(x, y)));
			material = tableF[k] < 1.6 ? 9 : 8;
			detail = sideD[k + TW] === 1 ? 1 : sideD[k + 70] === 1 ? 2 : 0;
		} else if (m === 0 && z > 40 && side && side <= 17) {
			z = Math.round(sideDepth(side, floor));
			material = 11;
			detail = side;
		} else if (m === 0 && wallD[k] && wallZ[k] < floor) {
			z = Math.round(lerp$1(wallZ[k] + 3, floor, (wallD[k] / wallN[k]) ** 1.3));
			material = 11;
			detail = wallD[k] + 1;
		} else if (ledge) {
			z = ledge;
			material = 10;
			detail = wallD[k + TW] === 1 ? 1 : wallD[k + 70] === 1 ? 2 : 0;
			const up = (q) => tableF[q] > 0 || ledgeZ[q] !== 0 && ledgeZ[q] < ledge - 6;
			if (wallD[k - TW] || wallD[k - 70] || wallD[k - 105] || up(k - 1) || up(k - 2) || up(k - 3)) {
				material = 14;
				detail = 1;
				z += 8;
			}
		}
		if (m === 0 && floor > 39 && !wallD[k] && tableF[k] <= 0 && (side > 17 || !side && tableF[k - 2] > 0 || !side && tableF[k - 3] > 0)) {
			material = 14;
			detail = 1;
			z = Math.min(255, z + 22);
		}
	} else if (m === 6) detail = faceD[k];
	if (turf) {
		let edge = low(below) ? 1 : low(below2) ? 2 : low(above) && lipF[k] > 2 ? 4 : -1;
		if (lipF[k] < 1.2 && below !== 6 && ragged(x, y) > .5) edge = 1;
		if (below === 6) edge = 5;
		else if (below2 === 6) edge = 4;
		if (edge >= 0) {
			material = 12;
			detail = edge;
		}
	} else if (m === 2 || m === 7 || m === 5) {
		if (high(above)) {
			material = m === 2 ? 13 : 14;
			detail = m === 2 ? 1 : 2;
		} else if (high(above2) && m === 2) {
			material = 13;
			detail = 2;
		}
	}
	if (faceD[k] > 100 && m !== 0) {
		material = turf ? 12 : 15;
		detail = faceD[k] < 103 ? 0 : 1;
	}
	to.material[w] = material;
	to.detail[w] = detail;
	to.depth[w] = z;
	to.shore[w] = clamp$1(-coast, -100, 100);
	to.kind[w] = m === 3 ? 1 : m === 4 ? 2 : m === 2 ? 3 : 0;
}
const CACHE_TILES = 768;
const held = /* @__PURE__ */ new Map();
const cols = (WORLD.x1 - WORLD.x0) / TILE;
const key = (x, y) => Math.floor((y - WORLD.y0) / TILE) * cols + Math.floor((x - WORLD.x0) / TILE);
const cornerOf = (n) => Math.floor(n / TILE) * TILE;
const inWorld = (x, y) => x >= WORLD.x0 && y >= WORLD.y0 && x < WORLD.x1 && y < WORLD.y1;
const NOWHERE = tileOn(0, 0);
NOWHERE.col.fill(rock$1[1]);
NOWHERE.depth.fill(255);
NOWHERE.shore.fill(100);
let frames = 0;
/** Lets go of the tile that has gone unread the longest, if the cache is full. */
function makeRoom() {
	let oldest;
	if (held.size >= CACHE_TILES) {
		for (const tile of held.values()) if (tile.used < frames && (!oldest || tile.used < oldest.used)) oldest = tile;
	}
	if (oldest) held.delete(key(oldest.x0, oldest.y0));
	return oldest;
}
function tileAt(x, y) {
	if (!inWorld(x, y)) return NOWHERE;
	const k = key(x, y);
	let tile = held.get(k);
	if (!tile) {
		tile = makeRoom();
		if (tile) {
			tile.col.fill(0);
			tile.painted = 0;
			tile.x0 = cornerOf(x);
			tile.y0 = cornerOf(y);
		} else tile = tileOn(cornerOf(x), cornerOf(y));
		prepare(tile);
		held.set(k, tile);
	}
	tile.used = frames;
	return tile;
}
tileOn(0, 0);
/** The tile a depth was last read from: the next is nearly always asked for close by. */
let last = NOWHERE;
function depthOf(x, y) {
	const i = Math.floor(x) - last.x0, j = Math.floor(y) - last.y0;
	if (i >= 0 && i < TILE && j >= 0 && j < TILE && last !== NOWHERE) {
		last.used = frames;
		return last.depth[j * TILE + i];
	}
	last = tileAt(x, y);
	return last.depth[inTile(x, y)];
}
/** The same, evened out over a few steps each way: for what hangs over the bed, like a fish's shadow, which must not jump at every stone. */
function bedOf(x, y) {
	let all = 0;
	for (let j = -6; j <= 6; j += 3) for (let i = -6; i <= 6; i += 3) all += depthOf(x + i, y + j);
	return all / 25;
}
// switched/src/hsl.ts
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function hsl(h, s, l) {
	return {
		h: (h % 360 + 360) % 360,
		s: clamp(s, 0, 100),
		l: clamp(l, 0, 100)
	};
}
function adjust(c, dh = 0, ds = 0, dl = 0) {
	return hsl(c.h + dh, c.s + ds, c.l + dl);
}
function toRgb(c) {
	const s = c.s / 100;
	const l = c.l / 100;
	const a = s * Math.min(l, 1 - l);
	const f = (n) => {
		const k = (n + c.h / 30) % 12;
		return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
	};
	return [
		Math.round(f(0) * 255),
		Math.round(f(8) * 255),
		Math.round(f(4) * 255)
	];
}
// switched/src/fish-above-plans.ts
/** What a point of a fish is. Up to `edged` it is the animal itself, and gets the dark line round it. */
const MAT = {
	base: 1,
	mark: 2,
	fin: 3,
	ridge: 4,
	belly: 5,
	pale: 6,
	pink: 7,
	edged: 7,
	seam: 8,
	eye: 9,
	white: 10,
	black: 11,
	glow: 12,
	heart: 13,
	count: 14
};
const Q = 4;
const later = (make) => {
	let made;
	return () => made ??= make();
};
/** One frame being painted. */
var Paint$1 = class {
	len;
	half;
	fore;
	tw;
	th;
	mat;
	side;
	end;
	constructor(len, half, fore) {
		this.len = len;
		this.half = half;
		this.fore = fore;
		this.tw = Math.ceil((len + fore) * Q);
		this.th = Math.ceil(half * 2 * Q);
		const n = this.tw * this.th;
		this.mat = new Uint8Array(n);
		this.side = new Int8Array(n);
		this.end = new Int8Array(n);
	}
	/**
	* Every point in the box for which `f` is true becomes `m`. `lean` is how the surface there falls away to the side
	* and the end, −1…1; left out, what is under it keeps its own.
	*/
	fill(m, x0, x1, y0, y1, f, lean, onto) {
		const i0 = Math.max(0, Math.floor((x0 + this.fore) * Q)), i1 = Math.min(this.tw - 1, Math.ceil((x1 + this.fore) * Q));
		const j0 = Math.max(0, Math.floor((y0 + this.half) * Q)), j1 = Math.min(this.th - 1, Math.ceil((y1 + this.half) * Q));
		for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
			const x = (i + .5) / Q - this.fore, y = (j + .5) / Q - this.half, o = j * this.tw + i;
			if (onto !== void 0 && this.mat[o] !== onto) continue;
			if (!f(x, y)) continue;
			this.mat[o] = m;
			if (lean) {
				const [s, e] = lean(x, y);
				this.side[o] = clamp$1(s, -1, 1) * 100;
				this.end[o] = clamp$1(e, -1, 1) * 100;
			}
		}
	}
	/** A blade from (x0, y0), `a` wide at its root, to (x1, y1), `b` wide at its tip. */
	blade(m, x0, y0, x1, y1, a, b, onto) {
		const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1, r = Math.max(a, b) / 2 + .5;
		this.fill(m, Math.min(x0, x1) - r, Math.max(x0, x1) + r, Math.min(y0, y1) - r, Math.max(y0, y1) + r, (x, y) => {
			const t = clamp$1(((x - x0) * dx + (y - y0) * dy) / l2);
			return (x - x0 - dx * t) ** 2 + (y - y0 - dy * t) ** 2 <= ((a + (b - a) * t) / 2) ** 2;
		}, () => [Math.sign(y1 - y0) * .25, 0], onto);
	}
	oval(m, cx, cy, rx, ry, onto) {
		this.fill(m, cx - rx, cx + rx, cy - ry, cy + ry, (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1, onto === void 0 ? (x, y) => [(y - cy) / ry, -(x - cx) / rx] : void 0, onto);
	}
	frame() {
		return {
			mat: this.mat,
			side: this.side,
			end: this.end
		};
	}
};
const BUILDS = {
	classic: {
		wide: .215,
		nose: .5,
		taper: .8,
		stalk: .32,
		pec: .25,
		sweep: .8,
		pecAt: .32
	},
	torpedo: {
		wide: .17,
		nose: .55,
		taper: .85,
		stalk: .28,
		pec: .24,
		sweep: 1.05,
		pecAt: .34
	},
	round: {
		wide: .32,
		nose: .45,
		taper: .72,
		stalk: .24,
		pec: .24,
		sweep: .6,
		pecAt: .42
	},
	tall: {
		wide: .18,
		nose: .55,
		taper: .65,
		stalk: .35,
		pec: .27,
		sweep: .9,
		pecAt: .34
	},
	puffer: {
		wide: .38,
		nose: .5,
		taper: .6,
		stalk: .2,
		pec: .2,
		sweep: .45,
		pecAt: .45
	},
	armoured: {
		wide: .23,
		nose: .38,
		taper: .85,
		stalk: .34,
		pec: .34,
		sweep: .8,
		pecAt: .26
	},
	longfin: {
		wide: .18,
		nose: .5,
		taper: .85,
		stalk: .35,
		pec: .44,
		sweep: .95,
		pecAt: .3
	},
	long: {
		wide: .075,
		nose: .3,
		taper: .4,
		stalk: .45,
		pec: .11,
		sweep: .7,
		pecAt: .13
	},
	ribbon: {
		wide: .05,
		nose: .3,
		taper: .25,
		stalk: .5,
		pec: .08,
		sweep: .6,
		pecAt: .09
	}
};
/** Half the tail's spread against the fish's length, and how deep it is cut. */
const TAILS = {
	fork: [.155, .5],
	lunate: [.15, .6],
	round: [.12, 0],
	fan: [.16, 0],
	point: [.05, 0],
	shark: [.15, .55],
	sickle: [.13, .6],
	thread: [.03, 0],
	veil: [.23, .3]
};
function ordinary(g, len) {
	const v = g.variant, r = dice(g.patternSeed + 1);
	const b = { ...BUILDS[g.family] };
	const betta = v === "betta-wild-type";
	if (v === "axolotl-wild-type") Object.assign(b, {
		wide: .12,
		nose: .3,
		taper: .55,
		stalk: .4,
		pec: 0
	});
	if (v === "reef-shark") Object.assign(b, {
		wide: .135,
		nose: .42,
		taper: .95,
		stalk: .2,
		pec: .3,
		sweep: .95,
		pecAt: .34
	});
	if (v === "sailfish") Object.assign(b, {
		wide: .115,
		nose: .5,
		taper: .75,
		stalk: .24,
		pec: .2,
		sweep: 1.4,
		pecAt: .22
	});
	if (v === "anglerfish") Object.assign(b, {
		wide: .4,
		nose: .36,
		taper: .85,
		stalk: .2,
		pec: .2,
		pecAt: .55
	});
	if (v === "candlejaw") Object.assign(b, {
		wide: .4,
		nose: .26,
		taper: .8,
		stalk: .22,
		pec: .2,
		pecAt: .55
	});
	if (v === "lionfish") Object.assign(b, {
		wide: .17,
		pec: 0
	});
	if (v === "moonfish") Object.assign(b, {
		wide: .26,
		pec: .3
	});
	if (v === "guppy") Object.assign(b, {
		wide: .2,
		pec: .2
	});
	if (betta) Object.assign(b, {
		wide: .19,
		pec: .34,
		sweep: .7
	});
	if (v === "parrotfish") Object.assign(b, {
		wide: .2,
		nose: .4
	});
	if (v === "glowbelly") Object.assign(b, { wide: .23 });
	const { full = 0 } = g;
	if (full) {
		const wide = b.wide + .25 * full;
		Object.assign(b, {
			wide,
			taper: b.taper - .25 * full,
			stalk: b.stalk * b.wide / wide
		});
	}
	const bill = g.bill ? len * .16 : 0;
	const long = g.family === "long" || g.family === "ribbon";
	const tailLen = (betta ? .36 : v === "guppy" ? .38 : clamp$1(g.tailLen / (1 + g.tailLen), long ? .1 : .19, .42)) * (len - bill) * (1 - .3 * full);
	const body = len - bill - tailLen, tb = bill + body;
	const [spread, cut] = TAILS[g.tail];
	const fan = Math.max(long ? 1.1 : 1.9, spread * len * Math.sqrt(clamp$1(g.tailSpread, .6, 1.5)) * (betta ? 1.75 : v === "guppy" ? 1.2 : 1));
	const R = Math.max(long ? 1.35 : 1.75, b.wide * body + .4 + (long ? 0 : clamp$1((17 - len) / 14) * .4));
	const peak = b.nose / (b.nose + b.taper), top = peak ** b.nose * (1 - peak) ** b.taper;
	let lastX = NaN, lastW = 0;
	/** Half the body's width at x. */
	const w = (x) => x === lastX ? lastW : lastW = widthAt(lastX = x);
	const widthAt = (x) => {
		const u = (x - bill) / body;
		if (u <= 0 || u > 1.04) return 0;
		const c = Math.max(u, .001) ** b.nose * Math.max(0, 1 - u) ** b.taper / top;
		return R * Math.max(c, u > peak ? b.stalk + (1 - b.stalk) * c * .6 : 0);
	};
	const pec = b.pec * body * clamp$1(.75 + g.pectoral * .45, .8, 1.3), rays = v === "lionfish" ? body * .62 : 0;
	const gills = g.gills ? body * .24 : 0;
	const half = Math.max(R + Math.max(pec, rays, gills) + 1, fan + 1);
	const lines = [], dots = [];
	const lean = (x, y) => {
		const h = Math.max(.5, w(x)), u = (x - bill) / body;
		return [y / h, clamp$1((.42 - u) * 1.5, -.75, .8)];
	};
	const paint = (open) => {
		const p = new Paint$1(len, half, 1);
		const px = bill + body * b.pecAt;
		for (const s of [-1, 1]) if (pec) {
			const y = s * w(px) * .7, a = 1.22 - b.sweep * .5 * open, l = pec + w(px) * .35;
			const tx = px + Math.cos(a) * l, ty = y + s * Math.sin(a) * l, root = Math.max(1.5, body * (g.family === "armoured" ? .2 : v === "reef-shark" ? .18 : .16));
			p.blade(MAT.fin, px + root * .4, y, tx, ty, root, long ? 1.1 : v === "reef-shark" ? 1.2 : Math.max(1.3, root * .72));
			if (v === "reef-shark") p.oval(MAT.black, tx, ty, 1.4, 1.3, MAT.fin);
			if (len >= 22 && !long && v !== "reef-shark") {
				const qx = bill + body * .66, qy = s * w(qx) * .7;
				p.blade(MAT.fin, qx, qy, qx + body * .13, qy + s * body * .1 * clamp$1(g.pelvicLen || 1, .8, 1.6), body * .1, 1.3);
			}
		}
		if (gills) for (const s of [-1, 1]) for (let n = 0; n < 3; n++) {
			const x = bill + body * (.2 + n * .035), a = -1.05 + n * .55;
			p.blade(MAT.pink, x, s * w(x) * .7, x - Math.cos(a + Math.PI) * gills * .55 + n * .5, s * (w(x) + gills * (.95 - n * .1)), 1.5, 1.1);
		}
		if (g.gills) for (const [u, k] of [[.36, 0], [.7, 1]]) for (const s of [-1, 1]) {
			const x = bill + body * u, step = (open > 1 ? 1 : -1) * (k ? -s : s) * body * .06;
			p.blade(MAT.base, x, s * w(x) * .6, x + step + body * .03, s * (w(x) + Math.max(1.6, body * .1)), 1.6, 1.3);
		}
		const lunate = g.tail === "lunate" || g.tail === "sickle" || g.tail === "shark";
		if (g.tail !== "thread") p.fill(MAT.fin, tb - 1.5, len, -fan - 1, fan + 1, (x, y) => {
			const t = (x - tb + 1.2) / (len - tb + 1.2), a = Math.abs(y);
			if (t < 0 || t > 1) return false;
			const open = g.tail === "point" ? long ? Math.sqrt(1 - t) * 1.3 : 1 - t * .7 : g.tail === "round" ? .55 + .45 * Math.sin(t * Math.PI * .8) : g.tail === "veil" ? .3 + .7 * smooth(t * 1.15) : lunate ? .22 + .78 * t ** 1.25 : .3 + .7 * t ** .8;
			const e = Math.max(R * b.stalk, .9);
			if (a > Math.max(e * (1 - t), fan * open)) return false;
			if (g.tail === "fan" || g.tail === "round") return t < 1 - .16 * (a / fan) ** 2;
			if (g.tail === "veil") return t < 1 - cut * .5 * (1 + Math.cos(a / fan * Math.PI * 3)) * .5;
			return cut ? a >= (t - (1 - cut)) / cut * fan * (lunate ? .6 : .5) : true;
		}, (x, y) => [y / (fan * 1.6), (tb - x) / (len - tb) * .5]);
		if (fan > 3.2 && cut < .7 && g.tail !== "point") for (const s of [
			-.55,
			0,
			.55
		]) p.blade(MAT.ridge, tb + 1, 0, len - 1, s * fan, .8, 1.15, MAT.fin);
		p.fill(MAT.base, bill - .5, tb + 1, -R - 1, R + 1, (x, y) => Math.abs(y) <= w(x), lean);
		if (v === "upside-down-catfish") p.fill(MAT.belly, bill, tb, -R, R, (x, y) => Math.abs(y) <= w(x) * .62 && x < bill + body * .8, void 0, MAT.base);
		markings(p);
		if (g.family === "armoured") for (let n = 0; n < 4; n++) {
			const x = bill + body * (.3 + n * .16);
			p.fill(MAT.seam, x - .5, x + 1.4, -R, R, (i, y) => Math.abs(i - x - Math.abs(y) * .35) < .55 && Math.abs(y) > .5, void 0, MAT.base);
		}
		ridge(p);
		if (v === "candlejaw" || v === "anglerfish") {
			const m = body * .045;
			p.fill(MAT.black, bill, bill + body * .3, -R, R, (x, y) => {
				const e = m + (y / R) ** 2 * body * .13;
				return x > e && x < e + (v === "candlejaw" ? 1.6 : 1.2) && Math.abs(y) < R * .74;
			}, void 0, MAT.base);
		}
		if (v === "parrotfish") p.fill(MAT.pale, bill - .5, bill + body * .09, -R, R, () => true, void 0, MAT.base);
		return p.frame();
	};
	const markings = (p) => {
		const n = g.patternCount, on = MAT.base, m = MAT.mark;
		const x = (u) => bill + body * u;
		if (g.pattern === "bands") {
			const k = clamp$1(n, 2, Math.max(2, Math.floor(body / 3.6))), bw = Math.max(.75, body * .2 / k);
			for (let i = 0; i < k; i++) {
				const c = x(.27 + (i + .1) * (.68 / k));
				p.fill(m, c - bw - 1, c + bw + 1, -R, R, (i2, y) => Math.abs(i2 - c - Math.abs(y) * .2) < bw, void 0, on);
			}
		} else if (g.pattern === "stripes") {
			const h = Math.max(.6, R * .19), rows = n >= 3 && R > 2.6 ? [
				-.62,
				0,
				.62
			] : [-.52, .52];
			for (const s of rows) p.fill(m, x(.2), x(.94), -R, R, (i, y) => Math.abs(y - s * w(i)) < h, void 0, on);
		} else if (g.pattern === "saddles") {
			const k = clamp$1(n, 1, Math.max(1, Math.floor(body / 4.5))), rx = Math.max(1, Math.min(body * .11, body * .3 / k + .4));
			for (let i = 0; i < k; i++) p.oval(m, x(.36 + i * (.56 / k)), 0, rx, Math.max(1.1, R * .74), on);
		} else if (g.pattern === "patches") {
			const k = Math.max(2, n);
			for (let i = 0; i < k; i++) p.oval(m, x(.26 + i * (.62 / k) + r() * .08), (i % 2 ? .42 : -.42) * R * (.8 + r() * .5), Math.max(1.3, body * (.1 + r() * .05)), Math.max(1.1, R * (.55 + r() * .2)), on);
		} else if (g.pattern === "spots") {
			const rad = clamp$1(body * .035, .72, 1.25), want = clamp$1(n, 2, Math.floor(body * R / (rad * 11)));
			const done = [];
			for (let t = 0; t < 90 && done.length < want * 2; t++) {
				const sx = x(.24 + r() * .66), sy = (r() * 2 - 1) * (w(sx) - rad * .4);
				let near = false;
				for (let i = 0; i < done.length; i += 2) if (Math.hypot(done[i] - sx, done[i + 1] - sy) < rad * 2.9) near = true;
				if (near) continue;
				done.push(sx, sy);
				p.oval(m, sx, sy, rad, rad, on);
			}
		}
	};
	const ridge = (p) => {
		if (len < 15) return;
		const x0 = bill + body * clamp$1(g.dorsalStart || .3, .15, .6), x1 = bill + body * clamp$1(g.dorsalEnd || .75, .55, .97);
		const tall = g.dorsal === "sail" || g.dorsal === "crown" || g.dorsal === "ribbon", h = Math.max(.55, (tall ? .22 : .15) * Math.min(R, 3.4));
		if (v === "reef-shark") {
			const x = bill + body * .42;
			p.blade(MAT.seam, x, 0, x + body * .15, 0, 2.4, .9);
			p.blade(MAT.seam, bill + body * .84, 0, bill + body * .9, 0, 1.3, .8);
			for (const s of [-1, 1]) for (let i = 0; i < 3; i++) p.blade(MAT.seam, bill + body * (.24 + i * .035), s * R * .55, bill + body * (.24 + i * .035), s * R * .82, .75, .75, MAT.base);
			return;
		}
		if (v === "sailfish") {
			p.fill(MAT.fin, x0, x1, -R, R * 1.4, (x, y) => {
				const t = (x - bill - body * .2) / (body * .55);
				return t > 0 && t < 1 && Math.abs(y) < Math.sin(Math.PI * t ** .7) * Math.max(1.5, R * .55);
			});
			for (let i = 0; i < 4; i++) p.oval(MAT.mark, bill + body * (.3 + i * .1), i % 2 ? .6 : -.6, .7, .7, MAT.fin);
			return;
		}
		const comb = g.dorsal === "spiky" || g.dorsal === "comb";
		p.fill(MAT.ridge, x0, x1, -h, h, (x, y) => (!comb || len < 16 || (x - x0) % 2.6 < 1.7) && Math.abs(y) < h * Math.min(1, (x - x0) / 1.5 + .4));
	};
	const at = bill + body * clamp$1(g.eyeU || .16, .1, .24), big = len >= (v === "anglerfish" || v === "candlejaw" ? 24 : 38) && R > 3.2;
	if (len >= 12 || v === "guppy") for (const s of [-1, 1]) {
		const wide = v === "anglerfish" || v === "candlejaw" ? .58 : .74;
		dots.push({
			x: at + (v === "candlejaw" || v === "anglerfish" ? body * .16 : 0),
			y: s * Math.max(1, w(at) * wide),
			mat: MAT.eye,
			big: big && v !== "sailfish",
			glint: v === "reef-shark" ? MAT.black : MAT.white
		});
	}
	if (g.whiskers > .8 && (v || len >= 18)) for (const s of [-1, 1]) lines.push({
		pts: [
			bill + .8,
			s * .8,
			bill - 1.2,
			s * (R * .7 + 1.4),
			bill + body * .1,
			s * (R + 2.2)
		],
		mat: MAT.ridge,
		wag: 0
	});
	if (bill) lines.push({
		pts: [
			0,
			0,
			bill + 1,
			0
		],
		mat: MAT.ridge,
		wag: 0,
		over: true
	});
	let fore = 1, trail = 0;
	if (g.tail === "thread") lines.push({
		pts: Array.from({ length: 9 }, (_, i) => [tb - 1 + i * (len - tb) / 8, 0]).flat(),
		mat: MAT.fin,
		wag: 0
	});
	if (g.streamers > .1) for (const s of [-1, 1]) {
		lines.push({
			pts: [
				len - tailLen * .4,
				s * fan * .7,
				len + body * .1,
				s * fan,
				len + body * .28,
				s * fan * .9
			],
			mat: MAT.fin,
			sway: 1,
			wag: .7
		});
		trail = Math.ceil(body * .3);
	}
	if (g.lure) {
		const l = Math.max(2.4, body * (v === "anglerfish" || v === "candlejaw" ? .26 : .2));
		lines.push({
			pts: [
				bill + 1,
				0,
				bill - l * .4,
				-1,
				bill - l,
				0
			],
			mat: g.colors.base.l < 40 ? MAT.pale : MAT.fin,
			wag: 0
		});
		dots.push({
			x: bill - l,
			y: 0,
			mat: MAT.glow,
			big: len >= 17,
			glint: MAT.heart
		});
		fore = Math.ceil(l) + 2;
	}
	if (v === "candlejaw") for (const s of [-1, 1]) dots.push({
		x: bill + body * .13,
		y: s * R * .34,
		mat: MAT.white
	});
	if (g.family === "puffer") for (let i = 0; i < 10; i++) {
		const a = (i + .5) / 10 * Math.PI * 2, c = bill + body * peak;
		if (Math.abs(Math.cos(a)) > .93) continue;
		dots.push({
			x: c - Math.cos(a) * (body * .46 + .3),
			y: Math.sin(a) * (R + .75),
			mat: MAT.pale
		});
	}
	if (v === "lionfish") {
		for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
			const a = .5 + i * .36, x = bill + body * (.26 + i * .045), l = rays * (1 - Math.abs(i - 2.5) * .06), y = s * w(x) * .7;
			for (let n = 0; n < 4; n++) {
				const t0 = n / 4, t1 = (n + 1) / 4;
				lines.push({
					pts: [
						x - Math.cos(a) * l * t0,
						y + s * Math.sin(a) * l * t0,
						x - Math.cos(a) * l * t1,
						y + s * Math.sin(a) * l * t1
					],
					mat: n % 2 ? MAT.mark : MAT.fin,
					wag: 0
				});
			}
		}
		fore = Math.max(fore, Math.ceil(rays * .5));
		trail = 3;
	}
	const flutter = pec > 1.6 && !long;
	const frames = later(() => (g.gills ? [.8, 1.2] : flutter ? [.72, 1.12] : [1]).map(paint));
	return {
		len,
		wide: 2 * half,
		half,
		fore: 1,
		trail: Math.max(trail, fore),
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines,
		dots,
		glowMarks: v === "glowbelly" || v === "moonfish",
		glow: v === "candlejaw" ? hsl(36, 96, 70) : void 0,
		extra: g.gills ? hsl(352, 42, 52) : void 0,
		eye: v === "reef-shark" ? hsl(235, 40, 12) : v === "guppy" ? hsl(235, 40, 18) : void 0,
		swing: v === "lionfish" ? "hover" : v === "reef-shark" ? "stiff" : void 0
	};
}
const ring = (n, f) => Array.from({ length: n }, (_, k) => f(k)).flat();
/** A round bell that opens and shuts, a ring and four petals in it, its arms and threads behind. */
function jelly(len) {
	const R0 = len * .31, half = R0 + 1.5;
	const frames = later(() => [
		1,
		.9,
		.78,
		.9
	].map((k) => {
		const p = new Paint$1(len, half, 1), R = R0 * k, rx = R0 * (1.02 - (1 - k) * .3), cx = R0 + .2;
		p.oval(MAT.base, cx, 0, rx, R);
		p.fill(MAT.pale, 0, cx + rx, -R, R, (x, y) => {
			const u = (x - cx) / rx, v = y / R;
			return Math.hypot(u, v) > .74 + .05 * Math.cos(Math.atan2(v, u) * 8);
		}, void 0, MAT.base);
		for (const [i, j] of [
			[-1, 0],
			[1, 0],
			[0, -1],
			[0, 1]
		]) p.oval(MAT.belly, cx + i * rx * .32, j * R * .32, rx * .22, R * .22, MAT.base);
		if (R0 > 5) p.oval(MAT.mark, cx, 0, 1, 1);
		return p.frame();
	}));
	const lines = [];
	for (let i = 0; i < 5; i++) {
		const y = (i - 2) * R0 * .27, from = R0 * 1.75, to = len * (i % 2 ? .92 : 1) - Math.abs(i - 2) * .6;
		lines.push({
			pts: ring(8, (k) => [from + (to - from) * k / 7, y * (1 - k * .05)]),
			mat: i % 2 ? MAT.fin : MAT.pale,
			sway: 1,
			wag: .8
		});
	}
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 3,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines,
		dots: []
	};
}
/** A kite with a whip behind it, its wings' tips lifting and falling. */
function ray(len) {
	const disc = len * .62, half = len * .42 + 1;
	const frames = later(() => [
		1,
		.84,
		.66,
		.84
	].map((k) => {
		const p = new Paint$1(len, half, 1), W = (half - 1) * k, tip = disc * (.5 + (1 - k) * .25);
		const w = (x) => {
			const u = x / tip;
			return x < 0 ? 0 : x < tip ? W * Math.min(1, u ** 1.12) : W * Math.max(0, 1 - (x - tip) / (disc - tip)) ** .8;
		};
		p.fill(MAT.base, 0, disc, -half, half, (x, y) => Math.abs(y) <= Math.max(w(x), x < tip && Math.abs(y) < len * .07 ? len * .07 : 0), (x, y) => {
			const d = Math.abs(y) / W;
			return [Math.sign(y) * (k < .8 ? .9 : .45) * (d > .3 ? 1 : 0), clamp$1(.6 - x / disc * 1.2, -.6, .6)];
		});
		p.fill(MAT.fin, disc * .2, disc, -half, half, (x, y) => Math.abs(y) > w(x) - Math.max(1.1, len * .06) && x > tip * .7, void 0, MAT.base);
		for (const s of [-1, 1]) p.fill(MAT.mark, disc * .22, disc * .86, -half, half, (x, y) => Math.abs(y - s * (len * .05 + W * .16 * Math.sin(x / disc * Math.PI))) < Math.max(.6, len * .03), void 0, MAT.base);
		p.oval(MAT.belly, disc * .36, 0, disc * .08, len * .035, MAT.base);
		return p.frame();
	}));
	const lines = [{
		pts: ring(8, (k) => [disc * .9 + (len - disc * .9) * k / 7, 0]),
		mat: MAT.ridge,
		sway: .5,
		wag: 1.2
	}];
	const dots = [-1, 1].map((s) => ({
		x: disc * .17,
		y: s * Math.max(1.2, len * .075),
		mat: MAT.eye
	}));
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 3,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines,
		dots
	};
}
/** A stone with eyes: it walks along its own width, its face and claws to us. */
function crab(len) {
	const rx = len * .33, ry = len * .25, cx = len / 2, half = len * .46, lines = [];
	const frames = later(() => [0, 1].map((k) => {
		const p = new Paint$1(len, half, 1);
		for (const s of [-1, 1]) {
			const ax = cx + s * rx * .82, cxx = cx + s * (rx * .98 + (k ? .4 : 0)), cy = ry * 1.12 + (k === (s > 0 ? 1 : 0) ? .7 : 0);
			p.blade(MAT.fin, ax, ry * .4, cxx, cy, 1.8, 1.8);
			p.oval(MAT.fin, cxx - s * .4, cy + len * .05, len * .115, len * .095);
			p.fill(MAT.black, cxx - 3, cxx + 3, cy, cy + len * .2, (x, y) => Math.abs(x - cxx + s * .5) < .5 && y > cy + len * .07);
		}
		p.oval(MAT.base, cx, 0, rx, ry);
		p.fill(MAT.pale, cx - rx, cx + rx, -ry, 0, (x, y) => ((x - cx + rx * .15) / (rx * .72)) ** 2 + ((y + ry * .25) / (ry * .55)) ** 2 < 1, void 0, MAT.base);
		p.oval(MAT.mark, cx - rx * .3, -ry * .3, rx * .26, ry * .24, MAT.pale);
		p.oval(MAT.mark, cx + rx * .4, ry * .1, rx * .2, ry * .2);
		return p.frame();
	}));
	for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let b = 0; b < 4; b++) {
		const y = -ry * .5 + i * ry * .5, step = [
			-.8,
			0,
			.8,
			0
		][b + i * 2 & 3];
		lines.push({
			beat: b,
			wag: 0,
			mat: MAT.ridge,
			pts: [
				cx + s * rx * .85,
				y,
				cx + s * (rx + len * .1),
				y - 1 + step,
				cx + s * (rx + len * .16),
				y + 1.4 + step
			]
		});
	}
	const dots = [-1, 1].map((s) => ({
		x: cx + s * rx * .3,
		y: ry * .95,
		mat: MAT.eye
	}));
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 2,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines,
		dots,
		upright: true,
		tilt: .22,
		eye: hsl(235, 35, 14)
	};
}
/** It hangs upright in the water, so it is drawn upright, whichever way it drifts: its head, its belly, its curl. */
function seahorse(len) {
	const L = len, W = L * .62, half = L / 2 + 1, p = new Paint$1(W, half, 1), top = -L / 2;
	const spine = (t) => {
		if (t < .68) {
			const u = t / .68;
			return [
				W * (.44 + .2 * Math.sin(u * Math.PI * 1.05)),
				top + L * (.17 + u * .52),
				L * (.075 + .055 * Math.sin(u * Math.PI))
			];
		}
		const u = (t - .68) / .32, a = Math.PI * (1 - u * 1.55), r = L * .135 * (1 - u * .45);
		return [
			W * .4 + L * .13 + Math.cos(a) * r - L * .1,
			top + L * .73 + Math.sin(a) * r,
			L * (.055 - u * .02)
		];
	};
	const frames = later(() => {
		p.oval(MAT.fin, W * .86, top + L * .42, L * .1, L * .13);
		for (let i = 0; i <= 70; i++) {
			const [x, y, r] = spine(i / 70), q = Math.max(.95, r);
			p.fill(MAT.base, x - q, x + q, y - q, y + q, (a, b) => Math.hypot(a - x, b - y) < q, (a, b) => [(b - y) / q * .5 + .1, (x - a) / q]);
		}
		for (let i = 0; i < 4; i++) {
			const [x, y, r] = spine(.24 + i * .13);
			p.blade(MAT.belly, x - r, y, x - r * .1, y + .3, 1, 1, MAT.base);
		}
		p.oval(MAT.base, W * .42, top + L * .15, L * .115, L * .1);
		p.blade(MAT.base, W * .36, top + L * .17, W * .02, top + L * .22, 1.9, 1.5);
		for (const [x, y] of [[.42, .02], [.6, .05]]) p.blade(MAT.ridge, W * x, top + L * .1, W * (x + .05), top + L * y, 1.4, 1);
		return [p.frame()];
	});
	return {
		len: W,
		wide: L,
		half,
		fore: 1,
		trail: 1,
		q: Q,
		tw: p.tw,
		th: p.th,
		get frames() {
			return frames();
		},
		lines: [],
		dots: [{
			x: W * .36,
			y: top + L * .14,
			mat: MAT.eye
		}],
		upright: true,
		tilt: .3,
		swing: "still"
	};
}
/** A lemon with corners (fish-odd-cute.ts): a leaf along its back, a slice of itself for a tail, two little fins going like a hummingbird's. */
function boxfish(len) {
	const body = len * .78, R = len * .27, half = R + len * .16 + 1;
	const frames = later(() => [.55, 1].map((k) => {
		const p = new Paint$1(len, half, 1);
		for (const s of [-1, 1]) p.oval(MAT.fin, body * .52, s * (R + len * .05 * k), len * .075, len * .1 * k);
		p.oval(MAT.fin, len - len * .12, 0, len * .12, len * .16);
		p.oval(MAT.pale, len - len * .12, 0, len * .075, len * .1);
		p.fill(MAT.base, 0, body + 1, -R, R, (x, y) => Math.abs((x - body / 2) / (body / 2)) ** 3.4 + (Math.abs(y) / R) ** 3.4 < 1 || x < body * .2 && Math.abs(y) < R * .34 && x > -.6, (x, y) => [Math.abs(y) > R * .55 ? y / R : 0, x < body * .25 ? .8 : x > body * .8 ? -.8 : 0]);
		for (const [u, v] of [
			[.4, -.62],
			[.46, .6],
			[.78, -.6],
			[.8, .56]
		]) p.oval(MAT.mark, body * u, v * R, .6, .6, MAT.base);
		const leaf = len * .1;
		p.fill(MAT.pink, body * .36, body * .98, -leaf, leaf, (x, y) => {
			const u = (x - body * .36) / (body * .62);
			return u > 0 && u < 1 && Math.abs(y - len * .02) < leaf * Math.sin(Math.PI * u ** .8);
		}, (_x, y) => [y > len * .02 ? .3 : -.2, 0]);
		p.blade(MAT.pale, 0, 0, body * .1, 0, 1.6, 1.8, MAT.base);
		return p.frame();
	}));
	const dots = [-1, 1].map((s) => ({
		x: body * .22,
		y: s * R * .68,
		mat: MAT.eye
	}));
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 1,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines: [],
		dots,
		swing: "hover",
		extra: hsl(104, 46, 47)
	};
}
/** A small green fish with a flower for a tail, opening and closing as it goes. */
function flowerFish(len) {
	const body = len * .56, R = len * .13, F = len * .25, half = F + 1.2, cx = len - F - .3;
	const frames = later(() => [1, .88].map((k) => {
		const p = new Paint$1(len, half, 1);
		for (const s of [-1, 1]) p.blade(MAT.fin, body * .36, s * R * .6, body * .62, s * (R + len * .1), 1.8, 1.7);
		for (let i = 0; i < 5; i++) {
			const a = i / 5 * Math.PI * 2 + Math.PI;
			p.oval(MAT.mark, cx + Math.cos(a) * F * .55 * k, Math.sin(a) * F * .55 * k, F * .46, F * .46);
		}
		p.fill(MAT.pink, cx - F, cx + F, -F, F, (x, y) => {
			const a = Math.atan2(y, x - cx), d = Math.hypot(x - cx, y);
			return d < F * .85 && d > F * .3 && Math.abs((a / (Math.PI * 2) * 5 + 10) % 1 - .5) > .42 && F > 3;
		}, void 0, MAT.mark);
		p.fill(MAT.base, 0, body + 1.5, -R - 1, R + 1, (x, y) => {
			const u = x / (body + 1.5);
			return Math.abs(y) < (R + .3) * Math.max(Math.sqrt(u) * (1 - u) ** .7 * 1.75, .3);
		}, (_x, y) => [y / R, .1]);
		p.oval(MAT.belly, cx, 0, F * .27, F * .27);
		return p.frame();
	}));
	const dots = [-1, 1].map((s) => ({
		x: body * .2,
		y: s * R * .9,
		mat: MAT.eye
	}));
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 1,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines: [],
		dots,
		extra: hsl(332, 52, 50),
		eye: hsl(235, 35, 14)
	};
}
/** It goes tail first: an arrow of a mantle, two big eyes, a bundle of arms behind. */
function squid(len) {
	const m = len * .56, R = len * .135, half = len * .27;
	const frames = later(() => [
		1,
		.86,
		.74,
		.88
	].map((k) => {
		const p = new Paint$1(len, half, 1), r = R * k;
		p.fill(MAT.fin, 0, m * .55, -half, half, (x, y) => {
			const u = x / (m * .5);
			return u > 0 && u < 1 && Math.abs(y) < half * .92 * Math.min(1, u ** .8 * 1.5) * (1 - u ** 4);
		}, (_x, y) => [Math.sign(y) * .5, 0]);
		p.fill(MAT.base, 0, m, -half, half, (x, y) => {
			const u = x / m;
			return Math.abs(y) < r * Math.min(1, (u * 1.7) ** .7) * (u > .9 ? .9 : 1);
		}, (x, y) => [y / r, .5 - x / m]);
		p.fill(MAT.belly, m * .2, m * .85, -r, r, (x, y) => Math.abs(y) < r * .28 && x > m * .3 && x < m * .75, void 0, MAT.base);
		p.oval(MAT.base, m + len * .06, 0, len * .09, r * 1.05);
		return p.frame();
	}));
	const lines = [], from = m + len * .12;
	for (let i = 0; i < 6; i++) {
		const y = (i - 2.5) * R * .42, to = i === 1 || i === 4 ? len : len * .88;
		lines.push({
			pts: ring(7, (k) => [from + (to - from) * k / 6, y * (1 + k / 6 * .5)]),
			mat: i % 2 ? MAT.fin : MAT.base,
			sway: 1,
			wag: .8
		});
	}
	const dots = [-1, 1].map((s) => ({
		x: m + len * .06,
		y: s * (R + .2),
		mat: MAT.eye,
		big: len >= 22,
		glint: MAT.white
	}));
	return {
		len,
		wide: half * 2,
		half,
		fore: 1,
		trail: 3,
		q: Q,
		tw: Math.ceil((len + 1) * Q),
		th: Math.ceil(half * 2 * Q),
		get frames() {
			return frames();
		},
		lines,
		dots,
		eye: hsl(235, 40, 16)
	};
}
function plan(g, len) {
	switch (g.plan) {
		case "jelly": return jelly(len);
		case "ray": return ray(len);
		case "crab": return crab(len);
		case "seahorse": return seahorse(len);
		case "boxfish": return boxfish(len);
		case "flowerfish": return flowerFish(len);
		case "squid": return squid(len);
		default: return ordinary(g, len);
	}
}
// switched/src/fish-clay.ts
/** Moves hue `h` toward `to`, the short way round, by at most `by`. */
const toward = (h, to, by) => {
	const d = (to - h + 540) % 360 - 180;
	return h + Math.sign(d) * Math.min(Math.abs(d), by);
};
const FALL = [
	-31,
	-21,
	-10.5,
	0,
	9,
	18,
	28
];
const TURN$1 = [
	34,
	22,
	11,
	0,
	9,
	16,
	24
];
const RICH = [
	0,
	4,
	4,
	0,
	0,
	-5,
	-14
];
/** The ramp of a colour, its middle the colour itself. */
function tonesOf(c) {
	const { s } = c, down = clamp$1(c.l / 48, .42, 1.2), up = clamp$1((100 - c.l) / 44, .22, 1.1);
	return FALL.map((dl, i) => {
		const low = i < 3, l = c.l + dl * (low ? down : up);
		return pack(toRgb(hsl(toward(c.h, low ? 248 : 52, TURN$1[i] * (c.s < 8 ? 6 : 1)), low ? Math.max(s + RICH[i], (3 - i) * 7) : Math.max(0, s + RICH[i]), l)));
	});
}
/** The same colour, lit by the hour like any other, but after dark it shines by itself, `by` of it from 0 to 1. */
const shining = (c, by) => by <= 0 ? c : (c & 0xffffff | 199 + Math.max(1, Math.min(32, Math.round(by * 32))) << 24) >>> 0;
/** Each picture's own, and the shining copy of each, made once. */
const halos = /* @__PURE__ */ new WeakMap();
const copies = /* @__PURE__ */ new WeakMap();
/**
* A copy of a picture that shines after dark, the same one each time it is asked for. Its light tones shine, its rims
* and tips, and the darker a tone is the less, so it keeps its drawing. `BODY` is what its middle tones have of it. It
* throws `K` of its own colour `R` pixels round it.
*/
const BODY = .42;
const R$1 = 24;
const K = .34;
function aglow(s) {
	const made = copies.get(s);
	if (made) return made;
	const light = (c) => (c & 255) * .3 + (c >> 8 & 255) * .59 + (c >> 16 & 255) * .11, px = new Uint32Array(s.px), all = [...px].filter((c) => c).map(light).sort((a, b) => a - b);
	if (!all.length) return s;
	const lo = all[Math.floor(all.length * .06)], mid = all[all.length >> 1], hi = Math.max(mid + 1, all[Math.floor(all.length * .94)]), sum = [
		0,
		0,
		0
	];
	px.forEach((c, i) => {
		if (!c || c >>> 24 !== 255) return;
		const v = light(c), by = v < mid ? BODY * (.35 + .65 * clamp$1((v - lo) / Math.max(1, mid - lo))) : BODY + .5800000000000001 * clamp$1((v - mid) / (hi - mid));
		px[i] = shining(c, by);
		rgbOf(c).forEach((q, n) => {
			sum[n] += q * by;
		});
	});
	const top = Math.max(1, ...sum), out = {
		...s,
		px
	};
	copies.set(s, out);
	halos.set(out, {
		rgb: sum.map((q) => (q / top) ** 1.6),
		r: R$1,
		k: K
	});
	return out;
}
/** How much of its own light reaches the top from something `deep` down (0 to 255). */
const RISES = Float32Array.from({ length: 256 }, (_, deep) => Math.exp(-deep / 105));
PLACES.lighthouse[0], PLACES.lighthouse[1] - 67;
const packed = (c) => pack(toRgb(c));
const glowing = (c) => (c & 0xffffff | 254 << 24) >>> 0;
const shades = (c) => {
	const t = tonesOf(c);
	return [
		6,
		5,
		4,
		3,
		2,
		1,
		0,
		0
	].map((i) => t[i]);
};
function toneTable(g, p) {
	const c = g.colors, tones = new Uint32Array(MAT.count * 8);
	const set = (m, list) => tones.set(list, m * 8);
	const all = (v) => Array(8).fill(v);
	const back = adjust(c.base, 0, 4, c.base.l > 40 ? -3 : 1);
	set(MAT.base, shades(back));
	set(MAT.mark, shades(c.pattern));
	set(MAT.fin, shades(adjust(c.fin, 0, 0, 2)));
	set(MAT.ridge, shades(adjust(c.fin, 0, 6, c.fin.l > c.base.l ? -4 : -12)));
	set(MAT.belly, shades(c.belly));
	set(MAT.seam, all(packed(adjust(c.base, 0, 4, -20))));
	set(MAT.pale, shades(adjust(c.base, 0, -8, 14)));
	const dark = c.base.l < 40, eye = p.eye ?? (dark ? c.eye.l > 55 ? c.eye : hsl(48, 60, 84) : hsl(235, 35, 14));
	set(MAT.eye, all(packed(eye)));
	set(MAT.white, all(packed(hsl(48, 60, 92))));
	set(MAT.black, all(packed(hsl(240, 34, 16))));
	set(MAT.glow, all(glowing(packed(p.glow ?? hsl(g.lureHue ?? 45, 92, 74)))));
	set(MAT.heart, all(glowing(packed(adjust(p.glow ?? hsl(g.lureHue ?? 45, 92, 74), 0, 0, 16)))));
	set(MAT.pink, shades(p.extra ?? hsl(345, 62, 66)));
	if (p.glowMarks) for (let i = 0; i < 8; i++) tones[MAT.mark * 8 + i] = glowing(tones[MAT.mark * 8 + i]);
	return tones;
}
/** The kinds that shine after dark: a jelly's rim, clover and threads, a lamp on its stalk, a belly, a ring of moons. */
const SHINE = {
	jellyfish: [{
		[MAT.pale]: .9,
		[MAT.belly]: 1,
		[MAT.mark]: 1,
		[MAT.fin]: .6,
		[MAT.base]: .38
	}, {
		rgb: [
			.72,
			.5,
			1
		],
		r: 24,
		k: .5
	}],
	anglerfish: [{
		[MAT.glow]: 1,
		[MAT.heart]: 1
	}, {
		rgb: [
			.4,
			1,
			.85
		],
		r: 30,
		k: 1.6
	}],
	candlejaw: [{
		[MAT.glow]: 1,
		[MAT.heart]: 1
	}, {
		rgb: [
			1,
			.62,
			.22
		],
		r: 30,
		k: 1.6
	}],
	glowbelly: [{
		[MAT.mark]: 1,
		[MAT.belly]: .6
	}, {
		rgb: [
			.6,
			1,
			.5
		],
		r: 14,
		k: .3
	}],
	moonfish: [{ [MAT.mark]: 1 }, {
		rgb: [
			.66,
			.8,
			1
		],
		r: 26,
		k: .4
	}]
};
const SWINGS = {
	glide: [
		.085,
		.62,
		1.7
	],
	stiff: [
		.05,
		.5,
		2.4
	],
	paddle: [
		.05,
		.5,
		2.2
	],
	drift: [
		.075,
		.7,
		1.5
	],
	eel: [
		.085,
		1.35,
		.7
	],
	silk: [
		.075,
		1.9,
		.55
	],
	hover: [
		.03,
		.5,
		2.2
	],
	pulse: [
		0,
		.8,
		1
	],
	flap: [
		0,
		.6,
		1
	],
	scuttle: [
		0,
		1,
		1
	],
	jet: [
		0,
		.8,
		1
	],
	still: [
		0,
		1,
		1
	]
};
function aboveOf({ genome: g }, len) {
	const p = plan(g, Math.max(6, len));
	const shine = SHINE[g.variant ?? ""], [amp, waves, early] = SWINGS[p.swing ?? g.manner] ?? SWINGS.glide;
	const swing = amp ? Math.max(.85, amp * p.len) : 0;
	const end = Math.max(p.fore, p.trail) + 1;
	const turn = .17 * p.len * (1 + 2 * end / p.len) ** 2;
	const reach = 1.8 * swing * Math.min(1.4, 1 + end / p.len) ** early + turn;
	return {
		radius: Math.min(HALF$2 + 2, Math.ceil(Math.hypot(p.len / 2 + p.fore, p.half + reach)) + p.trail + 6),
		len: p.len,
		wide: p.wide,
		plan: p,
		tones: toneTable(g, p),
		seed: g.seed,
		lights: shine ? {
			by: shine[0],
			halo: shine[1],
			at: p.len / 2 - (p.dots.find((d) => d.mat === MAT.glow)?.x ?? p.len * .2)
		} : null,
		swing,
		waves,
		early,
		edged: p.len >= 15,
		grain: clamp$1((p.len - 13) / 9) * (p.wide > 5 ? 1 : .5),
		bare: /^(axolotl|reef-shark|sailfish|upside|eel|zipper|anglerfish|candlejaw)/.test(g.variant ?? "") || g.family === "long" || g.family === "ribbon" || g.plan !== "fish"
	};
}
P.sea[2], P.sea[3], P.sea[4];
const HALF$2 = 56;
const SPINE = 288;
new Float32Array(SPINE);
new Float32Array(SPINE);
const [LX, LY] = [-.55, -.835];
// switched/src/shark-above.ts
/** The hammerhead from above. Half its length, how far round its middle it can reach, and how much shorter it is drawn up the page than across. */
const SHARK = {
	long: 29,
	reach: 43,
	squash: .86
};
SHARK.long;
ink("#0c1424"), ink("#1c2a3a"), ink("#30434e"), ink("#5c7478");
ink("#b4cbbd");
ink("#e8f2d8");
ink("#9a4e16"), ink("#d98824"), ink("#f8be3a"), ink("#ffe878");
ink("#fff8cc");
ink("#1c2434");
// switched/src/species.ts
const species = [
	{
		"id": "shallows-0",
		"zone": "shallows",
		"length": 10,
		"speed": 11,
		"school": [5, 9],
		"weight": 40,
		"rest": [.1, .35],
		"genome": {
			"seed": 572067,
			"family": "classic",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 287496973,
			"colors": {
				"base": {
					"h": 352.08262231200933,
					"s": 61.48772061802447,
					"l": 50.55027748038992
				},
				"belly": {
					"h": .830772879999131,
					"s": 19.316070591823596,
					"l": 85.29093293705955
				},
				"fin": {
					"h": 201.93652868736535,
					"s": 61.08639435051009,
					"l": 61.9431370170787
				},
				"pattern": {
					"h": 352.08262231200933,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "lunate",
			"tailLen": .2613935132138431,
			"tailSpread": 1.2010238396258357,
			"pattern": "saddles",
			"patternCount": 3,
			"eyeU": .13430430823704229,
			"dorsal": "spiky",
			"dorsalEnd": .6684886660077609,
			"dorsalStart": .34323579820571465,
			"gills": 0,
			"pectoral": .5405129524739459,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 1.7070133325178176,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-1",
		"zone": "shallows",
		"length": 13,
		"speed": 15,
		"school": [3, 6],
		"weight": 22,
		"rest": [.05, .2],
		"genome": {
			"seed": 780710,
			"family": "torpedo",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 392369170,
			"colors": {
				"base": {
					"h": 42.47328188526444,
					"s": 64.0893884554971,
					"l": 60.39859096100554
				},
				"belly": {
					"h": 44.999601253308356,
					"s": 19.403454446708544,
					"l": 88.00588741572574
				},
				"fin": {
					"h": 213.85362654714845,
					"s": 66.62690536677837,
					"l": 61.518388259224594
				},
				"pattern": {
					"h": 42.47328188526444,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "shark",
			"tailLen": .3270872100442648,
			"tailSpread": 1.8133711777990813,
			"pattern": "patches",
			"patternCount": 2,
			"eyeU": .16764444115804508,
			"dorsal": "round",
			"dorsalEnd": .5558111308491789,
			"dorsalStart": .25084095024503766,
			"gills": 0,
			"pectoral": .6983931972499704,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-2",
		"zone": "shallows",
		"length": 9,
		"speed": 6,
		"school": [2, 4],
		"weight": 10,
		"rest": [.3, .6],
		"genome": {
			"seed": 504580,
			"family": "round",
			"manner": "paddle",
			"variant": null,
			"plan": "fish",
			"patternSeed": 291891110,
			"colors": {
				"base": {
					"h": 198.6325132381171,
					"s": 69.37499214755371,
					"l": 48.32480615982786
				},
				"belly": {
					"h": 202.91147823329084,
					"s": 24.70664452234711,
					"l": 88.15285983821377
				},
				"fin": {
					"h": 198.6325132381171,
					"s": 64.37499214755371,
					"l": 52.84808787936345
				},
				"pattern": {
					"h": 198.6325132381171,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "round",
			"tailLen": .16777304025786,
			"tailSpread": .45920986966229976,
			"pattern": "saddles",
			"patternCount": 2,
			"eyeU": .1663242458878085,
			"dorsal": "round",
			"dorsalEnd": .6987757823430002,
			"dorsalStart": .3710277140140533,
			"gills": 0,
			"pectoral": .3423494525905698,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": true,
			"bill": 0
		}
	},
	{
		"id": "shallows-4",
		"zone": "shallows",
		"length": 9,
		"speed": 12,
		"school": [3, 6],
		"weight": 17,
		"rest": [.1, .3],
		"genome": {
			"seed": 807554,
			"family": "torpedo",
			"manner": "glide",
			"variant": "guppy",
			"plan": "fish",
			"patternSeed": 798829317,
			"colors": {
				"base": {
					"h": 173,
					"s": 53,
					"l": 65
				},
				"belly": {
					"h": 163,
					"s": 53,
					"l": 86
				},
				"fin": {
					"h": 211,
					"s": 81,
					"l": 55
				},
				"pattern": {
					"h": 214,
					"s": 60,
					"l": 30
				},
				"eye": {
					"h": 43,
					"s": 48,
					"l": 88
				}
			},
			"tail": "fan",
			"tailLen": .6336143323220312,
			"tailSpread": 2.6546549656102436,
			"pattern": "spots",
			"patternCount": 5,
			"eyeU": .13840785195818173,
			"dorsal": "round",
			"dorsalEnd": .76,
			"dorsalStart": .48,
			"gills": 0,
			"pectoral": .46660236603813243,
			"pelvicLen": .78,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-5",
		"zone": "shallows",
		"length": 11,
		"speed": 5,
		"school": [1, 1],
		"weight": 4,
		"rest": [.3, .6],
		"genome": {
			"seed": 681795,
			"family": "longfin",
			"manner": "drift",
			"variant": "betta-wild-type",
			"plan": "fish",
			"patternSeed": 0xa0645d6,
			"colors": {
				"base": {
					"h": 268.70694316294976,
					"s": 40.84881005715579,
					"l": 54.90612002834678
				},
				"belly": {
					"h": 290.0270291529596,
					"s": 39,
					"l": 68
				},
				"fin": {
					"h": 275.250735622365,
					"s": 43,
					"l": 47.94694362767041
				},
				"pattern": {
					"h": 275.40711610764265,
					"s": 37,
					"l": 31.581604436039925
				},
				"eye": {
					"h": 43,
					"s": 43,
					"l": 87
				}
			},
			"tail": "round",
			"tailLen": .30571483579929914,
			"tailSpread": 1.2152299813739955,
			"pattern": "bands",
			"patternCount": 5,
			"eyeU": .1352776027051732,
			"dorsal": "round",
			"dorsalEnd": .78,
			"dorsalStart": .41,
			"gills": 0,
			"pectoral": .6006513923802412,
			"pelvicLen": 2.2611588614061473,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-6",
		"zone": "shallows",
		"length": 16,
		"speed": 7,
		"school": [1, 1],
		"weight": 1,
		"rest": [.15, .4],
		"genome": {
			"seed": 1,
			"family": "classic",
			"manner": "flap",
			"variant": "kite-ray",
			"plan": "ray",
			"patternSeed": 396342593,
			"colors": {
				"base": {
					"h": 32,
					"s": 48,
					"l": 56
				},
				"belly": {
					"h": 42,
					"s": 62,
					"l": 90
				},
				"fin": {
					"h": 178,
					"s": 34,
					"l": 54
				},
				"pattern": {
					"h": 222,
					"s": 46,
					"l": 40
				},
				"eye": {
					"h": 44.724840053357184,
					"s": 70,
					"l": 55
				}
			},
			"tail": "fan",
			"tailLen": .27711358467116953,
			"tailSpread": 1.0711915446445346,
			"pattern": "stripes",
			"patternCount": 2,
			"eyeU": .15392563357949257,
			"dorsal": "round",
			"dorsalEnd": .6373755845823325,
			"dorsalStart": .27222840176429597,
			"gills": 0,
			"pectoral": .4795556414872408,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-7",
		"zone": "shallows",
		"length": 17,
		"speed": 5,
		"school": [1, 2],
		"weight": 6,
		"rest": [.35, .65],
		"genome": {
			"seed": 745253,
			"family": "longfin",
			"manner": "hover",
			"variant": "flower-fish",
			"plan": "flowerfish",
			"patternSeed": 785155362,
			"colors": {
				"base": {
					"h": 146.18453864986077,
					"s": 27.427986138500273,
					"l": 64.65745816845447
				},
				"belly": {
					"h": 54.09914493188262,
					"s": 53.57444596593268,
					"l": 82.32949732081033
				},
				"fin": {
					"h": 132.05791097460315,
					"s": 28.10701827541925,
					"l": 53.07393103744835
				},
				"pattern": {
					"h": 327.3255563545972,
					"s": 53.122045271098614,
					"l": 66.46102718170732
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "veil",
			"tailLen": .7881886313902214,
			"tailSpread": 1.0538279275526292,
			"pattern": "spots",
			"patternCount": 11,
			"eyeU": .16212721556192264,
			"dorsal": "sail",
			"dorsalEnd": .7487300456827507,
			"dorsalStart": .20957258256152272,
			"gills": 0,
			"pectoral": .5879350960138254,
			"pelvicLen": 2.8125525526702404,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shallows-8",
		"zone": "shallows",
		"length": 10,
		"speed": 9,
		"school": [2, 4],
		"weight": 0,
		"rest": [.15, .4],
		"night": 6,
		"genome": {
			"seed": 127284,
			"family": "classic",
			"manner": "glide",
			"variant": "glowbelly",
			"plan": "fish",
			"patternSeed": 0xb09f387,
			"colors": {
				"base": {
					"h": 234.06789820455015,
					"s": 32.92178437113762,
					"l": 33.122333575971425
				},
				"belly": {
					"h": 69.21839096210897,
					"s": 70.17910509416834,
					"l": 78.35401255544275
				},
				"fin": {
					"h": 220.54437682032585,
					"s": 28.10391017002985,
					"l": 48.19605572335422
				},
				"pattern": {
					"h": 70.05933423526585,
					"s": 91.42601245781407,
					"l": 75.38472791807726
				},
				"eye": {
					"h": 52,
					"s": 60,
					"l": 80
				}
			},
			"tail": "fork",
			"tailLen": .2048216111259535,
			"tailSpread": .8950878667947837,
			"pattern": "spots",
			"patternCount": 5,
			"eyeU": .17,
			"dorsal": "round",
			"dorsalEnd": .66,
			"dorsalStart": .5,
			"gills": 0,
			"pectoral": .7679516889713704,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-0",
		"zone": "shelf",
		"length": 12,
		"speed": 11,
		"school": [4, 8],
		"weight": 40,
		"rest": [.1, .3],
		"genome": {
			"seed": 383823,
			"family": "classic",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 0xc20b774,
			"colors": {
				"base": {
					"h": 285.03737400635146,
					"s": 71.02509865444154,
					"l": 48.90844501601532
				},
				"belly": {
					"h": 293.28306134208106,
					"s": 32.25896656701368,
					"l": 85.09565269597806
				},
				"fin": {
					"h": 285.03737400635146,
					"s": 66.02509865444154,
					"l": 55.53115470940247
				},
				"pattern": {
					"h": 285.03737400635146,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "fan",
			"tailLen": .22973923856765033,
			"tailSpread": .9890981432981789,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .1356089463084936,
			"dorsal": "round",
			"dorsalEnd": .6395406610448845,
			"dorsalStart": .34697307184804227,
			"gills": 0,
			"pectoral": .5578838783036918,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-1",
		"zone": "shelf",
		"length": 14,
		"speed": 7,
		"school": [2, 4],
		"weight": 22,
		"rest": [.2, .5],
		"genome": {
			"seed": 172122,
			"family": "tall",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 562777001,
			"colors": {
				"base": {
					"h": 47.08955522882752,
					"s": 57.887832932174206,
					"l": 50.72966726124287
				},
				"belly": {
					"h": 55.17243371135555,
					"s": 15.472277071240724,
					"l": 91.97228011256084
				},
				"fin": {
					"h": 23.79297522851266,
					"s": 65.8286701911129,
					"l": 46.7953322888352
				},
				"pattern": {
					"h": 47.08955522882752,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 38.50543109886348,
					"s": 70,
					"l": 55
				}
			},
			"tail": "point",
			"tailLen": .14217052100226285,
			"tailSpread": .2582306029974591,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .18726391405332832,
			"dorsal": "sail",
			"dorsalEnd": .8213108025025576,
			"dorsalStart": .22404729111585767,
			"gills": 0,
			"pectoral": .32819700994295997,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-2",
		"zone": "shelf",
		"length": 15,
		"speed": 5,
		"school": [1, 2],
		"weight": 10,
		"rest": [.35, .65],
		"genome": {
			"seed": 801992,
			"family": "armoured",
			"manner": "stiff",
			"variant": null,
			"plan": "fish",
			"patternSeed": 639439061,
			"colors": {
				"base": {
					"h": 95.17894836957566,
					"s": 58.39806903130375,
					"l": 55.90585876442492
				},
				"belly": {
					"h": 94.7365708835423,
					"s": 16.871823131259536,
					"l": 91.60895083914511
				},
				"fin": {
					"h": 95.17894836957566,
					"s": 53.39806903130375,
					"l": 62.70847908221185
				},
				"pattern": {
					"h": 87.51870482112281,
					"s": 64.39806903130375,
					"l": 37.04735070466995
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "shark",
			"tailLen": .3330139880403876,
			"tailSpread": 1.459626709157601,
			"pattern": "spots",
			"patternCount": 11,
			"eyeU": .1682851017988287,
			"dorsal": "round",
			"dorsalEnd": .5239349472709001,
			"dorsalStart": .33682401926256716,
			"gills": 0,
			"pectoral": .8192109047016128,
			"pelvicLen": .9690607242751866,
			"streamers": 0,
			"whiskers": .48952622659562617,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-4",
		"zone": "shelf",
		"length": 22,
		"speed": 5,
		"school": [1, 1],
		"weight": 10,
		"rest": [.2, .45],
		"genome": {
			"seed": 379194,
			"family": "long",
			"manner": "eel",
			"variant": "eel",
			"plan": "fish",
			"patternSeed": 18914234,
			"colors": {
				"base": {
					"h": 49.307172757107764,
					"s": 32.60083355731331,
					"l": 29.843897327780724
				},
				"belly": {
					"h": 50.211807830724865,
					"s": 30.806392080849037,
					"l": 48.68505819328129
				},
				"fin": {
					"h": 41.928667972562835,
					"s": 42.858151484280825,
					"l": 26.702383496798575
				},
				"pattern": {
					"h": 177.85358983790502,
					"s": 60,
					"l": 50
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "point",
			"tailLen": .17032955925911664,
			"tailSpread": .53,
			"pattern": "none",
			"patternCount": 2,
			"eyeU": .095,
			"dorsal": "long",
			"dorsalEnd": 1,
			"dorsalStart": .2984260822623037,
			"gills": 0,
			"pectoral": .38880625379271805,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-5",
		"zone": "shelf",
		"length": 13,
		"speed": 3.5,
		"school": [1, 2],
		"weight": 4,
		"rest": [.45, .75],
		"genome": {
			"seed": 115352,
			"family": "long",
			"manner": "eel",
			"variant": "axolotl-wild-type",
			"plan": "fish",
			"patternSeed": 0xd36dc24,
			"colors": {
				"base": {
					"h": 64.88657317659818,
					"s": 25.523051811382174,
					"l": 40.03356359153986
				},
				"belly": {
					"h": 60,
					"s": 25.385139503981918,
					"l": 58.54558259388432
				},
				"fin": {
					"h": 63.937457234365866,
					"s": 22.263207798823714,
					"l": 33.03976548835635
				},
				"pattern": {
					"h": 64.14313460001722,
					"s": 29.708065442042425,
					"l": 24.230565501376987
				},
				"eye": {
					"h": 45,
					"s": 55,
					"l": 60
				}
			},
			"tail": "point",
			"tailLen": .16423458809731528,
			"tailSpread": 1.1408089410397224,
			"pattern": "spots",
			"patternCount": 8,
			"eyeU": .13,
			"dorsal": "long",
			"dorsalEnd": 1,
			"dorsalStart": .5241853357478976,
			"gills": 1.7956312357680873,
			"pectoral": .3607639720477164,
			"pelvicLen": 1.5814927878789604,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-6",
		"zone": "shelf",
		"length": 13,
		"speed": 4.5,
		"school": [1, 2],
		"weight": 1,
		"rest": [.35, .65],
		"genome": {
			"seed": 1,
			"family": "classic",
			"manner": "glide",
			"variant": "upside-down-catfish",
			"plan": "fish",
			"patternSeed": 396342593,
			"colors": {
				"base": {
					"h": 28,
					"s": 38,
					"l": 43
				},
				"belly": {
					"h": 42,
					"s": 50,
					"l": 88
				},
				"fin": {
					"h": 32,
					"s": 30,
					"l": 54
				},
				"pattern": {
					"h": 24,
					"s": 42,
					"l": 29
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "fork",
			"tailLen": .25,
			"tailSpread": 1.05,
			"pattern": "spots",
			"patternCount": 12,
			"eyeU": .17,
			"dorsal": "sail",
			"dorsalEnd": .46,
			"dorsalStart": .26,
			"gills": 0,
			"pectoral": .55,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 2.2,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-7",
		"zone": "shelf",
		"length": 15,
		"speed": 3.5,
		"school": [1, 2],
		"weight": 6,
		"rest": [.45, .7],
		"genome": {
			"seed": 701900,
			"family": "longfin",
			"manner": "hover",
			"variant": "kelp-seahorse",
			"plan": "seahorse",
			"patternSeed": 0x9e820f6,
			"colors": {
				"base": {
					"h": 72.26493636309169,
					"s": 41.676697335904464,
					"l": 39.50813767220825
				},
				"belly": {
					"h": 52.36344916000962,
					"s": 45.44682028563693,
					"l": 65.68054759409279
				},
				"fin": {
					"h": 64.44856478390284,
					"s": 44.782729209866375,
					"l": 53.633031831588596
				},
				"pattern": {
					"h": 76.5620694658719,
					"s": 41.04935111431405,
					"l": 42.09224285767414
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "veil",
			"tailLen": .7826290197204798,
			"tailSpread": .986492248007562,
			"pattern": "stripes",
			"patternCount": 2,
			"eyeU": .13509361847070978,
			"dorsal": "crown",
			"dorsalEnd": .7682905568927527,
			"dorsalStart": .21432094078511002,
			"gills": 0,
			"pectoral": .567134641658049,
			"pelvicLen": 2.882567936182022,
			"streamers": .3593847863050178,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "shelf-8",
		"zone": "shelf",
		"length": 18,
		"speed": 3.5,
		"school": [1, 1],
		"weight": 7,
		"rest": [.5, .75],
		"genome": {
			"seed": 774838,
			"family": "armoured",
			"manner": "scuttle",
			"variant": "stone-crab",
			"plan": "crab",
			"patternSeed": 70181461,
			"colors": {
				"base": {
					"h": 200.82889514160343,
					"s": 15.733283226145431,
					"l": 52.548310064012185
				},
				"belly": {
					"h": 31.591512192040682,
					"s": 57.05910687055439,
					"l": 70.94888341473415
				},
				"fin": {
					"h": 8.780172610655427,
					"s": 47.76245456095785,
					"l": 57.47043029475026
				},
				"pattern": {
					"h": 82.0167762809433,
					"s": 31.7145268288441,
					"l": 52.2710114705842
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "shark",
			"tailLen": .3234831024892628,
			"tailSpread": 1.2029033778235316,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .1665227917442098,
			"dorsal": "spiky",
			"dorsalEnd": .5569241028092802,
			"dorsalStart": .31021785564254967,
			"gills": 0,
			"pectoral": .8429693633690476,
			"pelvicLen": .9414631309919059,
			"streamers": 0,
			"whiskers": .4032007323345169,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-0",
		"zone": "dropoff",
		"length": 16,
		"speed": 16,
		"school": [3, 6],
		"weight": 40,
		"rest": [.05, .2],
		"genome": {
			"seed": 100388,
			"family": "torpedo",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 583788730,
			"colors": {
				"base": {
					"h": 201.74832744989544,
					"s": 70.03891410212964,
					"l": 53.9559644209221
				},
				"belly": {
					"h": 205.51979003590532,
					"s": 30.883347971987043,
					"l": 91.7709182118997
				},
				"fin": {
					"h": 201.74832744989544,
					"s": 65.03891410212964,
					"l": 60.36510746460408
				},
				"pattern": {
					"h": 202.71197983715683,
					"s": 76.03891410212964,
					"l": 26.395520822610706
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "lunate",
			"tailLen": .42147588351368903,
			"tailSpread": 1.621950075402856,
			"pattern": "spots",
			"patternCount": 10,
			"eyeU": .1589878076245077,
			"dorsal": "round",
			"dorsalEnd": .5133970847702585,
			"dorsalStart": .329952774150297,
			"gills": 0,
			"pectoral": .679454293352319,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-1",
		"zone": "dropoff",
		"length": 13,
		"speed": 5,
		"school": [1, 2],
		"weight": 10,
		"rest": [.35, .65],
		"genome": {
			"seed": 869035,
			"family": "puffer",
			"manner": "paddle",
			"variant": null,
			"plan": "fish",
			"patternSeed": 51409483,
			"colors": {
				"base": {
					"h": 212.08868167363107,
					"s": 11.643579248804599,
					"l": 64.5130716864951
				},
				"belly": {
					"h": 226.4720375079196,
					"s": 5.747748560177481,
					"l": 88.7792088012211
				},
				"fin": {
					"h": 212.08868167363107,
					"s": 6.643579248804599,
					"l": 69.38156447047368
				},
				"pattern": {
					"h": 219.50283696316183,
					"s": 17.6435792488046,
					"l": 39.6297393552959
				},
				"eye": {
					"h": 50.18196198856458,
					"s": 70,
					"l": 55
				}
			},
			"tail": "round",
			"tailLen": .07070346655324102,
			"tailSpread": .32121622696518903,
			"pattern": "stripes",
			"patternCount": 2,
			"eyeU": .21201459458563476,
			"dorsal": "round",
			"dorsalEnd": .8156437779963016,
			"dorsalStart": .6229835356771946,
			"gills": 0,
			"pectoral": .31489747352898123,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-2",
		"zone": "dropoff",
		"length": 17,
		"speed": 6,
		"school": [1, 3],
		"weight": 10,
		"rest": [.25, .55],
		"genome": {
			"seed": 447348,
			"family": "longfin",
			"manner": "drift",
			"variant": null,
			"plan": "fish",
			"patternSeed": 272376695,
			"colors": {
				"base": {
					"h": 353.6438100486994,
					"s": 70.42851425078698,
					"l": 58.029098868370056
				},
				"belly": {
					"h": 355.73291431809776,
					"s": 29.74597865010063,
					"l": 90.88922712486237
				},
				"fin": {
					"h": 353.6438100486994,
					"s": 65.42851425078698,
					"l": 65.37849379889667
				},
				"pattern": {
					"h": 162.5563461780548,
					"s": 60,
					"l": 50
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "veil",
			"tailLen": .9513806580333038,
			"tailSpread": 1.0812613448943011,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .16121308062691242,
			"dorsal": "crown",
			"dorsalEnd": .7613854918209836,
			"dorsalStart": .2390764167904854,
			"gills": 0,
			"pectoral": .511340155347716,
			"pelvicLen": 2.8646972513571383,
			"streamers": .3024107781222556,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-3",
		"zone": "dropoff",
		"length": 22,
		"speed": 5,
		"school": [1, 2],
		"weight": 4,
		"rest": [.2, .5],
		"genome": {
			"seed": 485372,
			"family": "ribbon",
			"manner": "silk",
			"variant": null,
			"plan": "fish",
			"patternSeed": 0x6fe6dfd,
			"colors": {
				"base": {
					"h": 202.50266045331955,
					"s": 21.41532425582409,
					"l": 67.72170480247587
				},
				"belly": {
					"h": 197.54768185433932,
					"s": 8.465747483008172,
					"l": 91.49990198132582
				},
				"fin": {
					"h": 234.83286409871653,
					"s": 29.697585851419717,
					"l": 67.01348989736289
				},
				"pattern": {
					"h": 7.71276855841279,
					"s": 60,
					"l": 50
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "thread",
			"tailLen": .35597339107724835,
			"tailSpread": 1,
			"pattern": "patches",
			"patternCount": 2,
			"eyeU": .07063289837213232,
			"dorsal": "ribbon",
			"dorsalEnd": .8751781805977225,
			"dorsalStart": .09897539325756953,
			"gills": 0,
			"pectoral": .7542961932485923,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-4",
		"zone": "dropoff",
		"length": 15,
		"speed": 2.5,
		"school": [2, 4],
		"weight": 28,
		"rest": [.45, .8],
		"genome": {
			"seed": 758470,
			"family": "round",
			"manner": "pulse",
			"variant": "jellyfish",
			"plan": "jelly",
			"patternSeed": 905956207,
			"colors": {
				"base": {
					"h": 213.5503951460123,
					"s": 69.82868412602693,
					"l": 59.105482197133824
				},
				"belly": {
					"h": 37.71434995951131,
					"s": 60.24714289326221,
					"l": 87.55486012925394
				},
				"fin": {
					"h": 285.275587502867,
					"s": 66.3825199729763,
					"l": 70.18344473373145
				},
				"pattern": {
					"h": 218.24862264469266,
					"s": 61.171925984323025,
					"l": 61.63296158029698
				},
				"eye": {
					"h": 45.31265401188284,
					"s": 70,
					"l": 55
				}
			},
			"tail": "round",
			"tailLen": .15527129722759128,
			"tailSpread": .5473491022828967,
			"pattern": "spots",
			"patternCount": 15,
			"eyeU": .16003326493315398,
			"dorsal": "round",
			"dorsalEnd": .6697763508884237,
			"dorsalStart": .37442069409880785,
			"gills": 0,
			"pectoral": .384314650548622,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": true,
			"bill": 0
		}
	},
	{
		"id": "dropoff-5",
		"zone": "dropoff",
		"length": 22,
		"speed": 6,
		"school": [1, 1],
		"weight": 1,
		"rest": [.2, .45],
		"genome": {
			"seed": 1,
			"family": "long",
			"manner": "eel",
			"variant": "zipper-eel",
			"plan": "fish",
			"patternSeed": 396342593,
			"colors": {
				"base": {
					"h": 192,
					"s": 42,
					"l": 30
				},
				"belly": {
					"h": 44,
					"s": 45,
					"l": 78
				},
				"fin": {
					"h": 40,
					"s": 62,
					"l": 52
				},
				"pattern": {
					"h": 192,
					"s": 45,
					"l": 22
				},
				"eye": {
					"h": 225,
					"s": 30,
					"l": 12
				}
			},
			"tail": "point",
			"tailLen": .16,
			"tailSpread": .6,
			"pattern": "none",
			"patternCount": 2,
			"eyeU": .085,
			"dorsal": "comb",
			"dorsalEnd": .62,
			"dorsalStart": .15,
			"gills": 0,
			"pectoral": .45,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "dropoff-6",
		"zone": "dropoff",
		"length": 17,
		"speed": 4.5,
		"school": [1, 2],
		"weight": 7,
		"rest": [.3, .6],
		"genome": {
			"seed": 795447,
			"family": "armoured",
			"manner": "hover",
			"variant": "lemon-boxfish",
			"plan": "boxfish",
			"patternSeed": 516843047,
			"colors": {
				"base": {
					"h": 45.445277743274346,
					"s": 95.02429635124281,
					"l": 71.92341335350648
				},
				"belly": {
					"h": 35.623374168761075,
					"s": 72.25959262647666,
					"l": 57.244956919923425
				},
				"fin": {
					"h": 46.263277967693284,
					"s": 83.75727035850286,
					"l": 69.41329847974703
				},
				"pattern": {
					"h": 30.15599233424291,
					"s": 40.60607660096139,
					"l": 44.07380685349926
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "shark",
			"tailLen": .3377255822718144,
			"tailSpread": 1.264026362565346,
			"pattern": "saddles",
			"patternCount": 4,
			"eyeU": .15889675886835902,
			"dorsal": "spiky",
			"dorsalEnd": .5049545451626182,
			"dorsalStart": .30830561290495095,
			"gills": 0,
			"pectoral": .8240007435437292,
			"pelvicLen": .8980685317423195,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "deep-0",
		"zone": "deep",
		"length": 34,
		"speed": 6,
		"school": [1, 1],
		"weight": 34,
		"rest": [.15, .4],
		"genome": {
			"seed": 387289,
			"family": "long",
			"manner": "eel",
			"variant": null,
			"plan": "fish",
			"patternSeed": 887261978,
			"colors": {
				"base": {
					"h": 205.44739603996277,
					"s": 19.90221752040088,
					"l": 59.5835375492461
				},
				"belly": {
					"h": 214.96560766361654,
					"s": 6.066786286639062,
					"l": 84.90944036026485
				},
				"fin": {
					"h": 189.14960564812645,
					"s": 22.285653092665598,
					"l": 65.23362777754664
				},
				"pattern": {
					"h": 211.23321133852005,
					"s": 25.90221752040088,
					"l": 41.104769272729754
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "point",
			"tailLen": .10285855777561666,
			"tailSpread": 1.001705181482248,
			"pattern": "stripes",
			"patternCount": 3,
			"eyeU": .12863948456011712,
			"dorsal": "long",
			"dorsalEnd": 1,
			"dorsalStart": .20828561873640866,
			"gills": 0,
			"pectoral": 1.0486252753203735,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 1.5397740034386516,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "deep-1",
		"zone": "deep",
		"length": 24,
		"speed": 4,
		"school": [1, 1],
		"weight": 28,
		"rest": [.35, .65],
		"genome": {
			"seed": 41979,
			"family": "round",
			"manner": "paddle",
			"variant": null,
			"plan": "fish",
			"patternSeed": 25387703,
			"colors": {
				"base": {
					"h": 212.11711623705924,
					"s": 20.99438957637176,
					"l": 64.73214531224221
				},
				"belly": {
					"h": 212.5783909810707,
					"s": 5.749033701702531,
					"l": 87.3001180300489
				},
				"fin": {
					"h": 238.91169098205864,
					"s": 17.758684874279425,
					"l": 64.17584350705147
				},
				"pattern": {
					"h": 204.5265732165426,
					"s": 26.99438957637176,
					"l": 38.722587693016976
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "round",
			"tailLen": .17150448436639273,
			"tailSpread": .49518829388543967,
			"pattern": "stripes",
			"patternCount": 3,
			"eyeU": .14202365474542603,
			"dorsal": "round",
			"dorsalEnd": .7365937924943864,
			"dorsalStart": .39293948546983304,
			"gills": 0,
			"pectoral": .39398616839200257,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": true,
			"bill": 0
		}
	},
	{
		"id": "deep-2",
		"zone": "deep",
		"length": 30,
		"speed": 5,
		"school": [1, 2],
		"weight": 17,
		"rest": [.2, .5],
		"genome": {
			"seed": 624290,
			"family": "ribbon",
			"manner": "silk",
			"variant": null,
			"plan": "fish",
			"patternSeed": 39960095,
			"colors": {
				"base": {
					"h": 194.36081934720278,
					"s": 9.915951979812235,
					"l": 59.31388413300738
				},
				"belly": {
					"h": 198.28816150780767,
					"s": 3.5073087381123904,
					"l": 84.86501563643105
				},
				"fin": {
					"h": 2.119415062479675,
					"s": 51.706649124156684,
					"l": 57.78312360588461
				},
				"pattern": {
					"h": 193.725217346102,
					"s": 15.915951979812235,
					"l": 36.526786336209625
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "thread",
			"tailLen": .6021769886647816,
			"tailSpread": 1,
			"pattern": "patches",
			"patternCount": 2,
			"eyeU": .07120670558186248,
			"dorsal": "ribbon",
			"dorsalEnd": .9053607041575015,
			"dorsalStart": .08683526596520097,
			"gills": 0,
			"pectoral": .8510159071302041,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "deep-3",
		"zone": "deep",
		"length": 26,
		"speed": 4,
		"school": [1, 1],
		"weight": 10,
		"rest": [.3, .6],
		"genome": {
			"seed": 349364,
			"family": "longfin",
			"manner": "drift",
			"variant": null,
			"plan": "fish",
			"patternSeed": 467114663,
			"colors": {
				"base": {
					"h": 225.30617523938417,
					"s": 9.226792129687965,
					"l": 61.45467810193077
				},
				"belly": {
					"h": 235.9027353185229,
					"s": 3.0461009754660258,
					"l": 87.8018315252848
				},
				"fin": {
					"h": 26.563420528545976,
					"s": 59.310257628094405,
					"l": 59.271969659253955
				},
				"pattern": {
					"h": 226.90827067568898,
					"s": 15.226792129687965,
					"l": 36.228795579168946
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "veil",
			"tailLen": .9051650236768183,
			"tailSpread": 1.0543035094626247,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .14885893231956288,
			"dorsal": "crown",
			"dorsalEnd": .7176189799420536,
			"dorsalStart": .2086601344123483,
			"gills": 0,
			"pectoral": .513557361625135,
			"pelvicLen": 3.0502595405466857,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "deep-4",
		"zone": "deep",
		"length": 26,
		"speed": 3.5,
		"school": [1, 1],
		"weight": 4,
		"rest": [.4, .7],
		"genome": {
			"seed": 29667,
			"family": "round",
			"manner": "paddle",
			"variant": "anglerfish",
			"plan": "fish",
			"patternSeed": 71479749,
			"colors": {
				"base": {
					"h": 220.98606551252306,
					"s": 42,
					"l": 29.88554445374757
				},
				"belly": {
					"h": 205.3793703969568,
					"s": 61,
					"l": 43
				},
				"fin": {
					"h": 219,
					"s": 52,
					"l": 37
				},
				"pattern": {
					"h": 200,
					"s": 63,
					"l": 42
				},
				"eye": {
					"h": 193,
					"s": 70,
					"l": 68
				}
			},
			"tail": "fan",
			"tailLen": .2686520224506967,
			"tailSpread": .621205418787431,
			"pattern": "spots",
			"patternCount": 4,
			"eyeU": .26,
			"dorsal": "sail",
			"dorsalEnd": .83,
			"dorsalStart": .49,
			"gills": 0,
			"pectoral": .44,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": true,
			"bill": 0,
			"lureHue": 188
		}
	},
	{
		"id": "deep-5",
		"zone": "deep",
		"length": 22,
		"speed": 3.5,
		"school": [1, 1],
		"weight": 1,
		"rest": [.4, .7],
		"genome": {
			"seed": 1,
			"family": "round",
			"manner": "paddle",
			"variant": "candlejaw",
			"plan": "fish",
			"patternSeed": 396342593,
			"colors": {
				"base": {
					"h": 262,
					"s": 26,
					"l": 33
				},
				"belly": {
					"h": 285,
					"s": 24,
					"l": 52
				},
				"fin": {
					"h": 270,
					"s": 26,
					"l": 42
				},
				"pattern": {
					"h": 262,
					"s": 30,
					"l": 24
				},
				"eye": {
					"h": 40,
					"s": 80,
					"l": 60
				}
			},
			"tail": "fan",
			"tailLen": .2,
			"tailSpread": .55,
			"pattern": "none",
			"patternCount": 2,
			"eyeU": .25,
			"dorsal": "round",
			"dorsalEnd": .78,
			"dorsalStart": .5,
			"gills": 0,
			"pectoral": .36,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": true,
			"bill": 0
		}
	},
	{
		"id": "deep-6",
		"zone": "deep",
		"length": 24,
		"speed": 4.5,
		"school": [1, 1],
		"weight": 0,
		"rest": [.3, .6],
		"night": 5,
		"genome": {
			"seed": 778542,
			"family": "tall",
			"manner": "glide",
			"variant": "moonfish",
			"plan": "fish",
			"patternSeed": 938756908,
			"colors": {
				"base": {
					"h": 46.8873445186764,
					"s": 34.73049186356366,
					"l": 81.78478878643364
				},
				"belly": {
					"h": 53.79238942125812,
					"s": 51.711700106970966,
					"l": 92.43859091680497
				},
				"fin": {
					"h": 216.48106092587113,
					"s": 33.739967580884695,
					"l": 73.27992425649427
				},
				"pattern": {
					"h": 45.82241038233042,
					"s": 17.832111072726548,
					"l": 63.38978942297399
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "lunate",
			"tailLen": .2474542869045399,
			"tailSpread": .9346077006775886,
			"pattern": "spots",
			"patternCount": 6,
			"eyeU": .2,
			"dorsal": "sail",
			"dorsalEnd": .7,
			"dorsalStart": .28,
			"gills": 0,
			"pectoral": .40680357108823956,
			"pelvicLen": 1.3458624351304023,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "deep-7",
		"zone": "deep",
		"length": 22,
		"speed": 7,
		"school": [1, 2],
		"weight": 6,
		"rest": [.25, .55],
		"genome": {
			"seed": 871435,
			"family": "torpedo",
			"manner": "jet",
			"variant": "squid",
			"plan": "squid",
			"patternSeed": 645525681,
			"colors": {
				"base": {
					"h": 356.32265317160636,
					"s": 61.287624672055244,
					"l": 62.65442146733403
				},
				"belly": {
					"h": 36.021902174688876,
					"s": 63.24713254254311,
					"l": 89.96997998352163
				},
				"fin": {
					"h": 358.6155753713101,
					"s": 71.68145473953336,
					"l": 70.48599305097014
				},
				"pattern": {
					"h": 338.42962444061413,
					"s": 54.032113218680024,
					"l": 41.28488438203931
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "fork",
			"tailLen": .2665219342336059,
			"tailSpread": 1.7193370203487577,
			"pattern": "none",
			"patternCount": 0,
			"eyeU": .14432941007660702,
			"dorsal": "spiky",
			"dorsalEnd": .5262791054323316,
			"dorsalStart": .32254894650541244,
			"gills": 0,
			"pectoral": .6077960827504285,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-0",
		"zone": "reef",
		"length": 13,
		"speed": 10,
		"school": [3, 6],
		"weight": 40,
		"rest": [.1, .35],
		"genome": {
			"seed": 492445,
			"family": "classic",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 0x7aa38fa,
			"colors": {
				"base": {
					"h": 206.33761496515945,
					"s": 63.15567170851864,
					"l": 50.3690476519987
				},
				"belly": {
					"h": 200.12687237467617,
					"s": 29.522513307803134,
					"l": 91.66812380659394
				},
				"fin": {
					"h": 206.33761496515945,
					"s": 58.15567170851864,
					"l": 56.22852707374841
				},
				"pattern": {
					"h": 207.31257808255032,
					"s": 69.15567170851864,
					"l": 25.85642593400553
				},
				"eye": {
					"h": 48.29055499564856,
					"s": 70,
					"l": 55
				}
			},
			"tail": "fan",
			"tailLen": .24216886966861786,
			"tailSpread": 1.2373178138048389,
			"pattern": "bands",
			"patternCount": 3,
			"eyeU": .1870003932574764,
			"dorsal": "round",
			"dorsalEnd": .7437706455239095,
			"dorsalStart": .2641494910279289,
			"gills": 0,
			"pectoral": .5410906916786917,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 1.9821616996778175,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-1",
		"zone": "reef",
		"length": 15,
		"speed": 6,
		"school": [2, 2],
		"weight": 28,
		"rest": [.25, .55],
		"genome": {
			"seed": 589340,
			"family": "tall",
			"manner": "glide",
			"variant": null,
			"plan": "fish",
			"patternSeed": 812055453,
			"colors": {
				"base": {
					"h": 322.84106002072804,
					"s": 64.48012886778452,
					"l": 61.844712786376476
				},
				"belly": {
					"h": 313.4662081452552,
					"s": 27.704496815346168,
					"l": 88.07287122728303
				},
				"fin": {
					"h": 129.6391916263383,
					"s": 52.341695269569755,
					"l": 62.365479696542025
				},
				"pattern": {
					"h": 322.84106002072804,
					"s": 20,
					"l": 92
				},
				"eye": {
					"h": 230,
					"s": 25,
					"l": 12
				}
			},
			"tail": "round",
			"tailLen": .23342329446226356,
			"tailSpread": .5703438128111884,
			"pattern": "bands",
			"patternCount": 4,
			"eyeU": .14921753937611357,
			"dorsal": "round",
			"dorsalEnd": .7247891296981833,
			"dorsalStart": .24173692129552365,
			"gills": 0,
			"pectoral": .3504541250760667,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-2",
		"zone": "reef",
		"length": 18,
		"speed": 6,
		"school": [1, 3],
		"weight": 17,
		"rest": [.2, .5],
		"genome": {
			"seed": 175504,
			"family": "classic",
			"manner": "glide",
			"variant": "parrotfish",
			"plan": "fish",
			"patternSeed": 0x93cff6a,
			"colors": {
				"base": {
					"h": 198,
					"s": 62,
					"l": 54
				},
				"belly": {
					"h": 186,
					"s": 55,
					"l": 78
				},
				"fin": {
					"h": 28,
					"s": 82,
					"l": 62
				},
				"pattern": {
					"h": 46,
					"s": 85,
					"l": 62
				},
				"eye": {
					"h": 48,
					"s": 70,
					"l": 70
				}
			},
			"tail": "lunate",
			"tailLen": .20794293604325503,
			"tailSpread": 1.030989957973361,
			"pattern": "patches",
			"patternCount": 2,
			"eyeU": .16272737378254534,
			"dorsal": "long",
			"dorsalEnd": .8,
			"dorsalStart": .26,
			"gills": 0,
			"pectoral": .4233345258515328,
			"pelvicLen": 1,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-3",
		"zone": "reef",
		"length": 15,
		"speed": 3,
		"school": [1, 1],
		"weight": 10,
		"rest": [.45, .75],
		"genome": {
			"seed": 726310,
			"family": "longfin",
			"manner": "hover",
			"variant": "lionfish",
			"plan": "fish",
			"patternSeed": 769129703,
			"colors": {
				"base": {
					"h": 32,
					"s": 58,
					"l": 88
				},
				"belly": {
					"h": 38,
					"s": 56,
					"l": 93
				},
				"fin": {
					"h": 354,
					"s": 56,
					"l": 74
				},
				"pattern": {
					"h": 10,
					"s": 64,
					"l": 42
				},
				"eye": {
					"h": 40,
					"s": 60,
					"l": 70
				}
			},
			"tail": "fan",
			"tailLen": .30288921506144106,
			"tailSpread": .9933855385752395,
			"pattern": "bands",
			"patternCount": 5,
			"eyeU": .1542927698837593,
			"dorsal": "comb",
			"dorsalEnd": .66,
			"dorsalStart": .2,
			"gills": 0,
			"pectoral": 1.1056713996920735,
			"pelvicLen": 2.3189204892609268,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-4",
		"zone": "reef",
		"length": 40,
		"speed": 8,
		"school": [1, 1],
		"weight": 4,
		"rest": [.05, .2],
		"genome": {
			"seed": 493913,
			"family": "torpedo",
			"manner": "glide",
			"variant": "reef-shark",
			"plan": "fish",
			"patternSeed": 450644996,
			"colors": {
				"base": {
					"h": 206.08507057279348,
					"s": 19.159705700352788,
					"l": 45.88334649428725
				},
				"belly": {
					"h": 200,
					"s": 14.291697824373841,
					"l": 92.32019283110276
				},
				"fin": {
					"h": 209.02609882177785,
					"s": 18.629309277050197,
					"l": 39.01192592456937
				},
				"pattern": {
					"h": 210,
					"s": 18,
					"l": 32
				},
				"eye": {
					"h": 220,
					"s": 25,
					"l": 10
				}
			},
			"tail": "sickle",
			"tailLen": .3605066977720707,
			"tailSpread": 1.314001817747485,
			"pattern": "none",
			"patternCount": 2,
			"eyeU": .17716172884916886,
			"dorsal": "sail",
			"dorsalEnd": .52,
			"dorsalStart": .3,
			"gills": 0,
			"pectoral": .9775838737143203,
			"pelvicLen": .5,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": 0
		}
	},
	{
		"id": "reef-5",
		"zone": "reef",
		"length": 34,
		"speed": 14,
		"school": [1, 1],
		"weight": 1,
		"rest": [.05, .2],
		"genome": {
			"seed": 1,
			"family": "torpedo",
			"manner": "glide",
			"variant": "sailfish",
			"plan": "fish",
			"patternSeed": 396342593,
			"colors": {
				"base": {
					"h": 226,
					"s": 50,
					"l": 28
				},
				"belly": {
					"h": 204,
					"s": 22,
					"l": 84
				},
				"fin": {
					"h": 212,
					"s": 78,
					"l": 56
				},
				"pattern": {
					"h": 194,
					"s": 70,
					"l": 74
				},
				"eye": {
					"h": 224,
					"s": 40,
					"l": 12
				}
			},
			"tail": "lunate",
			"tailLen": .3,
			"tailSpread": 2,
			"pattern": "spots",
			"patternCount": 9,
			"eyeU": .1,
			"dorsal": "sail",
			"dorsalEnd": .74,
			"dorsalStart": .1,
			"gills": 0,
			"pectoral": .6,
			"pelvicLen": 2.2,
			"streamers": 0,
			"whiskers": 0,
			"lure": false,
			"bill": .26
		}
	}
];
// switched/src/cast.ts
const base = species.find((s) => s.id === "dropoff-2");
({ ...base }), { ...base.genome }, hsl(23, 98, 58), hsl(9, 94, 55), hsl(45, 98, 82), hsl(46, 90, 93), hsl(224, 52, 16);
const { long: HALF, reach: REACH, squash: SQUASH } = SHARK;
// switched/src/knock.ts
/** The least speed that has to be lost at once to be felt, and how much is as hard as it gets. */
const LEAST = 30;
const HARD = 150;
/** Seconds it has to be clear of the bank before it can run into it again. */
const CLEAR = .2;
/** How far it slides along the reef from one grain of it to the next. */
const GRAIN = 6;
/** Running into a bank or the reef, which happens once, and scraping along it afterwards. */
var Knock = class {
	/** How hard it was this step, 0 to 1, and which way the bank is, from the left (-1) to the right (1). */
	k = 0;
	side = 0;
	/** It slid over a grain of it this step. */
	scrapes = false;
	slid = 0;
	clear = CLEAR;
	/** What speed the bank took away in this step, and how much is left. */
	tick(dt, x, y, speed) {
		const lost = Math.hypot(x, y);
		this.k = lost >= LEAST && this.clear >= CLEAR ? lerp$1(.4, 1, clamp$1(lost / HARD)) : 0;
		this.side = lost ? .8 * x / lost : 0;
		this.slid = lost > 1 ? this.slid + speed * dt : 0;
		this.scrapes = !this.k && this.slid >= GRAIN;
		if (this.scrapes) this.slid -= GRAIN;
		this.clear = lost > 1 ? 0 : this.clear + dt;
	}
};
const DARK = hex("#a8561e");
const GOLD = hex("#ffc83c");
const PALE = hex("#fff6b8");
/** Warm light a golden fish throws after dark. */
const GOLD_HALO = {
	rgb: [
		1,
		.82,
		.25
	],
	r: 22,
	k: .5
};
const GLEAM = lit(ink("#fff6b8"));
const GLINT = lit(ink("#ffc83c"));
const RIM = lit(ink("#b86218"));
/** Tone ramp from glint (0) down to bottom edge (6): thin fish keep bright gold bodies with a warm amber edge that reads over both dark sea and pale sand. */
const SLOT = [
	1,
	.86,
	.72,
	.56,
	.4,
	.26,
	.12,
	.12
];
const THIN_SLOT = [
	1,
	.95,
	.88,
	.78,
	.66,
	.48,
	.28,
	.28
];
const isMouthful = (f, eater) => f.above.len < eater && f.above.len >= eater * .7;
/** Slender fish such as eels and ribbons have few pixels across their width, so their gold needs extra brightness and gleam. */
const isThin = (a) => a.wide < a.len * .55;
const gilt = /* @__PURE__ */ new WeakMap();
/** The same fish in gold: bright enough to read at a glance even on dark or slender species. */
function golden(a) {
	let to = gilt.get(a);
	if (!to) {
		const thin = isThin(a), slots = thin ? THIN_SLOT : SLOT;
		const tones = a.tones.map((c, i) => {
			const m = Math.floor(i / 8), t = i % 8;
			if (m === MAT.eye || m === MAT.white || m === MAT.black || m === MAT.glow || m === MAT.heart) return c;
			const l = toLab(rgbOf(c))[0];
			const u = clamp$1(lerp$1(slots[t], clamp$1((l - .18) / .72), thin ? .15 : .3));
			const gold = u < .5 ? mix(DARK, GOLD, u * 2) : mix(GOLD, PALE, u * 2 - 1);
			return (pack(mix(rgbOf(c), gold, thin ? .95 : .88)) & 0xffffff | c & 0xff000000) >>> 0;
		});
		gilt.set(a, to = {
			...a,
			tones
		});
	}
	return to;
}
/** A subtle golden shimmer around a thin mouthful (eels, ribbons) so it catches the eye as clearly as a broader fish. */
function drawThinGleam(v, f, deep, t) {
	const { x, y, h, above, seed } = f, c = Math.cos(h), s = Math.sin(h), half = above.len * .46;
	const count = Math.max(5, Math.round(above.len / 4));
	for (let i = 0; i < count; i++) {
		const pulse = Math.sin(t * 5.2 + seed * .13 + i * 2.1);
		if (pulse < -.2) continue;
		const along = lerp$1(-half, half, (i + .5) / count);
		const side = (i & 1 ? 1 : -1) * (2.6 + 1.6 * hash(seed, i + 7) + Math.sin(t * 3 + i) * .7);
		const gx = x + c * along - s * side, gy = y + s * along + c * side;
		v.under(gx, gy, pulse > .4 ? GLEAM : GLINT, deep);
		v.under(gx, gy + 1, RIM, deep);
		if (pulse > .55) v.under(gx + 1, gy, GLINT, deep);
	}
}
// switched/src/landmarks.ts
/** A ramp's tone, held to its ends. */
const tone = (r, i) => r[Math.max(0, Math.min(r.length - 1, Math.round(i)))];
function boardsUp(s, x, y, w, h, r, base, seed, wide = 6) {
	const d = dice(seed);
	let i = 0;
	while (i < w) {
		const bw = Math.min(w - i, wide + Math.floor(d() * 3) - 1), u = d(), t = base + (u < .22 ? -1 : u > .82 ? 1 : 0);
		for (let k = 0; k < bw; k++) for (let j = 0; j < h; j++) put(s, x + i + k, y + j, tone(r, k === bw - 1 && i + bw < w ? base - 2 : k === 0 && t >= base ? t + (j < h * .7 ? 1 : 0) : t));
		for (let g = 0; g < Math.ceil(h / 14); g++) if (bw > 3 && d() < .75) {
			const gx = x + i + 1 + Math.floor(d() * (bw - 3)), gy = y + Math.floor(d() * Math.max(1, h - 6)), len = 3 + Math.floor(d() * 5);
			for (let j = 0; j < len && gy + j < y + h; j++) put(s, gx, gy + j, tone(r, t - 1));
		}
		if (bw > 3 && h > 9) {
			put(s, x + i + (bw >> 1), y + 1, tone(r, base - 2));
			put(s, x + i + (bw >> 1), y + h - 2, tone(r, base - 2));
		}
		i += bw;
	}
}
/** A smooth curve through [at, value] points, straight outside them. */
function curve(points) {
	return (v) => {
		if (v <= points[0][0]) return points[0][1];
		for (let i = 1; i < points.length; i++) {
			const [a, p] = points[i - 1], [b, q] = points[i];
			if (v <= b) return p + (q - p) * (v - a) / (b - a);
		}
		return points[points.length - 1][1];
	};
}
const R = P.rock;
function lighthouse() {
	const s = sprite(42, 92, 21, 87, { box: {
		x0: 8,
		x1: 33,
		depth: 18,
		height: 78,
		eave: 8,
		pitch: .1
	} }), C = P.cream, cx = 20.5;
	const wide = curve([
		[30, 9.2],
		[36, 9.6],
		[60, 11.2],
		[80, 13],
		[88, 14.4]
	]);
	for (let y = 30; y < 90; y++) for (let x = 0; x < 42; x++) {
		const h = wide(y), u = (x - cx) / h;
		if (Math.abs(u) > 1 || y > 87 - 3.4 * u * u + 2) continue;
		const curveY = y + 3.2 * u * u, red = curveY > 50 && curveY < 65, course = Math.floor(curveY / 5), brick = Math.floor(curveY % 5) === 0 && Math.floor((u + 2) * 5 + course * .5) % 4 === 0;
		const t = red ? P.red : C;
		put(s, x, y, tone(t, (u < -.72 ? red ? 3 : 3 : u < .1 ? red ? 3 : 4 : u < .5 ? red ? 2 : 3 : u < .8 ? red ? 2 : 2 : 1) + (red && u > -.72 && u < -.3 ? 1 : 0) - (brick ? 1 : 0) - (y < 34 ? 1 : 0)));
	}
	ellipse(cx, 29.5, 13.4, 4.2, (x, y, _u, v) => {
		put(s, x, y + 2, v > .1 ? R[1] : R[2]);
	});
	ellipse(cx, 29.5, 13.4, 4.2, (x, y, u, v) => put(s, x, y, Math.hypot(u, v) > .84 ? R[v < 0 ? 3 : 5] : R[u < 0 ? 4 : 3]));
	for (let y = 13; y < 30; y++) for (let x = 0; x < 42; x++) {
		const u = (x - cx) / 7.4;
		if (Math.abs(u) > 1 || y > 30 - 2 * u * u) continue;
		const bar = [
			-.82,
			-.28,
			.28,
			.82
		].some((b) => Math.abs(u - b) < .08);
		put(s, x, y, !(y > 14 && y < 26) ? tone(P.red, u < -.4 ? 3 : u < .4 ? 2 : 1) : bar ? R[1] : lit(P.lamp[Math.hypot(u * 1.2, (y - 20) / 7) < .5 ? 3 : u > .6 ? 1 : 2]));
	}
	for (let y = 3; y < 14; y++) {
		const h = 9.4 * Math.sqrt(Math.max(0, 1 - ((13 - y) / 10.4) ** 2));
		for (let x = Math.ceil(cx - h); x <= Math.floor(cx + h); x++) {
			const u = (x - cx) / 9.4;
			put(s, x, y, tone(P.red, y === 13 ? 1 : u + (y - 6) * .06 < -.35 ? 4 : u < .2 ? 3 : u < .6 ? 2 : 1));
		}
	}
	rect(s, 20, 0, 2, 3, P.gold[3]);
	put(s, 21, 1, P.gold[1]);
	put(s, 20, 0, P.gold[4]);
	for (let i = 0; i <= 8; i++) {
		const a = Math.PI * i / 8, x = Math.round(cx - Math.cos(a) * 12.6);
		rect(s, x, Math.round(29.5 + Math.sin(a) * 3.4) - 5, 1, 5, R[x < cx ? 2 : 1]);
	}
	for (let i = 0; i <= 50; i++) {
		const a = Math.PI * i / 50, x = Math.round(cx - Math.cos(a) * 12.6), y = Math.round(29.5 + Math.sin(a) * 3.4);
		put(s, x, y - 5, R[x < 24.5 ? 5 : 3]);
	}
	for (let y = 70; y < 88; y++) for (let x = 15; x < 26; x++) if (!(y < 74 && Math.hypot(x - 20, y - 74) > 5.4)) put(s, x, y, x === 15 || y < 74 && Math.hypot(x - 20, y - 74) > 4.2 ? R[4] : x === 25 ? R[2] : 0);
	boardsUp(s, 16, 74, 9, 14, P.teal, 3, 3, 3);
	for (let y = 70; y < 74; y++) for (let x = 16; x < 25; x++) if (at(s, x, y) === 0) put(s, x, y, P.teal[2]);
	put(s, 23, 81, P.gold[4]);
	put(s, 23, 82, P.gold[1]);
	rect(s, 13, 88, 15, 2, R[5]);
	rect(s, 13, 90, 15, 1, R[2]);
	rect(s, 18, 40, 5, 7, R[3]);
	rect(s, 19, 41, 3, 5, lit(P.lamp[2]));
	put(s, 19, 41, lit(P.lamp[3]));
	rect(s, 20, 41, 1, 5, R[1]);
	rect(s, 17, 47, 7, 1, R[5]);
	return s;
}
// switched/src/visibility.ts
const sway = (th) => Math.ceil((th.sway ?? 0) * 1.4);
/** What the water shows of a thing. Trimmed animation frames can have different anchors: the box has room for them all. */
function mirrorBox(th) {
	const pad = sway(th) + 1, frames = framesOf(th.s);
	return {
		x0: th.x - Math.max(...frames.map((s) => s.ax)) - pad,
		x1: th.x + Math.max(...frames.map((s) => s.w - s.ax)) + pad,
		y0: th.y + 1,
		y1: th.y + Math.max(...frames.map((s) => s.ay)) + 1
	};
}
function lampBox(l) {
	const r = l.r + 1;
	return {
		x0: l.x - r,
		x1: l.x + r,
		y0: l.y - r,
		y1: l.y + r * 1.1
	};
}
/** Everything set down in the world, in the order it is laid down, and what of it a view has to ask for. */
var Scenery = class {
	allThings;
	allBeds;
	allLamps;
	mirrors = new Chunks();
	lamps = new Chunks();
	constructor(allThings, allBeds, allLamps) {
		this.allThings = allThings;
		this.allBeds = allBeds;
		this.allLamps = allLamps;
		for (const th of allThings) if (th.mirror) this.mirrors.add(th, mirrorBox(th));
		for (const l of allLamps) this.lamps.add(l, lampBox(l));
	}
};
// switched/src/nature-paint.ts
const dab = (...rows) => {
	const out = [], cx = Math.floor(rows[0].length / 2), cy = Math.floor(rows.length / 2);
	rows.forEach((row, y) => [...row].forEach((c, x) => {
		if (c === "#") out.push([x - cx, y - cy]);
	}));
	return out;
};
/** Clumps of broad leaves, of small leaves, and tufts of needles. */
const LEAVES = [
	dab(".##.", "####", "####", ".##."),
	dab(".###", "####", "###."),
	dab("###.", "####", ".###"),
	dab(".##.", "####", ".###"),
	dab(".#..", "###.", "####", ".##.")
];
const SMALL = [
	dab(".##", "###", "##."),
	dab("##.", "###", ".##"),
	dab(".#.", "###", ".##"),
	dab("###", "##."),
	dab("##", "##")
];
const NEEDLES = [
	dab("##...", ".##.#", "#####", ".###."),
	dab("...##", "#.##.", "#####", "..##."),
	dab(".##..", "#####", ".####"),
	dab("..#..", ".###.", "#####", "##.##")
];
var Paint = class {
	w;
	h;
	mat;
	tone;
	ramps = [];
	constructor(w, h) {
		this.w = w;
		this.h = h;
		this.mat = new Int8Array(w * h).fill(-1);
		this.tone = new Int8Array(w * h);
	}
	/** A material to paint with. */
	use(tones) {
		const k = this.ramps.indexOf(tones);
		return k >= 0 ? k : this.ramps.push(tones) - 1;
	}
	put(x, y, m, t) {
		x = Math.round(x);
		y = Math.round(y);
		if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
		const i = y * this.w + x;
		this.mat[i] = m;
		this.tone[i] = Math.max(0, Math.min(this.ramps[m].length - 1, Math.round(t)));
	}
	has(x, y) {
		return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mat[y * this.w + x] >= 0;
	}
	is(x, y, m) {
		return x >= 0 && y >= 0 && x < this.w && y < this.h && this.mat[y * this.w + x] === m;
	}
	clear(x, y) {
		if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.mat[y * this.w + x] = -1;
	}
	dab(d, x, y, m, t) {
		for (const [i, j] of d) this.put(Math.round(x) + i, Math.round(y) + j, m, t);
	}
	/** A limb from one point to another, `a` thick at its start and `b` at its end, lit from the left; `tones` from its shade side to its lit one. */
	limb(x0, y0, x1, y1, a, b, m, tones) {
		const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1) * 1.5);
		const flatter = Math.abs(x1 - x0) > Math.abs(y1 - y0);
		for (let i = 0; i <= n; i++) {
			const u = i / n, x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u, r = Math.max(1, a + (b - a) * u);
			const from = Math.round((flatter ? y : x) - r / 2);
			for (let k = 0; k < Math.round(r); k++) {
				const t = tones[Math.max(0, tones.length - 1 - Math.floor(k / Math.max(1, Math.round(r)) * tones.length))];
				if (flatter) this.put(x, from + k, m, t);
				else this.put(from + k, y, m, t);
			}
		}
	}
	/** A pixel unlike everything round it takes after its neighbours. */
	tidy(times = 1, only) {
		const { w, h, mat, tone } = this;
		for (let n = 0; n < times; n++) {
			const was = tone.slice();
			for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
				const i = y * w + x, m = mat[i];
				if (m < 0 || only !== void 0 && m !== only) continue;
				let same = 0, sum = 0, count = 0;
				const look = (j) => {
					if (mat[j] === m) {
						count++;
						sum += was[j];
						if (was[j] === was[i]) same++;
					}
				};
				look(i - 1);
				look(i + 1);
				look(i - w);
				look(i + w);
				if (count > 1 && !same) tone[i] = Math.round(sum / count);
			}
		}
	}
	/** Lone pixels and one-pixel holes of a material's outline cleaned off. */
	prune(m) {
		const { w, h, mat, tone } = this, was = mat.slice();
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = y * w + x;
			const n = +(x > 0 && was[i - 1] === m) + +(x + 1 < w && was[i + 1] === m) + +(y > 0 && was[i - w] === m) + +(y + 1 < h && was[i + w] === m);
			if (was[i] === m && n === 0) mat[i] = -1;
			if (was[i] < 0 && n === 4) {
				mat[i] = m;
				tone[i] = tone[i - 1];
			}
		}
	}
	/** What lies outside the picture's shapes, reached from its border: a gap in the leaves is not outside. */
	outside() {
		const { w, h, mat } = this, out = new Uint8Array(w * h), todo = [];
		const visit = (x, y) => {
			const i = y * w + x;
			if (x >= 0 && y >= 0 && x < w && y < h && !out[i] && mat[i] < 0) {
				out[i] = 1;
				todo.push(i);
			}
		};
		for (let x = 0; x < w; x++) {
			visit(x, 0);
			visit(x, h - 1);
		}
		for (let y = 0; y < h; y++) {
			visit(0, y);
			visit(w - 1, y);
		}
		while (todo.length) {
			const i = todo.pop(), x = i % w, y = (i - x) / w;
			visit(x - 1, y);
			visit(x + 1, y);
			visit(x, y - 1);
			visit(x, y + 1);
		}
		return out;
	}
	/**
	* The silhouette's edge away from the light, down and to the right, in its material's darkest tones: only where it is
	* on the far side of (cx, cy) from the light, so a lit top keeps its scallops clean.
	*/
	edge(m, tone = 0, cx = -1e3, cy = -1e3) {
		const { w, h, mat } = this, out = this.outside(), marks = [];
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (mat[i] !== m || (x - cx) * .55 + (y - cy) < 0) continue;
			if (x + 1 >= w || out[i + 1] || y + 1 >= h || out[i + w]) marks.push(i);
		}
		for (const i of marks) this.tone[i] = Math.min(this.tone[i], tone);
	}
	sprite(ax, ay, extra = {}) {
		const s = sprite(this.w, this.h, Math.round(ax), Math.round(ay), extra);
		for (let i = 0; i < s.px.length; i++) if (this.mat[i] >= 0) s.px[i] = this.ramps[this.mat[i]][this.tone[i]];
		return trim(s);
	}
};
const L = [
	-.5,
	-.74,
	.45
];
/**
* A crown of clumps, laid far to near, each a ball of leaves lit from the upper left and darkest where the next one
* stands before it. `whole` is the crown's own middle and size, so the clumps on its lit side are lighter too.
*/
function crown(p, r, m, clumps, o) {
	const { w, h } = p, { gap, most } = o, least = o.least ?? 0;
	const field = new Float32Array(w * h).fill(-9);
	const ball = (c, x, y) => {
		const u = (x - c.x) / c.rx, v = (y - c.y) / c.ry, d = u * u + v * v;
		return d > 1 ? -9 : u * L[0] + v * L[1] + Math.sqrt(1 - d) * L[2];
	};
	const CREASE = 1.5, k = Math.sqrt(CREASE);
	for (const c of clumps) for (let y = Math.max(0, Math.floor(c.y - c.ry * k)); y <= Math.min(h - 1, c.y + c.ry * k); y++) for (let x = Math.max(0, Math.floor(c.x - c.rx * k)); x <= Math.min(w - 1, c.x + c.rx * k); x++) {
		const b = ball(c, x, y);
		if (b < -5) {
			const d = ((x - c.x) / c.rx) ** 2 + ((y - c.y) / c.ry) ** 2;
			if (d < CREASE && field[y * w + x] > -5) field[y * w + x] -= (o.crease ?? .3) * (CREASE - d) / .5;
			continue;
		}
		const u = (x - o.whole.x) / o.whole.rx, v = (y - o.whole.y) / o.whole.ry;
		const all = u * L[0] + v * L[1] + .25;
		field[y * w + x] = b * (1 - o.share) + all * o.share + (c.up ?? 0);
	}
	const shade = (f) => o.base + f * o.contrast;
	for (let i = 0; i < field.length; i++) if (field[i] > -5) p.put(i % w, Math.floor(i / w), m, Math.max(least, Math.min(most - 2, Math.round(shade(field[i]) - 1.2))));
	const marks = [];
	for (let y = 0; y < h; y += gap) for (let x = 0; x < w; x += gap) {
		const px = x + (r() - .5) * gap * .9, py = y + (r() - .5) * gap * .9, i = Math.round(py) * w + Math.round(px), d = o.dabs[Math.floor(r() * o.dabs.length)];
		if (px < 0 || py < 0 || px >= w || py >= h || !(field[i] > -5)) continue;
		const t = shade(field[i]);
		marks.push({
			x: px,
			y: py,
			t: Math.max(least, Math.min(most, Math.round(t))),
			d
		});
	}
	marks.sort((a, b) => a.t - b.t);
	for (const k of marks) p.dab(k.d, k.x, k.y, m, k.t);
}
// switched/src/nature-trees.ts
/** Tiers of drooping boughs round a trunk, each skirt laid over the one under it. */
function spruce(seed, size = 1) {
	const r = dice(seed * 3 + 1), H = Math.round(between(r, 66, 74) * size), W = Math.round(between(r, 19, 21.5) * size);
	const w = W * 2 + 9, h = H + 8, cx = W + 4, foot = h - 3, p = new Paint(w, h);
	const bark = p.use(P.bark), m = p.use(P.pine);
	p.limb(cx - .5, foot - 12 * size, cx - .5, foot, 4 * size + 1, 5 * size + 1, bark, [
		0,
		1,
		2
	]);
	p.put(cx - 3, foot, bark, 1);
	p.put(cx + 3, foot, bark, 0);
	const tiers = Math.max(5, Math.round(7 * size)), top = foot - H + 4, low = foot - 11 * size;
	const turn = r() * 9;
	for (let k = 0; k < tiers; k++) {
		const u = k / (tiers - 1), y = low + (top + 7 * size - low) * u ** .92, half = (W * (1 - u) ** .86 + 4.2 * size) * between(r, .95, 1.06);
		const deep = half * .3 + 1.5, rise = (low - top) / tiers * 1.75;
		for (let x = -Math.round(half * .86); x <= half * .86; x++) {
			const e = Math.sqrt(1 - (x / half) ** 2);
			const thick = 2.6 + 1.5 * Math.sin(x * .85 + k * 2 + turn) + Math.sin(x * .37 + k);
			for (let j = 0; j < 6; j++) {
				const yy = Math.round(y + deep * e + j - 1);
				if (p.is(cx + x, yy, m)) {
					if (j < thick) p.put(cx + x, yy, m, 0);
					else if (j < thick + 1.6) p.put(cx + x, yy, m, 1);
				}
			}
		}
		const n = Math.max(4, Math.round(half * .5 + k % 2));
		const boughs = Array.from({ length: n }, (_, i) => ({
			a: Math.PI * (.95 - .9 * (i + (r() - .5) * .3) / (n - 1)),
			i
		})).sort((a, b) => Math.sin(a.a) - Math.sin(b.a));
		for (const { a, i } of boughs) {
			const c = Math.cos(a), s = Math.sin(a), long = half * between(r, .88, 1.05) * (i % 2 ? .93 : 1.04);
			const ex = c * long, ey = deep * s * between(r, .8, 1.15) + (i % 2 ? -1 : 1.2) * s, steps = Math.ceil(long + rise);
			const fat = Math.max(2.6, half * .36);
			for (let q = 0; q <= steps; q++) {
				const v = q / steps, x = cx + ex * v, yy = y - rise * (1 - v) ** 1.25 + ey * v ** 1.1 + c * c * 1.6 * v * v;
				const wide = fat * (v < .75 ? .55 + v * .6 : (1 - v) * 4) * .5;
				for (let z = -Math.floor(wide); z <= Math.ceil(wide); z++) {
					const side = z / Math.max(1, wide), sun = -c * .8 - side * 1.15 + v * 1.9 + u * .4;
					const t = Math.round(1.55 + sun * 1.05 - (v < .35 ? 1 : 0));
					p.put(x + (s > .5 ? z : z * .45), yy + (s > .5 ? 0 : z * .75), m, Math.max(1, Math.min(6, t)));
				}
			}
		}
	}
	for (let j = 0; j < 6 * size; j++) p.put(cx, top - 2 + j, m, j < 2 ? 5 : 4);
	p.prune(m);
	p.tidy(2, m);
	p.edge(m, 0, cx, foot - H * .6);
	return p.sprite(cx, foot);
}
/** The wind-bent Scots pine: a leaning ochre trunk, bare limbs, and flat clouds of needles. */
function pine(seed, size = 1) {
	const r = dice(seed * 5 + 2), w = Math.round(76 * size + 8), h = Math.round(82 * size + 6), p = new Paint(w, h);
	const bark = p.use(P.bark), warm = p.use(P.wood), m = p.use(P.pine);
	const lean = (r() < .5 ? -1 : 1) * between(r, 7, 12) * size, foot = h - 3, fx = w / 2 - lean * .7, S = size;
	const up = (v) => [fx + lean * v ** 1.5 + Math.sin(v * 5 + seed) * 1.2 * S, foot - 58 * S * v];
	const clouds = [];
	const cloud = (v, dx, dy, rx, ry, up1 = 0) => {
		const [x, y] = up(v);
		clouds.push({
			x: x + dx * S,
			y: y + dy * S,
			rx: rx * S,
			ry: ry * S,
			up: up1,
			from: v
		});
	};
	const s = Math.sign(lean);
	cloud(.52, -s * between(r, 15, 18), -3, between(r, 10, 12), 5.5, -.1);
	cloud(.62, s * between(r, 16, 19), -2, between(r, 12, 14), 6, -.08);
	cloud(.78, -s * between(r, 11, 14), -5, between(r, 13, 15), 7);
	cloud(.88, s * between(r, 13, 16), -6, between(r, 14, 16), 7.5);
	cloud(1, -s * between(r, 2, 4), -9, between(r, 14, 16), 8.5, .1);
	cloud(1, s * between(r, 6, 8), -15, between(r, 9, 11), 6.5, .16);
	for (const c of clouds) {
		const [x, y] = up(Math.max(.3, c.from - .12));
		p.limb(x, y, c.x, c.y + 2, 2.4 * S, 1.4, warm, [
			0,
			1,
			2
		]);
	}
	for (let v = 0; v < 1; v += .008) {
		const [x, y] = up(v), t = (6.2 - 3.4 * v) * S, hot = v > .3;
		for (let k = 0; k < Math.round(t); k++) {
			const a = k / t;
			p.put(x - t / 2 + k, y, hot ? warm : bark, hot ? a < .3 ? 4 : a < .65 ? 3 : 1 : a < .3 ? 3 : a < .7 ? 2 : 0);
		}
	}
	for (let j = 0; j < 8; j++) {
		const v = .04 + j * .055, [x, y] = up(v), side = j % 2 ? .8 : -1.2;
		p.put(x + side * S, y, v > .3 ? warm : bark, v > .3 ? 1 : 0);
		p.put(x + side * S, y - 1, v > .3 ? warm : bark, v > .3 ? 1 : 0);
		p.put(x + side * S + 1, y, v > .3 ? warm : bark, v > .3 ? 1 : 0);
	}
	for (const [dx, t] of [
		[-4, 2],
		[-3, 3],
		[3, 1],
		[4, 0]
	]) p.put(fx + dx * S, foot, bark, t);
	for (const c of clouds) {
		const parts = [];
		for (const [ox, oy, q] of [
			[
				0,
				-.5,
				.5
			],
			[
				-.36,
				-.3,
				.46
			],
			[
				.38,
				-.26,
				.46
			],
			[
				-.7,
				.12,
				.36
			],
			[
				.72,
				.16,
				.36
			],
			[
				-.3,
				.3,
				.4
			],
			[
				.26,
				.36,
				.42
			]
		]) parts.push({
			x: c.x + (ox + between(r, -.08, .08)) * c.rx,
			y: c.y + (oy * 1.5 + between(r, -.16, .16)) * c.ry,
			rx: c.rx * q * between(r, .92, 1.12),
			ry: c.ry * between(r, .58, .72),
			up: (c.up ?? 0) + (oy < 0 ? .14 : -.06)
		});
		crown(p, r, m, parts, {
			whole: {
				...c,
				rx: c.rx * 1.1,
				ry: c.ry * 1.15
			},
			dabs: NEEDLES,
			gap: 2.8,
			base: 1.9,
			contrast: 3.9,
			share: .5,
			most: 6,
			crease: .34
		});
	}
	p.prune(m);
	p.tidy(2, m);
	p.edge(m, 0, up(.8)[0], up(1)[1] - 6);
	return p.sprite(fx, foot);
}
/** A white trunk forking into an airy crown that the light comes through. */
function birch(seed, size = 1) {
	const r = dice(seed * 7 + 3), w = Math.round(48 * size + 8), h = Math.round(70 * size + 4), p = new Paint(w, h), S = size;
	const white = p.use(P.birch), m = p.use(P.leaf), foot = h - 3, cx = w / 2 + between(r, -2, 2), bend = between(r, -3, 3) * S;
	const x = (v) => cx + bend * v * v * 1.4, y = (v) => foot - 52 * S * v;
	const limb = (v, dx, dy) => p.limb(x(v), y(v), x(v) + dx * S, y(v) - dy * S, 2, 1, white, [1, 3]);
	limb(.42, -10, 13);
	limb(.5, 11, 12);
	limb(.64, -8, 11);
	limb(.7, 8, 12);
	for (let v = 0; v < .95; v += .009) {
		const t = Math.max(1, (4.6 - 3 * v) * S), n = Math.round(t);
		for (let k = 0; k < n; k++) p.put(x(v) - t / 2 + k, y(v), white, k === n - 1 ? 1 : k === 0 && n > 2 ? 4 : 3);
	}
	for (let v = .03, k = 0; v < .6; v += between(r, .05, .085), k++) {
		const left = k % 2 === 0, bx = x(v) - 2 * S;
		p.put(bx + (left ? 0 : 2 * S), y(v), white, 0);
		p.put(bx + (left ? 1 : 3 * S), y(v), white, 0);
	}
	p.put(cx - 3 * S, foot, white, 1);
	p.put(cx + 2.4 * S, foot, white, 0);
	const whole = {
		x: x(.85),
		y: y(.92),
		rx: 21 * S,
		ry: 25 * S
	}, clumps = [];
	const add = (dx, dy, rx, ry, up = 0) => clumps.push({
		x: whole.x + (dx + between(r, -1.2, 1.2)) * S,
		y: whole.y + (dy + between(r, -1.2, 1.2)) * S,
		rx: rx * S,
		ry: ry * S,
		up
	});
	add(0, -17, 8, 7, .1);
	add(-8, -11, 8, 6.5, .08);
	add(8, -9, 8, 6.5);
	add(0, -5, 9, 7);
	add(-14, -1, 7.5, 6.5, .05);
	add(14, 1, 7, 6.5, -.05);
	add(-6, 5, 7.5, 6);
	add(7, 7, 8, 6, -.05);
	add(-15, 10, 6, 6.5);
	add(15, 11, 5.5, 6.5, -.1);
	add(-5, 14, 5, 5, -.1);
	crown(p, r, m, clumps, {
		whole,
		dabs: SMALL,
		gap: 2.5,
		base: 1.75,
		contrast: 3.6,
		share: .34,
		most: 5
	});
	for (const c of clumps.slice(4)) for (let k = 0; k < 3; k++) {
		const tx = c.x + (k - 1) * c.rx * .55 + between(r, -1, 1), n = Math.round(between(r, 2, 5) * S);
		for (let j = 0; j < n; j++) {
			p.put(tx, c.y + c.ry * .8 + j, m, k === 0 ? 3 : k === 1 ? 2 : 1);
			if (j < n - 1) p.put(tx + 1, c.y + c.ry * .8 + j, m, k === 0 ? 2 : 1);
		}
	}
	p.prune(m);
	p.tidy(2, m);
	p.edge(m, 0, whole.x, whole.y);
	return p.sprite(cx, foot);
}
/** A broad round tree, heaped with leaves. */
function oak(seed, size = 1) {
	const r = dice(seed * 11 + 4), w = Math.round(66 * size + 6), h = Math.round(72 * size + 4), p = new Paint(w, h), S = size;
	const bark = p.use(P.bark), m = p.use(P.leaf), cx = w / 2, foot = h - 3;
	p.limb(cx, foot - 26 * S, cx, foot, 7 * S, 9 * S, bark, [
		0,
		1,
		1,
		2,
		3
	]);
	p.limb(cx - 1, foot - 14 * S, cx - 15 * S, foot - 28 * S, 4 * S, 3 * S, bark, [
		0,
		1,
		2
	]);
	p.limb(cx + 1, foot - 15 * S, cx + 15 * S, foot - 27 * S, 4 * S, 3 * S, bark, [
		0,
		1,
		2
	]);
	for (const [dx, t] of [
		[-6, 2],
		[-5, 3],
		[5, 0],
		[6, 0]
	]) p.put(cx + dx * S, foot, bark, t);
	for (const [dx, a, b] of [[
		-1.5,
		4,
		11
	], [
		1.5,
		7,
		15
	]]) for (let j = a; j < b; j++) p.put(cx + dx * S, foot - j * S, bark, 0);
	const whole = {
		x: cx,
		y: foot - 38 * S,
		rx: 29 * S,
		ry: 26 * S
	}, clumps = [];
	const add = (dx, dy, q, up = 0) => clumps.push({
		x: cx + (dx + between(r, -1.5, 1.5)) * S,
		y: whole.y + (dy + between(r, -1.5, 1.5)) * S,
		rx: q * S * 1.12,
		ry: q * S * .92,
		up
	});
	add(3, -17, 11, .06);
	add(-10, -13, 11, .1);
	add(14, -10, 10.5);
	add(-19, -3, 10, .06);
	add(1, -5, 12, .06);
	add(20, 1, 9.5, -.04);
	add(-11, 5, 10.5, .02);
	add(9, 7, 11, -.03);
	add(-20, 9, 7.5, -.03);
	add(-2, 13, 9, -.1);
	add(19, 11, 7.5, -.12);
	crown(p, r, m, clumps, {
		whole,
		dabs: LEAVES,
		gap: 2.9,
		base: 1.5,
		contrast: 3.9,
		share: .36,
		most: 5,
		crease: .4
	});
	p.prune(m);
	p.tidy(2, m);
	p.edge(m, 0, whole.x, whole.y);
	return p.sprite(cx, foot);
}
/** The Old Willow: a gnarled trunk with a hollow under curtains of hanging leaves. */
function willow() {
	const r = dice(77), p = new Paint(134, 122), bark = p.use(P.bark), m = p.use(P.willow), cx = 66, foot = 117;
	const top = 34;
	const curtain = (x0, x1, y0, long, light, gaps) => {
		let hung = 0, tuft = 0, len = 0, tone = 0, sway = 0;
		for (let x = x0; x <= x1; x++) {
			const u = (x - x0) / (x1 - x0);
			if (hung-- <= 0) {
				hung = 2 + Math.floor(r() * 2.4);
				tuft = r() < gaps ? 0 : 1;
				len = between(r, .8, 1.08);
				tone = between(r, -.7, .7);
				sway = r() * 6;
			}
			if (!tuft) continue;
			const n = long(u) * len, from = y0(u), sun = light - (x - cx) / 62;
			for (let j = 0; j < n; j++) {
				const v = j / n, xx = x + Math.sin(j * .16 + sway) * .9 * v * 1.4;
				if (v > .86 && hung > 0 && hung !== 2) continue;
				const bead = Math.floor((j + sway * 3) / 4) % 2;
				const t = 2.1 + sun * 1.35 + tone + (hung === 0 ? -1.15 : .35) - v * 1.25 + (bead ? .4 : -.25) + (v < .12 ? .5 : 0);
				p.put(xx, from + j, m, Math.max(0, Math.min(5, t)));
			}
		}
	};
	const dome = (half, drop) => (u) => top + drop + (Math.abs(u - .5) * 2) ** 2.2 * half;
	curtain(24, 108, dome(8, -2), (u) => 38 + 14 * Math.abs(u - .5) * 2, -1.15, .3);
	for (let y = 0; y < 51; y++) {
		const v = y / 58, half = 9 - 3.4 * Math.sin(v * 2.6) + (v < .14 ? (.14 - v) * 46 : 0), mid = cx + Math.sin(v * 3.2) * 3.5;
		for (let x = -Math.round(half); x <= half; x++) {
			const a = x / half, twist = Math.sin(x * .95 + y * .2 + Math.sin(y * .13) * 2);
			let t = a < -.62 ? 4 : a < -.1 ? 3 : a < .5 ? 2 : 1;
			if (twist > .72) t -= 1;
			if (twist < -.9) t -= 2;
			if (a > .8) t = 0;
			p.put(mid + x, foot - y, bark, t);
		}
	}
	for (const [dx, dy, ex, ey] of [
		[
			-8,
			2,
			-19,
			1
		],
		[
			-4,
			0,
			-10,
			4
		],
		[
			6,
			1,
			18,
			2
		],
		[
			3,
			0,
			8,
			4
		]
	]) p.limb(cx + dx, 114 - dy, cx + ex, 114 + ey, 4, 2, bark, dx < 0 ? [
		1,
		2,
		4
	] : [
		0,
		1,
		2
	]);
	p.limb(63, 73, 32, 51, 7, 4, bark, [
		0,
		1,
		2,
		3
	]);
	p.limb(69, 73, 100, 53, 7, 4, bark, [
		0,
		1,
		1,
		3
	]);
	for (let y = -6; y <= 6; y++) for (let x = -4; x <= 4; x++) {
		const d = (x / 3.8) ** 2 + (y / 6) ** 2;
		if (d <= 1) p.put(67 + x, 97 + y, bark, 0);
		else if (d <= 1.7) p.put(67 + x, 97 + y, bark, x < 0 || y > 0 ? 4 : 1);
	}
	curtain(5, 44, (u) => 44 - u * 12, (u) => 60 - u * 18, .1, .14);
	curtain(88, 126, (u) => 32 + u * 13, (u) => 42 + u * 17, .1, .14);
	curtain(40, 58, () => 36, (u) => 33 - u * 12, .15, .22);
	curtain(53, 79, () => 36, (u) => 33 + 5 * Math.sin(u * 7), -.35, .06);
	curtain(74, 93, () => 36, (u) => 18 + u * 16, 0, .22);
	const whole = {
		x: cx,
		y: top,
		rx: 62,
		ry: 32
	}, clumps = [];
	const add = (dx, dy, rx, ry, up = 0) => clumps.push({
		x: cx + dx,
		y: top + dy,
		rx,
		ry,
		up
	});
	add(-6, -21, 21, 11, .1);
	add(18, -18, 20, 11);
	add(-28, -14, 19, 12, .1);
	add(38, -9, 17, 12, -.02);
	add(4, -9, 20, 12, .05);
	add(-46, 0, 15, 11, .05);
	add(-20, -2, 17, 11, .02);
	add(26, -1, 17, 11, -.05);
	add(49, 4, 12, 10, -.1);
	add(3, 3, 14, 9, -.05);
	crown(p, r, m, clumps, {
		whole,
		dabs: LEAVES,
		gap: 3,
		base: 1.8,
		contrast: 3.5,
		share: .36,
		most: 5
	});
	for (const c of clumps) for (let k = 0; k < 6; k++) {
		const x = c.x + (k / 5 - .5) * c.rx * 1.7 + between(r, -1, 1), n = between(r, 6, 13), y0 = c.y + c.ry * .35 + Math.abs(k - 2.5), t = 3.3 - (x - cx) / 46 + between(r, -.5, .5);
		for (let j = 0; j < n; j++) {
			const v = j / n;
			p.put(x, y0 + j, m, t - v * 1.6);
			if (v < .7) p.put(x + 1, y0 + j, m, t - 1.3 - v * 1.2);
		}
	}
	p.prune(m);
	p.tidy(1, m);
	p.edge(m, 0, cx, 44);
	return p.sprite(cx, foot);
}
// switched/src/nature-ground.ts
/** A low bush: leafy, with berries, a mound of heather in bloom, or a juniper's blue-green spires. */
function bush(seed, kind = "leaf") {
	const r = dice(seed * 13 + kind.length), w = 34, h = 32, p = new Paint(w, h), cx = 17, foot = 28;
	if (kind === "juniper") {
		const m = p.use(P.pine), n = 3 + Math.floor(r() * 2), spires = [];
		for (let k = 0; k < n; k++) spires.push({
			x: cx + (k - (n - 1) / 2) * 5 + between(r, -.8, .8),
			tall: between(r, 12, 17) + (k === n >> 1 ? 6 : 0),
			wide: between(r, 3.4, 4.2)
		});
		spires.sort((a, b) => b.tall - a.tall);
		for (const s of spires) for (let j = 0; j < s.tall; j++) {
			const v = j / s.tall, half = s.wide * Math.min(1, v * 1.7 + .12) * (v > .88 ? .86 : 1);
			for (let x = -Math.round(half); x <= half; x++) {
				const a = x / Math.max(1, half), flick = Math.sin(j * 1.25 + x * 1.1 + s.x) > .35 ? 1 : 0;
				p.put(s.x + x, foot - s.tall + 1 + j - Math.round((x === -Math.round(half) || x + 1 > half ? 1 : 0) + Math.abs(s.x - cx) * .2), m, Math.max(1, Math.min(5, 3.1 - a * 1.7 - v * 1.1 + flick)));
			}
		}
		p.tidy(1, m);
		p.edge(m, 0, 12, 14);
		return p.sprite(cx, foot);
	}
	const tones = kind === "heather" ? P.heather : P.leaf, m = p.use(tones), under = kind === "heather" ? p.use(P.weed) : m;
	const W = between(r, 9, 11.5), H = kind === "heather" ? 5.5 : between(r, 7.5, 9), whole = {
		x: cx,
		y: foot - H + 1,
		rx: W,
		ry: H
	};
	const clumps = kind === "heather" ? [
		[
			-.45,
			-.3,
			.5
		],
		[
			.3,
			-.4,
			.55
		],
		[
			-.75,
			.25,
			.4
		],
		[
			0,
			.2,
			.55
		],
		[
			.7,
			.25,
			.42
		]
	].map(([x, y, q]) => ({
		x: cx + x * W,
		y: whole.y + y * H,
		rx: q * W,
		ry: q * H * 1.4
	})) : [
		[
			-.05,
			-.5,
			.5
		],
		[
			-.5,
			-.15,
			.46
		],
		[
			.48,
			-.12,
			.46
		],
		[
			0,
			.15,
			.55
		],
		[
			-.68,
			.42,
			.36
		],
		[
			.66,
			.45,
			.38
		],
		[
			.05,
			.55,
			.42
		]
	].map(([x, y, q]) => ({
		x: cx + x * W,
		y: whole.y + y * H,
		rx: q * W * 1.1,
		ry: q * H * 1.05
	}));
	for (const c of clumps) {
		c.x += between(r, -.8, .8);
		c.y += between(r, -.6, .6);
	}
	if (kind === "heather") {
		ellipse(cx, 26, W + 1, 3.4, (x, y, u, v) => p.put(x, y, under, v > .2 ? 0 : u < 0 ? 2 : 1));
		crown(p, r, m, clumps, {
			whole,
			dabs: SMALL,
			gap: 2.2,
			base: 2,
			contrast: 2.8,
			share: .5,
			most: 5,
			crease: .5
		});
		for (let k = 0; k < 9; k++) {
			const x = cx + (k / 8 - .5) * W * 1.7, y = whole.y - Math.sqrt(1 - ((k / 8 - .5) * 1.7) ** 2) * H * between(r, .85, 1.2);
			p.put(x, y, m, k < 5 ? 4 : 3);
			p.put(x, y + 1, m, k < 5 ? 3 : 2);
		}
	} else crown(p, r, m, clumps, {
		whole,
		dabs: LEAVES,
		gap: 2.7,
		base: 1.6,
		contrast: 3.6,
		share: .4,
		most: 5,
		crease: .45
	});
	for (let x = 0; x < w; x++) {
		const low = foot - Math.round(((x - cx) / W) ** 4 * 3);
		for (let y = low + 1; y < h; y++) p.clear(x, y);
	}
	p.prune(m);
	p.tidy(1, m);
	p.edge(m, 0, cx, whole.y);
	if (under !== m) p.edge(under, 0, cx, whole.y);
	if (kind === "berry") {
		const red = p.use(P.red);
		for (let k = 0, set = 0; k < 60 && set < 7; k++) {
			const x = Math.round(cx + between(r, -.8, .8) * W), y = Math.round(whole.y + between(r, -.65, .75) * H);
			let free = p.is(x, y, m) && p.is(x + 1, y + 1, m);
			for (let i = -2; i < 4; i++) for (let j = -2; j < 4; j++) if (p.is(x + i, y + j, red)) free = false;
			if (!free) continue;
			p.put(x, y, red, 4);
			p.put(x + 1, y, red, 3);
			p.put(x, y + 1, red, 2);
			p.put(x + 1, y + 1, red, 1);
			set++;
		}
	}
	return p.sprite(cx, foot);
}
/**
* A stone cut like a rough gem: a few planes, whichever is lowest at each spot being its face there. It is looked down
* on from in front, so its top is a wide lit face over two or three steep ones.
*/
function rock(seed, w, kind = "land") {
	const r = dice(seed * 17 + w * 3 + (kind === "sea" ? 1 : 0)), half = w / 2, small = w < 14;
	const deep = half * between(r, .68, .86), tall = Math.max(3, w * between(r, .3, .46)), FLAT = .62;
	const W = w + 6, HH = Math.ceil(tall * 1.2 + deep * 2 * FLAT + 8), p = new Paint(W, HH), m = p.use(P.rock), green = p.use(kind === "land" ? P.moss : P.weed), cx = W / 2, foot = HH - 3 - Math.ceil(deep * FLAT);
	const planes = [];
	const n = small ? 5 : w < 24 ? 6 : 8, spin = between(r, -.3, .3);
	for (let k = 0; k < n; k++) {
		const a = spin + k / n * Math.PI * 2 + between(r, -.22, .22), dx = Math.cos(a), dy = Math.sin(a), steep = tall / between(r, .16, .44), reach = between(r, .9, 1.03);
		planes.push({
			a: -dx * steep / half,
			b: -dy * steep / deep,
			c: steep * reach,
			t: 2.35 - dx * 1.5 - dy * .35
		});
	}
	const ridge = between(r, -.3, .3);
	planes.push({
		a: .14 * tall / half,
		b: ridge * .3 * tall / deep,
		c: tall,
		t: 5
	});
	if (!small) {
		planes.push({
			a: -.26 * tall / half,
			b: -.06 * tall / deep,
			c: tall * between(r, 1, 1.05),
			t: 4
		});
		planes.push({
			a: -.05 * tall / half,
			b: -.34 * tall / deep,
			c: tall * between(r, 1.04, 1.12),
			t: 4.4
		});
	}
	const face = new Int16Array(W * HH).fill(-1), high = new Float32Array(W * HH);
	for (let x = 0; x < W; x++) {
		const gx = x - cx + .5;
		let last = -1;
		for (let gy = -deep - 1; gy <= deep + 1; gy += .2) {
			let z = 1e400, k = 0;
			planes.forEach((q, i) => {
				const v = q.a * gx + q.b * gy + q.c;
				if (v < z) {
					z = v;
					k = i;
				}
			});
			if (z <= 0) {
				if (last >= 0) {
					for (let y = last + 1; y <= Math.round(foot + gy * FLAT); y++) if (y < HH) {
						face[y * W + x] = k;
						high[y * W + x] = 0;
					}
					last = -1;
				}
				continue;
			}
			const row = Math.round(foot + gy * FLAT - z);
			for (let y = last >= 0 && last < row ? last + 1 : row; y <= row; y++) if (y >= 0 && y < HH) {
				face[y * W + x] = k;
				high[y * W + x] = z / tall;
			}
			last = row;
		}
	}
	for (let y = 0; y < HH; y++) for (let x = 0; x < W; x++) {
		const i = y * W + x, k = face[i];
		if (k < 0) continue;
		let t = planes[k].t;
		if (k < n && y > 0 && face[i - W] >= n) t += 1;
		else if (k < n && high[i] < .3) t -= 1;
		if (k >= n && x < cx + half * .25 && (y === 0 || face[i - W] < 0 || face[i - 1] < 0)) t += 1;
		p.put(x, y, m, Math.max(0, Math.min(6, t)));
	}
	const splits = w > 34 ? 2 : w > 18 ? 1 : 0;
	for (let k = 0; k < splits; k++) {
		let x = Math.round(cx + (splits > 1 ? k ? between(r, .15, .5) : between(r, -.55, -.2) : between(r, -.3, .3)) * half), y = 0;
		while (y < HH && !(face[y * W + x] >= 0 && face[y * W + x] < n)) y++;
		const long = tall * between(r, .45, .7);
		for (let j = -1; j < long; j++) {
			if (p.has(x, y + j)) {
				const t = p.tone[(y + j) * W + x];
				p.put(x, y + j, m, Math.max(0, t - 2));
				if (j > 0 && j < long - 1 && p.has(x - 1, y + j)) p.put(x - 1, y + j, m, Math.min(5, p.tone[(y + j) * W + x - 1] + 1));
			}
			if (j % 3 === 2) x += r() < .35 ? -1 : 1;
		}
	}
	if (w > 24) for (let k = 0; k < Math.floor(w / 14); k++) {
		const x = Math.round(cx + between(r, -.5, .5) * half), y = Math.round(foot - tall + between(r, -.35, .25) * deep * FLAT);
		for (const [i, j, t] of [
			[
				0,
				0,
				3
			],
			[
				1,
				0,
				3
			],
			[
				2,
				0,
				3
			],
			[
				1,
				1,
				5
			],
			[
				2,
				1,
				5
			]
		]) if (face[(y + j) * W + x + i] >= n) p.put(x + i, y + j, m, t);
	}
	p.tidy(1, m);
	if (kind === "land" && w > 11) {
		const mx = cx + between(r, -.45, .3) * half, my = foot - tall - deep * FLAT * between(r, .05, .4), rx = w * between(r, .2, .3), ry = deep * FLAT * between(r, .45, .7);
		const rim = (x) => 1 + .16 * Math.sin(x * 1.3 + seed) + .14 * Math.sin(x * .6 + seed * 2);
		for (let x = Math.floor(mx - rx * 1.3); x <= mx + rx * 1.3; x++) {
			const u = (x - mx) / rx, e = 1 - (u / rim(x)) ** 2;
			if (e <= 0) continue;
			const y0 = Math.round(my - ry * Math.sqrt(e)), y1 = Math.round(my + ry * Math.sqrt(e) + (w > 18 ? 1 + 1.5 * Math.sin(x * .72 + seed) + 1.6 * Math.sin(x * .31 + seed * 3) : 0));
			for (let y = y0; y <= y1; y++) if (p.has(x, y)) p.put(x, y, green, y >= y1 - (u > .2 ? 1 : 0) && y > y0 ? 1 : y === y0 || u < -.1 && y < my ? 4 : u > .55 ? 2 : 3);
		}
	}
	if (kind === "sea") {
		for (let x = 0; x < W; x++) {
			let low = -1;
			for (let y = HH - 1; y >= 0; y--) if (p.has(x, y)) {
				low = y;
				break;
			}
			if (low < 0) continue;
			const band = Math.max(2, tall * .2) + Math.round(Math.sin(x * .7 + seed) * .8), weed = Math.sin(x * .55 + seed * 3) > -.1;
			for (let j = 0; j < band && p.has(x, low - j); j++) {
				const t = p.tone[(low - j) * W + x];
				p.put(x, low - j, weed && j < band - 1 ? green : m, weed && j < band - 1 ? x < cx ? 1 + (j === band - 2 ? 1 : 0) : 0 : Math.max(0, t - 2));
			}
		}
		if (w > 22) for (let k = 0; k < 2; k++) {
			const x = Math.round(cx + between(r, -.6, .3) * half), y = Math.round(foot + deep * FLAT * .7 - tall * between(r, .3, .5));
			if (p.is(x, y, m) && p.is(x + 1, y, m)) {
				p.put(x, y, m, 5);
				p.put(x + 1, y, m, 4);
			}
		}
	}
	p.edge(m, 0, cx, foot - tall * .6);
	p.edge(green, 0, cx, foot - tall * .6);
	return p.sprite(cx, foot + deep * FLAT * .5);
}
function driftwood(seed) {
	const r = dice(seed * 29 + 7), p = new Paint(32, 16), g = p.use(P.grey), foot = 12, long = between(r, 21, 26), rise = between(r, 2, 4);
	const y = (u) => 10 - rise * u + Math.sin(u * 4 + seed) * 1.3;
	for (let k = 0; k <= long * 2; k++) {
		const u = k / (long * 2), t = u < .12 ? 2 + u * 14 : 3.8 - 2 * u, x = 3 + long * u;
		for (let j = 0; j < Math.round(t); j++) p.put(x, y(u) - t / 2 + j, g, j === 0 ? 5 : j < t * .6 ? 4 : j < t - 1 ? 3 : 1);
	}
	p.limb(3 + long * .55, y(.55) - 1, 3 + long * .72, y(.55) - 5, 2, 1, g, [2, 4]);
	p.limb(3 + long * .3, y(.3) + 1, 3 + long * .38, y(.3) + 3, 2, 1, g, [1, 3]);
	for (let k = 0; k < 3; k++) {
		const u = .2 + k * .2;
		p.put(3 + long * u, y(u), g, 2);
		p.put(4 + long * u, y(u), g, 2);
	}
	p.edge(g, 1, 3, 8);
	return p.sprite(3 + long / 2, foot);
}
/** One to three flower heads on their stems. */
function flower(seed, kind) {
	const r = dice(seed * 31 + kind), s = sprite(13, 11, 6, 9, { flat: true }), n = 1 + Math.floor(r() * 3), [petal, heart] = FLOWERS[(kind % 5 + 5) % 5], stem = P.grass[1];
	const put = (x, y, c) => {
		x += 2;
		y += 1;
		if (x >= 0 && y >= 0 && x < s.w && y < s.h) s.px[y * s.w + x] = c;
	};
	const heads = n === 1 ? [[4, 3]] : n === 2 ? [[2, 4], [6, 2]] : [
		[1, 5],
		[4, 2],
		[7, 4]
	];
	for (const [hx, hy] of heads) {
		const y = hy + (r() < .5 ? 0 : 1);
		for (let j = y + 1; j < 9; j++) put(j > 6 ? Math.round(hx + (4 - hx) * .35) : hx, j, stem);
	}
	for (const [hx, y] of heads) {
		if (kind % 5 === 3) {
			put(hx, y, petal);
			put(hx, y + 1, petal);
			put(hx + 1, y + 1, heart);
			put(hx - 1, y + 1, petal);
			put(hx, y + 2, heart);
			continue;
		}
		put(hx, y - 1, petal);
		put(hx - 1, y, petal);
		put(hx + 1, y, petal);
		put(hx, y + 1, petal);
		put(hx, y, heart);
	}
	put(3, 8, P.grass[2]);
	put(5, 7, P.grass[2]);
	return trim(s);
}
function foxglove(seed) {
	const r = dice(seed * 37 + 8), p = new Paint(11, 22), m = p.use(r() < .3 ? P.heather : P.pink), g = p.use(P.leaf), cx = 5, foot = 20;
	for (let y = 4; y < 19; y++) p.put(cx, y, g, y > 14 ? 1 : 3);
	for (const [x, y, t] of [
		[
			-3,
			19,
			2
		],
		[
			-2,
			18,
			3
		],
		[
			-1,
			19,
			3
		],
		[
			-4,
			18,
			3
		],
		[
			1,
			19,
			2
		],
		[
			2,
			18,
			2
		],
		[
			3,
			19,
			1
		],
		[
			4,
			18,
			2
		],
		[
			0,
			19,
			1
		],
		[
			-2,
			19,
			1
		],
		[
			2,
			19,
			1
		],
		[
			0,
			20,
			1
		]
	]) p.put(cx + x, y, g, t);
	p.put(cx, 2, g, 4);
	p.put(cx, 3, m, 3);
	for (let k = 0; k < 5; k++) {
		const y = 4 + k * 2.2, wide = k < 1 ? 0 : 1, side = k % 2 ? 1 : -1;
		p.put(cx, y, m, 4);
		p.put(cx + side, y, m, side < 0 ? 4 : 2);
		p.put(cx + side, y + 1, m, side < 0 ? 3 : 1);
		if (wide) {
			p.put(cx + side * 2, y + 1, m, side < 0 ? 3 : 1);
			p.put(cx + side * 2, y, m, side < 0 ? 4 : 2);
		}
		p.put(cx, y + 1, m, 2);
	}
	return p.sprite(cx, foot);
}
/** Blades fanned from one root. The view bends them, in the wind or the sea. */
function blades(w, h, list, tones, ax, flat) {
	const p = new Paint(w, h), m = p.use(tones), foot = h - 1;
	for (const b of list) for (let j = 0; j < b.tall; j++) {
		const v = j / Math.max(1, b.tall - 1), x = b.x + b.out * v ** 1.5;
		p.put(x, foot - j, m, v < .3 ? b.t[0] : v < .7 ? b.t[1] : b.t[2]);
	}
	return p.sprite(ax, foot, { flat });
}
function tuft(seed, tone = "grass") {
	const r = dice(seed * 41 + 9), n = 5 + Math.floor(r() * 2), tones = tone === "grass" ? P.grass : tone === "moss" ? P.moss : DUNE, top = tones.length - 1;
	const list = Array.from({ length: n }, (_, k) => {
		const u = k / (n - 1) - .5, tall = Math.round(between(r, 4.5, 7) * (1 - Math.abs(u) * .7) + (tone === "dune" ? 2 : 1));
		return {
			x: 7 + u * 5.5,
			tall,
			out: u * 3.4,
			t: u < .1 ? [
				1,
				3,
				top
			] : [
				1,
				2,
				top - 1
			]
		};
	});
	list.sort((a, b) => b.tall - a.tall);
	return blades(16, 12, list, tones, 7, true);
}
const DUNE = [
	P.weed[1],
	P.grass[2],
	P.willow[3],
	P.willow[4],
	P.sand[4]
];
function reeds(seed) {
	const r = dice(seed * 43 + 10), p = new Paint(22, 24), g = p.use(P.willow), b = p.use(P.bark), foot = 22;
	const stems = Array.from({ length: 6 }, (_, k) => ({
		x: 6 + k * 2 + between(r, -.4, .4),
		tall: Math.round(between(r, 12, 19)),
		out: (k - 2.5) * .9,
		head: k % 2 === 0 || r() < .3
	})).sort((a, c) => c.tall - a.tall);
	for (const s of stems) {
		const at = (j) => s.x + s.out * (j / s.tall) ** 1.8;
		for (let j = 0; j < s.tall; j++) p.put(at(j), foot - j, g, j < 4 ? 0 : j < s.tall * .6 ? 1 : 3);
		if (s.head) for (let j = s.tall - 5; j < s.tall; j++) {
			p.put(at(s.tall - 2), foot - j, b, 3);
			p.put(at(s.tall - 2) + 1, foot - j, b, 1);
		}
	}
	for (let k = 0; k < 5; k++) {
		const x = 5 + k * 2.7, n = 7 + (k * 3 + seed) % 5;
		for (let j = 0; j < n; j++) p.put(x + (k - 2) * (j / n) ** 1.6 * 1.8, foot - j, g, j < 3 ? 1 : j < n - 2 ? 2 : 4);
	}
	return p.sprite(11, foot);
}
function fern(seed) {
	const r = dice(seed * 47 + 11), p = new Paint(24, 18), m = p.use(P.leaf), cx = 12, foot = 14;
	for (const [a0, n0, t] of [
		[
			-1.57,
			8,
			2
		],
		[
			-2.2,
			9.5,
			3
		],
		[
			-.95,
			9.5,
			1
		],
		[
			-2.75,
			10,
			4
		],
		[
			-.35,
			10,
			2
		],
		[
			2.8,
			8,
			3
		],
		[
			.4,
			8,
			1
		]
	]) {
		const a = a0 + between(r, -.16, .16), n = n0 * between(r, .85, 1.12), steps = Math.round(n * 1.4);
		let ox = cx, oy = 12;
		for (let k = 0; k <= steps; k++) {
			const u = k / steps, x = Math.round(cx + Math.cos(a) * n * u), y = Math.round(12 + Math.sin(a) * n * u * .95 + u * u * 5.5);
			if (u > .2 && u < .85 && (x !== ox || y !== oy) && k % 2 === 0) {
				p.put(x, y - 1, m, t + 1);
				p.put(x, y + 1, m, Math.max(0, t - 2));
			}
			p.put(x, y, m, u > .8 ? t + 1 : t);
			ox = x;
			oy = y;
		}
	}
	p.prune(m);
	return p.sprite(cx, foot);
}
function mushroom(seed) {
	const r = dice(seed * 53 + 12), p = new Paint(16, 13), c = p.use(P.cream), cap = p.use(seed % 3 === 2 ? P.gold : P.red), brown = seed % 3 === 2, foot = 11;
	const one = (x, y, big) => {
		const w = big ? 3 : 2, tall = big ? 4 : 2;
		for (let j = 0; j < tall; j++) {
			p.put(x, y - j, c, 3);
			p.put(x + 1, y - j, c, j === 0 ? 1 : 2);
		}
		for (let i = -w + 1; i <= w; i++) {
			p.put(x + i, y - tall, cap, i < 0 ? 3 : i < w ? 2 : 1);
			if (big) p.put(x + i, y - tall - 1, cap, i < 1 ? 3 : 2);
		}
		for (let i = -w + 2; i < w; i++) p.put(x + i, y - tall - (big ? 2 : 1), cap, i < 1 ? 4 : 3);
		if (!brown) {
			p.put(x - 1, y - tall - (big ? 1 : 0), c, 4);
			if (big) {
				p.put(x + 1, y - tall - 2, c, 4);
				p.put(x + 2, y - tall, c, 3);
			}
		}
	};
	one(6, 10, true);
	if (r() < .75) one(11, foot, false);
	return p.sprite(7, foot);
}
function shell(seed) {
	const { rows, key } = [
		{
			rows: [
				".ab.",
				"abac",
				"bacb",
				".cc."
			],
			key: {
				a: P.cream[4],
				b: P.pink[4],
				c: P.pink[3]
			}
		},
		{
			rows: [
				"..a..",
				".aab.",
				"aabbb",
				".b.b.",
				"b...b"
			],
			key: {
				a: P.coral[3],
				b: P.coral[2]
			}
		},
		{
			rows: [
				".aa.",
				"abca",
				"accb",
				".bb."
			],
			key: {
				a: P.cream[3],
				b: P.cream[1],
				c: P.wood[4]
			}
		},
		{
			rows: [
				"ab.",
				"aab",
				".bc"
			],
			key: {
				a: P.cream[4],
				b: P.cream[3],
				c: P.cream[1]
			}
		},
		{
			rows: [
				"..a..",
				"aaaab",
				".aab.",
				".a.b."
			],
			key: {
				a: P.gold[3],
				b: P.gold[2]
			}
		}
	][(seed % 5 + 5) % 5], s = sprite(5, rows.length, 2, rows.length - 1, { flat: true });
	rows.forEach((row, y) => [...row].forEach((c, x) => {
		if (c !== ".") s.px[y * s.w + x] = key[c];
	}));
	return s;
}
function lily(seed) {
	const r = dice(seed * 59 + 13), p = new Paint(34, 22), g = p.use(P.leaf), f = p.use(P.pink), y0 = 10;
	const pads = [
		[
			9,
			y0,
			5.6
		],
		[
			21,
			7,
			5
		],
		[
			18,
			15,
			4.2
		],
		[
			28,
			13,
			3.2
		]
	].slice(0, 2 + Math.floor(r() * 3)).map(([x, y, q]) => [
		x + between(r, -1, 1),
		y + between(r, -.6, .6),
		q
	]);
	for (const [x, y, q] of pads) {
		const notch = pickOf(r, [
			-.7,
			.5,
			2.6,
			3.8
		]);
		ellipse(x, y, q, q * .66, (i, j, u, v) => {
			const a = Math.atan2(v, u) - notch, off = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))), d = u * u + v * v;
			if (off < .36 && d > .05) return;
			p.put(i, j, g, d > .62 && u * .5 + v > .25 ? 1 : off < .75 && d < .8 ? 2 : u * .6 + v < -.35 ? 4 : 3);
		});
	}
	if (r() < .7) {
		const [x, y] = pads[pads.length - 1], gold = p.use(P.gold);
		for (const [i, j, t] of [
			[
				0,
				-3,
				4
			],
			[
				-1,
				-2,
				4
			],
			[
				0,
				-2,
				4
			],
			[
				1,
				-2,
				3
			],
			[
				-2,
				-1,
				4
			],
			[
				-1,
				-1,
				3
			],
			[
				1,
				-1,
				3
			],
			[
				2,
				-1,
				2
			],
			[
				-2,
				0,
				3
			],
			[
				-1,
				0,
				3
			],
			[
				0,
				0,
				2
			],
			[
				1,
				0,
				2
			],
			[
				2,
				0,
				1
			],
			[
				-1,
				1,
				1
			],
			[
				0,
				1,
				1
			],
			[
				1,
				1,
				1
			]
		]) p.put(x + i, y + j, f, t);
		p.put(x, y - 1, gold, 4);
	}
	p.prune(g);
	return p.sprite(15, y0, { flat: true });
}
function kelp(seed) {
	const r = dice(seed * 61 + 14), p = new Paint(34, 30), m = p.use(P.weed), cx = 17, cy = 15, n = 8, spin = r() * 6;
	const ribbons = Array.from({ length: n }, (_, k) => ({
		a: spin + k / n * 6.28 + between(r, -.22, .22),
		long: k % 2 ? between(r, 9.5, 12) : between(r, 6.5, 8.5),
		curl: between(r, .35, .9) * (seed % 2 ? 1 : -1),
		low: k % 2
	})).sort((a, b) => b.low - a.low);
	for (const b of ribbons) {
		const steps = Math.ceil(b.long * 2), light = b.low ? -.5 : .5;
		let x = cx, y = cy;
		for (let k = 0; k <= steps; k++) {
			const u = k / steps, a = b.a + b.curl * u * 1.4;
			x += Math.cos(a) * b.long / steps;
			y += Math.sin(a) * b.long / steps * .8;
			const up = Math.abs(Math.cos(a)) > .7, t = 1.7 + light + (Math.sin(u * 9) > .1 ? .6 : 0) + u * .6;
			p.put(x, y, m, t);
			if (u > .14 && u < .88) p.put(x + (up ? 0 : 1), y + (up ? 1 : 0), m, t - 1.2);
		}
	}
	p.dab([
		[0, 0],
		[1, 0],
		[0, 1],
		[1, 1]
	], cx, cy, m, 0);
	p.prune(m);
	p.tidy(1, m);
	return p.sprite(cx, cy, { flat: true });
}
function seagrass(seed) {
	const r = dice(seed * 67 + 15);
	return blades(20, 9, Array.from({ length: 7 }, (_, k) => {
		const u = k / 6 - .5;
		return {
			x: 9 + u * 8,
			tall: Math.round(between(r, 4, 7)),
			out: u * 3 + between(r, -.6, .6),
			t: k % 3 === 0 ? [
				0,
				1,
				2
			] : k % 3 === 1 ? [
				0,
				2,
				3
			] : [
				1,
				2,
				4
			]
		};
	}), P.weed, 9, true);
}
const CORAL = [
	P.coral,
	P.pink,
	P.heather,
	P.gold,
	[
		P.red[0],
		P.wood[2],
		P.wood[3],
		P.wood[4],
		P.wood[5],
		P.wood[6]
	]
];
function coralHead(seed) {
	const r = dice(seed * 71 + 16), kind = Math.floor(r() * 4), tones = pickOf(r, CORAL), p = new Paint(30, 26), m = p.use(tones), top = tones.length - 1, cx = 15, cy = 13;
	if (kind === 0) {
		const q = between(r, 5, 9);
		ellipse(cx, cy, q, q * .82, (x, y, u, v) => {
			const sun = 2.6 - u * 1.2 - v * 1.5, groove = Math.round(y + 1.6 * Math.sin(x * .8 + seed) + 40) % 3 === 0 && (x + Math.round(y / 3) * 3 + seed) % 7 !== 0;
			p.put(x, y, m, Math.max(0, Math.min(top, sun - (groove && u * u + v * v < .78 ? 1.4 : 0))));
		});
	} else if (kind === 1) {
		const n = 5 + Math.floor(r() * 2);
		const arms = Array.from({ length: n }, (_, k) => k / n * 6.28 + between(r, -.25, .25)).sort((a, b) => Math.sin(a) - Math.sin(b));
		const arm = (x, y, a, long, fork) => {
			for (let k = 0; k <= long; k++) {
				const i = x + Math.cos(a) * k, j = y + Math.sin(a) * k * .82, t = 1.8 - Math.cos(a) * .7 - Math.sin(a) * .5 + k / long;
				p.put(i, j, m, t);
				p.put(i + 1, j, m, t - .6);
				p.put(i, j + 1, m, t - 1);
			}
			const ex = x + Math.cos(a) * long, ey = y + Math.sin(a) * long * .82;
			if (fork) {
				arm(ex, ey, a - .55, long * .55, false);
				arm(ex, ey, a + .55, long * .55, false);
			} else p.put(ex, ey, m, top);
		};
		for (const a of arms) arm(cx, cy, a, between(r, 4.4, 6), true);
		p.dab([
			[0, 0],
			[1, 0],
			[0, 1]
		], cx, cy, m, 1);
	} else if (kind === 2) {
		const q = between(r, 7.5, 10.5), turn = r() * 6;
		for (let k = 0; k < 3; k++) {
			const rad = q * (1 - k * .29), ox = -k * .9, oy = -k * 1.1;
			for (let y = -12; y <= 12; y++) for (let x = -14; x <= 14; x++) {
				const a = Math.atan2(y / .8, x), d = Math.hypot(x, y / .8) / (rad * (1 + .07 * Math.sin(a * 8 + turn + k * 1.7) + .08 * Math.sin(a * 3 - turn * 2 + k)));
				if (d > 1) continue;
				const sun = -Math.cos(a) * .7 - Math.sin(a) * .8;
				p.put(cx + ox + x, cy + oy + y, m, Math.max(0, Math.min(top, d > .82 ? 3.1 + sun : d > .6 || k === 2 ? 1.9 + sun * .6 : .6)));
			}
		}
	} else {
		const n = 5 + Math.floor(r() * 3), tubes = Array.from({ length: n }, (_, k) => ({
			x: cx + Math.cos(k / n * 6.28) * (k ? 5.2 : 0) + between(r, -1, 1),
			y: cy + Math.sin(k / n * 6.28) * (k ? 4 : 0) + between(r, -.8, .8),
			q: between(r, 1.9, 2.9)
		})).sort((a, b) => a.y - b.y);
		for (const t of tubes) {
			for (let j = 0; j < 4; j++) for (let x = -Math.round(t.q); x <= t.q; x++) p.put(t.x + x, t.y + j, m, x < 0 ? 2 : 1);
			ellipse(t.x, t.y, t.q, t.q * .8, (x, y, u, v) => p.put(x, y, m, u * u + v * v > .34 ? u + v < .2 ? top : top - 1 : 0));
		}
	}
	p.prune(m);
	p.edge(m, 0, cx, 11);
	return p.sprite(cx, cy, { flat: true });
}
function urchin(seed) {
	const r = dice(seed * 73 + 17), p = new Paint(13, 13), m = p.use([
		P.heather[0],
		P.blue[1],
		P.heather[1],
		P.heather[2],
		P.heather[4]
	]), q = seed % 2 ? 5 : 4, n = 12;
	for (let k = 0; k < n; k++) {
		const a = k / n * 6.28 + r() * .1, long = q + (k % 2 ? 0 : .8);
		for (let j = 0; j <= long; j++) p.put(6 + Math.cos(a) * j, 6 + Math.sin(a) * j, m, Math.cos(a) + Math.sin(a) < 0 ? 2 : 0);
	}
	ellipse(6, 6, q * .55, q * .55, (x, y, u, v) => p.put(x, y, m, u + v < -.6 ? 3 : u + v < .4 ? 1 : 0));
	p.put(5, 5, m, 4);
	return p.sprite(6, 6, { flat: true });
}
// switched/src/nature-reef.ts
const ramp$3 = (...s) => s.map(ink);
const AQUA = ramp$3("#1c4a6c", "#2a7290", "#43a3ac", "#7fd0c6", "#c8f2de", "#f6fff0");
const ROSE = ramp$3("#5c1f52", "#a02f6a", "#d9528a", "#f78bab", "#fdc6cc", "#fff0e6");
const HONEY = ramp$3("#6e3d22", "#b06c26", "#e39a34", "#f9c654", "#fee694", "#fffbd8");
const LETTUCE = ramp$3("#2a5248", "#4a7c56", "#7aa866", "#aece80", "#d6e8a6", "#f4fbd4");
const PLUM = ramp$3("#33225a", "#54398a", "#7e5cb8", "#ac8cdc", "#d6c0f2", "#f6ecff");
const TANG = ramp$3("#6a2430", "#b0402f", "#e36a3c", "#f99a5a", "#fdc88c", "#fff0cc");
/** Coral of one of six kinds. `frame` 0–3 moves the arms of the one that has them. */
function coral(kind, seed, frame = 0) {
	const r = dice(seed * 83 + kind * 19 + 5), p = new Paint(38, 34), cx = 19, cy = 17;
	if (kind === 0) {
		const m = p.use(AQUA), n = 6 + Math.floor(r() * 3), q = between(r, 9, 13), spin = r() * 6;
		for (const [k, t] of [[1, 0], [.62, 1]]) for (let y = -14; y <= 14; y++) for (let x = -16; x <= 16; x++) {
			const a = Math.atan2(y / .84, x) + spin + t * .5, d = Math.hypot(x, y / .84), part = (a / 6.283 * n % 1 + 1) % 1, petal = Math.sin(part * Math.PI);
			const edge = q * k * (.66 + .34 * Math.sqrt(petal));
			if (d > edge) continue;
			const sun = (-x * .7 - y * .8) / q;
			p.put(cx + x, cy + y, m, part < .1 || part > .92 ? .6 : d > edge - 1.7 ? 3.9 + sun : d > edge - 3.2 ? 2.7 + sun * .8 : 1.7 + sun * .7);
		}
		ellipse(cx, cy, 2.3, 2, (x, y, u, v) => p.put(x, y, m, u + v < 0 ? 1 : 0));
	} else if (kind === 1) {
		const m = p.use(ROSE), n = 15 + Math.floor(r() * 4), q = between(r, 10, 14);
		for (const under of [true, false]) for (let k = 0; k < n; k++) {
			if (k % 2 === 0 !== under) continue;
			const a = k / n * 6.283 + r() * .18, long = q * (under ? 1 : .78), wave = Math.sin(frame / 4 * 6.283 + k * 1.3) * .24;
			for (let j = 2; j <= long; j++) {
				const u = j / long, b = a + wave * u * u, x = cx + Math.cos(b) * j, y = cy + Math.sin(b) * j * .84, t = (under ? 1.1 : 2.1) + u * 1.1 - Math.cos(b) * .3 - Math.sin(b) * .3;
				p.put(x, y, m, t);
				if (u < .55 || under) p.put(x + (Math.abs(Math.sin(b)) > .7 ? 1 : 0), y + (Math.abs(Math.sin(b)) > .7 ? 0 : 1), m, t - .9);
				if (j > long - 1) p.put(x, y, m, 5);
			}
		}
		ellipse(cx, cy, 3.1, 2.6, (x, y, u, v) => p.put(x, y, m, u * u + v * v < .3 ? 0 : u + v < 0 ? 3 : 1));
	} else if (kind === 2) {
		const m = p.use(HONEY), n = 15 + Math.floor(r() * 6), q = between(r, 8, 11);
		const horns = Array.from({ length: n }, (_, k) => {
			const a = k * 2.4, d = Math.sqrt((k + .4) / n) * q;
			return {
				x: cx + Math.cos(a) * d,
				y: cy + Math.sin(a) * d * .84,
				a,
				d: d / q
			};
		}).sort((a, b) => b.d - a.d);
		for (const h of horns) for (let j = 4; j >= 0; j--) {
			const x = h.x + Math.cos(h.a) * j * h.d * .9 - Math.cos(h.a) * 2, y = h.y + Math.sin(h.a) * j * h.d * .8 - Math.sin(h.a) * 2;
			for (const [i, k] of [
				[0, 0],
				[1, 0],
				[0, 1],
				[1, 1]
			]) p.put(x + i, y + k, m, j === 4 ? i + k === 0 ? 5 : 4 : 3.2 - i * .9 - k * 1.1 - (4 - j) * .3);
		}
	} else if (kind === 3) {
		const m = p.use(LETTUCE), q = between(r, 10, 14), spin = r() * 6;
		for (let k = 0; k < 4; k++) {
			const rad = q * (1 - k * .25), ox = Math.cos(spin + k * 2.2) * k * .8, oy = Math.sin(spin + k * 2.2) * k * .6;
			for (let y = -16; y <= 16; y++) for (let x = -18; x <= 18; x++) {
				const a = Math.atan2(y / .84, x), d = Math.hypot(x, y / .84) / (rad * (1 + .1 * Math.sin(a * 5 + spin * 2 + k * 2) + .05 * Math.sin(a * 11 + k)));
				if (d > 1) continue;
				const sun = -Math.cos(a) * .55 - Math.sin(a) * .65;
				p.put(cx + ox + x, cy + oy + y, m, d > .84 ? 4 + sun : d > .66 ? 2.8 + sun * .6 : 1.4);
			}
		}
	} else if (kind === 4) {
		const m = p.use(PLUM), q = between(r, 7, 11.5);
		ellipse(cx, cy, q, q * .86, (x, y, u, v) => {
			const w = Math.sin(x * .95 + 1.7 * Math.sin(y * .62 + seed)) + Math.sin(y * .95 + 1.7 * Math.sin(x * .55 - seed)), sun = 2.7 - u * 1.3 - v * 1.5;
			p.put(x, y, m, sun + (w > .15 ? .7 : w > -.4 ? 0 : -1.2));
		});
	} else {
		const m = p.use(TANG), a0 = between(r, -2.6, -.5), q = between(r, 12, 15);
		for (let y = -16; y <= 16; y++) for (let x = -18; x <= 18; x++) {
			const px = x + Math.cos(a0) * q * .45, py = y + Math.sin(a0) * q * .4, d = Math.hypot(px, py / .84), a = Math.atan2(py / .84, px) - a0, turn = Math.atan2(Math.sin(a), Math.cos(a));
			if (d > q * (1 + .07 * Math.sin(turn * 9)) || Math.abs(turn) > .92) continue;
			const rib = Math.abs((turn * 5.4 % 1 + 1) % 1 - .5) > .28, lace = Math.round(d) % 3 === 0;
			if (rib || lace || d < 4) p.put(cx + x, cy + y, m, d > q - 2 ? 4 : rib ? 2.7 - turn * .7 + d / q : 1.5);
		}
	}
	return p.sprite(cx, cy, { flat: true });
}
/** A starfish, or a giant clam with its bright lips. */
function starfish(seed) {
	const r = dice(seed * 89 + 3), p = new Paint(15, 15), m = p.use([
		TANG,
		P.blue,
		ROSE,
		HONEY
	][seed % 4]), spin = r() * 6;
	for (let k = 0; k < 5; k++) for (let j = 0; j <= 5.4; j += .5) {
		const a = spin + k * 1.2566, x = 7 + Math.cos(a) * j, y = 7 + Math.sin(a) * j * .86, t = 3 - Math.cos(a) * .6 - Math.sin(a) * .9;
		p.put(x, y, m, t);
		if (j < 4) {
			p.put(x + 1, y, m, t - 1);
			p.put(x, y + 1, m, t - 1.3);
		}
	}
	p.put(7, 7, m, 5);
	return p.sprite(7, 7, { flat: true });
}
function clam(seed) {
	const p = new Paint(20, 14), m = p.use(P.shingle), lip = p.use(seed % 2 ? AQUA : PLUM);
	ellipse(10, 7, 8, 5, (x, y, u, v) => p.put(x, y, m, 3.6 - v * 2 - u - (Math.sin(u * 9) > .3 ? 1 : 0)));
	ellipse(10, 7, 6.6, 2.6, (x, y) => {
		const mid = 7 + Math.round(Math.sin(x * 1.5) * 1.1);
		if (y === mid) p.put(x, y, lip, 0);
		else if (Math.abs(y - mid) < 2) p.put(x, y, lip, y < mid ? 4 : 2);
	});
	return p.sprite(10, 7, { flat: true });
}
/** A coconut palm, leaning, its fronds a star seen from above and a little in front. */
function palm(seed) {
	const r = dice(seed * 97 + 11), p = new Paint(80, 84), wood = p.use(P.bark), leaf = p.use(P.leaf), nut = p.use(P.wood), fx = 40, fy = 80, lean = seed % 2 ? 9 : -8;
	const hx = fx + lean, hy = 34;
	for (let k = 0; k <= 60; k++) {
		const u = k / 60, x = fx + lean * u * u, y = fy - 46 * u, wide = u < .1 ? 3 : 2;
		for (let i = 0; i <= wide; i++) p.put(x - 1 + i, y, wood, (i === 0 ? 4 : i === 1 ? 3 : 1.4) - (Math.round(y) % 4 === 0 ? 1 : 0));
	}
	const n = 11, fronds = Array.from({ length: n }, (_, k) => ({
		a: k / n * 6.283 + between(r, -.15, .15),
		long: between(r, 21, 27)
	})).sort((a, b) => Math.sin(a.a) - Math.sin(b.a));
	const draw = (f) => {
		const c = Math.cos(f.a), s = Math.sin(f.a);
		for (let j = 0; j <= f.long * 1.6; j++) {
			const u = j / (f.long * 1.6), d = f.long * u, x = hx + c * d, y = hy + s * d * .62 - Math.sin(u * 2.4) * 9 + u * u * 10;
			const wide = Math.sin(Math.min(1, u * .9 + .14) * Math.PI) * 5.4, sun = 3.1 - s * .9 - c * .5;
			for (let i = 0; i <= wide; i++) {
				if (i > 1.5 && (j + i) % 3 === 0) continue;
				p.put(x - s * i * .3, y + i, leaf, sun - .5 - i * .35);
				if (i < wide * .6) p.put(x + s * i * .3, y - i * .7, leaf, sun + .6 - i * .1);
			}
			p.put(x, y, leaf, sun + 1.4);
		}
	};
	fronds.slice(0, 5).forEach(draw);
	for (const [x, y] of [
		[-2, 3],
		[2, 4],
		[0, 5]
	]) ellipse(hx + x, hy + y - 3, 1.8, 1.8, (i, j, u, v) => p.put(i, j, nut, u + v < -.3 ? 4 : u + v < .5 ? 2 : 1));
	fronds.slice(5).forEach(draw);
	p.tidy(1, leaf);
	p.prune(leaf);
	return p.sprite(fx, fy);
}
// switched/src/nature-blossom.ts
const ramp$2 = (...s) => s.map(ink);
const PETAL = ramp$2("#8a5470", "#c07e94", "#e6a9b0", "#f8cfc8", "#feeade", "#fffdf4");
const BLADE = ramp$2("#24503c", "#3f7440", "#6c9a3e", "#a2c044", "#d6dc62", "#f6f3a0");
const STONE$2 = ramp$2("#2f4a66", "#4a6a80", "#6b8c98", "#93aeac", "#bccbbc", "#e2e4cc");
/** A crooked old fruit tree in blossom, young leaves showing through. */
function blossom(seed, size = 1) {
	const r = dice(seed * 13 + 40), S = size, w = Math.round(76 * S + 8), h = Math.round(70 * S + 6), p = new Paint(w, h), bark = p.use(P.bark), m = p.use(PETAL), leaf = p.use(P.leaf), cx = w / 2, foot = h - 3, way = seed % 2 ? 1 : -1;
	p.limb(cx, foot, cx + 4 * way * S, foot - 14 * S, 7 * S, 5 * S, bark, [
		0,
		1,
		2,
		3
	]);
	p.limb(cx + 4 * way * S, foot - 14 * S, cx - 14 * way * S, foot - 30 * S, 5 * S, 3 * S, bark, [
		0,
		1,
		2,
		3
	]);
	p.limb(cx + 4 * way * S, foot - 13 * S, cx + 22 * way * S, foot - 27 * S, 4 * S, 2 * S, bark, [
		0,
		1,
		3
	]);
	p.limb(cx - 4 * way * S, foot - 21 * S, cx - 26 * way * S, foot - 25 * S, 3 * S, 2 * S, bark, [0, 2]);
	for (const [dx, t] of [
		[-5, 2],
		[-4, 3],
		[4, 0],
		[5, 0]
	]) p.put(cx + dx * S, foot, bark, t);
	const whole = {
		x: cx,
		y: foot - 38 * S,
		rx: 33 * S,
		ry: 24 * S
	}, clumps = [];
	const add = (dx, dy, q, up = 0) => clumps.push({
		x: cx + (dx * way + between(r, -1.5, 1.5)) * S,
		y: whole.y + (dy + between(r, -1.5, 1.5)) * S,
		rx: q * S * 1.15,
		ry: q * S * .8,
		up
	});
	add(2, -16, 11, .08);
	add(-14, -11, 10, .1);
	add(16, -9, 10);
	add(-26, -1, 9, .05);
	add(0, -4, 11, .06);
	add(27, 1, 8.5, -.04);
	add(-14, 6, 9);
	add(13, 7, 9.5, -.04);
	add(-29, 9, 6.5, -.04);
	add(1, 11, 7, -.12);
	add(26, 11, 6.5, -.12);
	crown(p, r, m, clumps, {
		whole,
		dabs: LEAVES,
		gap: 2.7,
		base: 2.2,
		contrast: 3.4,
		share: .36,
		most: 5,
		crease: .5,
		least: 1
	});
	for (let k = 0; k < 34 * S; k++) {
		const x = cx + between(r, -34, 34) * S, y = whole.y + between(r, -20, 19) * S;
		if (p.is(Math.round(x), Math.round(y), m)) p.dab(SMALL[k % SMALL.length], x, y, leaf, 3 - (y - whole.y) / (14 * S) + between(r, -.4, .4));
	}
	p.prune(m);
	p.prune(leaf);
	p.tidy(1, m);
	p.edge(m, 1, whole.x, whole.y);
	return p.sprite(cx, foot);
}
/** Kelp come up to the surface and lying along it, combed by the current. */
function kelpTop(seed) {
	const r = dice(seed * 59 + 21), p = new Paint(72, 48), m = p.use(BLADE), n = 2 + seed % 2;
	for (let k = 0; k < n; k++) {
		const x0 = 6 + between(r, 0, 10), y0 = 13 + (k + .5) / n * 24 + between(r, -2, 2), long = between(r, 34, 46), slope = between(r, -.14, .14), roll = r() * 6;
		const at = (j) => y0 + slope * j + Math.sin(j * .2 + roll) * 1.8;
		const leaves = [];
		for (let j = 1; j < long; j += between(r, 2.6, 4.2)) leaves.push({
			j,
			side: leaves.length % 2 ? 1 : -1,
			size: between(r, 9, 14) * (1 - j / long * .45),
			tone: between(r, 2, 3.4)
		});
		const leaf = (l) => {
			const a = l.side * between(r, .5, .8), ca = Math.cos(a), sa = Math.sin(a);
			for (let q = 0; q <= l.size; q += .6) {
				const v = q / l.size, wide = Math.sin(Math.min(1, v * .92 + .1) * Math.PI) * l.size * .19, bend = v * v * 2.6 * -l.side;
				for (let i = -wide; i <= wide; i += .6) p.put(x0 + l.j + ca * q - sa * i, at(l.j) + (sa * q + ca * i) * .8 + bend * .5, m, Math.abs(i) < .4 && v < .8 ? l.tone - 1 : l.tone + (i * l.side * ca < 0 === l.side > 0 ? 1.1 : -.5) + v * .5);
			}
		};
		leaves.filter((l) => l.side < 0).forEach(leaf);
		for (let j = 0; j < long; j++) {
			p.put(x0 + j, at(j), m, 1);
			if (j < long * .6) p.put(x0 + j, at(j) + 1, m, 0);
		}
		leaves.filter((l) => l.side > 0).forEach(leaf);
	}
	p.prune(m);
	p.tidy(1, m);
	return p.sprite(36, 24, { flat: true });
}
/** A heap of rounded stones on the bed, the near ones over the far. */
function cobbles(seed) {
	const r = dice(seed * 73 + 6), p = new Paint(62, 44), m = p.use(STONE$2), n = 7 + seed % 4;
	const all = Array.from({ length: n }, () => ({
		x: between(r, 12, 50),
		y: between(r, 13, 33),
		q: between(r, 5, 11)
	})).sort((a, b) => a.y - b.y);
	for (const s of all) {
		const tilt = between(r, -.3, .3), dark = between(r, -.5, .4);
		ellipse(s.x, s.y, s.q, s.q * .74, (x, y, u, v) => {
			const sun = -u * .8 - v * 1.15 + tilt, t = 2.3 + dark + sun * 1.7;
			p.put(x, y, m, u * u + v * v > .84 && u + v > .1 ? 0 : Math.round(t));
		});
	}
	p.tidy(1, m);
	return p.sprite(31, 24, { flat: true });
}
// switched/src/nature-grotto.ts
const ramp$1 = (...s) => s.map(ink);
const STONE$1 = ramp$1("#2b3260", "#434f86", "#626ba0", "#868db6", "#a3b0b8", "#bfd0c0", "#e2ecd2");
const TRUNK = ramp$1("#5a2f3a", "#8a4a42", "#b86a48", "#dc9358", "#f2bd78");
const THRIFT = ramp$1("#8a3f7c", "#b45c9c", "#d886bc", "#eeb0d8", "#fbdcee");
const HOLLOW = ramp$1("#141c40", "#1d2a56", "#2a4070");
/** A rock in the grotto's own stone. */
function slab(seed, w) {
	const s = rock(seed, w, "land"), out = sprite(s.w, s.h, s.ax, s.ay);
	for (let i = 0; i < s.px.length; i++) {
		const k = P.rock.indexOf(s.px[i]);
		out.px[i] = k >= 0 ? STONE$1[k] : s.px[i];
	}
	return out;
}
/** The rocks and the mouth between them. Its foot is the front slabs'. */
function grotto() {
	const W = 104, s = sprite(W, 92, 50, 84), lay = (seed, w, x, y) => {
		const q = slab(seed, w);
		stamp(s, q, x - q.ax, y - q.ay);
	};
	lay(4, 58, 45, 58);
	lay(9, 40, 72, 62);
	lay(2, 34, 20, 66);
	ellipse(52, 73, 20, 17, (x, y, u) => {
		if (y < 81 && !s.px[y * W + x]) put(s, x, y, STONE$1[u < -.2 ? 1 : 0]);
	});
	ellipse(52, 73, 15, 13, (x, y, u, v) => {
		if (y < 80) put(s, x, y, HOLLOW[u * u + v * v > .72 ? 2 : v < -.1 ? 0 : 1]);
	});
	for (const [x, y, n] of [
		[
			45,
			76,
			5
		],
		[
			54,
			77,
			7
		],
		[
			49,
			79,
			9
		],
		[
			58,
			74,
			3
		]
	]) for (let k = 0; k < n; k++) put(s, x + k, y, k === 0 || k === n - 1 ? P.sea[4] : P.sea[2]);
	lay(6, 36, 21, 82);
	lay(11, 30, 82, 82);
	lay(3, 16, 38, 84);
	lay(5, 14, 68, 84);
	return trim(s);
}
/** A tree grown out sideways from its foot, `long` pixels to the right, its leaves hanging in bunches. */
function leaner() {
	const r = dice(31), p = new Paint(108, 92), wood = p.use(TRUNK), m = p.use(P.leaf), fx = 10, foot = 78;
	const at = (u) => [fx + 62 * u, foot - 12 * Math.sin(u * 1.9) - 32 * u ** 2.4];
	const branch = (u, dx, dy, a) => {
		const [x, y] = at(u);
		p.limb(x, y, x + dx, y + dy, a, 2, wood, [
			0,
			1,
			2,
			3
		]);
	};
	branch(.52, 4, -30, 4);
	branch(.72, 22, 6, 3);
	branch(.95, 20, -10, 3);
	for (let u = 0; u <= 1; u += .008) {
		const [x, y] = at(u), t = 9.5 - 5.5 * u, n = Math.round(t);
		for (let k = 0; k < n; k++) {
			const v = k / n;
			p.put(x + v * 2, y - t / 2 + k, wood, v < .2 ? 4 : v < .5 ? 3 : v < .8 ? 1.6 : 0);
		}
		if (Math.round(u * 125) % 9 === 0) p.put(x, y, wood, 1);
	}
	for (const [dx, dy] of [
		[-6, 5],
		[3, 7],
		[8, 4]
	]) p.limb(12, 77, 12 + dx, foot + dy, 4, 2, wood, [
		0,
		1,
		3
	]);
	const heap = (x, y, n, q) => {
		const whole = {
			x,
			y,
			rx: n * 1.1,
			ry: n * .8
		}, clumps = [];
		for (let k = 0; k < 6; k++) {
			const a = k / 6 * 6.283 - 1.6, d = k ? .58 : .2;
			clumps.push({
				x: x + Math.cos(a) * n * d,
				y: y + Math.sin(a) * n * .62 * d,
				rx: q * between(r, .86, 1.1),
				ry: q * between(r, .66, .8),
				up: Math.sin(a) < 0 ? .1 : -.08
			});
		}
		crown(p, r, m, clumps, {
			whole,
			dabs: LEAVES,
			gap: 2.7,
			base: 1.7,
			contrast: 3.7,
			share: .36,
			most: 5,
			crease: .4
		});
		for (let k = -2; k <= 2; k++) {
			const bx = x + k * n * .4 + between(r, -2, 2), long = between(r, 7, 17) * (k % 2 ? 1 : .6), t = 3.2 - k * .4;
			for (let j = 0; j < long; j += 2) p.dab(LEAVES[(k + j + 9) % LEAVES.length], bx + Math.sin(j * .4 + k) * 1.4, y + n * .5 + j, m, t - j / long * 1.8);
		}
	};
	heap(45, 30, 17, 11);
	heap(90, 44, 15, 10);
	heap(70, 33, 20, 12);
	p.prune(m);
	p.tidy(2, m);
	p.edge(m, 0, 60, 18);
	return p.sprite(fx, foot);
}
/** Thrift: a cushion of leaves with pink heads standing over it. */
function thrift(seed) {
	const r = dice(seed * 41 + 7), p = new Paint(30, 30), leaf = p.use(P.moss), pink = p.use(THRIFT), n = 2 + seed % 3;
	ellipse(15, 24, 7.5 + n, 3.6, (x, y, u, v) => {
		if (u * u + v * v < .8 + r() * .3) p.put(x, y, leaf, 2.6 - u - v * 1.6 + (r() < .25 ? 1 : 0));
	});
	for (let k = 0; k < n; k++) {
		const x = 15 + (k - (n - 1) / 2) * 7 + between(r, -1, 1), top = 24 - between(r, 9, 15);
		for (let y = 23; y > top; y--) p.put(x, y, leaf, 3);
		ellipse(x, top, 4.4, 2.6, (i, j, u, v) => p.put(i, j, pink, v < -.3 ? u < .2 ? 4 : 3 : v < .35 ? 2.4 - u * .6 : 1));
		p.put(x - 2, top + 2, pink, 0);
		p.put(x + 2, top + 2, pink, 0);
	}
	return p.sprite(15, 26, { flat: true });
}
/** The spring's fall down the rocks beside the mouth, eight frames round: white strands sliding down a dark slip, and its foam. */
function falls(frame) {
	const s = sprite(20, 52, 9, 47, { flat: true }), W = P.sea, f = (frame % 8 + 8) % 8;
	for (let y = 0; y < 42; y++) {
		const wide = y < 6 ? 7 : y < 18 ? 6 : 8, x0 = 6 - (y > 17 ? 1 : 0) + Math.round(Math.sin(y * .3) * .6);
		for (let i = 0; i < wide; i++) {
			if (y > 17 && y < 27 && i >= 3 && i < 5) continue;
			const strand = (y * 1 + i * 11 + i % 3 * 5 - f * 3 + 96) % 12;
			put(s, x0 + i, y, y < 2 ? P.foam[2] : strand < 4 ? P.foam[2] : strand < 6 ? P.foam[1] : strand < 9 ? W[1] : i === wide - 1 ? W[4] : W[2]);
		}
	}
	for (let k = 0; k < 9; k++) {
		const x = 2 + k * 2, up = Math.round(1.6 + 1.6 * Math.sin(k * 2.4 + f * .785));
		ellipse(x, 44 - up * .5, 2.2, 1.4 + up * .4, (i, j, u, v) => put(s, i, j, v < .1 ? P.foam[2] : u < .4 ? P.foam[1] : P.foam[0]));
	}
	return s;
}
// switched/src/nature-plates.ts
const ramp = (...s) => s.map(ink);
const HUES = [
	ramp("#1f4a58", "#2f6f6e", "#4c9a80", "#7cc48e", "#b6e2a0", "#e8f8c4"),
	ramp("#3a2f62", "#5a4d8e", "#7f74b4", "#a8a2d2", "#d0cdea", "#f2f0fb"),
	ramp("#5e3a2c", "#926030", "#c48e3c", "#e6bc58", "#f8e08c", "#fff8d2"),
	ramp("#1c3f66", "#2a648e", "#4090ac", "#6cbcc4", "#a8e0d6", "#e6faf0")
];
/** Three or four shelves, the topmost at the back. */
function plates(kind, seed) {
	const r = dice(seed * 61 + kind * 23 + 9), p = new Paint(54, 44), m = p.use(HUES[kind % HUES.length]), n = 3 + seed % 2, cx = 27;
	for (let k = n - 1; k >= 0; k--) {
		const x0 = cx + (k - (n - 1) / 2) * between(r, 3, 7) * (seed % 2 ? 1 : -1), y0 = 13 + k * 6, q = between(r, 9, 13) + (k === 0 ? 0 : 2), turn = r() * 6;
		const rim = (a) => q * (1 + .13 * Math.sin(a * 3 + turn) + .07 * Math.sin(a * 7 + turn * 2));
		for (let lift = 2; lift >= 0; lift--) for (let y = -15; y <= 15; y++) for (let x = -20; x <= 20; x++) {
			const a = Math.atan2(y / .56, x), d = Math.hypot(x, y / .56) / rim(a);
			if (d > 1) continue;
			const sun = -Math.cos(a) * .5 - Math.sin(a) * .6;
			p.put(x0 + x, y0 + y + lift, m, lift ? lift === 2 ? 0 : 1 : d > .86 ? 4.4 + sun * .8 : d > .5 && d < .6 ? 2.2 : 3 + sun * .5);
		}
	}
	return p.sprite(cx, 26, { flat: true });
}
// switched/src/nature-stones.ts
/** Rows of a stone below the water. */
const UNDER = 7;
/** `w` across, `d` from back to front, `side` tall above the water. */
function flatStone(seed, w, d, side) {
	const r = dice(seed * 71 + 5), rock = P.rock, W = w + 6, top = sprite(W, d + side + 3, W >> 1, d + side - 1), foot = sprite(W, d + side + UNDER + 3, W >> 1, d + side - 1);
	const n = 6 + Math.floor(r() * 2), turn = r() * 6, pull = Array.from({ length: n }, () => .8 + r() * .28);
	const inside = (x, y) => {
		const u = (x - W / 2 + .5) / (w / 2), v = (y - d / 2 + .5) / (d / 2), a = (Math.atan2(v, u) / 6.2832 * n + turn + n * 4) % n, k = Math.floor(a), e = a - k;
		return (pull[k] + (pull[(k + 1) % n] - pull[k]) * e) * (1 - Math.sin(e * Math.PI) * .13) - Math.pow(Math.abs(u) ** 2.5 + Math.abs(v) ** 2.5, .4);
	};
	const cut = .08 + r() * .4, lean = .35 + r() * .9, warm = [
		rock[2],
		rock[3],
		P.shingle[3],
		P.sand[2],
		rock[5],
		P.sand[4],
		rock[6]
	];
	for (let x = 0; x < W; x++) {
		let last = -1;
		for (let y = 0; y < d + 1; y++) {
			const e = inside(x, y);
			if (e <= 0) continue;
			last = y;
			const u = (x - W / 2) / (w / 2), v = (y - d / 2) / (d / 2), plane = u * lean + v + (Math.floor(noise(x / 5 + seed, y / 5) * 3) - 1) * .12;
			let k = plane > cut + .62 ? 3 : plane > cut ? 4 : 5;
			if (e < .1 && u * .7 + v < -.15) k = 6;
			if (plane > cut && plane < cut + .11) k = 2;
			if (noise(x / 3.4 + seed * 3, y / 2.2) > .82 && k > 3) k--;
			put(top, x, y, warm[k]);
		}
		if (last < 0) continue;
		const u = (x - W / 2) / (w / 2), facet = Math.floor((x + noise(x / 7, seed) * 7) / 7), light = hash(facet, seed), joint = Math.floor((x - 1 + noise((x - 1) / 7, seed) * 7) / 7) !== facet;
		for (let j = 1; j <= side + UNDER; j++) {
			let k = u < -.45 ? 4 : u < .3 ? 3 : 2;
			if (light > .7) k++;
			else if (light < .25) k--;
			if (joint) k--;
			if (j === 1) k = Math.min(5, k + 1);
			if (j >= side - 1) k--;
			const c = rock[Math.max(1, Math.min(5, k))];
			if (j <= side) put(top, x, last + j, c);
			else if (j < side + UNDER - hash(x >> 1, seed + 4) * 4) put(foot, x, last + j, j - side > UNDER * .55 ? P.weed[1] : k > 2 ? P.moss[2] : P.moss[1]);
		}
	}
	return {
		top,
		foot,
		w,
		d,
		side
	};
}
// switched/src/nature-wreck.ts
const LONG = 100;
const BEAM = 17;
const LEAN = -.3;
const COS = Math.cos(LEAN);
const SIN = Math.sin(LEAN);
const W = 178;
const H = 118;
const CX = 82;
const CY = 46;
/** Half her width, `u` from the stern (0) to the bow (1). */
const beam = (u) => u < 0 || u > 1 ? -1 : BEAM * Math.min(1, .7 + u * 1.3) * (u > .52 ? Math.sqrt(Math.max(0, 1 - ((u - .52) / .48) ** 2.2)) : 1);
/** Where a spot on her deck is in the picture. */
const deck = (u, v) => {
	const a = (u - .46) * LONG;
	return [CX + a * COS - v * SIN, CY + (a * SIN + v * COS) * .74];
};
const thick = (s, x0, y0, x1, y1, w, lit, mid, dark) => {
	const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)), flat = Math.abs(x1 - x0) > Math.abs(y1 - y0);
	for (let i = 0; i <= n; i++) for (let k = 0; k < w; k++) {
		const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n);
		put(s, x + (flat ? 0 : k), y + (flat ? k : 0), k === 0 ? lit : k === w - 1 ? dark : mid);
	}
};
function wreck() {
	const low = sprite(W, H, CX, CY), ship = sprite(W, H, CX, CY), grey = P.grey, wood = P.wood, sand = P.sand;
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const r = Math.hypot((x - CX - 8) / 80, (y - CY - 10) / 50) + (noise(x / 9, y / 7) - .5) * .3;
		if (r < .9) put(low, x, y, r > .78 ? sand[2] : noise(x / 16 + 4, y / 6) > .56 ? sand[4] : sand[3]);
	}
	const inside = (x, y) => {
		const dx = x - CX, dy = (y - CY) / .74, u = (dx * COS + dy * SIN) / LONG + .46, v = -dx * SIN + dy * COS;
		return [
			u,
			v,
			beam(u) - Math.abs(v)
		];
	};
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x - 9, y - 15)[2] > 0 && at(low, x, y)) put(low, x, y, P.shingle[0]);
	const [mx, my] = deck(.56, 2), ex = mx + 44, ey = my + 47, yx = mx + 31, yy = my + 33;
	for (let j = 0; j < 30; j++) for (let i = -25; i < 23; i++) {
		const x = Math.round(yx + i * .95 + j * .24), y = Math.round(yy - i * .42 + j * .66);
		if (noise(i / 5 + 30, j / 5) + (j > 20 ? (j - 20) * .035 : 0) + (Math.abs(i) > 19 ? .1 : 0) > .7) continue;
		const fold = Math.sin(i * .62 + j * .09) + (noise(i / 3, j / 6) - .5);
		for (const q of [0, 1]) put(low, x + q, y, fold > .55 ? P.foam[2] : fold > -.35 ? P.blue[5] : P.blue[4]);
	}
	thick(low, yx - 25, yy + 11, yx + 25, yy - 11, 3, wood[4], wood[2], wood[0]);
	for (let i = 0; i <= 26; i++) {
		const [bx, by] = deck(.97, 0), u = i / 26, x = Math.round(bx + 2 + u * 24), y = Math.round(by + 8 + u * 20 - Math.sin(u * 3) * 7);
		if (i % 3 < 2) {
			put(low, x, y, P.rock[4]);
			put(low, x, y + 1, P.rock[1]);
		}
	}
	stamp(low, fromMap([
		"...kkk....",
		"...k.k....",
		"....k.....",
		".jjjkjjjk.",
		"....kk....",
		"....jk....",
		"j...jk...j",
		"jk..jk..jk",
		".kkkjkkkk.",
		"...kkkk..."
	], {
		j: P.rock[4],
		k: P.rock[1]
	}), Math.round(deck(.97, 0)[0] + 21), Math.round(deck(.97, 0)[1] + 26));
	for (let x = 0; x < W; x++) {
		let edge = -1;
		for (let y = 0; y < H; y++) if (inside(x, y)[2] > 0) edge = y;
		if (edge < 0) continue;
		const u = inside(x, edge)[0], tall = Math.round(13 - Math.max(0, u - .7) * 14);
		for (let j = 1; j <= tall; j++) {
			const strake = Math.floor((j - 1) / 3), seam = (j - 1) % 3 === 2, q = Math.floor(u * 15 + strake * .4), gone = noise(x / 6 + 11, j / 4 + 3) > .8;
			let c = seam ? wood[0] : strake === 0 ? wood[3] : strake === 1 ? wood[2] : wood[1];
			if (gone) c = P.ink[0];
			else if (j > 3 && j < 8 && u * 15 % 3 < .72 && q > 2 && q < 11) c = P.ink[0];
			else if (hash(x >> 1, (j >> 1) + 7) > .9 && j > 4) c = P.cream[3];
			else if (j > tall - 3) c = P.weed[j & 1 ? 1 : 2];
			put(ship, x, edge + j, c);
		}
	}
	for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
		const [u, v, e] = inside(x, y);
		if (e <= 0) continue;
		const hole = Math.hypot((u - .5) / .15, (v - 2) / 10.5) + (noise(x / 4, y / 4) - .5) * .5, a = u * LONG;
		if (hole < .86 && e > 2.4) {
			const rib = a % 6.4;
			put(ship, x, y, rib < 1.7 ? v < -2 ? wood[3] : wood[2] : hash(x, y) > .985 ? P.gold[4] : v < -4 ? P.ink[0] : P.shingle[0]);
			continue;
		}
		if (e < 2) {
			put(ship, x, y, v < 0 ? grey[4] : grey[3]);
			continue;
		}
		if (e < 3) {
			put(ship, x, y, v < 0 ? wood[0] : wood[1]);
			continue;
		}
		const aft = u < .2, board = aft ? Math.floor(a / 3.4) : Math.floor((v + 40) / 3.4), into = aft ? a % 3.4 : (v + 40) % 3.4, long = aft ? v : a, h = hash(board, 31), butt = Math.abs((long + h * 20) % 21) < .9;
		if (aft && u > .186) {
			put(ship, x, y, wood[0]);
			continue;
		}
		let k = (aft ? 3 : 2) + (h > .62 ? 1 : 0) + (hole < 1.05 ? -1 : 0);
		if (into < 1 || butt) k = aft ? 1 : 0;
		const grown = noise(x / 7 + 60, y / 5 + 2);
		put(ship, x, y, grown > .7 ? P.weed[grown > .78 ? 3 : 2] : grown < .17 ? P.heather[3] : grey[clamp$1(k, 0, 5)]);
	}
	thick(ship, mx, my, mx + (ex - mx) * .34, my + (ey - my) * .34, 4, wood[4], wood[2], wood[0]);
	thick(low, mx + (ex - mx) * .3, my + (ey - my) * .3, ex, ey, 4, wood[4], wood[2], wood[0]);
	rect(ship, Math.round(mx) - 1, Math.round(my) - 1, 6, 2, wood[5]);
	for (const u of [.74]) {
		const [x, y] = deck(u, 0);
		rect(ship, Math.round(x) - 5, Math.round(y) - 3, 10, 7, wood[0]);
		rect(ship, Math.round(x) - 4, Math.round(y) - 2, 8, 4, wood[3]);
		rect(ship, Math.round(x) - 1, Math.round(y) - 2, 1, 4, wood[1]);
	}
	return [{
		s: low,
		up: 3
	}, {
		s: ship,
		up: 38
	}];
}
const STONE = [
	ink("#1c2f4c"),
	ink("#33506e"),
	ink("#5f8290"),
	ink("#a3b9a6"),
	ink("#d6dcb8"),
	ink("#fbf6d6")
];
/** A block: `d` rows of worn top, `h` of front, `chip` for where it is broken. */
function block$1(s, x, y, w, d, h, seed) {
	for (let j = 0; j < d + h; j++) for (let i = 0; i < w; i++) {
		const chip = noise((x + i) / 4 + seed, (y + j) / 4), rim = i === 0 || j === 0;
		if ((i === 0 || i === w - 1) && (j === 0 || j === d + h - 1) || chip > .84 && (i < 3 || i > w - 4)) continue;
		const moss = noise((x + i) / 6 + seed * 2, (y + j) / 4 + 30);
		let k = j < d ? rim ? 5 : i > w - 3 ? 3 : 4 : j === d ? 2 : i > w - 3 ? 0 : 1;
		if (j < d && chip < .2) k--;
		put(s, x + i, y + j, moss > .72 ? P.weed[j < d ? 3 : 1] : STONE[k]);
	}
}
/** A stone cat, sat up straight, its paws together. */
const CAT = [
	".5.....4..",
	".55...44..",
	".555544431",
	".555444431",
	".5a54a4431",
	".555444431",
	"..5544431.",
	"..5444431.",
	".55544431.",
	".555444331",
	"5555444331",
	"5555444331",
	"5554444331",
	"5554443331",
	"5545443321",
	"5545443221",
	".55.442210"
];
const CAT_KEY = {
	0: STONE[0],
	1: STONE[0],
	2: STONE[1],
	3: STONE[2],
	4: STONE[4],
	5: STONE[5],
	a: P.ink[0]
};
function ruin() {
	const w = 136, h = 104, ax = 66, ay = 58, low = sprite(w, h, ax, ay), mid = sprite(w, h, ax, ay), top = sprite(w, h, ax, ay);
	for (let y = 44; y < h; y++) for (let x = 0; x < w; x++) {
		const q = y - 44, row = q < 13 ? 0 : q < 22 ? 1 : q < 36 ? 2 : q < 45 ? 3 : 4, y0 = [
			0,
			13,
			22,
			36,
			45
		][row], tall = [
			13,
			9,
			14,
			9,
			15
		][row], warp = x + hash(row, 3) * 30, wide = [
			23,
			17,
			27,
			19,
			25
		][row], col = Math.floor(warp / wide), ix = warp - col * wide, iy = q - y0;
		const gone = Math.hypot((x - ax) / 62, (y - 68) / 36) + (hash(col, row + 9) - .5) * .6;
		if (gone > .88 || hash(col * 3 + 1, row + 20) < .18) {
			if (gone < 1.15 && noise(x / 9, y / 6) > .36) put(low, x, y, P.sand[noise(x / 7, y / 4) > .6 ? 5 : 4]);
			continue;
		}
		const grass = noise(x / 5 + 9, y / 4), worn = noise(x / 3, y / 3 + 70) * 1.6, tilt = hash(col, row);
		if (ix < 1 + worn || iy < 1 + worn * .5) {
			put(low, x, y, grass > .56 ? P.weed[2] : P.sand[3]);
			continue;
		}
		put(low, x, y, iy >= tall - 1 || ix >= wide - 1 ? STONE[1] : grass > .8 ? P.weed[3] : ix < 3 + worn ? STONE[5] : STONE[tilt > .66 ? 4 : tilt > .3 ? 3 : 2]);
	}
	for (let q = 0; q < 6; q++) {
		const y = 50 - q * 6, x0 = 34 + q, x1 = 98 - q, to = q < 2 ? low : q < 4 ? mid : top;
		for (let x = x0; x < x1; x++) for (let j = 0; j < 6; j++) {
			const chip = noise(x / 5 + q * 9, 4), k = j < 1 ? 5 : j < 3 ? 4 : j === 3 ? 2 : j === 4 ? 1 : 0, grown = noise(x / 6 + q * 5, j / 3 + 50);
			if (chip > .86 && j < 2) {
				put(to, x, y + j, STONE[1]);
				continue;
			}
			put(to, x, y + j, grown > .76 ? P.weed[j < 3 ? 3 : 1] : STONE[k]);
		}
	}
	block$1(top, 36, 4, 62, 16, 0, 5);
	for (let x = 36; x < 98; x++) if ((x - 36) % 15 === 0) for (let y = 5; y < 20; y++) put(top, x, y, STONE[2]);
	for (const [x, s] of [[24, 7], [96, 12]]) {
		block$1(mid, x, 26, 12, 24, 7, s);
		block$1(low, x - 3, 48, 16, 9, 8, s + 1);
		block$1(top, x, 6, 12, 14, 8, s + 2);
	}
	block$1(low, 106, 66, 17, 8, 7, 21);
	block$1(low, 12, 78, 13, 7, 6, 23);
	block$1(low, 88, 88, 10, 5, 5, 27);
	for (let k = 0; k < 3; k++) for (let y = -5; y <= 5; y++) for (let x = 0; x < 9; x++) {
		const cy = 66 - k * 2 + (k === 2 ? 3 : 0), u = y / 5.4;
		put(low, 3 + k * 10 + x, cy + y, x === 0 ? STONE[2] : u < -.5 ? STONE[5] : u < .1 ? STONE[4] : u < .55 ? STONE[2] : STONE[0]);
	}
	const cat = fromMap(CAT, CAT_KEY);
	for (let y = 0; y < 22; y++) for (let x = 0; x < 13; x++) if (at(mid, 23 + x, 34 + y)) put(mid, 23 + x, 34 + y, STONE[x + y > 26 ? 0 : 1]);
	stamp(top, cat, 22, 35);
	for (let j = 0; j < cat.h; j++) for (let i = 0; i < cat.w; i++) {
		const c = at(cat, i, j);
		if (c) put(low, 126 - j, 84 + i, c);
	}
	return [
		{
			s: low,
			up: 30
		},
		{
			s: mid,
			up: 44
		},
		{
			s: top,
			up: 56
		}
	];
}
// switched/src/scene-more.ts
const GROTTO = [1446, 676];
/** The stones at the pond: seed, across, back to front, side, and where the foot of each is. */
const STONES = [
	[
		1,
		34,
		19,
		7,
		777,
		844
	],
	[
		3,
		22,
		13,
		5,
		749,
		836
	],
	[
		2,
		26,
		15,
		6,
		805,
		852
	],
	[
		4,
		15,
		9,
		3,
		794,
		861
	]
].map(([seed, w, d, side, x, y]) => ({
	...flatStone(seed, w, d, side),
	x,
	y
}));
/** Nothing is sown on the bed here. */
const sunkAt = (x, y) => Math.hypot((x - RUIN[0]) / 62, (y - RUIN[1] + 4) / 46) < 1 || Math.hypot((x - WRECK[0] - 6) / 74, (y - WRECK[1] - 8) / 46) < 1;
/** Trees in blossom: where, and how big. */
const BLOSSOMS = [{
	at: [816, 838],
	seed: 1,
	size: 1
}, {
	at: [712, 552],
	seed: 3,
	size: .9
}];
/** Nothing else is sown here. */
const MORE_CLEAR = [
	[GROTTO, 60],
	[[1490, 690], 34],
	[[776, 838], 40],
	[[752, 912], 58],
	[[706, 902], 34],
	[[800, 902], 36],
	...BLOSSOMS.map((b) => [b.at, 26]),
	[PLACES.onePalm, 30]
];
function more({ stand, oneOf, beds }) {
	for (const s of STONES) {
		stand(s.top, s.x, s.y, {
			noShadow: true,
			over: -(s.d + s.side)
		});
		beds.push({
			x: s.x,
			y: s.y,
			s: s.foot,
			deep: 18
		});
	}
	for (const b of BLOSSOMS) stand(blossom(b.seed, b.size), ...b.at, {
		tall: true,
		sway: 1.6
	});
	const [gx, gy] = GROTTO, fall = Array.from({ length: 8 }, (_, f) => falls(f));
	stand(grotto(), gx, gy, { mirror: true });
	stand(leaner(), gx + 34, gy - 4, {
		sway: 1.4,
		mirror: true
	});
	stand(moving(fall, 9), gx + 16, gy + 3, { noShadow: true });
	for (const [x, y, k] of [
		[
			-40,
			6,
			1
		],
		[
			-52,
			-3,
			3
		],
		[
			40,
			9,
			4
		],
		[
			56,
			3,
			2
		]
	]) stand(oneOf("thrift", k / 6, 6, thrift), gx + x, gy + y, {
		noShadow: true,
		sway: 1.3
	});
	const [px, py] = PLACES.onePalm;
	stand(palm(3), px, py, {
		tall: true,
		mirror: true,
		sway: 1.8,
		bare: true
	});
	for (const [at, layers] of [[RUIN, ruin()], [WRECK, wreck()]]) {
		const bed = depthAt(...at);
		for (const l of layers) beds.push({
			x: at[0],
			y: at[1] - (layers.length - layers.indexOf(l)) * .01,
			s: l.s,
			deep: Math.max(10, bed - l.up)
		});
	}
	for (const [x, y, kind, k] of [
		[
			-62,
			26,
			0,
			1
		],
		[
			-52,
			34,
			0,
			3
		],
		[
			66,
			-18,
			4,
			2
		],
		[
			56,
			-26,
			4,
			4
		],
		[
			2,
			56,
			2,
			1
		],
		[
			-14,
			60,
			2,
			3
		],
		[
			84,
			48,
			3,
			2
		]
	]) beds.push({
		x: WRECK[0] + x,
		y: WRECK[1] + y,
		s: coral(kind, k),
		deep: depthAt(...WRECK) - 12
	});
	for (const [x, y, k] of [
		[
			-48,
			-18,
			1
		],
		[
			-54,
			8,
			2
		],
		[
			44,
			-26,
			3
		],
		[
			52,
			-4,
			4
		],
		[
			58,
			18,
			5
		],
		[
			-44,
			44,
			6
		],
		[
			30,
			48,
			2
		]
	]) beds.push({
		x: RUIN[0] + x,
		y: RUIN[1] + y,
		s: oneOf("kelp", k / 7, 6, kelp),
		sway: 1.6,
		deep: 16
	});
	for (let cy = Math.floor(HOME.y0 / 9); cy < HOME.y1 / 9; cy++) for (let cx = Math.floor(HOME.x0 / 13); cx < HOME.x1 / 13; cx++) {
		const x = cx * 13 + (cy & 1) * 6 + Math.floor(cellDice(cx, cy, 71) * 7), y = cy * 9 + Math.floor(cellDice(cx, cy, 72) * 6), z = ledgeAt(x, y);
		if (!z || depthAt(x, y) < z + 8 || coastAt(x, y) > -12) continue;
		const over = ledgeAt(x, y - 8), lip = ledgeAt(x, y + 8) > z || ledgeAt(x, y + 8) === 0, h = cellDice(cx, cy, 73), k = cellDice(cx, cy, 74);
		if (tableAt(x, y - 16) > 0 || over && over < z) continue;
		const bed = gardenAt(x, y, z);
		if (h > (bed ? bed.how * (lip ? .8 : .5) : 0) + (lip ? .03 : .01)) continue;
		const kind = !bed ? 3 : cellDice(cx, cy, 75) < .2 ? bed.garden.other : bed.garden.kind;
		if (lip && bed && k < .3) {
			const hue = bed.garden.plate;
			beds.push({
				x,
				y: y + 4,
				s: aglow(oneOf(`plate${hue}`, k / .3, 4, (s) => plates(hue, s))),
				deep: z - 6,
				tuck: true
			});
		} else {
			const s = oneOf(`coral${kind}`, k, 5, (s) => coral(kind, s));
			beds.push({
				x,
				y,
				s: bed ? aglow(s) : s,
				deep: z - 7,
				tuck: true
			});
		}
	}
	for (let cy = Math.floor(HOME.y0 / 13); cy < HOME.y1 / 13; cy++) for (let cx = Math.floor(HOME.x0 / 17); cx < HOME.x1 / 17; cx++) {
		const x = cx * 17 + Math.floor(cellDice(cx, cy, 61) * 9), y = cy * 13 + Math.floor(cellDice(cx, cy, 62) * 6), coast = coastAt(x, y);
		if (coast > -8 || pondAt(x, y) > -9 || sunkAt(x, y)) continue;
		const h = cellDice(cx, cy, 63), k = cellDice(cx, cy, 64), t = tableAt(x, y);
		const bed = t > 0 && t < 9 && tableAt(x, y + 12) < -1 ? gardenAt(x, y) : null;
		if (bed && h < bed.how * .5) {
			const kind = bed.garden.plate;
			beds.push({
				x,
				y: y + 6,
				s: aglow(oneOf(`plate${kind}`, k, 4, (s) => plates(kind, s))),
				deep: 12
			});
			continue;
		}
		if (t > -10 || reefAt(x, y) > .3 || ledgeAt(x, y)) continue;
		const z = depthAt(x, y);
		if (z > 58 && z < 150 && weedAt(x, y) > .68 && noise(x / 40, y / 30 + 50) > .52 && tableAt(x, y) < -26 && h < .22) {
			stand(oneOf("kelptop", k, 5, kelpTop), x, y, {
				noShadow: true,
				over: -26,
				rides: 1.3
			});
			continue;
		}
		if (y < 640 && x > 420 && x < 1540 && coast > -78 && z > 14 && noise(x / 38 + 9, y / 30) > .52 && h < .5) beds.push({
			x,
			y,
			s: oneOf("cobble", k, 6, cobbles),
			deep: Math.max(10, z - 12)
		});
	}
}
// switched/src/scene.ts
const things = [];
const beds = [];
const lamps = [];
/** One of a few made ahead, so a wood of hundreds is drawn from a dozen trees. */
const kept = /* @__PURE__ */ new Map();
function oneOf(name, seed, many, make) {
	const k = Math.floor(seed * many), id = `${name}${k}`;
	let s = kept.get(id);
	if (!s) kept.set(id, s = make(k + 1));
	return s;
}
/** Pixels the top of the weed on the bed is rocked to and fro by the sea. */
const ROCK = 1.6;
function stand(s, x, y, extra = {}) {
	const th = {
		x: Math.round(x),
		y: Math.round(y),
		s,
		...extra
	};
	things.push(th);
	return th;
}
/** Grass, flowers, ferns, reeds: what is sown last to go and first to give way. `weedOut` takes up whatever of it grows on something else. */
const grown = /* @__PURE__ */ new Set();
const grow = (s, x, y, extra = {}) => {
	grown.add(stand(s, x, y, extra));
};
/** What lies flat on the ground: whatever stands on it is drawn over it, so it is sorted by its back edge, `deep` pixels up from its front one. */
const lying = (deep) => ({ over: -deep });
const far = (x, y, [px, py], r) => (x - px) ** 2 + ((y - py) * 1.3) ** 2 > r * r;
function setDown() {
	const at = PLACES;
	stand(willow(), ...at.willow, {
		tall: true,
		sway: 1.6
	});
	stand(lighthouse(), ...at.lighthouse, {
		tall: true,
		mirror: true
	});
	lamps.push({
		x: at.lighthouse[0],
		y: at.lighthouse[1] - 66,
		r: 40
	}, {
		x: at.lighthouse[0],
		y: at.lighthouse[1],
		r: 60
	});
	stand(pine(9, 1.1), ...at.lonePine, {
		tall: true,
		sway: 2
	});
	for (const [x, y, k] of [
		[
			1794,
			500,
			1
		],
		[
			1822,
			482,
			2
		],
		[
			1778,
			484,
			4
		]
	]) stand(palm(k), x, y, {
		tall: true,
		sway: 1.8,
		bare: true
	});
}
/** Keep the landmarks visible. */
const CLEARINGS = [
	[PLACES.willow, 62],
	[PLACES.lighthouse, 40],
	[PLACES.lonePine, 26],
	[PLACES.key, 44],
	...MORE_CLEAR
];
const clearOf = (x, y, k = 1) => CLEARINGS.every(([p, r]) => far(x, y, p, r * k));
function sow() {
	for (let cy = Math.floor(HOME.y0 / 19); cy < HOME.y1 / 19; cy++) for (let cx = Math.floor(HOME.x0 / 25); cx < HOME.x1 / 25; cx++) {
		const x = cx * 25 + 3 + cellDice(cx, cy, 1) * 19, y = cy * 19 + 2 + cellDice(cx, cy, 2) * 15, coast = coastAt(x, y);
		if (coast < 9 || pondAt(x, y) > -9 || !clearOf(x, y)) continue;
		const up = terraceAt(0, x, y), knoll = terraceAt(1, x, y), h = cellDice(cx, cy, 3), k = cellDice(cx, cy, 4);
		if (Math.abs(up) < 9 || Math.abs(knoll) < 9) continue;
		if (up < 0 && terraceAt(0, x, y - 26) > -4 && y > 600) continue;
		const thick = noise(x / 90 + 13, y / 70 + 4), north = y < 560 && up < 0 && x > 480 && x < 1520;
		if (up > 0 && knoll < 0) {
			if (thick > .3 && h < .6) {
				const pick = cellDice(cx, cy, 5);
				if (pick < .62) stand(oneOf("spruce", k, 9, (s) => spruce(s, .72 + s % 4 * .13)), x, y, {
					tall: true,
					sway: 1.6
				});
				else if (pick < .84) stand(oneOf("pine", k, 6, (s) => pine(s, .8 + s % 3 * .13)), x, y, {
					tall: true,
					sway: 2
				});
				else stand(oneOf("birch", k, 6, (s) => birch(s, .8 + s % 3 * .12)), x, y, {
					tall: true,
					sway: 2.4
				});
			} else if (h < .82) grow(oneOf("fern", k, 6, fern), x, y);
			else if (h < .86) stand(oneOf("mush", k, 5, mushroom), x, y);
			else if (h < .93) stand(oneOf("bushj", k, 4, (s) => bush(s, "juniper")), x, y);
		} else if (knoll > 0) {
			if (y < 545 && h < .4) stand(oneOf("pine", k, 6, (s) => pine(s, .8 + s % 3 * .13)), x, y, {
				tall: true,
				sway: 2
			});
			else if (h < .62) stand(oneOf("heather", k, 6, (s) => bush(s, "heather")), x, y);
		} else if (north) {
			if (coast > 20 && h < .5) stand(oneOf("spruce", k, 9, (s) => spruce(s, .72 + s % 4 * .13)), x, y, {
				tall: true,
				sway: 1.6
			});
			else if (h < .66) stand(oneOf("rockl", k, 8, (s) => rock(s, 12 + s * 5 % 20, "land")), x, y);
		} else if (coast > 56 && thick > .56 && h < .4) {
			if (cellDice(cx, cy, 6) < .5) stand(oneOf("oak", k, 5, (s) => oak(s, .85 + s % 3 * .12)), x, y, {
				tall: true,
				sway: 1.6
			});
			else stand(oneOf("birch", k, 6, (s) => birch(s, .8 + s % 3 * .12)), x, y, {
				tall: true,
				sway: 2.4
			});
		} else if (coast > 46 && h < .1) stand(oneOf("bush", k, 6, (s) => bush(s, s % 3 ? "leaf" : "berry")), x, y, { sway: 1.4 });
		else if (coast > 46 && h < .13) stand(oneOf("rockl", k, 8, (s) => rock(s, 12 + s * 5 % 20, "land")), x, y);
		else if (coast > 40 && h > .965) grow(oneOf("fox", k, 4, foxglove), x, y, { sway: 1.8 });
	}
	for (let cx = 0; cx < 60; cx++) {
		const x = 620 + cx * 14 + hash(cx, 5) * 8;
		if (hash(cx, 6) < .35) continue;
		let y = 720;
		while (y > 560 && terraceAt(0, x, y) <= 0) y--;
		y += 27 + hash(cx, 7) * 5;
		if (coastAt(x, y) < 60) continue;
		const kind = hash(cx, 8);
		if (kind < .5) stand(oneOf("bush", hash(cx, 9), 6, (s) => bush(s, s % 3 ? "leaf" : "berry")), x, y, { sway: 1.4 });
		else if (kind < .75) grow(oneOf("fern", hash(cx, 9), 6, fern), x, y);
		else stand(oneOf("rockl", hash(cx, 9), 8, (s) => rock(s, 12 + s * 5 % 20, "land")), x, y);
	}
	for (let cy = Math.floor(HOME.y0 / 8); cy < HOME.y1 / 8; cy++) for (let cx = Math.floor(HOME.x0 / 11); cx < HOME.x1 / 11; cx++) {
		const x = cx * 11 + cellDice(cx, cy, 11) * 9, y = cy * 8 + cellDice(cx, cy, 12) * 7, coast = coastAt(x, y);
		if (coast < 3) continue;
		const pond = pondAt(x, y), h = cellDice(cx, cy, 13), k = cellDice(cx, cy, 14);
		if (pond > 0) {
			if (pond > 5 && h < .1 && far(x, y, [776, 856], 34)) grow(oneOf("lily", k, 5, lily), x, y, {
				noShadow: true,
				...lying(11)
			});
			continue;
		}
		if (pond > -9 && pond < -2) {
			if (h < .5 && (y < 850 || h < .12) && far(x, y, [776, 838], 46)) grow(oneOf("reed", k, 4, reeds), x, y, { sway: 2.4 });
			continue;
		}
		if (pond > -4) continue;
		const up = terraceAt(0, x, y);
		if (Math.min(Math.abs(up), Math.abs(terraceAt(1, x, y))) < 5 || up < 0 && terraceAt(0, x, y - 22) > 0) continue;
		const beach = 7 + clamp$1((y - 760) / 180) * 40;
		if (coast < beach + 2 + wobble(x, y, 40, 41) * 9 && y > 640) {
			if (coast > Math.max(beach - 9, 14) && h < .34) grow(oneOf("dune", k, 4, (s) => tuft(s, "dune")), x, y, {
				noShadow: true,
				sway: 1.9
			});
			else if (h > .985) stand(oneOf("shell", k, 6, shell), x, y, {
				noShadow: true,
				...lying(5)
			});
			else if (h > .981 && coast > 8) stand(oneOf("drift", k, 4, driftwood), x, y, lying(8));
			continue;
		}
		const drift = noise(x / 44 + 60, y / 32 + 12), lush = noise(x / 36 + 5, y / 26 + 77);
		if (up < 0 && drift > .63 && h < .42) {
			const kind = Math.floor(noise(x / 120 + 7, y / 90 + 3) * 5.999) % 5;
			grow(oneOf(`flower${kind}`, k, 4, (s) => flower(s, cellDice(cx, cy, 15) < .8 ? kind : (kind + 1) % 5)), x, y, {
				noShadow: true,
				sway: 1.7
			});
		} else if (lush > .5 && h < (up > 0 ? .3 : .44)) grow(oneOf(up > 0 ? "moss" : "tuft", k, 5, (s) => tuft(s, up > 0 ? "moss" : "grass")), x, y, {
			noShadow: true,
			sway: 1.7
		});
	}
	for (let cy = Math.floor(HOME.y0 / 15); cy < HOME.y1 / 15; cy++) for (let cx = Math.floor(HOME.x0 / 19); cx < HOME.x1 / 19; cx++) {
		const x = cx * 19 + cellDice(cx, cy, 21) * 15, y = cy * 15 + cellDice(cx, cy, 22) * 12, coast = coastAt(x, y);
		if (coast > -2) continue;
		const z = depthAt(x, y), h = cellDice(cx, cy, 23), k = cellDice(cx, cy, 24), reef = reefAt(x, y);
		if (coast > -30 && reef < .2 && h < (y < 600 && x < 1540 && x > 400 ? .2 : .012)) {
			stand(oneOf("rocks", k, 9, (s) => rock(s, 14 + s * 7 % 28, "sea")), x, y, { mirror: true });
			block(x, y, 16, 7);
			continue;
		}
		if (tableAt(x, y) > -22 || sunkAt(x, y) || ledgeAt(x, y)) continue;
		if (reef > .35) {
			if (h < .015) beds.push({
				x,
				y,
				s: oneOf("coral", k, 14, coralHead),
				deep: Math.max(20, z - 20)
			});
			if (weedAt(x, y) < .56) continue;
		}
		if (z > 170) continue;
		const weed = weedAt(x, y);
		if (z > 48 && weed > .56 && h < .5) beds.push({
			x,
			y,
			s: oneOf("kelp", k, 6, kelp),
			sway: ROCK,
			deep: Math.max(20, z - 34)
		});
		else if (z > 14 && weed > .46 && h < .42) beds.push({
			x,
			y,
			s: oneOf("sgrass", k, 5, seagrass),
			sway: ROCK,
			deep: Math.max(8, z - 8)
		});
		else if (z < 60 && h > .985) beds.push({
			x,
			y,
			s: oneOf("shell", k, 6, shell),
			deep: z
		});
		else if (z > 40 && h > .975) beds.push({
			x,
			y,
			s: oneOf("rockl2", k, 5, (s) => rock(s, 10 + s * 3, "sea")),
			deep: Math.max(20, z - 12)
		});
	}
}
/** The reef tables' gardens (`gardensOf` in map.ts), thick in their middles, which shine after dark; on the bare rock between them a star, a clam or an urchin now and then. */
function plant() {
	for (let cy = Math.floor(HOME.y0 / 13); cy < HOME.y1 / 13; cy++) for (let cx = Math.floor(HOME.x0 / 16); cx < HOME.x1 / 16; cx++) {
		const x = cx * 16 + (cy & 1) * 8 + cellDice(cx, cy, 31) * 8, y = cy * 13 + cellDice(cx, cy, 32) * 7;
		if (tableAt(x, y) < 7 || coastAt(x, y) > -12) continue;
		const h = cellDice(cx, cy, 33), k = cellDice(cx, cy, 34), bed = gardenAt(x, y), deep = 6;
		if (bed && h < bed.how * .92) {
			const kind = cellDice(cx, cy, 35) < .2 ? bed.garden.other : bed.garden.kind;
			if (kind === 1) {
				const all = [
					0,
					1,
					2,
					3
				].map((f) => aglow(oneOf(`rose${f}`, k, 4, (s) => coral(1, s, f)))), off = k * 4;
				beds.push({
					x,
					y,
					s: moving(all, 1.8, off),
					deep
				});
			} else beds.push({
				x,
				y,
				s: aglow(oneOf(`coral${kind}`, k, 5, (s) => coral(kind, s))),
				deep
			});
		} else if (h > .965) beds.push({
			x,
			y,
			s: oneOf("star", k, 4, starfish),
			deep: 12
		});
		else if (h > .95) beds.push({
			x,
			y,
			s: oneOf("clam", k, 2, clam),
			deep
		});
		else if (h > .925) beds.push({
			x,
			y,
			s: oneOf("urchin", k, 3, urchin),
			deep: 12
		});
	}
}
/** Whether a spot is on a bank's stone face, or right at its foot. */
const onFace = (x, y) => [0, 1].some((q) => terraceAt(q, x, y) <= 0 && [
	4,
	8,
	12,
	16,
	20,
	22
].some((d) => terraceAt(q, x, y - d) > 0));
/** Remove plants rooted on a cliff face or drawn over something behind them. */
function weedOut() {
	const solid = [];
	for (const th of things) {
		if (grown.has(th) || th.rides) continue;
		const s = framesOf(th.s)[0];
		solid.push({
			x0: th.x - s.ax,
			y0: th.y - s.ay,
			key: th.y + (th.over ?? 0),
			s
		});
	}
	const covers = (p) => {
		const s = p.s, x0 = p.x - s.ax, y0 = p.y - s.ay, near = solid.filter((o) => o.key <= p.y && o.x0 < x0 + s.w && o.x0 + o.s.w > x0 && o.y0 < y0 + s.h && o.y0 + o.s.h > y0);
		if (!near.length) return false;
		for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
			if (!s.px[j * s.w + i]) continue;
			const x = x0 + i, y = y0 + j;
			if (near.some((o) => {
				const u = x - o.x0, v = y - o.y0;
				return u >= 0 && v >= 0 && u < o.s.w && v < o.s.h && o.s.px[v * o.s.w + u] !== 0;
			})) return true;
		}
		return false;
	};
	const stays = things.filter((th) => !grown.has(th) || !([
		-5,
		0,
		5
	].some((d) => onFace(th.x + d, th.y)) || covers(th)));
	things.length = 0;
	for (const th of stays) things.push(th);
}
/** Rocks awash block swimming. */
const reefs = [];
const block = (x, y, w, d) => {
	reefs.push({
		x0: x - w / 2,
		x1: x + w / 2,
		y0: y - d,
		y1: y + 1
	});
};
setDown();
sow();
plant();
more({
	stand,
	oneOf,
	beds
});
weedOut();
things.sort((a, b) => Math.floor(a.y / 64) - Math.floor(b.y / 64));
beds.sort((a, b) => a.y - b.y);
new Scenery(things, beds, lamps);
function navigable(x, y) {
	const margin = 16;
	if (x < WORLD.x0 + margin || y < WORLD.y0 + margin || x > WORLD.x1 - margin || y > WORLD.y1 - margin) return false;
	if (depthOf(x, y) < 9 || depthOf(x - 8, y) < 5 || depthOf(x + 8, y) < 5 || depthOf(x, y - 7) < 5 || depthOf(x, y + 7) < 5) return false;
	return !reefs.some((r) => x > r.x0 - 8 && x < r.x1 + 8 && y > r.y0 - 7 && y < r.y1 + 7);
}
// switched/src/strike.ts
const WIND = 1.1;
const RUSH = .7;
const STRIKES = {
	hammerhead: {
		speed: 300,
		turn: 1.5
	},
	stiff: {
		speed: 320,
		turn: 1
	},
	bendy: {
		speed: 200,
		turn: 4
	}
};
const STEPS = 42;
const TURNS = 16;
const STEP = RUSH / STEPS;
/** Judge a solo dodge by the middle of the fish. Growing a longer tail shouldn't close a way out. */
const jawRadius = (length, size) => 2 + Math.min(size, 30) * .18 + length * .12;
function water(x, y) {
	return x >= WORLD.x0 + 24 && x <= WORLD.x1 - 24 && y >= WORLD.y0 + 24 && y <= WORLD.y1 - 24 && depthOf(x, y) >= 9;
}
/**
* A fan of possible rushes, fixed as soon as the water starts to move. Each picks its turn
* from the same starting point. Stop each one at its first bank, including the nose.
*/
var StrikeWater = class {
	from;
	strike;
	length;
	paths = [];
	path = [];
	area;
	radius;
	constructor(from, strike, length, size) {
		this.from = from;
		this.strike = strike;
		this.length = length;
		const { x, y, h } = from, nose = length * .41;
		this.radius = jawRadius(length, size);
		for (let i = -16; i <= TURNS; i++) {
			const rate = i / TURNS * strike.turn, path = [];
			let px = x, py = y, a = h;
			for (let k = 0; k <= STEPS; k++) {
				if (k) {
					const t = k * STEP, thrust = 1 - Math.exp(-8.5 * (t - STEP / 2));
					let steer = thrust;
					if (strike === STRIKES.bendy) steer = 1;
					else if (strike === STRIKES.hammerhead) steer = thrust * thrust;
					else if (t > .32) steer = 0;
					const step = strike.speed * thrust * STEP, turn = rate * STEP * steer;
					px += Math.cos(a + turn / 2) * step;
					py += Math.sin(a + turn / 2) * step;
					a += turn;
				}
				const jawX = px + Math.cos(a) * nose, jawY = py + Math.sin(a) * nose;
				if (!water(px, py) || !water(jawX, jawY)) break;
				const last = path[k - 1];
				if (last && (!water((px + last.x) / 2, (py + last.y) / 2) || !water((jawX + last.jawX) / 2, (jawY + last.jawY) / 2))) break;
				path.push({
					x: px,
					y: py,
					h: a,
					jawX,
					jawY
				});
			}
			this.paths.push(path);
		}
		this.area = this.paths[0].length ? this.mask() : void 0;
	}
	/** Upper bound even at full speed from the first step. */
	get reach() {
		return this.strike.speed * RUSH + this.length * .41 + this.radius;
	}
	/** At launch choose the turn that puts the jaws nearest the moving prey at the same instant. */
	aim(p) {
		let best = 1e400, chosen = this.paths[TURNS];
		for (const path of this.paths) for (let i = 0; i < path.length; i++) {
			const t = i * STEP, dx = path[i].jawX - p.x - p.vx * t, dy = path[i].jawY - p.y - p.vy * t;
			const miss = dx * dx + dy * dy;
			if (miss < best) {
				best = miss;
				chosen = path;
			}
		}
		this.path = chosen;
	}
	/** Interpolate between simulation steps for shorter frames. */
	at(time) {
		const path = this.path;
		const step = time / STEP, i = Math.floor(step), a = path[i], b = path[i + 1];
		if (!a || !b && step > i + 1e-8) return;
		if (!b) return a;
		return {
			x: lerp$1(a.x, b.x, step - i),
			y: lerp$1(a.y, b.y, step - i),
			h: lerp$1(a.h, b.h, step - i)
		};
	}
	/** Union of the jaws' footprints, in world pixels. Include only water, even on a narrow spit. */
	mask() {
		const r = this.radius, all = this.paths.flat();
		const xs = all.map((s) => s.jawX), ys = all.map((s) => s.jawY);
		const x = Math.floor(Math.min(...xs) - r) - 2, y = Math.floor(Math.min(...ys) - r) - 2;
		const w = Math.ceil(Math.max(...xs) + r) - x + 3, h = Math.ceil(Math.max(...ys) + r) - y + 3;
		const pixels = new Uint8Array(w * h);
		for (const { jawX, jawY } of all) {
			const cx = jawX - x, cy = jawY - y;
			for (let j = Math.ceil(cy - r); j <= cy + r; j++) {
				const half = Math.sqrt(Math.max(0, r * r - (j - cy) ** 2));
				pixels.fill(1, j * w + Math.ceil(cx - half), j * w + Math.floor(cx + half) + 1);
			}
		}
		for (let i = 0; i < pixels.length; i++) if (pixels[i] && depthOf(x + i % w, y + Math.floor(i / w)) < 9) pixels[i] = 0;
		return {
			pixels,
			x,
			y,
			w
		};
	}
	/** Check the very same pixel as the rim, including between simulation steps. */
	catches(x, y, h, p) {
		const nose = this.length * .41, a = this.area;
		if (!a || Math.hypot(x - p.x + Math.cos(h) * nose, y - p.y + Math.sin(h) * nose) > this.radius) return false;
		const i = Math.round(p.x) - a.x, j = Math.round(p.y) - a.y;
		return i >= 0 && i < a.w && !!a.pixels[j * a.w + i];
	}
};
const rim = lit(P.gold[3]);
const shadow = lit(P.sea[8]);
/** Two small pink jaws with inward teeth, like the big ones in a duel. */
function jaws(v, from, length, open) {
	const c = Math.cos(from.h), s = Math.sin(from.h), nose = length * .41;
	const reach = 6 + length * .12, spread = .15 + .65 * open;
	const x = from.x + c * nose, y = from.y + s * nose;
	for (let j = -16; j <= 16; j++) for (let i = -16; i <= 16; i++) {
		const along = i * c + j * s, side = Math.abs(j * c - i * s);
		if (along < -1 || along > reach) continue;
		const edge = side - (2 + spread * along + 1.5 * Math.sin(Math.PI * along / reach));
		if (Math.abs(edge) < 2) v.foam(x + i, y + j, Math.abs(edge) > 1.3 ? shadow : lit(P.pink[2]));
		else if (along > 2 && edge < 0 && edge > -4 + 1.6 * Math.abs(along % 4 - 2)) v.foam(x + i, y + j, lit(P.birch[4]));
	}
}
/** Like the two-player lane, the crests run back into the hunter, gathering speed and whitening. */
function ripples(v, water, age, calm, p) {
	if (!water.area) return;
	const { pixels, w, x, y } = water.area, { from, strike } = water, k = clamp$1(age / WIND);
	const c = Math.cos(from.h), s = Math.sin(from.h), slid = calm ? 0 : age * 46 + k * k * 46;
	const foam = lit(P.foam[k > .66 ? 2 : k > .25 ? 1 : 0]), strength = calm ? .8 : k;
	for (let i = 0; i < pixels.length; i++) {
		if (!pixels[i]) continue;
		const px = x + i % w, py = y + Math.floor(i / w);
		if (!pixels[i - 1] || !pixels[i + 1] || !pixels[i - w] || !pixels[i + w]) {
			v.foam(px, py, shadow);
			continue;
		}
		if (!pixels[i - 2] || !pixels[i + 2] || !pixels[i - 2 * w] || !pixels[i + 2 * w]) {
			v.foam(px, py, rim);
			continue;
		}
		const u = px - p.x, z = py - p.y;
		if (u * u + z * z < (p.length * .48) ** 2) continue;
		const dx = px - from.x, dy = py - from.y, across = dy * c - dx * s, along = dx * c + dy * s;
		const distance = Math.sqrt(dx * dx + dy * dy);
		const at = (strike === STRIKES.bendy ? distance : along - across * across / (strike === STRIKES.stiff ? 180 : 300)) + slid;
		const n = Math.floor(at / 15), part = at - n * 15, fleck = hash(n, Math.floor(across / 4));
		if (part > 2 + strength * 1.4 || fleck > .35 + strength * .4) continue;
		v.foam(px, py, part > 1 + strength * 1.4 ? shadow : foam);
	}
	jaws(v, from, water.length, calm ? 1 : k);
}
// switched/src/hunt.ts
function bites(x, y, heading, length, tx, ty, facing, size) {
	const dx = x - tx + Math.cos(heading) * length * .41;
	const dy = y - ty + Math.sin(heading) * length * .41;
	const radius = 2 + size * .18 + length * .12;
	if (Math.abs(dx) > size + radius || Math.abs(dy) > size + radius) return false;
	const c = Math.cos(facing), s = Math.sin(facing);
	const along = clamp$1(dx * c + dy * s, -size * .2, size * .27);
	return Math.hypot(dx - along * c, dy - along * s) < radius;
}
const level = (deep, other, length) => Math.abs(deep - other) < 10 + length * .15;
const CREEP = 5;
const REST = 6;
var Hunt = class {
	strike;
	length;
	constructor(strike = STRIKES.bendy, length = 30) {
		this.strike = strike;
		this.length = length;
	}
	age = -1;
	rest = 0;
	water;
	get active() {
		return this.age >= 0;
	}
	get striking() {
		return this.age >= WIND;
	}
	get ready() {
		return !this.active && !this.rest;
	}
	/** How much it is to be feared: it lines up, then comes. */
	get threat() {
		return this.striking ? 1 : this.active ? .45 : 0;
	}
	stop(rest) {
		this.age = -1;
		this.rest = rest;
		this.water = void 0;
	}
	tick(dt, x, y, p, reach, larger, cue) {
		this.rest = Math.max(0, this.rest - dt);
		if (this.rest > 0) return;
		const launched = this.striking;
		const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy);
		const escaped = !p.hidden && d >= (this.water?.reach ?? reach);
		if (!larger || escaped || !launched && (p.hidden || !this.clear(x, y, dx, dy, d))) {
			if (this.active) this.stop(2);
			return;
		}
		if (!this.water) {
			const h = Math.atan2(dy, dx);
			const from = {
				x: x + CREEP * Math.cos(h),
				y: y + CREEP * Math.sin(h),
				h
			};
			this.water = new StrikeWater(from, this.strike, this.length, p.length);
			if (!this.water.area) {
				this.stop(2);
				return;
			}
			this.age = 0;
			cue?.("warn", x);
		} else this.age += dt;
		if (this.age < 1.1 - 1e-8) {
			const { x, y, h } = this.water.from, left = CREEP * (1 - this.age / WIND);
			return {
				x: x - left * Math.cos(h),
				y: y - left * Math.sin(h),
				h
			};
		}
		this.age = Math.max(WIND, this.age);
		if (!launched) {
			this.water.aim(p);
			cue?.("lunge", x);
		}
		const pose = this.water.at(this.age - WIND);
		if (!pose) this.stop(REST);
		return pose;
	}
	warn(v, calm, p) {
		if (this.water && !this.striking) ripples(v, this.water, this.age, calm, p);
	}
	caught(x, y, h, p) {
		return this.striking && !!this.water?.catches(x, y, h, p);
	}
	clear(x, y, dx, dy, distance) {
		const steps = Math.ceil(distance / 8);
		for (let i = 1; i <= steps; i++) if (depthOf(x + dx * i / steps, y + dy * i / steps) < 9) return false;
		return true;
	}
};
// switched/src/lane.ts
/** How far off its own way, in pixels, a lunge is before that counts as another piece. */
const STRAIGHT = 1.5;
/** The lane of a hunter aiming or attacking. `prey` is how long what it hunts is. */
function laneOf(s, prey) {
	const path = s.foresee(), age = s.opened, reaches = [];
	let from = 0;
	for (let i = 0; i < path.length - 1;) {
		const { x, y } = path[i];
		let j = i + 1;
		for (let k = i + 2; k < path.length; k++) {
			const dx = path[k].x - x, dy = path[k].y - y, d = Math.hypot(dx, dy) || 1;
			if (path.slice(i + 1, k).some((p) => Math.abs((p.x - x) * dy - (p.y - y) * dx) / d > STRAIGHT)) break;
			j = k;
		}
		const dx = path[j].x - x, dy = path[j].y - y, long = Math.hypot(dx, dy);
		if (long > .5) {
			reaches.push({
				x,
				y,
				h: Math.atan2(dy, dx),
				long,
				from
			});
			from += long;
		}
		i = j;
	}
	if (!reaches.length) reaches.push({
		...path[0],
		h: s.heading,
		long: 0,
		from: 0
	});
	return {
		preview: s.stage === "aim",
		reaches,
		long: from,
		wide: 2 + prey * .18 + s.length * .12,
		k: clamp$1(age / s.kind.warns),
		age,
		off: s.bursting ? age - s.kind.warns : -1
	};
}
/** The place `along` the lane and `across` it, to the right or (below 0) the left. */
function placeIn({ reaches }, along, across = 0) {
	const r = reaches.filter((r) => along >= r.from).at(-1) ?? reaches[0], a = along - r.from, c = Math.cos(r.h), s = Math.sin(r.h);
	return {
		x: r.x + c * a - s * across,
		y: r.y + s * a + c * across
	};
}
/** Peak current in pixels a second. Most of the pull comes just before launch. */
const SUCTION = 72;
/** Extra pixels on either side that feel the current, and peak speed toward the centre at the bite's edge. */
const FRINGE = 9;
const INWARD = 12;
/** The current carries the fish without changing its own momentum. A dash cuts straight through it. Returns how strong it is where the fish is, 0 to 1. */
function pull(dt, lane, fish) {
	if (lane.preview || lane.off >= 0 || fish.bursting) return 0;
	for (const r of lane.reaches) {
		const c = Math.cos(r.h), s = Math.sin(r.h), dx = fish.x - r.x, dy = fish.y - r.y;
		const a = dx * c + dy * s, side = dy * c - dx * s, across = Math.abs(side);
		if (a < 0 || a > r.long || across >= lane.wide + FRINGE) continue;
		const along = r.from + a, fade = Math.min(1, along / lane.wide, (lane.long - along) / lane.wide);
		const strength = dt * lane.k * (.5 + .5 * lane.k) * fade;
		const back = strength * SUCTION * Math.max(0, 1 - (across / lane.wide) ** 2);
		const inward = strength * INWARD * Math.sign(side) * Math.min(across / lane.wide, 1 - (across - lane.wide) / FRINGE);
		const x = fish.x - c * back + s * inward, y = fish.y - s * back - c * inward;
		if (fish.fits(x, y)) {
			fish.x = x;
			fish.y = y;
		}
		return strength / dt * (1 - Math.max(0, across - lane.wide) / FRINGE);
	}
	return 0;
}
/** Whether a lunge down the lane would go through a spot. */
const covers = (lane, { x, y }) => lane.reaches.some((r) => {
	const c = Math.cos(r.h), s = Math.sin(r.h), dx = x - r.x, dy = y - r.y, a = dx * c + dy * s;
	return a >= 0 && a <= r.long && Math.abs(dy * c - dx * s) < lane.wide;
});
// switched/src/shoal.ts
const CELL = 168;
/** A patch's number, which its schools are rolled by. The first 13 by 10 are numbered as they were when the world was no bigger; the rest can be anywhere. */
const patchAt = (c, r) => c >= 0 && r >= 0 && c < 13 && r < 10 ? r * 13 + c : (r + 100) * 1e3 + c + 100;
/** Schools to a patch of each water, and the depth its fish swim at. */
const LIVES = {
	shallows: {
		n: 2,
		deep: [14, 34]
	},
	shelf: {
		n: 2,
		deep: [26, 58]
	},
	dropoff: {
		n: 2,
		deep: [40, 86]
	},
	deep: {
		n: 1.6,
		deep: [52, 112]
	},
	reef: {
		n: 2.6,
		deep: [24, 74]
	}
};
/** How many of the schools there would be the open sea goes without. */
const EMPTY = .9;
const GAITS = {
	glide: {
		every: 1.5,
		kick: .34
	},
	stiff: {
		every: 1.2,
		kick: .18
	},
	paddle: {
		every: 1.1,
		kick: .22
	},
	drift: {
		every: 2.6,
		kick: .4
	},
	hover: {
		every: 2.2,
		kick: .3
	},
	eel: {
		every: 1,
		kick: 0,
		weave: .34
	},
	silk: {
		every: 1,
		kick: 0,
		weave: .24
	},
	pulse: {
		every: 2.1,
		kick: .8,
		stroke: 1.5
	},
	flap: {
		every: 3,
		kick: .6,
		stroke: 1.3
	},
	jet: {
		every: 2.7,
		kick: .9,
		stroke: .9
	},
	scuttle: {
		every: 2.6,
		kick: 1
	}
};
/** How far off a fish starts to give way to something big, and to something that eats fish; how hard it makes off from that. */
const BERTH = 24;
const HUNTED = 46;
const HASTE = 1.7;
const clear = (deep) => deep < 26 ? deep : Math.round(26 + (deep - 26) * .45);
const BRED = 3;
const BRED_LONG = 44;
const OPENING_LENGTH = 18;
const turnTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
var Shoals = class {
	barren;
	start;
	schools = [];
	alive = /* @__PURE__ */ new Map();
	empty = /* @__PURE__ */ new Map();
	/** Schools a hunter has eaten up, and when. */
	eaten = /* @__PURE__ */ new Map();
	seed = 1;
	/** Fish still to be bred. */
	unborn = [];
	/** Until when fish may appear in plain sight: the page has just opened, or the view has jumped. */
	fresh = 1.2;
	was = {
		x: NaN,
		y: NaN
	};
	/** Water a quick fish has just left. */
	stirred = [];
	stir = 0;
	/** The big things on the move this step, and how far out from their middles they reach. */
	looms = [];
	now = 0;
	/** `barren`: seconds a patch in view stays empty once it is eaten bare. In a view that moves on, one need never fill again. */
	constructor(barren = 1e400, start) {
		this.barren = barren;
		this.start = start;
	}
	/** Allow a little drift while the opening schools hatch over several frames. */
	nearStart(x, y) {
		return !!this.start && this.now < 3 && Math.hypot(x - this.start[0], y - this.start[1]) <= 300;
	}
	/** Lets tomorrow's sea be another one. */
	reseed(day) {
		this.seed = day;
	}
	pick(zone, u, night, small) {
		if (small && zone === "deep") zone = "dropoff";
		const list = species.filter((s) => s.zone === zone && (!small || s.length <= OPENING_LENGTH)), w = (s) => s.weight || night && s.night || 0;
		let at = u * list.reduce((a, s) => a + w(s), 0);
		for (const s of list) if ((at -= w(s)) < 0) return s;
		return list[0];
	}
	breed(zone, x, y, seed, night) {
		const sp = this.pick(zone, hash(seed, 1), night, this.nearStart(x, y)), [few, many] = sp.school, n = few + Math.floor(hash(seed, 2) * (many - few + .999));
		const s = {
			sp,
			zone,
			hx: x,
			hy: y,
			x,
			y,
			gx: x,
			gy: y,
			h: hash(seed, 3) * TAU,
			v: 0,
			face: hash(seed, 3) * TAU,
			pace: 1,
			balk: 0,
			rest: hash(seed, 4) * 3,
			leg: 0,
			fright: 0,
			fish: []
		};
		const [d0, d1] = LIVES[zone].deep, deep = lerp$1(d0, d1, hash(seed, 5)), crab = sp.genome.manner === "scuttle";
		const hatch = (k) => {
			const individual = seed * 31 + k * 101 + 7;
			const len = clamp$1(sp.length * (.88 + hash(individual, 8) * .36), 8, 64);
			const above = aboveOf(sp, Math.min(len * 1.15, len + 2.5)), gap = Math.max(sp.length * .82, above.wide * 1.5) + 2, a = k * 2.4 + hash(seed, 6) * .8, r = Math.sqrt(k) * gap;
			const ox = Math.cos(a) * r * 1.2 + (hash(seed, 80 + k) - .5) * 5, oy = Math.sin(a) * r * .8 + (hash(seed, 90 + k) - .5) * 4, c = Math.cos(s.h), q = Math.sin(s.h);
			const own = crab ? 250 : deep + (hash(seed, 50 + k) - .5) * 6;
			s.fish.push({
				x: s.x + ox * c - oy * q,
				y: s.y + (ox * q + oy * c) * .85,
				h: s.h,
				v: 0,
				phase: hash(seed, 60 + k) * TAU,
				bend: 0,
				deep: own,
				own,
				seed: individual,
				above,
				len,
				school: s,
				ox,
				oy,
				mood: "swim",
				t: 0,
				held: 0,
				going: false,
				veer: 0,
				wait: 0,
				away: 0,
				dash: 0
			});
			const f = s.fish[s.fish.length - 1];
			for (let u = .75; depthOf(f.x, f.y) < 11 && u >= 0; u -= .25) {
				f.x = s.x + (ox * c - oy * q) * u;
				f.y = s.y + (ox * q + oy * c) * .85 * u;
			}
			if (Math.max(above.len, len) > OPENING_LENGTH && this.nearStart(f.x, f.y)) {
				f.len = Math.min(len, OPENING_LENGTH);
				f.above = aboveOf(sp, OPENING_LENGTH);
			}
			if (f.above.len > 22 && sp.genome.plan === "fish") {
				const { manner } = sp.genome;
				f.hunt = new Hunt(manner === "glide" || manner === "stiff" ? STRIKES.stiff : STRIKES.bendy, f.above.len);
			}
			f.deep = Math.max(6, Math.min(own, depthOf(f.x, f.y) - 4));
			return f.len;
		};
		for (let k = 0; k < n; k++) this.unborn.push(() => this.schools.includes(s) ? hatch(k) : 0);
		this.schools.push(s);
		return s;
	}
	hatchSome() {
		for (let n = 0, long = 0; n < BRED && long < BRED_LONG && this.unborn.length;) {
			const len = this.unborn.shift()();
			if (len) {
				n++;
				long += len;
			}
		}
	}
	/** Fills the patches round (cx, cy), a patch a step, and lets go of those left behind. */
	people(cx, cy, w, h, t, night) {
		if (!(Math.hypot(cx - this.was.x, cy - this.was.y) < 120)) this.fresh = t + 1.2;
		this.was.x = cx;
		this.was.y = cy;
		this.hatchSome();
		if (this.barren < 1e400) for (const [cell, { schools: mine }] of this.alive) {
			mine.forEach((s, i) => {
				const at = this.eaten.get(s);
				if (at === void 0) return;
				mine[i] = this.again(s, cx, cy, w, h, t, night) ?? s;
				if (t > at + this.barren) this.eaten.delete(s);
			});
			if (mine.some((s) => this.schools.includes(s) || this.eaten.has(s))) continue;
			this.alive.delete(cell);
			this.empty.set(cell, {
				until: t + this.barren,
				salt: Math.floor(t * 60)
			});
		}
		const x0 = cx - w / 2 - 90, x1 = cx + w / 2 + 90, y0 = cy - h / 2 - 90, y1 = cy + h / 2 + 90;
		let made = this.unborn.length > 12 ? 1 : 0;
		for (let r = Math.floor(Math.max(WORLD.y0, y0) / CELL); r * CELL < Math.min(WORLD.y1, y1) && !made; r++) for (let c = Math.floor(Math.max(WORLD.x0, x0) / CELL); c * CELL < Math.min(WORLD.x1, x1) && !made; c++) {
			const cell = patchAt(c, r);
			if (this.alive.has(cell) || (this.empty.get(cell)?.until ?? 0) > t) continue;
			const mine = [];
			const seen = t > this.fresh && (c + 1) * CELL > cx - w / 2 - 20 && c * CELL < cx + w / 2 + 20 && (r + 1) * CELL > cy - h / 2 - 20 && r * CELL < cy + h / 2 + 20;
			for (let k = 0; k < 4; k++) {
				const seed = 1 + Math.floor(hash(cell * 7 + k, this.seed * 13 + (this.empty.get(cell)?.salt ?? 0)) * 2 ** 28);
				const x = (c + .12 + .76 * hash(seed, 11)) * CELL, y = (r + .12 + .76 * hash(seed, 12)) * CELL;
				if (x < WORLD.x0 + 24 || y < WORLD.y0 + 24 || x > WORLD.x1 - 24 || y > WORLD.y1 - 24) continue;
				const depth = depthOf(x, y), zone = depth > 12 ? zoneOf(x, y, depth) : null;
				if (hash(seed, 14) < openSea(x, y) * EMPTY) continue;
				if (!zone || mine.length >= LIVES[zone].n || hash(seed, 13) > LIVES[zone].n - mine.length) continue;
				const from = seen ? this.offstage(zone, x, y, seed, cx, cy, w, h) : {
					x,
					y
				};
				if (!from) continue;
				const s = this.breed(zone, from.x, from.y, seed, night);
				s.hx = s.gx = x;
				s.hy = s.gy = y;
				if (seen) {
					s.h = s.face = Math.atan2(y - from.y, x - from.x);
					s.rest = 0;
				}
				mine.push(s);
			}
			if (seen && !mine.length && openSea((c + .5) * CELL, (r + .5) * CELL) < .5) {
				this.empty.set(cell, {
					until: t + 9,
					salt: Math.floor(t + 9)
				});
				continue;
			}
			this.alive.set(cell, {
				x: (c + .5) * CELL,
				y: (r + .5) * CELL,
				schools: mine
			});
			made = mine.length;
		}
		for (const [cell, { x, y, schools: mine }] of this.alive) {
			if (Math.abs(x - cx) < w / 2 + 330 && Math.abs(y - cy) < h / 2 + 330) continue;
			for (const s of mine) this.drop(s);
			this.alive.delete(cell);
		}
	}
	/** A spot in the same water just out of view, to swim in from: the nearest of a few to where they are going. */
	offstage(zone, x, y, seed, cx, cy, w, h) {
		let best = null, gap = 420;
		for (let k = 0; k < 16; k++) {
			const u = hash(seed, 200 + k) * 2 - 1, side = k & 3, out = 34 + hash(seed, 230 + k) * 30;
			const px = side < 2 ? cx + u * (w / 2 + 30) : cx + (side === 2 ? -1 : 1) * (w / 2 + out), py = side < 2 ? cy + (side ? 1 : -1) * (h / 2 + out) : cy + u * (h / 2 + 30), d = Math.hypot(px - x, py - y);
			if (d < gap && this.fits(zone, px, py, 14) && this.fits(zone, (px + x) / 2, (py + y) / 2, 14)) {
				gap = d;
				best = {
					x: px,
					y: py
				};
			}
		}
		return best;
	}
	/** Another school of the same kind for one that was eaten, from out of view to where that one lived. */
	again(s, cx, cy, w, h, t, night) {
		for (let k = 0; k < 60; k++) {
			const seed = 1 + Math.floor(hash(Math.floor(t * 60) + k, this.seed * 13 + 5) * 2 ** 28);
			if (this.pick(s.zone, hash(seed, 1), night, false) !== s.sp) continue;
			const from = this.offstage(s.zone, s.hx, s.hy, seed, cx, cy, w, h);
			if (!from) continue;
			const next = this.breed(s.zone, from.x, from.y, seed, night);
			next.hx = next.gx = s.hx;
			next.hy = next.gy = s.hy;
			next.h = next.face = Math.atan2(s.hy - from.y, s.hx - from.x);
			next.rest = 0;
			next.pace = 3;
			this.eaten.delete(s);
			return next;
		}
		return null;
	}
	drop(s) {
		const i = this.schools.indexOf(s);
		if (i >= 0) this.schools.splice(i, 1);
	}
	/** Whether a fish of this zone may be at a spot. */
	fits(zone, x, y, len) {
		if (x < WORLD.x0 + 16 || y < WORLD.y0 + 16 || x > WORLD.x1 - 16 || y > WORLD.y1 - 16) return false;
		const d = depthOf(x, y);
		return d > (len > 24 ? 22 : 12) && zoneOf(x, y, d) === zone;
	}
	/** How hard it goes at this moment for the pace it keeps: about 1 all told, most of it in the push. */
	push(f) {
		const manner = f.school.sp.genome.manner, g = GAITS[manner], low = 1 - g.kick;
		if (!g.kick || f.school.fright > 0 && !g.stroke) return 1;
		if (g.stroke) {
			const u = f.phase / TAU, at = u - Math.floor(u), share = .45 * g.stroke / g.every;
			return f.held <= 0 && at > .15 && at < .6 ? Math.min(4.5, (1 - low * (1 - share)) / share) : low;
		}
		const u = this.now / g.every * (.88 + .24 * hash(f.seed, 41)) + hash(f.seed, 42), at = u - Math.floor(u);
		return manner === "scuttle" ? at < .5 ? 2 : 0 : low + g.kick * 4.07 * Math.exp(-4 * at);
	}
	/** Goes on at the velocity asked for, as a fish can: it turns to it, and swims the way it faces. */
	swim(f, vx, vy, dt, turn = 3, push = 1) {
		let want = Math.atan2(vy, vx), speed = Math.hypot(vx, vy);
		const g = GAITS[f.school.sp.genome.manner];
		f.going = speed > 1.6;
		if (f.going) {
			const far = f.len * .6 + 7, need = f.len > 24 ? 22 : 14, here = depthOf(f.x, f.y), at = (a) => depthOf(f.x + Math.cos(a) * far, f.y + Math.sin(a) * far * .86), ahead = at(f.h);
			if (f.mood === "swim" && here < 10) {
				let best = -1;
				f.veer = 0;
				for (let k = 0; k < 8; k++) {
					const a = k * TAU / 8, d = depthOf(f.x + Math.cos(a) * 22, f.y + Math.sin(a) * 19);
					if (d > best) {
						best = d;
						want = a;
					}
				}
			} else if (ahead < 10 || ahead < need && ahead < here - 1) {
				if (!f.veer) f.veer = at(f.h - .8) > at(f.h + .8) ? -.45 : .45;
			} else if (f.veer) f.veer = Math.abs(f.veer) > dt ? f.veer - Math.sign(f.veer) * dt : 0;
			if (f.veer) {
				want = f.h + Math.sign(f.veer) * 1.6;
				speed *= .7;
				turn *= 1.6;
			}
			const diff = turnTo(f.h, want);
			f.h += clamp$1(diff * 3, -turn, turn) * dt;
			f.bend = lerp$1(f.bend, clamp$1(diff * .9, -1, 1), Math.min(1, dt * 5));
			speed *= (1 - .55 * Math.min(1, Math.abs(diff) / 2)) * push;
		} else {
			speed = 0;
			f.veer = 0;
			f.bend *= 1 - Math.min(1, dt * 3);
		}
		f.v = lerp$1(f.v, speed, Math.min(1, dt * (speed > f.v ? 4 + 7 * g.kick : g.kick === 1 ? 9 : 1.8)));
		this.move(f, dt);
	}
	/** Shifts a little without turning, as one can on its side fins. */
	slide(f, dx, dy) {
		const there = depthOf(f.x + dx, f.y + dy);
		if (there > 10 || there > depthOf(f.x, f.y)) {
			f.x += dx;
			f.y += dy;
		}
	}
	move(f, dt) {
		const nx = f.x + Math.cos(f.h) * f.v * dt, ny = f.y + Math.sin(f.h) * f.v * dt * .86, here = depthOf(f.x, f.y), there = depthOf(nx, ny), { every, stroke } = GAITS[f.school.sp.genome.manner];
		if (there > 9 || there >= here) {
			f.x = nx;
			f.y = ny;
		} else {
			if (here > 9 || f.mood !== "swim") f.h += 3.4 * dt * (hash(f.seed, 3) > .5 ? 1 : -1);
			f.v *= .9;
		}
		if (stroke) {
			const hurry = clamp$1(f.v / (f.school.sp.speed * 3), 1, 3);
			if (f.held > 0) f.held -= dt * hurry;
			else if (f.going || f.phase % TAU > .01 || stroke > 1.4) {
				const was = Math.floor(f.phase / TAU);
				f.phase += dt * hurry * TAU / stroke;
				if (Math.floor(f.phase / TAU) !== was) {
					f.phase = (was + 1) * TAU;
					f.held = (every - stroke) * (.6 + Math.random() * .8);
				}
			}
		} else f.phase += dt * (1.6 + f.v * .42 * (14 / Math.max(10, f.len)));
		const want = Math.max(6, Math.min(f.own + (f.school.fright > 0 ? 14 : 0), depthOf(f.x, f.y) - 4));
		f.deep = want < f.deep ? want : lerp$1(f.deep, want, Math.min(1, dt * .8));
	}
	/** It is off that way: a flick round, then as fast as its kind can go. `wait` is how long the fright takes to reach it. */
	bolt(f, way, secs, wait) {
		for (const k of [
			0,
			.7,
			-.7,
			1.4,
			-1.4
		]) if (depthOf(f.x + Math.cos(way + k) * 26, f.y + Math.sin(way + k) * 22) > 12) {
			way += k;
			break;
		}
		f.mood = "flee";
		f.t = secs;
		f.wait = wait;
		f.away = way;
		f.veer = 0;
		f.dash = this.dash(f.school.sp) * (.85 + Math.random() * .3);
	}
	/** As fast as a kind can go, for a moment. */
	dash({ speed, genome }) {
		return clamp$1(speed * 6 * (GAITS[genome.manner].stroke && speed > 4 ? 1.7 : 1), 24, 88);
	}
	/** Everything near a spot bolts from it, and its school with it. */
	scare(x, y, r) {
		for (const s of this.schools) {
			if (!s.fish.some((f) => !f.hunt?.active && f.mood === "swim" && Math.hypot(f.x - x, f.y - y) < r + f.len * .25)) continue;
			s.fright = 2.6 + Math.random() * 1.6;
			const way = Math.atan2(s.y - y, s.x - x);
			for (const f of s.fish) if (!f.hunt?.active && f.mood === "swim") {
				const dx = f.x - x, dy = f.y - y, d = Math.hypot(dx, dy) || 1;
				this.bolt(f, Math.atan2(dy / d + Math.sin(way) * .6, dx / d + Math.cos(way) * .6) + (Math.random() - .5) * .6, .5 + Math.random() * .5, Math.min(.35, d / 240) + Math.random() * .05);
			}
			this.aimFor(s, way, 60);
		}
	}
	/** Something big is going by: whoever is near gives it room, and a `hunter` much more and sooner. Said again each step it does. */
	/** Nothing as long as what it `eats` or longer gives way. */
	loom(x, y, r, by = null, hunter = false, eats = 1e400) {
		this.looms.push({
			x,
			y,
			r,
			by,
			hunter,
			eats
		});
	}
	/** Out of the jaws again, and off. */
	release(f, x, y, way) {
		f.x = x;
		f.y = y;
		f.h = way;
		f.deep = Math.max(6, Math.min(f.deep, depthOf(x, y) - 4));
		f.school.fish.push(f);
		if (!this.schools.includes(f.school)) this.schools.push(f.school);
		this.bolt(f, way, 1.2, 0);
	}
	/** Gives a school somewhere to go in its own water, about that way and at least so far. */
	aimFor(s, way, least) {
		const len = s.fish[0]?.len ?? 10, flat = s.sp.genome.manner === "scuttle" ? .25 : .8;
		s.leg = 0;
		s.balk = 1.1;
		s.pace = .8 + Math.random() * .45;
		s.gx = s.hx;
		s.gy = s.hy;
		for (let k = 0; k < 12; k++) {
			const a = way + (Math.random() - .5) * (.5 + k * .5), d = least + Math.random() * 60, x = s.x + Math.cos(a) * d, y = s.y + Math.sin(a) * d * flat;
			if (k < 8 && Math.hypot(x - s.hx, y - s.hy) > 120) continue;
			if (!this.fits(s.zone, x, y, len) || ![.66, .33].every((u) => this.fits(s.zone, lerp$1(s.x, x, u), lerp$1(s.y, y, u), 10))) continue;
			s.gx = x;
			s.gy = y;
			return;
		}
	}
	churn(x, y, r, k, t) {
		if (this.stirred.length < 60) this.stirred.push({
			x,
			y,
			r,
			k,
			at: t
		});
	}
	tick(dt, t, cx, cy, w, h, night, player, cue) {
		this.now = t;
		this.people(cx, cy, w, h, t, night);
		for (const s of this.schools) for (const f of s.fish) if (f.len >= 30) this.loom(f.x, f.y, f.len * .4, f);
		for (const s of [...this.schools]) {
			s.fright = Math.max(0, s.fright - dt);
			s.balk = Math.max(0, s.balk - dt);
			const big = s.fish[0]?.len ?? 10, nimble = clamp$1(15 / big, .4, 1), gx = s.gx - s.x, gy = (s.gy - s.y) / .86, far = Math.hypot(gx, gy), sp = s.sp.speed * 1.25 * s.pace * (s.fright > 0 ? 2.2 : 1);
			s.leg += dt;
			if (far < 8 || far < 26 && s.v > 1 && gx * Math.cos(s.h) + gy * Math.sin(s.h) < 0 || s.leg > 16) {
				s.gx = s.x;
				s.gy = s.y;
				s.v = Math.max(0, s.v - dt * 14);
				s.rest -= dt;
				if (s.rest <= 0) {
					this.aimFor(s, s.h, 44);
					s.rest = lerp$1(s.sp.rest[0], s.sp.rest[1], Math.random()) * 9;
				}
			} else {
				const off = turnTo(s.h, Math.atan2(gy, gx));
				s.h += clamp$1(off * 2, -1.5, 1.5) * nimble * dt * (s.fright > 0 ? 2.4 : 1);
				s.v = lerp$1(s.v, sp * (1 - .6 * Math.min(1, Math.abs(off) / 1.6)) * Math.min(1, .35 + far / 26), Math.min(1, dt * 2));
			}
			s.face += clamp$1(turnTo(s.face, s.h), -.4, .4) * dt;
			const c = Math.cos(s.h), q = Math.sin(s.h), fc = Math.cos(s.face), fq = Math.sin(s.face), nx = s.x + c * s.v * dt, ny = s.y + q * s.v * dt * .86, there = depthOf(nx, ny);
			if (there > (big > 24 ? 20 : 12) || there >= depthOf(s.x, s.y)) {
				s.x = nx;
				s.y = ny;
			} else {
				s.v *= .9;
				if (!s.balk) this.aimFor(s, s.h + Math.PI, 30);
			}
			for (const f of s.fish) {
				if (player && f.hunt) {
					const rushing = f.hunt.striking;
					const pose = f.hunt.tick(dt, f.x, f.y, player, 90, f.above.len > player.length, cue);
					if (pose) {
						f.mood = "swim";
						f.veer = 0;
						const turn = turnTo(f.h, pose.h);
						f.h += f.hunt.striking ? turn : clamp$1(turn, -5 * dt, 5 * dt);
						f.bend = lerp$1(f.bend, clamp$1(turn * 5, -1, 1), Math.min(1, dt * 9));
						f.x = pose.x;
						f.y = pose.y;
						f.v = f.hunt.striking ? f.hunt.strike.speed : 0;
						f.phase += dt * (f.hunt.striking ? 15 : 2);
						f.deep = lerp$1(f.deep, Math.min(player.deep, depthOf(f.x, f.y) - 4), Math.min(1, dt * 9));
						continue;
					}
					if (rushing) f.v = 0;
				}
				if (f.mood === "flee") {
					if (f.wait > 0) {
						f.wait -= dt;
						this.move(f, dt);
						continue;
					}
					f.t -= dt;
					const off = turnTo(f.h, f.away);
					if (f.dash && Math.abs(off) > .45) {
						f.h += clamp$1(off * 14, -15, 15) * dt;
						f.bend = lerp$1(f.bend, clamp$1(off, -1, 1), Math.min(1, dt * 24));
						f.v *= Math.exp(-dt * 4);
					} else {
						if (f.dash) {
							f.v = lerp$1(f.v, f.dash, 1 - Math.exp(-dt * 16));
							if (f.v >= f.dash * .9) f.dash = 0;
						} else f.v = Math.max(10, sp, f.v * Math.exp(-dt * 1.5));
						f.bend *= Math.exp(-dt * 6);
					}
					f.going = true;
					this.move(f, dt);
					if (f.t <= 0) {
						f.mood = "swim";
						f.dash = 0;
					}
				} else if (f.mood === "swim") {
					let tx = s.x + f.ox * fc - f.oy * fq + Math.sin(t * .7 + f.ox) * 2, ty = s.y + (f.ox * fq + f.oy * fc) * .85 + Math.cos(t * .6 + f.oy) * 2, vx = c * s.v, vy = q * s.v;
					if (depthOf(tx, ty) < 13) {
						tx = lerp$1(tx, s.x, .65);
						ty = lerp$1(ty, s.y, .65);
					}
					let px = 0, py = 0, near = 0;
					for (const b of this.looms) {
						if (b.by === f || b.by && b.by.len < f.len * 1.8 || f.above.len >= b.eats) continue;
						const dx = f.x - b.x, dy = (f.y - b.y) / .86, berth = b.hunter ? HUNTED : BERTH, room = b.r + berth;
						if (Math.abs(dx) > room || Math.abs(dy) > room) continue;
						const d = Math.hypot(dx, dy) || 1, k = clamp$1((room - d) / berth) * (b.hunter ? HASTE : 1);
						px += dx / d * k;
						py += dy / d * k;
						near = Math.max(near, k);
					}
					let bx = tx - f.x, by = ty - f.y;
					const behind = Math.hypot(bx, by), dash = this.dash(s.sp), most = Math.max(sp * 1.7, Math.min(46, dash, sp + behind * .8), Math.min(near * 40, Math.max(40, dash))), { weave } = GAITS[f.school.sp.genome.manner];
					if (!near && s.v < 1.5 && behind < 11) {
						const k = Math.min(1, 3 / (behind || 1)) * .7 * dt;
						if (behind > 1.5) this.slide(f, bx * k, by * k);
						f.h += clamp$1(turnTo(f.h, s.h + Math.sin(t * .31 + f.ox) * .5), -.7, .7) * dt;
						this.swim(f, 0, 0, dt);
						continue;
					}
					if (s.v > 2 && behind < 46) {
						const along = bx * c + by * q, ease = along < 0 ? -along - Math.min(-along, s.v * .7) : 0;
						bx += c * ease;
						by += q * ease;
					}
					vx += bx + px * 46;
					vy += by + py * 46;
					if (weave && !near) {
						const a = Math.sin(f.phase * .3 + f.seed % 7) * weave, x = vx;
						vx = x * Math.cos(a) - vy * Math.sin(a);
						vy = x * Math.sin(a) + vy * Math.cos(a);
					}
					const v = Math.hypot(vx, vy), k = v > most ? most / v : 1;
					this.swim(f, vx * k, vy * k, dt, near ? 6 : s.fright > 0 ? 5 : 2.8 * nimble, near ? 1 : this.push(f));
				}
			}
			for (let i = 1; i < s.fish.length; i++) for (let j = 0; j < i; j++) {
				const a = s.fish[i], b = s.fish[j];
				if (a.mood !== "swim" || b.mood !== "swim") continue;
				const dx = a.x - b.x, dy = (a.y - b.y) / .86, room = Math.min(a.len, b.len) * .55 + 2;
				if (Math.abs(dx) > room || Math.abs(dy) > room) continue;
				const d = Math.hypot(dx, dy), way = d > .1 ? Math.atan2(dy, dx) : hash(a.seed, 5) * TAU, by = Math.max(0, room - d) * Math.min(.5, 1.6 * dt);
				this.slide(a, Math.cos(way) * by, Math.sin(way) * by);
				this.slide(b, -Math.cos(way) * by, -Math.sin(way) * by);
			}
		}
		this.looms.length = 0;
		if ((this.stir -= dt) <= 0) {
			this.stir = .07;
			this.stirred = this.stirred.filter((g) => t - g.at < .75);
			if (night) {
				for (const s of this.schools) for (const f of s.fish) if (f.v > 30 && f.x > cx - w / 2 - 20 && f.x < cx + w / 2 + 20 && f.y > cy - h / 2 - 20 && f.y < cy + h / 2 + 20) this.churn(f.x - Math.cos(f.h) * f.len * .4, f.y - Math.sin(f.h) * f.len * .4, 3 + f.len * .22, clamp$1((f.v - 20) / 60), t);
			}
		}
	}
	killer(p) {
		for (const s of this.schools) for (const f of s.fish) if (f.hunt && level(f.deep, p.deep, f.above.len) && f.hunt.caught(f.x, f.y, f.h, p)) return f;
	}
	/** The nearest fish it could eat that is close in front of it. */
	ahead(p) {
		const c = Math.cos(p.heading), q = Math.sin(p.heading);
		let best, gap = p.length + 60;
		for (const s of this.schools) for (const f of s.fish) {
			const dx = f.x - p.x, dy = f.y - p.y;
			if (f.above.len >= p.length || Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue;
			const d = Math.hypot(dx, dy);
			if (d < gap && dx * c + dy * q > d * .5) {
				gap = d;
				best = f;
			}
		}
		return best;
	}
	bite(p) {
		for (const s of this.schools) for (const f of s.fish) {
			if (f.above.len >= p.length || !level(p.deep, f.deep, p.length) || !bites(p.x, p.y, p.heading, p.length, f.x, f.y, f.h, f.above.len)) continue;
			s.fish.splice(s.fish.indexOf(f), 1);
			if (!s.fish.length) this.drop(s);
			return f;
		}
	}
	/** All that are `least` long or longer. */
	over(least) {
		return this.schools.flatMap((s) => s.fish.filter((f) => f.above.len >= least));
	}
	/** Eaten by a hunter: gone from its school, and its school with the last of them, until another comes (`again`). */
	take(f) {
		const { school: s } = f;
		s.fish.splice(s.fish.indexOf(f), 1);
		if (!s.fish.length) {
			this.drop(s);
			this.eaten.set(s, this.now);
		}
	}
	/** Those after the player, and how much, 0 to 1. */
	get threats() {
		return this.schools.flatMap((s) => s.fish.flatMap((f) => f.hunt?.active ? {
			x: f.x,
			y: f.y,
			k: f.hunt.threat
		} : []));
	}
	warnings(v, p, calm = false) {
		for (const s of this.schools) for (const f of s.fish) f.hunt?.warn(v, calm, p);
	}
	glows(out, t) {
		for (const g of this.stirred) {
			const u = 1 - (t - g.at) / .75;
			if (u > 0) out.push({
				x: g.x,
				y: g.y,
				r: g.r * (.7 + .3 * u),
				k: g.k * u
			});
		}
		for (const s of this.schools) for (const f of s.fish) if (f.v > 30) out.push({
			x: f.x,
			y: f.y,
			r: 4 + f.len * .35,
			k: clamp$1((f.v - 16) / 50)
		});
	}
	/** Those that are a mouthful for the `eater` are gold, and keep that colour however deep they are. */
	draw(v, eater = 0) {
		const { dark } = v.env;
		for (const s of this.schools) for (const f of s.fish) {
			if (!v.sees(f.x, f.y, f.above.len * .4 + Math.max(12, f.deep * .06 + 2))) continue;
			const bed = bedOf(f.x, f.y);
			if (bed < 150) v.fishShade(f.x, f.y, f.h, f.above.len, f.above.wide, bed - f.deep);
		}
		for (const s of this.schools) for (const f of s.fish) {
			const { x, y, above } = f, deep = Math.round(f.deep);
			if (dark && above.lights) {
				const { at, halo } = above.lights;
				const lx = x + Math.cos(f.h) * at, ly = y + Math.sin(f.h) * at;
				if (v.sees(lx, ly, halo.r + 4)) v.halo(lx, ly, halo, RISES[deep]);
			}
			if (!v.sees(x, y, above.radius)) continue;
			const stroke = clamp$1(f.v / (s.sp.speed * 1.5) + .4 * Math.abs(f.bend), .2, 1.35);
			const big = isMouthful(f, eater), thin = big && isThin(above), shown = big ? Math.min(12, clear(deep)) : clear(deep);
			if (thin) drawThinGleam(v, f, shown, this.now);
			v.fish({
				art: big ? golden(above) : above,
				x,
				y,
				h: f.h,
				phase: f.phase,
				bend: f.bend,
				stroke,
				down: deep,
				deep: shown,
				shine: big ? thin ? .8 : .55 : void 0
			});
			if (big && dark) v.halo(x, y, GOLD_HALO, thin ? .65 : .4);
		}
	}
};
// switched/src/swimmer.ts
const KINDS = {
	orange: {
		length: 22,
		cruise: 88,
		glide: .28,
		turn: [7.5, 3.2],
		nimble: 13,
		gather: 4.8,
		coast: 3.5,
		grip: 10,
		burst: {
			speed: 210,
			lasts: .23,
			turn: 3.2
		},
		warns: 0,
		aims: 0,
		spent: 0,
		bubbles: 4,
		refill: 4,
		least: 9,
		room: 8,
		margin: 12,
		keeps: 5,
		tail: [2.6, 11]
	},
	hammerhead: {
		length: 58,
		cruise: 62,
		glide: .14,
		turn: [3.2, 1.9],
		nimble: 7,
		gather: 3,
		coast: 1.7,
		grip: 6,
		burst: {
			speed: 250,
			lasts: .55,
			turn: .15
		},
		warns: .45,
		aims: .5,
		spent: .5,
		bubbles: 2,
		refill: 30,
		least: 22,
		room: 16,
		margin: 18,
		keeps: 18,
		tail: [2, 6]
	}
};
/** The speed at which an animal turns no better than `turn.fast`. */
const FAST = 122;
/** A press this long before it can answer still counts, so mashing and good timing both work. */
const EARLY = .12;
/** Share of its cruise it keeps while it takes aim, and after a miss. */
const AIMING = .4;
const SLOWED = .3;
/** How hard the water stops it after a miss: gliding on at speed, it would never be slow. */
const BRAKES = 9;
/** Outside a turn: the share of its cruise it answers with, and about how far that takes it. */
const NUDGE = .45;
const TETHER = 24;
/** Seconds it takes to digest one fish, how many make it as full as it gets, and the share of its cruise it has lost by then. */
const DIGESTS = 1.5;
const FULL = 10;
const HEAVY = .5;
/** Seconds the jaws take to open and to shut. */
const OPENS = .12;
const SHUTS = .16;
/** PROTOTYPE switches, for the simulations. */
const TRY = {
	heavyDash: 0,
	hook: 0,
	hookAims: 3,
	feint: 0,
	feintCost: 1,
	digests: DIGESTS,
	pause: 0,
	full: FULL,
	laden: .6
};
/** One animal steered by a player. Both sides move by the same rules; `Kind` holds what is different. */
var Swimmer = class Swimmer {
	kind;
	bounds;
	x;
	y;
	heading;
	air;
	deep;
	vx = 0;
	vy = 0;
	/** For whoever draws it: how far through its tail's beat, how hard it curves (-1 to 1), and how hard it swims. */
	phase = 0;
	bend = 0;
	effort = 0;
	/** How far its jaws are open, 0 to 1. */
	jaws = 0;
	/** How many fish it has yet to digest. They slow its cruise, never its burst: greed makes it easy to catch, and a dash still gets it away. */
	belly = 0;
	/** PROTOTYPE: seconds a mouthful still takes to go down. */
	gulping = 0;
	/** PROTOTYPE: seconds since its last meal. */
	since = 0;
	calm = true;
	knock = new Knock();
	now = "swim";
	/** Seconds left of what it is busy with. */
	left = 0;
	held = false;
	early = 0;
	/** Seconds before its button does anything, however much air it has, and how many there were. */
	wait = 0;
	waits = 0;
	turnRate = 0;
	hooked = false;
	/** Where it was when it began to drift. */
	moored = null;
	/** `air` is how many bubbles it starts with. Less than none keeps it waiting longer for the first. */
	constructor(kind, bounds, x, y, heading, air = kind.bubbles) {
		this.kind = kind;
		this.bounds = bounds;
		this.x = x;
		this.y = y;
		this.heading = heading;
		this.air = air;
		this.deep = kind.keeps;
	}
	get length() {
		return this.kind.length;
	}
	get speed() {
		return Math.hypot(this.vx, this.vy);
	}
	get stage() {
		return this.now;
	}
	get bursting() {
		return this.now === "burst";
	}
	/** Seconds since its jaws began to open for a lunge, until that is over. */
	get opened() {
		const { warns, burst } = this.kind;
		return this.now === "warn" ? warns - this.left : this.bursting ? warns + burst.lasts - this.left : 0;
	}
	/** Its air, 0 to 1. A burst takes one part in `kind.bubbles`. */
	get bubbles() {
		return Math.max(0, this.air) / this.kind.bubbles;
	}
	/** Whether it has room for another bubble. */
	get wants() {
		return this.air < this.kind.bubbles;
	}
	/** One bubble more, for a meal. */
	breathe() {
		this.air = Math.min(this.kind.bubbles, this.air + 1);
	}
	/** From now on it can't burst for `secs` of play. Its bubbles are no use until then, and `ripe` says how far they are, 0 to 1. */
	rest(secs) {
		this.wait = this.waits = secs;
	}
	/** Whether its button would do something. */
	get ready() {
		return this.air >= 1 && !this.wait;
	}
	get ripe() {
		return this.waits ? 1 - this.wait / this.waits : 1;
	}
	/** How full it is, 0 to 1. */
	get full() {
		return clamp$1(this.belly / TRY.full);
	}
	/** One more eaten. It gets no fuller than it can look. */
	fill(n = 1) {
		this.since = 0;
		this.belly = Math.min(TRY.full, this.belly + n);
	}
	/** PROTOTYPE: the jaws have shut on something: slow for `secs`. */
	chew(secs) {
		this.begin("spent", secs);
	}
	/** Whether its middle can be at a spot. */
	fits(x, y) {
		const { least, room, margin } = this.kind, b = this.bounds;
		return x >= b.x0 + margin && x <= b.x1 - margin && y >= b.y0 + margin && y <= b.y1 - margin && navigable(x, y) && depthOf(x, y) >= least && depthOf(x - room, y) >= 5 && depthOf(x + room, y) >= 5 && depthOf(x, y - room) >= 5 && depthOf(x, y + room) >= 5;
	}
	tick(dt, input) {
		const did = this.act(dt, input.fast);
		if (this.calm) this.since += dt;
		if (this.since > TRY.pause) this.belly = Math.max(0, this.belly - dt / TRY.digests);
		this.gulping = Math.max(0, this.gulping - dt);
		this.moored = null;
		this.swim(dt, input);
		return did;
	}
	/** Keep the button held so a cancelled lunge can't start again until a fresh press. */
	cancelAim() {
		if (this.now === "aim") this.begin("swim", 0);
		if (TRY.feint && this.now === "warn" && this.left > TRY.feint) {
			this.begin("swim", 0);
			this.air = Math.min(this.kind.bubbles, this.air + 1 - TRY.feintCost);
		}
		this.early = 0;
	}
	/** Where its nose will go if released now and steered straight on, even along a bank. */
	foresee(dt = 1 / 60) {
		const it = Object.assign(Object.create(Swimmer.prototype), this, { knock: new Knock() }), nose = this.length * .41, path = [];
		for (;;) {
			const cos = Math.cos(it.heading), sin = Math.sin(it.heading);
			path.push({
				x: it.x + cos * nose,
				y: it.y + sin * nose
			});
			if (it.now !== "aim" && it.now !== "warn" && it.now !== "burst") return path;
			it.tick(dt, {
				x: cos,
				y: sin,
				fast: false
			});
		}
	}
	/** Outside a turn it turns the way it is steered at once, but goes no further than a nudge from where it is. */
	drift(dt, input) {
		this.begin("swim", 0);
		this.held = input.fast;
		this.early = 0;
		const from = this.moored ??= {
			x: this.x,
			y: this.y
		}, aim = Math.hypot(input.x, input.y) || 1;
		const gone = ((this.x - from.x) * input.x + (this.y - from.y) * input.y) / aim, pull = NUDGE * Math.max(.02, 1 - Math.max(0, gone) / TETHER) / Math.max(1, aim);
		this.swim(dt, {
			x: input.x * pull,
			y: input.y * pull,
			fast: false
		});
	}
	swim(dt, input) {
		this.steer(dt, input);
		const { vx, vy } = this;
		this.go(vx * dt, vy * dt);
		this.knock.tick(dt, vx - this.vx, vy - this.vy, this.speed);
		const open = this.now === "warn" || this.now === "burst";
		this.jaws = this.kind.warns ? clamp$1(this.jaws + (open ? dt / OPENS : -dt / SHUTS)) : 0;
	}
	begin(stage, lasts) {
		this.now = stage;
		this.left = lasts;
	}
	launch() {
		this.air--;
		if (this.kind.warns) {
			this.begin("warn", this.kind.warns);
			return "warn";
		}
		this.begin("burst", this.kind.burst.lasts);
		return "burst";
	}
	act(dt, pressed) {
		const { kind } = this;
		if (this.now === "aim") {
			if (pressed) return "";
			this.held = false;
			return this.launch();
		}
		let did = "";
		if (this.now === "swim" || this.now === "spent") this.air = Math.min(kind.bubbles, this.air + dt / kind.refill);
		if (this.now !== "swim" && (this.left -= dt) < 1e-6) {
			if (this.now === "warn") {
				this.hooked = false;
				this.begin("burst", kind.burst.lasts);
				did = "burst";
			} else if (this.now === "burst") {
				this.begin(kind.spent ? "spent" : "swim", kind.spent);
				did = "done";
			} else this.begin("swim", 0);
		}
		if ((this.wait -= dt) < 1e-6) this.wait = 0;
		if (TRY.hook && kind.warns && this.now === "burst" && pressed && !this.held && this.air >= 1) {
			this.held = true;
			this.air--;
			this.begin("warn", TRY.hook);
			this.hooked = true;
			return "warn";
		}
		this.early = pressed && !this.held ? EARLY : Math.max(0, this.early - dt);
		this.held = pressed;
		if (this.now !== "swim" || !this.early) return did;
		this.early = 0;
		if (!this.ready) return "tired";
		if (kind.warns && pressed) {
			this.begin("aim", 0);
			return "";
		}
		return this.launch();
	}
	steer(dt, input) {
		const { kind, now } = this, ease = (rate) => 1 - Math.exp(-dt * rate);
		const aim = Math.min(1, Math.hypot(input.x, input.y)), burst = now === "burst", strength = burst ? 1 : aim;
		const angle = Math.atan2(input.y, input.x) - this.heading, turn = aim ? Math.atan2(Math.sin(angle), Math.cos(angle)) : 0;
		const [still, fast] = kind.turn, limit = burst ? kind.burst.turn : now === "warn" ? this.hooked ? TRY.hookAims : kind.aims : lerp$1(still, fast, clamp$1(this.speed / FAST));
		this.turnRate = lerp$1(this.turnRate, clamp$1(turn * 7, -limit, limit), ease(kind.nimble));
		this.heading += this.turnRate * dt;
		this.bend = lerp$1(this.bend, clamp$1(this.turnRate / (still * .67) + turn * .16, -1, 1), ease(9));
		const stroke = .5 + .5 * Math.cos(this.phase * .5);
		const target = strength * (burst ? kind.burst.speed * (kind.warns ? 1 : 1 - TRY.heavyDash * this.full) : kind.cruise * (1 - HEAVY * this.full) * (this.gulping ? TRY.laden : 1) * (1 - kind.glide * (1 - stroke)) * (now === "aim" || now === "warn" ? AIMING : now === "spent" ? SLOWED : 1)) * Math.max(.1, Math.cos(turn));
		this.effort = lerp$1(this.effort, strength * (burst ? 1.25 : .35 + .7 * stroke) + .35 * Math.abs(this.bend), ease(8));
		this.phase += dt * (kind.tail[0] + this.effort * kind.tail[1]);
		const cos = Math.cos(this.heading), sin = Math.sin(this.heading);
		let forward = this.vx * cos + this.vy * sin;
		const sideways = (this.vy * cos - this.vx * sin) * Math.exp(-dt * kind.grip);
		const response = burst ? 19 : now === "spent" || now === "warn" && this.hooked ? BRAKES : !strength ? kind.coast : Math.abs(turn) > .65 ? kind.gather * 1.7 : forward < target ? kind.gather : kind.gather * .85;
		forward = lerp$1(forward, target, ease(response));
		this.vx = cos * forward - sin * sideways;
		this.vy = sin * forward + cos * sideways;
		if (!strength && this.speed < .4) {
			this.vx = 0;
			this.vy = 0;
		}
	}
	go(dx, dy) {
		const { x, y } = this;
		if (this.fits(x + dx, y + dy)) {
			this.x += dx;
			this.y += dy;
			return;
		}
		const along = this.fits(x + dx, y), down = this.fits(x, y + dy);
		if (along && (!down || Math.abs(dx) >= Math.abs(dy))) {
			this.x += dx;
			this.vy = 0;
			return;
		}
		if (down) {
			this.y += dy;
			this.vx = 0;
			return;
		}
		for (const k of [
			.5,
			-.5,
			1,
			-1
		]) {
			const c = Math.cos(k), s = Math.sin(k), ax = (dx * c - dy * s) * c, ay = (dx * s + dy * c) * c;
			if (!this.fits(x + ax, y + ay)) continue;
			const slid = Math.hypot(ax, ay) / (Math.hypot(dx, dy) || 1) * this.speed, way = Math.atan2(ay, ax);
			this.x += ax;
			this.y += ay;
			this.vx = Math.cos(way) * slid;
			this.vy = Math.sin(way) * slid;
			return;
		}
		this.vx = 0;
		this.vy = 0;
	}
	/** Eases to the depth of what it is after, or back to its own, and never into the bed. */
	dive(dt, to) {
		const { keeps } = this.kind, deep = lerp$1(this.deep, to ?? keeps, 1 - Math.exp(-dt * (to === void 0 ? 2.5 : 7)));
		this.deep = Math.max(5, Math.min(deep, depthOf(this.x, this.y) - 4));
	}
};
// switched/src/duel.ts
/** The still view of the home reef a turn is played in, unless the page asks for one of its own size about the same middle. */
const ARENA = {
	x0: 900,
	y0: 1e3,
	x1: 1500,
	y1: 1330
};
/** Seconds without an answer to a bite: two fish can't go down in one gulp. */
const GULP = .08;
/** Seconds a patch of water stays empty after its last fish is eaten, before a new school swims in. */
const BARREN = 4;
/** Seconds of sun a bite takes, and the least it may leave: with less than that the turn is over. */
const BITE = 20;
const SPARE = 3;
/** Seconds into a turn, and after a bite, before the hunter can lunge, however well it has fed, so neither is over as it begins. */
const OPENING = 10;
const AGAIN = 6;
/** How near the hunter has to be to come to the fish's depth. */
const NEAR = 140;
/** Steps the sea runs before a turn, so the schools are there when it opens. */
const SETTLE = 90;
/** PROTOTYPE switches, for the simulations. */
const RULES = {
	/** What is not digested is spilled by a bite; how many a dash spits out (a share below 1). */
	spill: false,
	spit: 0,
	/** Seconds of sun a bite takes, and whether both go back to their places. */
	sun: 20,
	reset: true,
	/** After a bite without a reset: how long the jaws can't bite again, and how long the hunter chews. */
	safe: 0,
	chews: 1.2,
	held: false,
	calm: 0,
	/** Fish this long or longer are gold: what one is worth, and how long it takes to go down. */
	gold: 1e400,
	worth: 3,
	gulp: 1.5,
	/** The hunter's start: bubbles, seconds without a lunge. */
	air: 0,
	opening: OPENING,
	again: AGAIN,
	nofeed: false
};
/** One turn: the fish eats what it can until dusk, until it has won, or until the hunter's jaws have eaten all the sun. */
var Duel = class {
	arena;
	mark;
	fish;
	hunter;
	lane = null;
	/** How hard the water draws the fish in, 0 to 1. */
	drawn = 0;
	shoals = new Shoals(BARREN);
	happened = [];
	/** PROTOTYPE: what it has eaten and not digested, the oldest first. */
	gut = [];
	get risk() {
		return this.gut.reduce((a, g) => a + g.n, 0);
	}
	safe = 0;
	spilled = 0;
	count = 0;
	elapsed = 0;
	ended = "";
	lastBite = -1;
	gulped = false;
	/** The sea's own clock, which starts before the turn does. */
	t = 0;
	/** The same `seed` gives both turns of a match the same sea to start from. One more than `mark` wins. */
	constructor(seed = 31, arena = ARENA, mark = 1e400) {
		this.arena = arena;
		this.mark = mark;
		this.place(RULES.opening);
		this.shoals.reseed(seed);
		for (let i = 0; i < SETTLE; i++) this.sea(1 / 60);
	}
	/** Both where a turn opens and as they are then, the hunter empty and `wait` seconds from its first lunge. */
	place(wait) {
		const { arena, arena: { x0, y0, x1, y1 } } = this;
		this.fish = new Swimmer(KINDS.orange, arena, x1 - 110, y0 + 95, Math.PI);
		this.lane = null;
		this.hunter = new Swimmer(KINDS.hammerhead, arena, x0 + 45, y1 - 45, 0, RULES.air);
		this.hunter.rest(wait);
	}
	/** What happened in the last tick only. */
	get events() {
		return this.happened;
	}
	get eaten() {
		return this.count;
	}
	/** Seconds left before dusk. */
	get left() {
		return Math.max(0, 60 - this.elapsed);
	}
	get over() {
		return this.ended;
	}
	/** The fish is between the jaws, and the turn waits for `resume`. */
	get bitten() {
		return this.gulped;
	}
	/** What the hunter could eat: those too big for the fish, so neither takes the other's. None while it is full. */
	get food() {
		return this.hunter.wants && !RULES.nofeed ? this.shoals.over(this.fish.length) : [];
	}
	cancelAim() {
		this.hunter.cancelAim();
		if (this.lane?.preview) this.lane = null;
	}
	tick(dt, fish, hunter) {
		this.happened = [];
		if (this.ended || this.gulped) return;
		this.elapsed += dt;
		this.safe = Math.max(0, this.safe - dt);
		const { fish: f, hunter: h } = this, could = {
			fish: f.ready,
			hunter: h.ready
		};
		f.calm = Math.hypot(f.x - h.x, f.y - h.y) >= RULES.calm;
		this.move(dt, fish, hunter);
		this.pass(dt);
		if (TRY.pause) {
			if (this.fish.since > TRY.pause) this.gut.length = 0;
		} else while (this.gut.length && this.risk - this.gut[0].n >= this.fish.belly) this.gut.shift();
		this.eat();
		this.feed();
		for (const who of ["fish", "hunter"]) {
			const { x, y, ready, knock: { k, side, scrapes } } = this[who];
			if (k) this.happened.push({
				kind: "bump",
				who,
				x,
				y,
				k,
				side
			});
			if (scrapes) this.happened.push({
				kind: "scrape",
				who,
				x,
				y,
				side
			});
			if (ready && !could[who]) this.happened.push({
				kind: "air",
				who,
				x,
				y
			});
		}
		if (this.count - (RULES.held ? this.risk : 0) > this.mark) this.end("won");
		else if (!this.safe && h.bursting && bites(h.x, h.y, h.heading, h.length, f.x, f.y, f.heading, f.length)) this.bite();
		else if (this.elapsed > 59.999999) {
			this.elapsed = 60;
			this.end("dusk");
		}
	}
	bite() {
		if (!RULES.reset) {
			if (RULES.sun && this.left < RULES.sun + SPARE) {
				this.end("caught");
				return;
			}
			this.happened.push({
				kind: "bitten",
				x: this.fish.x,
				y: this.fish.y
			});
			this.elapsed += RULES.sun;
			if (RULES.spill) this.lose(this.gut.length);
			this.safe = RULES.safe;
			this.hunter.chew(RULES.chews);
			return;
		}
		if (RULES.spill) this.lose(this.gut.length);
		if (this.left < RULES.sun + SPARE) {
			this.end("caught");
			return;
		}
		this.gulped = true;
		this.happened.push({
			kind: "bitten",
			x: this.fish.x,
			y: this.fish.y
		});
	}
	/** PROTOTYPE: the last `n` it ate get out of its mouth again, and off to all sides. The count drops by as many. */
	lose(n) {
		const { fish: f } = this, out = this.gut.splice(Math.max(0, this.gut.length - n));
		out.forEach((q, i) => {
			const way = f.heading + Math.PI + (i - (out.length - 1) / 2) * Math.min(.9, 5 / out.length), to = {
				x: f.x + Math.cos(way) * 10,
				y: f.y + Math.sin(way) * 10
			};
			this.count -= q.n;
			this.spilled += q.n;
			this.shoals.release(q.f, f.fits(to.x, to.y) ? to.x : f.x, f.fits(to.x, to.y) ? to.y : f.y, way);
		});
		f.belly = Math.min(f.belly, this.risk);
	}
	/** After a bite: later in the day, with both back in their places. The count stands and the sea is as it was. `drift` before the next `tick`, or a button still down is a press. */
	resume() {
		if (!this.gulped) return;
		this.gulped = false;
		this.elapsed += RULES.sun;
		this.place(RULES.again);
	}
	/** Time outside the turn: the sea goes on, and each animal nudges the way its player steers. Nothing counts. */
	drift(dt, fish, hunter) {
		this.happened = [];
		if (this.ended !== "caught" && !this.gulped) this.fish.drift(dt, fish);
		this.hunter.drift(dt, hunter);
		this.lane = null;
		this.pass(dt);
	}
	end(how) {
		this.ended = how;
		this.happened.push(how === "caught" ? {
			kind: how,
			x: this.fish.x,
			y: this.fish.y
		} : { kind: how });
	}
	move(dt, fish, hunter) {
		const { fish: f, hunter: h, shoals } = this;
		const swam = f.tick(dt, fish), hunted = h.tick(dt, hunter);
		if (swam === "burst" && RULES.spit) this.lose(RULES.spit < 1 ? Math.ceil(this.gut.length * RULES.spit) : RULES.spit);
		if (swam === "burst" || swam === "tired") this.happened.push({
			kind: swam === "burst" ? "dash" : "tired",
			who: "fish",
			x: f.x,
			y: f.y
		});
		if (hunted === "tired") this.happened.push({
			kind: "tired",
			who: "hunter",
			x: h.x,
			y: h.y
		});
		else if (hunted) this.happened.push({
			kind: hunted === "done" ? "miss" : hunted === "burst" ? "lunge" : "warn",
			x: h.x,
			y: h.y
		});
		this.lane = h.stage === "aim" || h.stage === "warn" ? laneOf(h, f.length) : null;
		this.drawn = this.lane ? pull(dt, this.lane, f) : 0;
		f.dive(dt, shoals.ahead(f)?.deep);
		h.dive(dt, Math.hypot(f.x - h.x, f.y - h.y) < NEAR ? f.deep : void 0);
		if (f.speed > 95) shoals.scare(f.x, f.y, 25);
		if (hunted === "warn" && this.lane) {
			const lane = this.lane;
			for (let a = 10; a < lane.long + 10; a += 24) {
				const { x, y } = placeIn(lane, a);
				shoals.scare(x, y, 18);
			}
		}
		if (h.bursting) shoals.scare(h.x, h.y, 40);
	}
	/** The schools swim on, and give way to both. */
	pass(dt) {
		const { fish: f, hunter: h, shoals } = this;
		shoals.loom(f.x, f.y, f.length * .4);
		shoals.loom(h.x, h.y, 22, null, true);
		this.sea(dt);
	}
	sea(dt) {
		const { x0, y0, x1, y1 } = this.arena;
		this.t += dt;
		this.shoals.tick(dt, this.t, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, false);
	}
	eat() {
		if (this.elapsed - this.lastBite < GULP) return;
		const meal = this.shoals.bite(this.fish);
		if (!meal) return;
		const gold = meal.above.len >= RULES.gold;
		this.count += gold ? RULES.worth : 1;
		this.fish.fill(gold ? RULES.worth : 1);
		if (gold) this.fish.gulping = RULES.gulp;
		if (RULES.spill || RULES.spit) this.gut.push({
			f: meal,
			n: gold ? RULES.worth : 1
		});
		this.lastBite = this.elapsed;
		this.happened.push({
			kind: "eat",
			x: meal.x,
			y: meal.y,
			size: meal.above.len
		});
	}
	/** The hunter lives on the bigger ones. Jaws open for a lunge are after the fish, and take nothing else. */
	feed() {
		const { hunter: h, shoals } = this;
		if (h.stage === "warn" || h.bursting) return;
		const meal = this.food.find((f) => bites(h.x, h.y, h.heading, h.length, f.x, f.y, f.h, f.above.len));
		if (!meal) return;
		shoals.take(meal);
		h.breathe();
		this.happened.push({
			kind: "meal",
			x: meal.x,
			y: meal.y,
			size: meal.above.len
		});
	}
};
const other = (who) => who ? 0 : 1;
/** Two turns, each player once the fish and once the hunter. Most eaten wins, and the second turn is over as soon as that is settled. */
var Match = class {
	first;
	seed;
	arena;
	current;
	second = false;
	/** What the first fish ate, once its turn is over. */
	set = 0;
	/** `first` is the fish in the first turn. */
	constructor(first = 0, seed = 31, arena = ARENA) {
		this.first = first;
		this.seed = seed;
		this.arena = arena;
		this.current = new Duel(seed, arena);
	}
	get duel() {
		return this.current;
	}
	get turn() {
		return this.second ? 2 : 1;
	}
	get fish() {
		return this.second ? other(this.first) : this.first;
	}
	get hunter() {
		return other(this.fish);
	}
	/** What each player has eaten, this turn's so far included. */
	get counts() {
		const now = this.current.eaten, [a, b] = this.second ? [this.set, now] : [now, 0];
		return this.first ? [b, a] : [a, b];
	}
	/** What the second fish has to beat. There is none in the first turn. */
	get mark() {
		return this.second ? this.set : null;
	}
	/** Both turns are over. */
	get done() {
		return this.second && this.current.over !== "";
	}
	get winner() {
		if (!this.done) return null;
		const [a, b] = this.counts;
		return a === b ? "draw" : a > b ? 0 : 1;
	}
	/** `steering` is by player, not by animal: this knows who is which. */
	tick(dt, steering) {
		this.current.tick(dt, steering[this.fish], steering[this.hunter]);
	}
	/** After a turn: the sides swap, in the same sea. After a match: another, in another sea, and the other player is the fish first. */
	next() {
		if (!this.current.over) return;
		if (this.second) {
			this.first = other(this.first);
			this.seed++;
			this.set = 0;
		} else this.set = this.current.eaten;
		this.second = !this.second;
		this.current = new Duel(this.seed, this.arena, this.mark ?? void 0);
	}
};
export { BITE, Duel, KINDS, Match, RULES, Swimmer, TRY, covers, laneOf };
