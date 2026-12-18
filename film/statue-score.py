"""A 60-beat variation with a shutter, lock chime, fractures and cavalry."""
import score as s
import numpy as np
from score import hit, add, bell, pad, time, wind, beat, sr, tau

s.mix = np.zeros((int(sr*37.5), 2))
for b,n,keys,gain in [
    (0,6,[26,45,57,64],.56),(6,7,[22,41,53,60],.54),
    (13,5,[26,45,53,64],.82),(18,5,[29,48,57,64],.94),
    (23,5,[24,43,52,62],.96),(28,5,[26,45,53,64],1),
    (33,5,[22,41,57,62],.94),(38,5,[29,48,57,64],.97),
    (43,5,[21,40,52,61],1),(48,6,[22,41,53,60],.48),(54,6,[26,45,57,64,66],.94)]:
    pad(b,n,keys,gain)
    hit(b,.92 if b in [13,23,28,33,38,43,54] else .49)
for b,key in [(0,69),(2,76),(6,65),(8,76),(8.25,81),(13,62),(15,69),(17,76),
              (18,77),(20,72),(23,76),(25,67),(27,64),(28,74),(30,69),(33,65),
              (35,72),(38,77),(40,76),(43,73),(45,69),(48,65),(51,72),(54,74),(56,81)]:
    bell(b,key,.68,s.rng.uniform(-.45,.45))
for b in range(18,48):
    if b%5!=3: hit(b,.28)
    if 27<b<47: hit(b+.64,.18)
for pan in [-.84,.84]:
    t=time(37.5)
    add(0,wind(t,55,520)*(.009+.005*np.sin(t*2.35)),pan)
    for b in [6,13,18,23,28,33,38,43,48,54]:
        t=time(2.5)
        env=np.exp(-np.abs(t-1.25)*np.where(t<1.25,4,3.8))
        add(b-2,(wind(t,95,760)*.059+wind(t,1750,5900)*.014)*env,pan)
    for b in [5.87,6,13,13.16,13.43,13.58,14.4,14.91,16.3,17.1]:
        t=time(.38)
        add(b,wind(t,1100,5900)*np.exp(-45*t)*.076,pan)
    t=time(5)
    add(17,wind(t,200,2700)*np.sin(np.pi*t/5)**2*.022,pan)
t=time(37.5)
s.mix*=np.minimum(1,t*20)[:,None]*np.minimum(1,t[::-1]/1.3)[:,None]**1.5
s.write(s.Path(s.os.getenv('OUT','D:/tmp/canvas-film'))/'statue-score.wav',sr,(np.tanh(s.mix*1.52)*28500).astype('<i2'))
