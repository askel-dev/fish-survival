"""Saves the music small enough for a page, each piece exactly as long as it was, so that it still goes round without a seam.

    python tools/sounds/music.py <folder with the pieces> <folder for the oggs> [only these, by name]

It needs numpy, soundfile and ffmpeg, and the files named in PIECES (see public/sounds/CREDITS.md for where they are from).
"""
import sys, subprocess, numpy as np, soundfile as sf
FROM,TO,*ONLY=sys.argv[1:]
R=44100
PIECES={'stage-select':'stage-select.ogg','stage-1':'stage-1.ogg','stage-2':'stage-2.ogg','boss-fight':'boss-fight.ogg',
    'riverside-ride':'Riverside Ride Short Loop.wav','underwater-arena':'underwater_arena.wav',
    'starfishario':'starfish.mp3'}
# Underwater Arena is no loop: at 200 beats a minute it is 88 beats and a half, the last half fading out. That half goes under the first.
LONG={'underwater-arena':88*60/200}
# Starfishario goes on for four minutes, but at 80 beats a minute it is back where it began after 128 beats. What would come next fades out under the first.
CUT={'starfishario':(128*60/80,.15)}
for name,file in PIECES.items():
    if ONLY and name not in ONLY: continue
    d=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{FROM}/{file}','-ac','2','-ar',str(R),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).reshape(-1,2).copy()
    if name in LONG:
        n=round(LONG[name]*R); end=d[n:]; d=d[:n]; k=len(end)
        d[:k]=d[:k]*np.sin(np.linspace(0,np.pi/2,k))[:,None]+end
    if name in CUT:
        n,k=(round(s*R) for s in CUT[name]); up=np.linspace(0,1,k)[:,None]; end=d[n:n+k]*(1-up); d=d[:n]
        d[:k]=d[:k]*up+end
    # Vorbis at quality 4. A bit at a time, since libsndfile chokes on a whole piece at once.
    with sf.SoundFile(f'{TO}/music-{name}.ogg','w',R,2,'VORBIS',format='OGG',compression_level=.6) as out:
        for i in range(0,len(d),R): out.write(d[i:i+R])
    print(name,len(d),'samples')
