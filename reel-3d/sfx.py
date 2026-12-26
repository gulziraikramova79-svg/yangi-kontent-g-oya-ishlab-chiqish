import numpy as np,wave
sr=44100;N=int(32.6*sr);x=np.zeros(N);r=np.random.default_rng(1)
def put(t,s,g):
    i=int(t*sr); s=s[:max(0,N-i)]; x[i:i+len(s)]+=s*g
def lp(s,k): # oddiy past chastota filtri
    f=np.fft.rfft(s); q=np.fft.rfftfreq(len(s),1/sr); return np.fft.irfft(f/(1+(q/k)**4),len(s))
def bp(s,a,b): return lp(s,b)-lp(s,a)
T=lambda d:np.arange(int(d*sr))/sr
def urish(f,d): t=T(.35); return np.sin(2*np.pi*f*t*(1-.25*t))*np.exp(-t*d)+bp(r.normal(size=len(t)),300,2600)*np.exp(-t*70)*1.6
for t,f,g in((6.66,95,.30),(7.56,75,.42),(8.48,120,.28)): put(t,urish(f,24),g)
def mato(d): t=T(d); n=bp(r.normal(size=len(t)),900,5200); return n*np.sin(np.pi*t/d)**1.5*(.65+.35*np.sin(2*np.pi*9*t))
for a,d in((9.5,1.2),(11.95,1.0),(13.95,1.5),(24.95,.85)): put(a,mato(d),.055)
for t in(2.3,9.5,11.9,13.9,17.0,18.55,24.3,26.2): put(t-.12,bp(r.normal(size=int(.45*sr)),200,1500)*np.sin(np.pi*T(.45)/.45)**2,.07)
for a,b in((18.95,19.7),(20.1,20.72)):
    t=T(b-a); put(a,(np.sign(np.sin(2*np.pi*165*t))*.4+np.sin(2*np.pi*82*t))*np.minimum(1,np.minimum(t,(b-a)-t)*30),.05)
t=T(.12); put(20.74,np.sin(2*np.pi*880*t)*np.exp(-t*30),.06)
for q in(27.1,28.3,29.3): put(q,bp(r.normal(size=int(.3*sr)),1200,5000)*np.exp(-T(.3)*14),.05)
put(26.8,urish(110,30),.18)
put(0,lp(r.normal(size=N),500),.012)
w=wave.open('sfx.wav','w');w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes((np.clip(x,-1,1)*32767).astype('<i2').tobytes())
