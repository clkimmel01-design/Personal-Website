import numpy as np, cv2, json, sys, os
cv2.setNumThreads(1)
# usage: render.py out W L seed n exposure backft heightft
out,W,L,seed,n,exp,BF,HF=sys.argv[1],*map(int,sys.argv[2:6]),*map(float,sys.argv[6:9]); FPS=60
os.makedirs(out,exist_ok=True); rng=np.random.default_rng(seed)
codes=[[181,50],[15,154],[51,45],[153,70],[84,158]]
def tag(i,px=40,border=0):
    b=''.join(f'{v:08b}' for v in codes[i]); g=np.zeros((6,6),np.uint8)
    for k,c in enumerate(b): g[1+k//4,1+k%4]=235*int(c)
    g[g==0]=18
    g=cv2.copyMakeBorder(g,1,1,1,1,cv2.BORDER_CONSTANT,value=235) if border else g
    return np.kron(g,np.ones((px,px),np.uint8))
C=np.array([rng.uniform(-60,60),-BF*304.8,HF*304.8]); aim=np.array([rng.uniform(-40,40),70,0])
fw=(aim-C)/np.linalg.norm(aim-C); r=np.cross(fw,[0,0,1]); r/=np.linalg.norm(r); d=np.cross(fw,r)
roll=np.radians(rng.uniform(-2,2)); r,d=r*np.cos(roll)+d*np.sin(roll),d*np.cos(roll)-r*np.sin(roll)
R=np.array([r,d,fw]); f=(L/2)/np.tan(np.radians(30)); K1=-0.012
def proj(P):
    q=(np.atleast_2d(P)-C)@R.T; x=q[:,0]/q[:,2]; y=q[:,1]/q[:,2]; k=1+K1*(x*x+y*y)
    return np.c_[f*x*k+W/2,f*y*k+L/2].astype(np.float32)
def warp(img,tex,world,roi):
    h,w=tex.shape[:2]; p=proj(world)-np.float32(roi[:2])
    M=cv2.getPerspectiveTransform(np.float32([[0,0],[w,0],[w,h],[0,h]])-.5,p-.5)
    sz=(roi[2],roi[3]); m=cv2.warpPerspective(np.full((h,w),255,np.uint8),M,sz,flags=cv2.INTER_AREA)[...,None]/255.
    t=cv2.warpPerspective(tex,M,sz,flags=cv2.INTER_LINEAR); t=t if t.ndim==3 else np.repeat(t[...,None],3,2)
    img[:]=img*(1-m)+t*m
# floor: green carpet, camera-space distortion ignored for texture
tx=np.zeros((1400,1000,3),np.float32); nz=cv2.GaussianBlur(rng.normal(0,1,(1400,1000)).astype(np.float32),(0,0),2)*40
tx[:]=(60,115,62); tx+=nz[...,None]*.5
bg=np.zeros((L,W,3),np.float32); bg[:]=(70,90,72); big=[[-1000,2000,0],[1000,2000,0],[1000,-800,0],[-1000,-800,0]]
warp(bg,tx,np.array(big,float),(0,0,W,L))
def sheet(img):
    page=np.full((1118,864),235,np.uint8); S=4
    for i,(x,y) in enumerate([[-73,105],[73,105],[73,-105],[-73,-105]]):
        t=cv2.resize(tag(i),(200,200),interpolation=cv2.INTER_AREA); cx=int((x+107.95)*S);cy=int((139.7-y)*S); page[cy-100:cy+100,cx-100:cx+100]=t
    page[557:561,130:734]=30; page[:,431:433]=30
    warp(img,page,np.array([[-108,139.75,0],[108,139.75,0],[108,-139.75,0],[-108,-139.75,0]],float),(0,0,W,L))
stick=tag(4,24,1); CROOK=rng.uniform(-3,3); SOFF=np.array([rng.uniform(-4,4),-42.])
def rot(a): a=np.radians(a); return np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]])  # clockwise+
def putter(img,x,y,yaw,roi):
    z0=max(0,y*y/3000.) ; pitch=-y/1100.
    def T(p,z):
        q=(rot(yaw)@np.array(p).T).T; zz=z+z0+q[:,1]*np.sin(pitch)
        return np.c_[q[:,0]+x,q[:,1]*np.cos(pitch)+y,zz]
    body=np.array([[-52,0],[52,0],[52,-22],[40,-85],[-40,-85],[-52,-22]],float)
    for z,c in ((2,25),(26,48)):
        p=(proj(T(body,z))-np.float32(roi[:2])); cv2.fillPoly(img,[np.round(p*16).astype(np.int32)],(c,c,c),cv2.LINE_AA,4)
    q=(rot(CROOK)@(np.array([[-1,1],[1,1],[1,-1],[-1,-1]])*26.667).T).T+SOFF
    warp(img,stick,T(q,27.),roi)
    a=T(np.array([[-45.,-10.]]),27.)[0]; b=np.array([x-190,y*.35-10,760.]); p=proj(np.array([a,b]))-np.float32(roi[:2])
    cv2.line(img,tuple(int(v) for v in p[0]*16),tuple(int(v) for v in p[1]*16),(120,120,125),max(2,int(W/110)),cv2.LINE_AA,4)
