# Instagram and YouTube profiles

Everything to paste or upload. Text in boxes is ready to copy.

**Who is talking:** the hammerhead. He ate his best friend, he is sorry, and he will do it again. Lowercase, short, never explains the joke. Whatever anybody is angry about, the answer is "sorry".

## Pictures

| Where | File | Size |
| --- | --- | --- |
| Profile picture, both | `profile-picture.png` | 1080 x 1080, made for a circle |
| Louder one, if you want it | `profile-picture-pink.png` | 1080 x 1080 |
| YouTube banner | `youtube-banner.jpg` | 2560 x 1440, the shark and name fit the phone crop |

Use the same picture on both, so people know it is you.

## Username, the same on both

Not checked, so try them in this order and take the first that is free on both:

```
sorryiateyou
```
```
sorryiateyougame
```
```
playsorryiateyou
```

## Name, both

```
Sorry I Ate You
```

## Instagram

Category: Video game. Account type: Creator or Business, or you don't get the numbers.

Bio until Steam is up (150 characters at most):

```
i ate my best friend. he's fine. he's a game now
2 players, 1 couch, 1 hungry shark
play it free 👇
```

Bio once Steam is up:

```
i ate my best friend. he's fine. he's a game now
2 players, 1 couch, 1 hungry shark
wishlist it or you're next 👇
```

## YouTube

Description (1000 characters at most):

```
i ate my best friend. so i made a game about it.

Sorry I Ate You is for two people on one couch. One is a fish that swells up like a balloon with everything it eats. The other is a very hungry hammerhead. One bite and it all comes flying out. Then you swap, and whoever ate the most wins.

new video every time i feel guilty.

not for kids. sorry.
```

Audience setting for the channel: **No, it's not made for kids.** See "Where the line is" in `videos.md`.

## Link

Until Steam is up, on both:

```
https://askel-dev.github.io/fish-survival/
```

Then the Steam page first and the web game second. On a phone the link opens the solo game straight away, which is where these people are. **Push the new build before you use it:** the live one is still called "Fish Survival".

Links in Shorts descriptions and comments can't be clicked. The one on the channel can, so say "link on my channel".

## Pinned comment

```
he's fine. you can play it, link on my profile. sorry
```

## Answers to comments

```
sorry
```
```
he was like that when i found him
```
```
i'll tell him you said that. he's right here (inside)
```
```
it's a fish
```
```
my lawyer says i can't answer that
```

## Make the pictures again

```sh
node tools/art.mjs marketing/social 1 social
sips -s format jpeg -s formatOptions 92 marketing/social/youtube-banner.png --out marketing/social/youtube-banner.jpg
```

The PNG of the banner is over YouTube's 6 MB, so it goes up as a JPG.
