"""Layers recordings into the game's bites and dashes. Nothing is generated: every layer is a cut of a recording.

    python tools/sounds/mix.py <folder with the recordings> <folder for the mp3s>

It needs numpy and ffmpeg, and these from freesound.org, under the names they download with:
  79240 RoofDog, 245645 unfa, 447808 florianreichelt, 386884 ConnorM94, 529383 calebrankin (see public/sounds/CREDITS.md).
"""
import sys, glob, subprocess, wave, os, numpy as np
FROM,TO=sys.argv[1:3]
R=44100
def load(f):
    d=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',f,'-ac','1','-ar',str(R),'-f','f32le','-'],capture_output=True).stdout,np.float32).astype(float)
    return d
def g(p): return load(glob.glob(f'{FROM}/{p}__*')[0])
APPLE,POP,SWISH,HAND,BUB=g('79240'),g('245645'),g('447808'),g('386884'),g('529383')

def pitch(x,k):
    """Faster and higher by k, through the spectrum so that nothing folds back."""
    n=len(x); m=int(round(n/k)); X=np.fft.rfft(np.pad(x,(0,0))); Y=np.zeros(m//2+1,complex); c=min(len(X),len(Y)); Y[:c]=X[:c]
    return np.fft.irfft(Y,m)*m/n
def band(x,lo,hi,order=2):
    X=np.fft.rfft(x,len(x)*2); f=np.fft.rfftfreq(len(x)*2,1/R)+1e-6
    return np.fft.irfft(X/np.sqrt(1+(f/hi)**(2*order))/np.sqrt(1+(lo/f)**(2*order)),len(x)*2)[:len(x)]
def cut(d,a,b,fi=.002,fo=.03):
    x=d[int(a*R):int(b*R)].copy(); i,o=int(fi*R),int(min(fo,(b-a)*.6)*R)
    x[:i]*=np.linspace(0,1,i)**2; x[-o:]*=np.cos(np.linspace(0,np.pi/2,o))**2
    return x
def loud(x):
    n=int(.02*R); e=max(np.sqrt(np.mean(x[i:i+n]**2)) for i in range(0,max(1,len(x)-n),n//2)); return x/e
def shape(x,tau,hold=0):
    t=np.arange(len(x))/R; return x*np.exp(-np.maximum(0,t-hold)/tau)
# One small soft space for all of them: a few quick echoes, each quieter than the last.
ROOM=np.zeros(int(.16*R))
for k in (.011,.017,.023,.031,.041,.053,.067,.083,.101,.127): ROOM[int(k*R)]=np.exp(-k/.045)*(-1 if int(k*1000)%2 else 1)
def mix(parts,long,wet=.16,hi=6500):
    y=np.zeros(int(long*R)+int(.16*R))
    for at,gain,x in parts:
        i=int(at*R); x=x[:len(y)-i]; y[i:i+len(x)]+=gain*x
    y=band(y,110,hi)
    r=band(np.convolve(y,ROOM)[:len(y)],250,2600)
    y=y+wet*r/ max(1e-9,np.sqrt(np.sum(ROOM**2)))
    y=y[:int(long*R)]; o=int(min(.06,long*.35)*R); y[-o:]*=np.cos(np.linspace(0,np.pi/2,o))**2
    y=np.tanh(y/abs(y).max()*1.05)
    return y/abs(y).max()*.8
def save(name,y):
    w=f'{TO}/{name}.wav'
    with wave.open(w,'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(R); f.writeframes((np.pad(y,(0,int(.02*R)))*32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg','-v','error','-y','-i',w,'-map_metadata','-1','-codec:a','libmp3lame','-b:a','128k',f'{TO}/{name}.mp3'],check=True); os.remove(w)

snap=lambda k:loud(pitch(cut(APPLE,1.795,1.875,.001,.04),k))      # the teeth go through
crackle=lambda k:loud(pitch(cut(APPLE,1.63,1.785,.004,.09),k))     # and the skin gives
pop=lambda k:loud(pitch(cut(POP,0,.12,.0005,.06),k))
# Single small bubbles, one for each take.
ONE=[(12.62,12.69),(26.21,26.29),(3.60,3.72),(16.42,16.52)]
blip=lambda i,k:loud(pitch(cut(BUB,*ONE[i%4],.004,.04),k))
BITS=[(1.00,.97,.075),(1.07,1.05,.062),(.94,1.10,.088),(1.12,.92,.07)]
for i,(p,s,at) in enumerate(BITS,1):
    # A round pop with a soft crunch inside it.
    save(f'eat-pop-{i}',mix([(0,1,pop(1.22*p)),(.002,.42,band(snap(1.1*s),300,4200)),(at,.30,blip(i,1.55*p))],.22))
    # The crunch leads, and the pop only rounds it off.
    save(f'eat-crunch-{i}',mix([(0,.95,band(snap(1.05*s),220,5200)),(.028,.34,shape(band(crackle(1.25*s),400,5200),.05)),(.004,.55,pop(1.0*p))],.24))
    # Swallowed whole: two pops, low then high, and no teeth.
    save(f'eat-gulp-{i}',mix([(0,.85,pop(.88*p)),(at-.012,.8,pop(1.42*p)),(at+.06,.24,blip(i+1,1.7*s))],.25))

swish=lambda a,b,k:loud(band(pitch(cut(SWISH,a,b,.012,.16),k),220,5200))
hand=lambda a,k:loud(band(pitch(cut(HAND,a,.55,.008,.12),k),180,4800))
def trail(a,b,k,tau=.16): return loud(shape(band(pitch(cut(BUB,a,b,.01,.15),k),160,5000),tau,.05))
RUN=[(15.655,16.03,1.32,.262,1.18,5.68,6.55),(.63,1.0,1.18,.27,1.3,28.48,29.40),(15.66,16.03,1.45,.255,1.08,12.73,13.2)]
for i,(a,b,k,h,hk,ba,bb) in enumerate(RUN,1):
    # A swish that turns into bubbles.
    save(f'dash-swish-{i}',mix([(0,1,swish(a,b,k)),(.03,.42,hand(h,hk)),(.12,.38,trail(ba,bb,1.5))],.52,.14))
    # A push through the water.
    save(f'dash-water-{i}',mix([(0,1,hand(h,hk*1.05)),(0,.38,swish(a,b,k*1.1)),(.14,.26,trail(ba,bb,1.6))],.48,.14))
    # Mostly bubbles, let go all at once.
    save(f'dash-bubbles-{i}',mix([(0,1,trail(ba,bb,1.7,.2)),(0,.55,swish(a,b,k*1.2))],.55,.14))
