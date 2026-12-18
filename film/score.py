"""An original 72-beat stereo score. Render offline before the frame pass."""
import os
from pathlib import Path
import numpy as np
from scipy.signal import butter,sosfilt
from scipy.io.wavfile import write
sr=48000
beat=.625
rng=np.random.default_rng(11417)
mix=np.zeros((sr*45,2))
tau=2*np.pi

def time(seconds):
    return np.arange(round(seconds*sr))/sr

def add(b,s,pan=0):
    i=round(b*beat*sr)
    n=min(len(s),len(mix)-i)
    if n<=0:return
    offset=max(0,-i)
    mix[i+offset:i+n]+=s[offset:n,None]*np.sqrt([1-pan,1+pan])

def freq(m):
    return 440*2**((m-69)/12)

def wind(t,lo,hi):
    x=sosfilt(butter(2,[lo,hi],fs=sr,btype='bandpass',output='sos'),rng.normal(size=len(t)))
    return x/np.std(x)

def pad(b,length,chord,gain):
    t=time(length*beat+1)
    env=(1-np.exp(-2.8*t))*np.minimum(1,t[::-1]/1.25)**2
    for j,key in enumerate(chord):
        f=freq(key)
        for k in range(3):
            cyc=tau*f*t*(1+(k-1)*.0024)+.18*np.sin(tau*(.29+.05*k)*t)+rng.uniform(0,tau)
            wave=np.sin(cyc)+.28*np.sin(cyc*2)+.18*np.sin(3*cyc)+.055*np.sin(5*cyc)
            add(b,wave*env*gain*(.055 if j else .091),(.55*k-.55) if j else 0)

def bell(b,key,gain=1,pan=0):
    t=time(4.6)
    f=freq(key)
    y=sum(w*np.sin(tau*f*h*t)*np.exp(-t*(.86+.25*h)) for h,w in
          [(1,1),(2.003,.39),(3.01,.22),(4.13,.09),(6.92,.025)])
    y*=gain*.17*(1-np.exp(-t*205))*np.minimum(1,t[::-1]*4)
    for i,v in enumerate([1,.21,.115,.065]):
        add(b+i*.75,y*v,pan*(-1)**i)

def hit(b,gain):
    t=time(2.1)
    thump=np.sin(tau*(46*t-3.1*np.exp(-30*t)-1.5*np.exp(-5*t)))
    y=(.56*thump*np.exp(-3.9*t)+.18*wind(t,85,245)*np.exp(-6*t)+.045*wind(t,800,3800)*np.exp(-20*t))
    add(b,y*gain*(1-np.exp(-330*t)))

if __name__ == '__main__':
    for b,n,chord,g in [
        (0,5,[26,45,57,64],.68),(5,6,[22,41,53,60],.68),
        (11,8,[26,45,53,64],1),(19,5,[29,48,57,67],.88),
        (24,4,[22,41,57,62],.61),(28,4,[24,43,52,62],.75),
        (32,6,[26,45,53],.42),(38,4,[22,41,53,60],.72),
        (42,6,[29,48,57,64],1),(48,5,[24,43,52,62],.9),
        (53,5,[26,45,53,64],.78),(58,4,[22,41,57,62],.88),
        (62,3,[19,38,53,58],.91),(65,2,[21,40,52,61],.8),
        (67,5,[26,45,57,64,66],.94)]:
        pad(b,n,chord,g)
    for b in [0,5,11,19,24,28,32,38,42,48,53,58,62,65,67]:
        hit(b,.9 if b in [5,11,42,62,67] else .55)
    for b in [3,7,8.5,10,13,14.5,16,17.5,20.5,22,23,26,30,31,39.5,41,44,45.5,47,50,51.5,55,56.5,60,61,63,64,66]:
        hit(b,.245)
    for b,key in [(0,69),(2,76),(5,65),(8,62),(11,74),(12.5,69),(14,76),(16,77),
                  (19,72),(20.5,69),(22,67),(24,65),(28,64),(32,62),(35,69),
                  (38,65),(40,72),(42,77),(43.5,76),(45,72),(46,69),(48,67),(50,64),
                  (53,69),(54.5,76),(56,74),(58,65),(60,69),(62,70),(65,73),(67,74),(69,81)]:
        bell(b,key,.75,rng.uniform(-.45,.45))
    for pan in [-.8,.8]:
        t=time(45)
        add(0,wind(t,70,615)*(.012+.006*np.sin(t*2.35)),pan)
        for b in [5,11,19,24,32,38,42,53,62,65,67]:
            t=time(3)
            env=np.exp(-np.abs(t-1.25)*np.where(t<1.25,3.8,3.1))
            add(b-2,(wind(t,95,760)*.058+wind(t,1750,5900)*.013)*env,pan)
        t=time(3.75)
        add(7,wind(t,750,5300)*.012*np.sin(np.pi*t/3.75)**2,pan)
    t=time(45)
    mix*=np.minimum(1,t*20)[:,None]*np.minimum(1,t[::-1]/1.3)[:,None]**1.5
    mix=np.tanh(mix*1.5)*.88
    write(Path(os.getenv('OUT','D:/tmp/canvas-film'))/'score.wav',sr,(mix*32767).astype('<i2'))
