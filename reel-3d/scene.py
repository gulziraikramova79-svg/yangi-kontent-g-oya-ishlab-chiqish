# python3 scene.py SHOT frames(a:b[:step]|t,t) W SPP OUTDIR
import bpy,sys,math,os,numpy as np,time
from mathutils import Vector,noise as mn
from PIL import Image
from scipy import ndimage as nd
T=os.path.abspath('tex')+'/'
FPS=24
SHOTS=dict(A=(0,2.3),B=(2.3,9.56),D=(9.56,11.96),E=(11.96,13.96),F=(13.96,17.02),G=(17.02,18.6),H=(18.6,24.36),J=(24.36,26.3),K=(26.3,32.6))
cl=lambda x,a=0.,b=1.:min(b,max(a,x)); P=lambda t,a,b:cl((t-a)/(b-a))
ss=lambda x:x*x*(3-2*x); out=lambda x:1-(1-x)**3; mix=lambda a,b,k:a+(b-a)*k
bpy.ops.wm.read_factory_settings(use_empty=True)
sc=bpy.context.scene; D=bpy.data
def srgb(h): c=[int(h[i:i+2],16)/255 for i in(1,3,5)]; return [((x+.055)/1.055)**2.4 if x>.04 else x/12.92 for x in c]+[1]
def link(o): sc.collection.objects.link(o); return o
class M:
    def __init__(s,n): 
        s.m=D.materials.new(n); s.m.use_nodes=True; s.t=s.m.node_tree; s.t.nodes.clear(); s.o=s.n('ShaderNodeOutputMaterial'); s.b=s.n('ShaderNodeBsdfPrincipled'); s.l(s.b.outputs[0],s.o.inputs[0])
    def n(s,k,**a):
        x=s.t.nodes.new(k)
        for q,v in a.items(): setattr(x,q,v)
        return x
    def l(s,a,b): s.t.links.new(a,b)
    def s(s,**a):
        for k,v in a.items(): s.b.inputs[k.replace('_',' ')].default_value=v
        return s
    def noise(s,scale,detail=4,vec=None,map=None):
        c=s.n('ShaderNodeTexCoord'); x=s.n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value=scale; x.inputs['Detail'].default_value=detail
        mp=s.n('ShaderNodeMapping'); s.l(c.outputs['Object'],mp.inputs[0]); mp.inputs['Scale'].default_value=map or (1,1,1); s.l(mp.outputs[0],x.inputs['Vector']); return x
    def bump(s,h,st,d=.02,prev=None):
        b=s.n('ShaderNodeBump'); b.inputs['Strength'].default_value=st; b.inputs['Distance'].default_value=d; s.l(h,b.inputs['Height'])
        if prev: s.l(prev.outputs[0],b.inputs['Normal'])
        s.l(b.outputs[0],s.b.inputs['Normal']); return b
    def ramp(s,f,cols):
        r=s.n('ShaderNodeValToRGB'); e=r.color_ramp.elements
        while len(e)<len(cols): e.new(.5)
        for q,(p,c) in zip(e,cols): q.position=p; q.color=c
        s.l(f,r.inputs[0]); return r
