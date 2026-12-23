# How fast it runs

To add your computer, with Node.js 22.12+ and Chrome or Edge installed:

```sh
npm ci
npm run bench
```

A 60 Hz screen or TV needs a frame every 16.7 ms, a 120 Hz one every 8.3 ms.

<!-- results -->

### Milliseconds a frame: typical / slowest 1%

|  | NVIDIA GeForce RTX 3080 |
| --- | ---: |
| 1080p, match for two, day | 1.32 / 2.85 |
| 1080p, match for two, night | 1.21 / 2.56 |
| 1080p, day | 0.79 / 1.84 |
| 1080p, night | 0.82 / 1.80 |
| 1440p, day | 0.76 / 1.77 |
| 1440p, night | 0.83 / 1.74 |

### The same, swimming into water not seen before

|  | NVIDIA GeForce RTX 3080 |
| --- | ---: |
| 1080p, match for two, day | 0.90 / 9.82 |
| 1080p, match for two, night | 0.99 / 6.69 |
| 1080p, day | 0.78 / 5.44 |
| 1080p, night | 0.88 / 8.44 |
| 1440p, day | 0.56 / 4.77 |
| 1440p, night | 0.96 / 5.34 |

### Frames a second, flat out

|  | NVIDIA GeForce RTX 3080 |
| --- | ---: |
| 1080p, match for two, day | 1841 |
| 1080p, match for two, night | 2005 |
| 1080p, day | 3314 |
| 1080p, night | 3357 |
| 1440p, day | 3676 |
| 1440p, night | 3287 |

- **NVIDIA GeForce RTX 3080**: AMD Ryzen 5 5600X 6-Core Processor, Windows, 2026-12-23. 18% busy with other things.

<!-- /results -->

Each time is for one whole frame of the game for one: moving everything, drawing it, and waiting until the graphics card is done. The browser draws off screen, so the screen’s own rate doesn’t limit it. "Match for two" is the wider view a match has at that size. A real match has not been timed itself.

The frames follow each other without a pause, so new water has to be made ready much faster than in play. That makes the slowest 1% there look worse than it is.

## Before the graphics card drew it

An earlier test on the RTX 3080 and a Ryzen 5 5600X, on 23 December 2026, held the first renderer against the one that replaced it. It was made with another tool while the computer was doing other work, so compare these only with each other. Typical / slowest 1%, in milliseconds:

| | First renderer | Graphics card |
| --- | ---: | ---: |
| 1080p, match for two, day | 13.3 / 16.7 | 1.10 / 2.63 |
| 1080p, match for two, night | 14.8 / 21.0 | 1.29 / 3.33 |
| 1080p, day | 7.96 / 12.2 | 0.79 / 2.93 |
| 1080p, night | 8.89 / 15.2 | 1.11 / 2.73 |
| 1440p, day | 6.76 / 9.40 | 0.93 / 3.30 |
| 1440p, night | 8.04 / 14.1 | 0.96 / 3.56 |
