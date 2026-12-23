import assert from 'node:assert/strict';

/*
 * What the page asks of the graphics card. Node has none, so these stand in for the page's canvas and for WebGL2. The
 * card's stand-in draws nothing, but it is as strict as a real one about what so easily goes wrong: it knows what was made
 * before the context was lost, how big each texture is, and whether a frame reached the page. The picture itself is
 * looked at in a real browser (picture.mjs).
 */
const LIMITS = { MAX_TEXTURE_SIZE: 16384, MAX_3D_TEXTURE_SIZE: 2048, MAX_ARRAY_TEXTURE_LAYERS: 2048, MAX_COLOR_ATTACHMENTS: 8, MAX_DRAW_BUFFERS: 8 };

function fakeCard() {
  const names = new Map([['TEXTURE0', 33984], ['COLOR_ATTACHMENT0', 36064], ['NO_ERROR', 0]]), sizes = new WeakMap();
  const constant = name => { if (!names.has(name)) names.set(name, names.size + 1); return names.get(name); };
  const card = { lost: false, age: 0, page: [], draws: 0 };
  let unit = 0, target = null, view = [], bound = new Map();
  const make = kind => (card.lost ? null : { kind, age: card.age });
  const at = where => sizes.get(bound.get(unit + ':' + where));
  const say = {
    isContextLost: () => card.lost,
    getExtension: () => (card.lost ? null : {}),
    getParameter: n => (card.lost ? null : LIMITS[[...names].find(([, v]) => v === n)?.[0]] ?? 0),
    getShaderParameter: () => (card.lost ? null : true),
    getProgramParameter: () => (card.lost ? null : true),
    getUniformLocation: () => make('uniform'),
    getUniformBlockIndex: () => 0,
    checkFramebufferStatus: () => constant('FRAMEBUFFER_COMPLETE'),
    getError: () => 0,
    activeTexture: n => { unit = n; },
    bindTexture: (where, t) => { bound.set(unit + ':' + where, t); },
    bindFramebuffer: (where, f) => { if (where !== constant('READ_FRAMEBUFFER')) target = f; },
    viewport: (...v) => { view = v; },
    texImage2D: (where, _l, _i, w, h) => { sizes.set(bound.get(unit + ':' + where), [w, h, 1]); },
    texStorage2D: (where, _l, _i, w, h) => { sizes.set(bound.get(unit + ':' + where), [w, h, 1]); },
    texStorage3D: (where, _l, _i, w, h, d) => { sizes.set(bound.get(unit + ':' + where), [w, h, d]); },
    texSubImage2D: (where, _l, x, y, w, h) => { const s = at(where); assert.ok(s && x >= 0 && y >= 0 && x + w <= s[0] && y + h <= s[1], `put ${w}x${h} at ${x}, ${y} of a texture of ${s}`); },
    texSubImage3D: (where, _l, x, y, z, w, h, d) => { const s = at(where); assert.ok(s && x + w <= s[0] && y + h <= s[1] && z + d <= s[2], 'put more in a texture than it holds'); },
  };
  const calls = new Map();
  card.gl = new Proxy({}, {
    get(_, name) {
      if (typeof name !== 'string') return undefined;
      if (/^[A-Z][A-Z0-9_]*$/.test(name)) return constant(name);
      if (!calls.has(name)) calls.set(name, (...args) => {
        const asks = /^(is|get|check)/.test(name);
        if (card.lost && !asks) return name.startsWith('create') ? null : undefined;
        for (const a of args) if (a && typeof a === 'object' && 'age' in a && !name.startsWith('delete')) {
          assert.equal(a.age, card.age, `${name}: a ${a.kind} from before the context was lost`);
          assert.ok(!a.gone, `${name}: a ${a.kind} that was deleted`);
        }
        if (name.startsWith('create')) return make(name.slice(6).toLowerCase());
        if (/^delete(Texture|Buffer|Framebuffer|VertexArray)/.test(name) && args[0]) args[0].gone = true;
        if (/^draw(Arrays|Elements|RangeElements)/.test(name)) { card.draws++; if (!target) card.page.push(view); }
        return say[name]?.(...args);
      });
      return calls.get(name);
    },
  });
  card.lose = () => { card.lost = true; };
  // Everything there was is gone, and so is all that was set.
  card.restore = () => { card.lost = false; card.age++; unit = 0; target = null; view = []; bound = new Map(); };
  return card;
}

/** The page's canvas, which gives `card` for WebGL2. */
class Canvas extends EventTarget {
  width = 300; height = 150; style = {};
  constructor(card) { super(); this.card = card; }
  getContext(kind) { return kind === 'webgl2' ? this.card.gl : null; }
}

export async function testScreen(load) {
  const { Screen } = await load('screen');
  const { Game } = await load('game');
  const steer = { x: 1, y: .2, fast: false };

  const open = card => {
    const canvas = new Canvas(card), screen = new Screen(canvas), game = new Game(13);
    let view;
    return {
      canvas, game,
      fit(w, h, dpr, scale) { view = screen.fit(w, h, dpr, scale); game.resize(view.w - 1, view.h - 1); return view; },
      frame() { game.tick(1 / 60, steer); game.draw(view); },
    };
  };

  // On the card each frame reaches the page and fills it, whatever size the window is made.
  const card = fakeCard(), { canvas, game, fit, frame } = open(card);
  const reaches = (w, h) => {
    card.page.length = 0;
    frame();
    assert.ok(card.page.length > 0, 'a frame never reached the page');
    assert.deepEqual(card.page.at(-1), [0, 0, w, h], 'a frame does not fill the page');
    assert.deepEqual([canvas.width, canvas.height], [w, h]);
  };
  for (const [w, h, dpr, scale] of [[1920, 1080, 1, 4], [640, 360, 1, 1], [1170, 2532, 3, 5], [2560, 1440, 1.5, 6], [1366, 768, 1, 3], [1366, 768, 1, 3]]) {
    const view = fit(w, h, dpr, scale);
    assert.ok((view.w - 1) * scale >= w && (view.h - 1) * scale >= h, 'the view does not fill the page wherever its corner is');
    assert.deepEqual([canvas.style.width, canvas.style.height], [w / dpr + 'px', h / dpr + 'px']);
    reaches(w, h);
    reaches(w, h);
  }

  // The card may drop all it holds, more than once, and the window may be resized before it is given back.
  for (const size of [null, [1280, 720, 1, 3], [800, 600, 1, 2]]) {
    const lost = new Event('webglcontextlost', { cancelable: true });
    card.lose();
    canvas.dispatchEvent(lost);
    assert.ok(lost.defaultPrevented, 'the browser will never give the context back');
    card.page.length = 0;
    const before = game.player.x;
    frame();
    if (size) fit(...size);
    frame();
    assert.equal(card.page.length, 0);
    assert.ok(game.player.x > before, 'the game stopped with the card');
    card.restore();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    const w = canvas.width, h = canvas.height;
    if (size) assert.deepEqual([w, h], size.slice(0, 2));
    reaches(w, h);
    reaches(w, h);
  }

  // While the game is paused nothing asks for a frame, so the last one has to come back by itself.
  card.lose();
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  card.page.length = 0;
  card.restore();
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  assert.ok(card.page.length > 0, 'the picture stays blank when the card comes back to a paused game');
  console.log('Passed a lost context and resizing.');
}