def dark(c,k): return [min(1,x*k) for x in c[:3]]+[1]
def baxmal(h):
    c=srgb(h); m=M('v'+h).s(Roughness=.85,Sheen_Weight=1.,Sheen_Roughness=.35,Sheen_Tint=[min(1,x*2+.10) for x in c[:3]]+[1]); m.b.inputs['Specular IOR Level'].default_value=.15
    big=m.noise(1.1,3); fine=m.noise(60,3,map=(1,.35,1)); r=m.ramp(big.outputs[0],[(.36,dark(c,.62)),(.64,dark(c,1.45))])
    mx=m.n('ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); mx.inputs[0].default_value=.55; r2=m.ramp(fine.outputs[0],[(.3,(.45,.45,.45,1)),(.7,(1.3,1.3,1.3,1))])
    m.l(r.outputs[0],mx.inputs[6]); m.l(r2.outputs[0],mx.inputs[7]); m.l(mx.outputs[2],m.b.inputs['Base Color'])
    b=m.bump(fine.outputs[0],.6,.03); m.bump(m.noise(190,2).outputs[0],.5,.012,b); return m.m
def ip(h='#b98228',metal=.45,sc_=40,ang=.8):
    m=M('ip').s(Base_Color=srgb(h),Roughness=.38,Metallic=metal,Sheen_Weight=.4)
    c=m.n('ShaderNodeTexCoord'); mp=m.n('ShaderNodeMapping'); mp.inputs['Rotation'].default_value=(0,0,ang); w=m.n('ShaderNodeTexWave'); w.inputs['Scale'].default_value=sc_/2; w.inputs['Distortion'].default_value=1.2; w.inputs['Detail Scale'].default_value=3
    m.l(c.outputs['Object'],mp.inputs[0]); m.l(mp.outputs[0],w.inputs[0]); m.bump(w.outputs[1],.9,.02); return m.m
def rang(h,rough=.5,metal=0,bump=None,coat=0):
    m=M('r').s(Base_Color=srgb(h),Roughness=rough,Metallic=metal,Coat_Weight=coat)
    if bump: m.bump(m.noise(bump[0],4).outputs[0],bump[1],.01)
    return m.m
def img(f,rough=.5,emit=0,bump=None,coat=0):
    m=M('i').s(Roughness=rough,Coat_Weight=coat); t=m.n('ShaderNodeTexImage'); t.image=D.images.load(T+f+'.png',check_existing=True); t.extension='EXTEND'; uv=m.n('ShaderNodeTexCoord'); mp=m.n('ShaderNodeMapping'); m.l(uv.outputs['UV'],mp.inputs[0]); m.l(mp.outputs[0],t.inputs[0])
    if emit: m.s(Base_Color=(0,0,0,1),Emission_Strength=emit); m.l(t.outputs[0],m.b.inputs['Emission Color'])
    else: m.l(t.outputs[0],m.b.inputs['Base Color'])
    if bump: m.bump(m.noise(bump[0],4).outputs[0],bump[1],.01)
    m.m['map']=mp.name; m.m['tex']=t.name; return m.m
def mesh(n,v,f,uv=None,mat=None,smooth=True):
    me=D.meshes.new(n); v=np.asarray(v,'f'); f=np.asarray(f,'i'); k=f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,k,dtype='i'))
    me.update(calc_edges=True)
    if uv is not None: me.uv_layers.new().data.foreach_set('uv',np.asarray(uv,'f')[f.ravel()].ravel())
    if smooth: me.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    if mat: me.materials.append(mat)
    return link(D.objects.new(n,me))
def gridfaces(mask):
    h,w=mask.shape; idx=np.arange(h*w).reshape(h,w); ok=mask[:-1,:-1]&mask[1:,:-1]&mask[:-1,1:]&mask[1:,1:]
    return np.stack([idx[:-1,:-1][ok],idx[:-1,1:][ok],idx[1:,1:][ok],idx[1:,:-1][ok]],1),idx
