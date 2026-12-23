"""Saves the music small enough for a page, each piece exactly as long as it was, so that it still goes round without a seam.

    python tools/sounds/music.py <folder with the pieces> <folder for the oggs>

It needs numpy and ffmpeg, and the files named in PIECES (see public/sounds/CREDITS.md for where they are from).
"""
import sys, subprocess, numpy as np
FROM,TO=sys.argv[1:3]
R=44100
PIECES={'stage-select':'stage-select.ogg','stage-1':'stage-1.ogg','stage-2':'stage-2.ogg','boss-fight':'boss-fight.ogg',
    'riverside-ride':'Riverside Ride Short Loop.wav','underwater-arena':'underwater_arena.wav'}
# Underwater Arena is no loop: at 200 beats a minute it is 88 beats and a half, the last half fading out. That half goes under the first.
LONG={'underwater-arena':88*60/200}
for name,file in PIECES.items():
    d=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f'{FROM}/{file}','-ac','2','-ar',str(R),'-f','f32le','-'],capture_output=True,check=True).stdout,np.float32).reshape(-1,2).copy()
    if name in LONG:
        n=round(LONG[name]*R); end=d[n:]; d=d[:n]; k=len(end)
        d[:k]=d[:k]*np.sin(np.linspace(0,np.pi/2,k))[:,None]+end
    subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(R),'-ac','2','-i','-','-map_metadata','-1','-c:a','libvorbis','-q:a','4',f'{TO}/music-{name}.ogg'],input=d.astype('<f4').tobytes(),check=True)
    print(name,len(d),'samples')