def ball(img,x,y,roi):
    c3=np.array([x,y,21.3]); p=proj(c3)[0]-np.float32(roi[:2]); rad=21.3*f/((c3-C)@fw)
    cv2.circle(img,(int(p[0]*16),int((p[1]+rad*.5)*16)),int(rad*16),(35,70,38),-1,cv2.LINE_AA,4)
    cv2.circle(img,(int(p[0]*16),int(p[1]*16)),int(rad*16),(195,200,200),-1,cv2.LINE_AA,4)
    cv2.circle(img,(int(p[0]*16),int((p[1]-rad*.2)*16)),int(rad*.72*16),(235,238,238),-1,cv2.LINE_AA,4)
_p=proj(np.array([[a,b,c] for a in(-120,110) for b in(-430,640) for c in(0,60)],float)); _a=np.maximum(np.floor(_p.min(0)),0).astype(int); _b=np.minimum(np.ceil(_p.max(0)),[W,L]).astype(int); ROI=(int(_a[0]),int(_a[1]),int(_b[0]-_a[0]),int(_b[1]-_a[1]))
k=0; stamps=[]
def emit(base,draw,t,moving):
    global k
    im=base.copy(); xs=ROI; N=7 if moving else 1; view=im[xs[1]:xs[1]+xs[3],xs[0]:xs[0]+xs[2]]; acc=np.zeros_like(view)
    for j in range(N):
        s=view.copy(); draw(s,t+exp*((j+.5)/N-.5 if moving else 0),xs); acc+=s
    view[:]=acc/N; im=im+rng.normal(0,3.0,(L,W,1)).astype(np.float32); im=cv2.GaussianBlur(im,(0,0),.7)
    cv2.imwrite(f'{out}/{k:05d}.jpg',np.clip(im,0,255).astype(np.uint8),[cv2.IMWRITE_JPEG_QUALITY,88]); stamps.append(round(t,5)); k+=1
t0=0; sb=bg.copy(); sheet(sb)
for i in range(18): emit(sb,lambda s,t,o:None,t0+i/FPS,False)
t0+=18/FPS; sq=k
for i in range(48): emit(sb,lambda s,t,o:putter(s,0,0,0,o),t0+i/FPS,False)
t0+=48/FPS; truth=[]
for j in range(n):
    face,path=rng.normal(0,1.6),rng.normal(0,2.5); Lb=rng.uniform(150,300); Tb=rng.uniform(.55,.75); Td=rng.uniform(.27,.34); rr=rng.uniform(.8,2.2); addr=rng.normal(0,1); arc=rng.uniform(0,2e-4)
    bx=rng.uniform(-8,8); v=Lb*np.pi/2/Td; st=.85*face+.15*path; vb=1.62*v; hold=.62+rng.uniform(0,1/60); ti=hold+Tb+Td
    def pose(t):
        if t<hold: y=0
        elif t<hold+Tb: y=-Lb*(1-np.cos(np.pi*(t-hold)/Tb))/2
        elif t<ti: y=-Lb*np.cos(np.pi/2*(t-hold-Tb)/Td)
        else: y=260*np.sin(min(np.pi/2,.8*v*(t-ti)/260))
        s=np.clip((t-hold)/(Tb*.6),0,1); s=s*s*(3-2*s)
        return bx*0+np.tan(np.radians(path))*y-arc*y*y, y, face-rr*y/100+(addr-face)*(1-s)
    def bpos(t):
        q=max(0,t-ti); dd=vb*q-250*q*q; return bx+np.sin(np.radians(st))*dd, 21.3+np.cos(np.radians(st))*dd
    def draw(s,t,o): b=bpos(t); ball(s,*b,o); putter(s,*pose(t),o)
    nf=int((ti+.42)*FPS); s0=k
    for i in range(nf): t=i/FPS; draw_t=lambda s,tt,o,b0=t0: draw(s,tt-b0,o); emit(bg,draw_t,t0+t,t>hold-.02)
    truth.append(dict(face=face,path=path,start=st,putterSpeed=v/1000,ballSpeed=vb/1000,backLength=Lb,tempo=Tb/Td,strike=bx,rotation=-rr*Lb/100,first=s0)); t0+=nf/FPS+2.0
json.dump(dict(W=W,H=L,stamps=stamps,square=sq,truth=truth,cam=dict(back=BF,height=HF)),open(f'{out}/meta.json','w'))
print(out,k)