def compact(v,f): u,i=np.unique(f,return_inverse=True); return v[u],i.reshape(f.shape),u
def curve(n,pts,r,mat,cyc=False,res=3):
    cu=D.curves.new(n,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=r; cu.bevel_resolution=res; cu.materials.append(mat)
    for p in (pts if isinstance(pts[0][0],(list,tuple,np.ndarray)) else [pts]):
        p=np.asarray(p,'f'); s=cu.splines.new('POLY'); s.points.add(len(p)-1); s.points.foreach_set('co',np.c_[p,np.ones(len(p))].astype('f').ravel()); s.use_cyclic_u=cyc; s.use_smooth=True
    return link(D.objects.new(n,cu))
# ---------- joynamoz ----------
W2,LB,LT=3.5,-5.2,4.0
def tepa(x):  # mehrobsimon tepa chizig'i
    a=np.minimum(np.abs(x)/W2,1); return LT+1.25*np.where(a<.55,(1-(a/.55)**1.6)*.62+.38,.38*np.sqrt(np.clip(1-((a-.55)/.45)**2.6,0,1)))
def H(x,y):
    s=.68; u=x/s+.10*np.sin(y*5.1); v=y/s+.10*np.sin(x*4.7)
    a=np.stack([u,v/(3**.5)],-1); 
    def d2(o): q=a-o; q=q-np.round(q); return np.hypot(q[...,0],q[...,1]*3**.5)
    d1,d2_=d2(np.array([0,0.])),d2(np.array([.5,.5])); e=np.abs(d1-d2_)
    q=1-np.exp(-(e/.11)**2)
    return .04*q+.03*np.sin(x*.9+1)*np.sin(y*.6)
_cache={}
def gilam(rangi,loc=(0,0,0),rot=0,popuk=True,step=.022,chet='#c9a24f',z=0):
    par=link(D.objects.new('g',None)); par.location=loc; par.rotation_euler=(0,0,rot)
    if 'm' not in _cache:
        xs=np.arange(-W2,W2+step,step); ys=np.arange(LB,LT+1.3,step); X,Y=np.meshgrid(xs,ys); mk=Y<=tepa(X)
        ed=nd.distance_transform_edt(np.pad(mk,1))[1:-1,1:-1]*step; Z=H(X,Y)*np.clip(ed/.35,0,1)+.05*(1-np.exp(-ed/.12))+.05
        f,_=gridfaces(mk); v,f,_=compact(np.c_[X.ravel(),Y.ravel(),Z.ravel()],f); _cache['m']=(v,f)
        b=np.linspace(-W2,W2,240); top=tepa(b); pts=[(-W2,LB,.06)]+[(x,y,.06) for x,y in zip(b,top)]+[(W2,LB,.06)]; _cache['b']=pts
        r=np.random.default_rng(5); fr=[]
        for x in np.arange(-W2+.03,W2,.03):
            L=r.uniform(.5,.68); dx=r.normal(0,.07); h=r.uniform(.01,.09); fr.append([(x+dx*k*k+.012*math.sin(k*9+x*50),LB-L*k,.09*(1-k)+h*k*(1.3-k)+.015) for k in np.linspace(0,1,7)])
        _cache['f']=fr
    o=mesh('gilam',*_cache['m'],mat=baxmal(rangi)); o.parent=par
    cm=ip(chet,.15,40); c=curve('chet',_cache['b'],.075,cm); c.parent=par; c2=curve('chok',[(-W2,LB+.02,.08),(W2,LB+.02,.08)],.09,cm); c2.parent=par
    f=curve('popuk',_cache['f'],.012,rang('#e6cf98',.6),res=1); f.parent=par
    if popuk:
        r=np.random.default_rng(2); q=[]
        for i in range(70): a=r.normal(0,.13); q.append([(a*.15,LT+1.18,.2),(a*.5+.0,LT+1.0,.24),(a*1.1,LT+.62+r.normal(0,.02),.13)])
        t=curve('shokila',q,.011,ip('#d9a21f',.3),res=1); t.parent=par
    return par
def ism(nm,par,cx=0,cy=2.0,w=5.2,mat=None,sp=330):
    a=np.asarray(Image.open(T+nm+'.png').convert('L')).astype('f')/255; ys,xs=np.where(a>.5); p=14; a=a[max(0,ys.min()-p):ys.max()+p,max(0,xs.min()-p):xs.max()+p]
    s=sp/a.shape[1]*2.6; a=np.asarray(Image.fromarray((a*255).astype('uint8')).resize((int(a.shape[1]*s),int(a.shape[0]*s)),Image.LANCZOS)).astype('f')/255
    px=w/a.shape[1]; din=nd.distance_transform_edt(a>.5)*px; do=nd.distance_transform_edt(a<=.5)*px; dd=nd.gaussian_filter(din-do,1.1)
    h,wd=a.shape; X,Y=np.meshgrid((np.arange(wd)-wd/2)*px+cx,(h/2-np.arange(h))*px+cy); mk=dd>-.035
    Zc=nd.gaussian_filter(H(X,Y),6)+.10; R=.11; up=np.where(dd>0,np.sqrt(np.clip(1-(1-np.clip(dd/R,0,1))**2,0,1))*.075+.025,dd*3)
    f,_=gridfaces(mk); f=f[:,::-1]; v,f,u=compact(np.c_[X.ravel(),Y.ravel(),(Zc+up).ravel()],f)
    o=mesh(nm,v,f,mat=mat or ip()); o.parent=par
    tm=((X.max()-X)/(X.max()-X.min())+.06*(Y.max()-Y)/(Y.max()-Y.min())).ravel()[u]; tm/=tm.max(); up_=up.ravel()[u]; base=Zc.ravel()[u]
    def wr(k,ltr=False):
        q=np.clip(((k*1.08)-((1-tm) if ltr else tm))/.06,0,1); q=q*q*(3-2*q); c=v.copy(); c[:,2]=np.where(q>0,base+(up_+.12)*q-.12,base-.3); o.data.vertices.foreach_set('co',c.astype('f').ravel()); o.data.update()
    return wr
# ---------- xona ----------
def pol(h1='#6b4426',h2='#a8774a',scale=1,z=0,rough=.42,plank=1.5):
    m=M('yog').s(Roughness=rough); c=m.n('ShaderNodeTexCoord'); br=m.n('ShaderNodeTexBrick'); mp=m.n('ShaderNodeMapping'); m.l(c.outputs['Object'],mp.inputs[0]); mp.inputs['Rotation'].default_value=(0,0,math.pi/2); m.l(mp.outputs[0],br.inputs[0])
    br.inputs['Scale'].default_value=1; br.inputs['Brick Width'].default_value=11; br.inputs['Row Height'].default_value=plank; br.inputs['Mortar Size'].default_value=.012; br.inputs['Color1'].default_value=(.75,.75,.75,1); br.inputs['Color2'].default_value=(1.1,1.1,1.1,1); br.inputs['Mortar'].default_value=(.12,.12,.12,1)
    g=m.noise(1.3*scale,8,map=(7,.45,1)); g.inputs['Distortion'].default_value=1.2; r=m.ramp(g.outputs[0],[(.3,srgb(h1)),(.7,srgb(h2))]); mx=m.n('ShaderNodeMix',data_type='RGBA',blend_type='MULTIPLY'); mx.inputs[0].default_value=1; m.l(r.outputs[0],mx.inputs[6]); m.l(br.outputs[0],mx.inputs[7]); m.l(mx.outputs[2],m.b.inputs['Base Color'])
    b=m.bump(g.outputs[0],.15,.02); m.bump(br.outputs[1],.4,-.03,b)
    return mesh('pol',[(-60,-60,z),(60,-60,z),(60,60,z),(-60,60,z)],[(0,1,2,3)],mat=m.m,smooth=False)
def nur(az=-50,el=38,e=5.0,rangi=(1,.86,.68),muhit=.55,panjara=True,ang=1.2,ofs=(0,0)):
    w=D.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background'] if 'Background' in w.node_tree.nodes else w.node_tree.nodes.new('ShaderNodeBackground')
    bg.inputs[0].default_value=(.72,.80,1,1); bg.inputs[1].default_value=muhit
    if not bg.outputs[0].links: 
        o=w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0],o.inputs[0])
    s=D.lights.new('s','SUN'); s.energy=e; s.color=rangi; s.angle=math.radians(ang); o=link(D.objects.new('s',s))
    d=Vector((math.cos(math.radians(el))*math.cos(math.radians(az)),math.cos(math.radians(el))*math.sin(math.radians(az)),math.sin(math.radians(el)))); o.rotation_euler=d.to_track_quat('Z','Y').to_euler()
    if panjara:   # deraza romi va barglar soyasi
        e_=link(D.objects.new('rom',None)); e_.location=d*26+Vector((*ofs,0)); e_.rotation_euler=d.to_track_quat('Z','Y').to_euler(); k=rang('#222222'); B=[]
        def bar(x0,y0,x1,y1): B.append([(x0,y0,0),(x1,y0,0),(x1,y1,0),(x0,y1,0)])
        L=60; bar(-L,-L,-6,L);bar(6,-L,L,L);bar(-6,-L,6,-8);bar(-6,8,6,L);bar(-.35,-8,.35,8);bar(-6,1.6,6,2.2)
        v=[p for q in B for p in q]; m_=mesh('r',v,[[i*4+j for j in range(4)] for i in range(len(B))],mat=k,smooth=False); m_.parent=e_
        r=np.random.default_rng(8); v=[];f=[]
        for i in range(120):
            a=r.uniform(0,6.28); c=np.array([r.normal(4.0,1.6),r.normal(3.0,3.2)]); l=r.uniform(.5,.9); u=np.array([math.cos(a),math.sin(a)]); n=np.array([-u[1],u[0]])*.32; k0=len(v)
            for q in(c-u*l,c-u*l*.2+n*l,c+u*l,c-u*l*.2-n*l): v.append((*q,.5))
            f.append([k0,k0+1,k0+2,k0+3])
        b_=mesh('barg',v,f,mat=k,smooth=False); b_.parent=e_; 
        for q in(m_,b_): q.visible_camera=False; q.visible_glossy=False; q.visible_diffuse=False
        return o,b_
    return o,None
