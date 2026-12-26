# oraliq kadrlar: 12 k/s sahnalarni optik oqim bilan 24 k/s ga to'ldirish
import cv2,numpy as np,os,shutil
from concurrent.futures import ProcessPoolExecutor
SH=[(0,2.3),(2.3,9.56),(9.56,11.96),(11.96,13.96),(13.96,17.02),(17.02,18.6),(18.6,24.36),(24.36,26.3),(26.3,32.6)]
cv2.setNumThreads(1)
def go(a):
    f,p,n=a; A=cv2.imread(f'fr/{p:05d}.jpg'); 
    if n is None: cv2.imwrite(f'fi/{f:05d}.jpg',A,[1,96]); return
    B=cv2.imread(f'fr/{n:05d}.jpg'); k=(f-p)/(n-p); d=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM); ga,gb=[cv2.cvtColor(q,6) for q in(A,B)]
    F=d.calc(ga,gb,None); G=d.calc(gb,ga,None); h,w=ga.shape; X,Y=np.meshgrid(np.arange(w,dtype='f'),np.arange(h,dtype='f'))
    a_=cv2.remap(A,X-F[...,0]*k,Y-F[...,1]*k,1,borderMode=1).astype('f'); b_=cv2.remap(B,X-G[...,0]*(1-k),Y-G[...,1]*(1-k),1,borderMode=1).astype('f')
    cv2.imwrite(f'fi/{f:05d}.jpg',(a_*(1-k)+b_*k+.5).astype('uint8'),[1,96])
shutil.rmtree('fi',ignore_errors=True); os.makedirs('fi'); J=[]
for a,b in SH:
    lo,hi=round(a*24),round(b*24); H=[f for f in range(lo,hi) if os.path.exists(f'fr/{f:05d}.jpg')]
    for f in range(lo,hi):
        if f in H: shutil.copy(f'fr/{f:05d}.jpg',f'fi/{f:05d}.jpg'); continue
        p=[x for x in H if x<f]; n=[x for x in H if x>f]
        J.append((f,p[-1],n[0]) if p and n else (f,(p[-1:] or n[:1])[0],None))
with ProcessPoolExecutor(4) as e: list(e.map(go,J))
print(len(os.listdir('fi')),'kadr',len(J),'oraliq')
