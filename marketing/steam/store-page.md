# Steam page: Sorry I Ate You

Everything to paste or upload, in the order Steamworks asks for it. Text in boxes is ready to copy.

## Name

```
Sorry I Ate You
```

No game with exactly this name turned up in a search of Steam. That is not a trademark check.

## Short description (Steam allows about 300 characters)

```
Two players, one screen. One is a fish that swells like a balloon with all it eats. The other is a very hungry hammerhead. One bite and everything comes flying out. Then you swap, and whoever ate the most wins. Or swim alone, until the shark is the one running.
```

## About this game

```
[h2]Eat. Get fat. Get eaten.[/h2]
Two players, one screen, one minute until the sun sets.

[b]The fish[/b] eats all it can. Every bite makes it rounder, slower and easier to catch.

[b]The hammerhead[/b] has one lunge at a time. Hit, and the whole belly comes flying out. Miss, and there is a wall waiting.

Then you swap. Whoever ate the most wins. The other one wants a rematch.

[h2]On your own[/h2]
Start small, eat what is smaller, and stay out of the big mouths. Grow long enough and the hammerhead is lunch.

[h2]What is in it[/h2]
[list]
[*]A duel for two on one screen, with rounds of a minute
[*]A game for one on the same reef, by day or after dark
[*]A gold fish worth five, if you dare to stop and swallow it
[*]Two controllers, two halves of one keyboard, or one of each
[*]Controllers that let you feel the bite coming
[*]Almost no words. You learn it by playing it
[/list]
```

## Settings

| Field | Choose |
| --- | --- |
| Type | Game |
| Genres | Action (primary), Casual, Indie |
| Players | Single-player; PvP; Shared/Split Screen PvP |
| Remote Play Together | Comes on by itself with Shared/Split Screen. Only the host needs the game, so say so in posts |
| Controller | Xbox and PlayStation controllers. Answer "full support" only once the Steam build can be started, played and quit without a keyboard |
| Languages | English, interface. No spoken words, no subtitles |
| Release date | "Coming soon" works. A quarter or a year is fine too |
| Price | Can wait until release |

Leave out for now, since the game has none of them: online play, achievements, cloud saves, leaderboards.

### Tags, most important first

```
Local Multiplayer, PvP, Party Game, Funny, Pixel Graphics, Casual, Underwater, Arcade, Action, 2D, Top-Down, Competitive, Cute, Colorful, Comedy, Family Friendly, Multiplayer, Singleplayer, Score Attack, Indie
```

## System requirements (Windows)

A first guess. There is no Windows build yet, so nothing here is tested. Correct it before release.

```
Minimum
OS: Windows 10 64-bit
Processor: Dual core, 2 GHz
Memory: 4 GB RAM
Graphics: Any with WebGL 2, such as Intel HD 520
Storage: 500 MB
Additional notes: Two controllers recommended for two players
```

## Content survey

- Violence: cartoon only. Animals swallow each other whole. No blood, no gore, no people.
- Nothing sexual, no drugs, no gambling, no bad language, no chat, no purchases.

### AI disclosure

You have to answer this one yourself, and truthfully. Steam asks about AI-made content that players see or hear, on the store page as well as in the game. Claude helped write this game's code, and that code draws the art and makes some of the sounds. It also made the pictures, trailer and text in this folder. So I would tick yes. Change this to what is true:

```
AI tools (Claude) helped write the code of this game, including code that draws its art and makes some of its sounds. They also helped make the store pictures, trailer and text. The game does not generate anything with AI while you play. Music and recorded sounds are by the people named in the credits.
```

## Pictures to upload

| Steam asks for | File | Size |
| --- | --- | --- |
| Header capsule | `capsules/header-capsule.png` | 920 x 430 |
| Small capsule | `capsules/small-capsule.png` | 462 x 174 |
| Main capsule | `capsules/main-capsule.png` | 1232 x 706 |
| Vertical capsule | `capsules/vertical-capsule.png` | 748 x 896 |
| Page background (optional) | `capsules/page-background.png` | 1438 x 810 |
| Library capsule | `library/library-capsule.png` | 600 x 900 |
| Library header | `library/library-header.png` | 920 x 430 |
| Library hero | `library/library-hero.png` | 3840 x 1240 |
| Library logo | `library/library-logo.png` | 1280 x 325, see-through |
| Shortcut icon | `library/shortcut-icon.png` | 512 x 512 |
| App icon | `library/app-icon.jpg` | 184 x 184 |
| Screenshots | `screenshots/1-...` to `8-...` | 1920 x 1080 |
| Trailer | `trailer.mp4`, **not approved** | 1920 x 1080, 60 fps |
| Trailer thumbnail | `trailer-thumbnail.png`, goes with that trailer | 1920 x 1080 |

**Do not upload the trailer.** Axel did not like it (24 December 2026). It needs a new one, or the page can go up without: Steam only requires a trailer for release.

Tick "suitable for all ages" on the screenshots. Steam wants at least four that are.

## Only you can do

1. Sign up at partner.steamgames.com: legal name, bank, tax and ID. The tax check can take up to 30 days, so start here.
2. Pay the $100 fee for the game. You get it back after $1,000 in sales.
3. Fill in the page with this file, then send it for review. Steam says 1-5 working days.
4. Press publish. The page has to be up for at least two weeks before release, but months are better for wishlists.

## Before release, not needed for the page

- A Windows build. The game is a web page today.
- A way to start the solo game at night. Today only a link with `?hour=22` does, and the text, trailer and screenshot 4 all show it.
- Credits in the game. Two songs and some water sounds are CC BY 3.0, so Matthew Pablo, jdee and ConnorM94 must be named (`public/sounds/CREDITS.md`).
- A reason to buy. The whole game is free in the browser now. Decide what Steam gets that the web does not, or turn the web one into the demo.

## Make it all again

```sh
node tools/steam/pictures.mjs marketing/steam
node tools/steam/shots.mjs marketing/steam/screenshots
node tools/steam/trailer.mjs marketing/steam/trailer.mp4
ffmpeg -y -i marketing/steam/trailer.mp4 -vf "select=eq(n\,64)" -frames:v 1 marketing/steam/trailer-thumbnail.png
```