def soft(loc,to,size,e,c=(1,1,1)):
    l=D.lights.new('a','AREA'); l.size=size; l.energy=e; l.color=c; o=link(D.objects.new('a',l)); o.location=loc; o.rotation_euler=(Vector(loc)-Vector(to)).to_track_quat('Z','Y').to_euler(); return o
def quti(w,h,d,r=.05,mat=None,top=None,seg=5):
    pts=[]
    for cx,cy,a0 in((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for k in range(seg+1): a=math.radians(a0+90*k/seg); pts.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    n=len(pts); me=D.meshes.new('q'); b=min(.03,d*.3); ins=lambda p,q:(p[0]*(1-2*q/w),p[1]*(1-2*q/h)); V=[(*ins(p,b),0) for p in pts]+[(*p,b) for p in pts]+[(*p,d-b) for p in pts]+[(*ins(p,b),d) for p in pts]
    Fc=[[i+k*n,(i+1)%n+k*n,(i+1)%n+(k+1)*n,i+(k+1)*n] for k in range(3) for i in range(n)]+[list(range(n))[::-1],list(range(3*n,4*n))]
    me.from_pydata(V,[],Fc); me.materials.append(mat); me.materials.append(top or mat); me.polygons[-1].material_index=1; uv=me.uv_layers.new()
    for pl in me.polygons:
        pl.use_smooth=pl.index<3*n
        for li in pl.loop_indices: c=me.vertices[me.loops[li].vertex_index].co; uv.data[li].uv=(c.x/w+.5,c.y/h+.5)
    return link(D.objects.new('q',me))
def aylanma(prof,mat,seg=72):
    v=[];f=[]
    for r,z in prof: v+=[(r*math.cos(a),r*math.sin(a),z) for a in np.linspace(0,2*math.pi,seg,endpoint=False)]
    for k in range(len(prof)-1): f+=[[k*seg+i,k*seg+(i+1)%seg,(k+1)*seg+(i+1)%seg,(k+1)*seg+i] for i in range(seg)]
    return mesh('ay',v,f,mat=mat)
def telefon(tx,emit=1.0):
    p=link(D.objects.new('tel',None)); k=quti(1.62,3.34,.17,.26,rang('#26262a',.25,.9),rang('#050506',.08,coat=1),12); k.parent=p
    s=img(tx,.06,emit,coat=1); e=quti(1.5,3.17,.004,.2,s,s,12); e.parent=p; e.location.z=.1705; return p,s
def ruchka():
    p=link(D.objects.new('pen',None)); q=rang('#10131c',.15,coat=1); g=rang('#c9a04c',.22,1)
    for pr,m in(([(0,0),(.02,.02),(.055,.35)],g),([(.06,.35),(.085,.5),(.1,1.2),(.1,2.0)],q),([(.108,2.0),(.108,2.09)],g),([(.105,2.09),(.1,3.1),(.07,3.22),(0,3.25)],q)): o=aylanma(pr,m,40); o.parent=p
    c=curve('klips',[(0,.105,3.05),(0,.15,3.0),(0,.14,2.2)],.018,g); c.parent=p; p.rotation_euler=(math.radians(90),0,0); return p
def piyola(loc):
    p=link(D.objects.new('piy',None)); p.location=loc; c=rang('#f4f2ec',.12,coat=1); b=rang('#1d3f8f',.12,coat=1); g=rang('#c9a04c',.2,1)
    f=lambda z:.42+.62*(z/.85)**.55
    for a,e,m in((0,.45,c),(.45,.7,b),(.7,.8,c),(.8,.85,g)): o=aylanma([(f(z)+0,z+.06) for z in np.linspace(a,e,8)],m); o.parent=p
    o=aylanma([(.4,0),(.42,.06)],c); o.parent=p; o=aylanma([(f(.85),.91),(f(.85)-.03,.92),(f(.8)-.04,.86),(f(.3)-.05,.36),(.2,.12),(0,.12)],c); o.parent=p
    t=M('choy').s(Base_Color=srgb('#8a3d0c'),Roughness=.03); o=aylanma([(0,.74),(f(.68)-.045,.74)],t.m); o.parent=p; return p
def piyola_kapalak(): pass
cam=D.cameras.new('c'); co=link(D.objects.new('c',cam)); sc.camera=co; cam.sensor_fit='VERTICAL'; cam.sensor_height=36; cam.dof.use_dof=True
def kam(pos,to,lens=50,f=4,roll=0,focus=None,t=0):
    pos=Vector(pos)+Vector([.022*mn.noise(Vector((t*.55,i*9.1,0))) for i in range(3)])*(Vector(pos)-Vector(to)).length*.35; to=Vector(to)
    q=(pos-to).to_track_quat('Z','Y'); e=q.to_matrix().to_4x4(); from mathutils import Matrix
    co.matrix_world=Matrix.Translation(pos)@e@Matrix.Rotation(math.radians(roll),4,'Z'); cam.lens=lens; cam.dof.focus_distance=(pos-Vector(focus or to)).length; cam.dof.aperture_fstop=f/10  # 1 birlik = 10 sm
def shamol(b,t):
    if b: b.location=(.35*math.sin(t*.9),.25*math.sin(t*.7+1),0); b.rotation_euler=(0,0,.03*math.sin(t*1.1))
S=sys.argv[1]
BOR,KOK,ANOR,YASH='#480a18','#10214a','#5c0e1a','#0f3324'
if S=='A':
    pol(); g=gilam(BOR); _,b=nur(az=-28,el=36); soft((-8,6,8),(0,2,0),6,260,(1,.9,.8))
    def upd(t):
        k=ss(P(t,-.4,2.5)); kam((mix(-2.6,-.6,k),mix(-3.2,-1.7,k),mix(3.2,5.6,k)),(mix(.3,0,k),mix(1.2,2.1,k),0),42,2.6,t=t); shamol(b,t)
if S in'DEF':
    c,nm={'D':(BOR,'m_ibrohim'),'E':(KOK,'m_anvar'),'F':(ANOR,'m_tursun')}[S]; pol(); g=gilam(c); wr=ism(nm,g,cy=1.9,w={'D':4.5,'E':3.9,'F':4.5}[S]); sun,b=nur(az={'D':-28,'E':205,'F':-60}[S],el=33,ofs={'D':(0,2),'E':(0,2),'F':(0,1)}[S]); so=soft((-6,7,7),(0,2,0),5,300,(1,.88,.74)); t0=SHOTS[S][0]; dur={'D':1.15,'E':.95,'F':1.5}[S]; t1=SHOTS[S][1]
    def upd(t):
        k=ss(P(t,t0,t0+dur)); wr(P(t,t0-.12,t0+dur)); q=out(P(t,t0,t1)); sd={'D':1,'E':-1,'F':1}[S]
        kam((mix(1.9,.15,q)*sd,mix(-1.8,-4.6,q),mix(5.2,10.6,q)),(mix(.9,0,q)*(1 if sd>0 else .6),mix(1.7,1.25,q),0),44,3,roll=sd*mix(4,0,q),focus=(0,1.8,.1),t=t); shamol(b,t)
        if S=='E': k2=ss(P(t,12.85,13.5)); so.data.energy=300+1500*k2; sun.data.energy=2.6+6*k2
if S=='G':
    pol(); _,b=nur(az=-40,el=40,ofs=(0,0)); soft((-10,8,12),(0,0,0),8,700,(1,.9,.8))
    for i,(c,nm) in enumerate([(KOK,'m_anvar'),(BOR,None),(YASH,'m_ibrohim')]):
        g=gilam(c,((i-1)*7.9,[.0,-.5,.0][i],0),[.03,0,-.03][i])
        if nm: ism(nm,g,cy=1.9,w=4.4,sp=230)(1)
    g=gilam(ANOR,(-4.2,11.2,0),.04); g=gilam('#4b4c55',(4.2,11.3,0),-.05)
    def upd(t): q=out(P(t,16.9,18.7)); kam((mix(5.5,0,q),mix(-5,-9.5,q),mix(6,17,q)),(mix(3,0,q),mix(1.5,.6,q),0),40,5,focus=(0,1,0),t=t); shamol(b,t)
if S=='B':
    pol('#4a2a16','#8a5a34',z=0,plank=3.2,rough=.3); _,b=nur(az=140,el=36,e=4.6,ofs=(0,1)); soft((7,-3,8),(0,0,0),6,240,(1,.92,.84))
    yq=rang('#f3efe6',.8)
    n=30; u=np.linspace(0,1,n); U,V=np.meshgrid(u,u); w,h=4.2,5.94; Z=.02+.10*np.clip(U-.75,0,1)**2*16*np.clip(V-.55,0,1)**1.5*2+.01*np.sin(U*5)*np.sin(V*4)
    f,_=gridfaces(np.ones((n,n),bool)); a=mesh('qog',np.c_[((U-.5)*w).ravel(),((V-.5)*h).ravel(),Z.ravel()],f,np.c_[U.ravel(),V.ravel()],img('anketa',.75,bump=(60,.15))); a.rotation_euler.z=.10; a.location=(-.1,.2,0)
    p=ruchka(); p.location=(1.15,-2.35,.12); p.rotation_euler=(math.radians(90),0,math.radians(24))
    piyola((-2.75,3.6,0))
    def kitobcha(tx,w,h,d,c):
        e=link(D.objects.new('k',None)); m=rang(c,.55,bump=(90,.3)); x=quti(w-.06,h-.08,d-.05,.02,rang('#efe8d8',.9)); x.parent=e; x.location=(.0,0,.025)
        y=quti(w,h,.03,.07,m); y.parent=e; y=quti(w,h,.035,.07,m,img(tx,.5,bump=(90,.35))); y.parent=e; y.location.z=d-.035; return e
    K=[(kitobcha('daftar',2.5,3.1,.13,'#a8492f'),6.66,(-.55,.75,.05),-.16),(kitobcha('diplom',3.1,2.2,.2,'#1c2f55'),7.56,(.35,-.75,.17),.13),(kitobcha('pasport',1.35,1.92,.13,'#17503d'),8.48,(.1,.55,.38),-.1)]
    def upd(t):
        q=ss(P(t,2.1,5.9)); r=ss(P(t,6.2,7.3)); s=P(t,7.3,9.6)
        pos=Vector((mix(1.7,-.5,q),mix(-3.9,-2.7,q),mix(5.2,3.9,q))); to=Vector((mix(-.3,-1.0,q),mix(0,.15,q),0))
        pos=pos.lerp(Vector((-.3,-4.3,8.3)),r)+Vector((.5*s,.2*s,-.9*s)); to=to.lerp(Vector((0,.05,.1)),r); kam(pos,to,45,mix(2.8,4.5,r),t=t); shamol(b,t)
        for e,tt,l,a in K:
            k=P(t,tt-.28,tt); h=(1-k*k)*5.5; b2=t-tt; h+=.10*abs(math.sin(b2*16))*math.exp(-b2*13) if b2>0 else 0
            sl=out(P(t,tt-.28,tt+.25)); e.location=(l[0]+(1-sl)*1.1,l[1]-(1-sl)*.7,l[2]+h); e.rotation_euler=((1-k)*.35,(1-k)*-.25+(.02*math.sin(b2*30)*math.exp(-b2*12) if b2>0 else 0),a+(1-sl)*.5)
            for ch in e.children: ch.hide_render=t<tt-.29
if S=='H':
    pol('#4a2a16','#8a5a34',z=0,plank=3.2,rough=.3); _,b=nur(az=150,el=34,e=3.6,ofs=(0,2),muhit=.4); soft((7,-3,8),(0,0,0),6,200,(1,.92,.84)); p,s=telefon('call0',1.5); piyola((-2.15,1.9,0)); r=ruchka(); r.location=(2.0,-.4,.12); r.rotation_euler=(math.radians(90),0,math.radians(14))
    gl=soft((0,0,1.2),(0,0,0),1,0)
    tn=s.node_tree.nodes[s['tex']]
    def upd(t):
        z=1 if 18.95<t<19.7 or 20.1<t<20.72 else 0; p.location=(.012*math.sin(t*190)*z,.008*math.cos(t*170)*z,0); p.rotation_euler=(0,0,-.10+.006*math.sin(t*160)*z)
        i=0 if t<20.72 else 1+min(3,int(t-20.72)); tn.image=D.images.load(T+f'call{i}.png',check_existing=True)
        q=ss(P(t,18.4,21)); w=ss(P(t,21,24.6)); kam((mix(1.5,.35,q)-.5*w,mix(-4.6,-3.3,q)-.3*w,mix(4.6,5.6,q)-.8*w),(mix(-.3,-.1,q),mix(.3,.12,q),.1),46,2.8,t=t); shamol(b,t)
if S=='J':
    pol(); g=gilam(BOR); wr=ism('m_otam',g,cy=1.7,w=4.8,mat=ip('#bd8528',.5)); _,b=nur(az=-28,el=33,ofs=(0,2)); so=soft((-6,7,7),(0,2,0),5,420,(1,.88,.74))
    def upd(t): wr(P(t,24.95,25.75),True); q=out(P(t,24.36,26.4)); kam((mix(-1.8,0,q),mix(-1.6,-4.7,q),mix(5.6,11,q)),(mix(-.8,0,q),mix(1.6,1.1,q),0),44,3,roll=mix(-4,0,q),focus=(0,1.7,.1),t=t); shamol(b,t)
if S=='K':
    pol(); g=gilam(BOR); wr=ism('m_otam',g,cy=2.3,w=3.9,mat=ip('#bd8528',.5)); wr(1); _,b=nur(az=-28,el=33,ofs=(0,1),e=4); soft((-6,7,7),(0,2,0),5,420,(1,.88,.74)); p,s=telefon('kitob',1.25); p.scale=(1.5,)*3; mp=s.node_tree.nodes[s['map']]; vh=1900/5700; mp.inputs['Scale'].default_value=(1,vh,1)
    def upd(t):
        k=out(P(t,26.2,26.95)); p.location=(mix(3.5,0,k),mix(-6,-1.55,k),mix(3.2,.18,k)); p.rotation_euler=(mix(.7,.0,k),mix(-.5,0,k),mix(-.7,.05,k))
        y=0
        for a,bb,d in((27.1,27.9,.2),(28.3,29.0,.19),(29.3,30.0,.195)): y+=d*out(P(t,a,bb))
        y-=y*0+(.585*ss(P(t,30.6,31.4))); mp.inputs['Location'].default_value=(0,1-vh-max(0,y),0)
        q=ss(P(t,26.3,28.4)); w=P(t,28.4,32.6); kam((mix(.5,.25,q)-.25*w,mix(-4.7,-4.5,q),mix(11,9.9,q)+.6*w),(0,mix(1.1,.1,q)+.1*w,.1),44,4,focus=(0,-1,.2),t=t); shamol(b,t)
sc.render.engine='CYCLES'; c=sc.cycles; W=int(sys.argv[3]); sc.render.resolution_x=W; sc.render.resolution_y=W*16//9; c.samples=int(sys.argv[4]); c.use_adaptive_sampling=True; c.adaptive_threshold=.05; c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.denoising_prefilter='FAST'; c.max_bounces=3; c.diffuse_bounces=1; c.glossy_bounces=2; c.transmission_bounces=1; c.caustics_reflective=False; c.sample_clamp_indirect=3
sc.render.use_persistent_data=True; sc.render.threads_mode='FIXED'; sc.render.threads=int(os.environ.get('TH','4'))
sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.15
sc.render.image_settings.file_format='JPEG'; sc.render.image_settings.quality=95
OUT=sys.argv[5]; os.makedirs(OUT,exist_ok=True)
a=sys.argv[2]
if ':' in a or a=='all':
    lo,hi=round(SHOTS[S][0]*FPS),round(SHOTS[S][1]*FPS); fr=range(lo,hi)
    if a!='all': st=int(a.split(':')[1]); of=int(a.split(':')[0]); fr=fr[of::st]
elif a[0]=='w':
    lo,hi=round(SHOTS[S][0]*FPS),round(SHOTS[S][1]*FPS); full=lambda f:(S=='B' and f/FPS>6.3) or (S=='K' and f/FPS<31.5) or S=='G' or (S=='D' and f/FPS<10.8) or (S=='E' and f/FPS<13) or (S=='F' and f/FPS<15.6) or (S=='J' and 24.85<f/FPS<25.85)
    fr=[f for f in range(lo,hi) if f%2==0 or full(f) or f==hi-1][int(a[1])::4]
else: fr=[round(float(x)*FPS) for x in a.split(',')]
for f in fr:
    fn=f'{OUT}/{f:05d}.jpg'
    if os.path.exists(fn): continue
    _w=time.time(); upd(f/FPS); sc.render.filepath=os.path.abspath(fn); bpy.ops.render.render(write_still=True); print('FR',S,f,round(time.time()-_w,1),flush=True)
