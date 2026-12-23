# Nibblet Line

A chunky pixel font, made for nibblet. This folder is self-contained: copy all of it into another game.

![Nibblet Line](preview.png)

## Which file to use

| Your game | Use |
|---|---|
| Web page, or text on a canvas | `nibblet-line.woff2` with `nibblet-line.css` |
| Engine that takes font files, or a desktop install | `nibblet-line.ttf` |
| Engine that takes bitmap fonts (BMFont) | `nibblet-line.png` with `nibblet-line.fnt` (text) or `nibblet-line.xml` (XML, which Phaser wants) |
| Your own renderer | `glyphs.json`: every letter as rows of `#` and `.` |

Use one of these. They all hold the same pixels.

## Keeping it crisp

- **Size:** set it at 10px or a whole multiple (20, 30, 40). At 10px, one font pixel is one screen pixel.
- **Line height:** 11 font pixels at the least, so 22px at size 20. The baseline is 9 down from the top; descenders take the last 2.
- **Position:** draw at whole pixels, and scale only by whole numbers with smoothing off (`image-rendering: pixelated`, `imageSmoothingEnabled = false`, nearest-neighbour filtering).
- **Style:** there is one weight. Don't let the engine fake a bold or italic. In an engine using the ttf, turn off antialiasing, hinting and subpixel positioning.
- **Spacing:** every letter already has its 1 pixel gap, and there is no kerning. Leave letter spacing at 0.
- **Colour:** the bitmap is white on clear, so tint it.

## Web

```html
<link rel="stylesheet" href="/fonts/nibblet-line/nibblet-line.css">
<p class="nibblet-line" style="--px: 3">Hello!</p>
```

On a canvas, load the font first or the first frame draws in a fallback:

```js
await document.fonts.load('10px "Nibblet Line"');
ctx.font = '10px "Nibblet Line"';
ctx.fillText('Hello!', 4, 12); // whole numbers; y is the baseline
```

## The letters it has

A to Z, a to z, 0 to 9, space, and:

```
! " % ' ( ) + , - . / : > ? · × … ‘ ’ “ ”
```

The curly quotes draw as straight ones. It has **no** accented letters, no en or em dash, and none of `# $ & * ; < = @ [ \ ] ^ _ { | }`, the backtick or `~`. A browser draws a missing letter in the fallback font, and some engines draw nothing, so check your game's text against the keys in `glyphs.json`.

## Adding a letter

The letters are drawn as text grids in `G` in `source/build-font.py`. Rows are 0 to 10, with the baseline under row 8. Give a new symbol a glyph name in `NAMES` too. Then:

```bash
pip install fonttools brotli
```

```bash
python3 source/build-font.py nibblet-line.woff2
```

That rebuilds the woff2 only. To rebuild every format, add the letter in nibblet's own repo (`scripts/build-font.py`), then run `npm run build:font` and `npm run package:font` there, and copy this folder again.
