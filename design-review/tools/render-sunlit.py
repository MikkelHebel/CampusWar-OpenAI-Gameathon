"""Render Sunlit Quad terrain, landmarks, and reusable models in Blender."""
import bpy
import json
import math
import os
import random
import sys
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(__file__))
from sunlit_buildings import BUILDINGS

def linear(c):
    return c/12.92 if c<.04045 else ((c+.055)/1.055)**2.4

def rgb(h):
    return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))

def blend(a,b,t):
    return tuple(x*(1-t)+y*t for x,y in zip(rgb(a) if isinstance(a,str) else a,rgb(b) if isinstance(b,str) else b))

def tint(c,k):
    return tuple(min(1,x*k) for x in (rgb(c) if isinstance(c,str) else c))

class Mesh:
    def __init__(self,name):
        self.name=name
        self.verts=[]; self.faces=[]; self.colors=[]
    def face(self,pts,col):
        self.faces.append(tuple(range(len(self.verts),len(self.verts)+len(pts))))
        self.verts.extend(pts)
        self.colors.extend([col]*len(pts))
    def rect(self,x,y,w,h,z,c):
        self.face([(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],c)
    def box(self,x,y,w,h,bottom,top,col,s=.75):
        a,b,c,d=x-w/2,x+w/2,y-h/2,y+h/2
        p=[(a,c),(b,c),(b,d),(a,d)]
        self.face([(u,v,top) for u,v in p],col)
        for i in range(4):
            u,v=p[i],p[(i+1)%4]
            self.face([(*u,bottom),(*v,bottom),(*v,top),(*u,top)],tint(col,[s,s*.91,s*.85,s*1.08][i]))
    def disk(self,x,y,z,rad,c,n=16,ry=1):
        self.face([(x+math.cos(i*math.tau/n)*rad,y+math.sin(i*math.tau/n)*rad*ry,z) for i in range(n)],c)
    def line(self,p,q,w,c):
        dx,dy=q[0]-p[0],q[1]-p[1]
        length=math.hypot(dx,dy)
        if length==0: return
        a,b=-dy/length*w/2,dx/length*w/2
        self.face([(p[0]+a,p[1]+b,p[2]),(p[0]-a,p[1]-b,p[2]),(q[0]-a,q[1]-b,q[2]),(q[0]+a,q[1]+b,q[2])],c)
    def make(self,scene,mat):
        if not self.faces:return
        data=bpy.data.meshes.new(self.name)
        data.from_pydata(self.verts,[],self.faces)
        color=data.color_attributes.new(name='Paint',type='FLOAT_COLOR',domain='POINT')
        for item,col in zip(color.data,self.colors):
            item.color=(*map(linear,rgb(col) if isinstance(col,str) else col),1)
        obj=bpy.data.objects.new(self.name,data);scene.collection.objects.link(obj)
        data.materials.append(mat)
        return obj

def tree(m,x,y,r,z,c,block):
    m.box(x,y,r*.22,r*.22,z,z+r*.65,'886846')
    if block:
        for dx,dy,s,h in [(-.15,.02,.62,1.05),(.18,.12,.58,1.2),(.02,-.14,.60,1.32),(.02,.08,.62,1.55)]:
            m.box(x+dx*r,y+dy*r,r*s,r*s,z+r*.5,z+r*h,tint(c,1+dx),.76)
    else:
        for i in range(3):
            zz=z+r*(.45+i*.29)
            rr=r*(.56-i*.115)
            for j in range(5):
                a=j*math.tau/5; b=(j+1)*math.tau/5
                m.face([(x+rr*math.cos(a),y+rr*math.sin(a),zz),(x+rr*math.cos(b),y+rr*math.sin(b),zz),(x,y,zz+r*.66)],tint(c,.79+.11*j))

def voxel_figure(m,x,y,bird):
    colors = (['26333c','eee5d0','eca747','f8f2da','b7bdac','f9c552'] if bird else
              ['a9612d','ce873c','2464ba','f0b971','452b26','398cdd'])
    randomizer=random.Random(2+bird)
    units={}
    def oval(cx,cy,cz,rx,ry,rz,paint):
        for i in range(-10,11):
            for j in range(-9,10):
                for k in range(1,20):
                    if ((i-cx)/rx)**2+((j-cy)/ry)**2+((k-cz)/rz)**2<1:
                        units[i,j,k]=paint
    if bird:
        oval(0,0,6,4.7,3.0,4.9,1); oval(-.7,0,12.5,3.3,2.5,4.1,0)
        oval(.05,-1.5,12.3,2.4,1.25,2.0,3); oval(-3.6,-.9,12.6,2.5,1.45,1.14,2)
        oval(1,0,8.8,4.0,3.4,1.12,5); oval(3.7,.5,9,3,1.45,1.55,5)
        oval(3,-1.6,6.2,3.9,2.1,2.4,4); oval(-2.5,-.5,1.8,1.5,2,1.5,2); oval(2,-.5,1.8,1.5,2,1.5,2)
        units[-1,-3,14]=0
    else:
        oval(0,0,6.1,4.7,3.4,4.6,0); oval(0,-1.1,12.6,5.4,3.75,4.6,1)
        for i in (-4,4):
            oval(i,-.7,16.25,2.4,1.8,2.4,0); oval(i,-2,16.3,1.3,1,1.3,3)
            oval(i*.7,-.7,2.1,2.2,2.6,2.4,0); oval(i*1.2,-.3,7.6,2.3,2.3,2.5,1)
        oval(0,-4.1,11.1,3.0,2.5,2.0,3); oval(0,-6.1,11.8,1.3,1.15,1,4)
        oval(0,-.6,8.85,5,4.2,1.12,2); oval(-5,.6,9.1,4,1.3,1.2,5)
        for i in (-2,2):units[i,-5,13]=4; units[i,-5,14]=4
    s=.158
    for (i,j,k),p in sorted(units.items()):
        if all((i+dx,j+dy,k+dz) in units for dx,dy,dz in [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1)]): continue
        m.box(x+i*s,y+j*s,.159,.159,k*s-.158,k*s,tint(colors[p],randomizer.uniform(.88,1.06)),.78)

def beam(m,a,b,width,c):
    vec=Vector(b)-Vector(a); u=vec.normalized().cross(Vector((0,0,1)))
    if u.length<.001: u=vec.normalized().cross(Vector((0,1,0)))
    u=u.normalized()*width/2; v=vec.normalized().cross(u)
    ring=[-u-v,u-v,u+v,-u+v]
    pa=[Vector(a)+q for q in ring]; pb=[Vector(b)+q for q in ring]
    m.face(pa,tint(c,.85)); m.face(pb,c)
    for i in range(4): m.face([pa[i],pa[(i+1)%4],pb[(i+1)%4],pb[i]],tint(c,[.65,.9,1.10,.77][i]))

def golden_gate(m,x,y,theme):
    bright='d95f48' if theme!='frost' else 'cc5450'
    deck=.10
    m.box(x,y,3.9,.32,deck-.16,deck,'343d50',.64)
    for q in [-.19,.19]: beam(m,(x-1.95,y+q,deck+.055),(x+1.95,y+q,deck+.055),.050,bright)
    for dx in [-1.04,1.04]:
        for dy in [-.24,.24]:
            m.box(x+dx,y+dy,.16,.14,-.11,1.56,bright,.69)
            m.box(x+dx,y+dy,.27,.23,-.31,.08,'918c7e')
            m.box(x+dx,y+dy,.20,.18,1.54,1.63,'f7a171')
        for z in [.56,.99,1.40]:
            beam(m,(x+dx,y-.25,z),(x+dx,y+.25,z),.095,bright)
    for dy in [-.23,.23]:
        points=[]
        for i in range(25):
            t=-1.98+i*3.96/24
            c=.59+1.02*(t/1.04)**2 if abs(t)<=1.04 else max(.14,1.61-(abs(t)-1.04)*1.40)
            points.append((x+t,y+dy,c))
        for i,(a,b) in enumerate(zip(points,points[1:])):
            beam(m,a,b,.05,'f69374')
            if i%2==0 and a[2]>.14:
                beam(m,(a[0],a[1],deck),a,.026,'e2836c')

def niagara(m,x,y,theme):
    rng=random.Random(232)
    for i in range(13):
        ang=math.pi*.06+math.pi*.88*i/12
        dx,dy=math.cos(ang)*.94,math.sin(ang)*.68
        top=.79+dy*.13
        m.box(x+dx*1.26,y+dy*1.26,.38,.35,-.23,top,'68867a')
        m.box(x+dx,y+dy,.24,.22,-.12,top+.05,rng.choice(['c6f1ef','9be2e6','e6faf5','73c7d7']),.86)
        for k in range(3):
            m.rect(x+dx*.94+rng.uniform(-.13,.13),y+dy*.89+rng.uniform(-.15,.07),
                   rng.uniform(.09,.27),rng.uniform(.09,.19),.015+k*.022,rng.choice(['abedef','dcf8ee','f5ffff']))
    m.disk(x,y+.18,.005,.84,'6cc2cf',n=18,ry=.66)
    for xoff,yoff in [(-1,.37),(.92,.64),(1.27,.33),(-1.30,-.06)]:
        tree(m,x+xoff,y+yoff,.45,.03,'749e70',True)

def liberty(m,x,y,theme):
    m.disk(x,y,-.24,1.18,'537f98',n=8,ry=.74)
    for w,z,c in [(1.63,-.19,'748778'),(1.43,-.10,'91a785'),(1.22,.03,'a3b087')]:
        m.box(x,y,w,w*.84,z-.29,z,c)
    for w,z,c in [(.83,-.28,'ded3ab'),(.72,-.06,'bdb59b'),(.54,.42,'d8cdb3'),(.66,.52,'ece0c0')]:
        m.box(x,y,w,w,z-.42,z,c)
    seafoam='6eaf9b'
    for k,w in enumerate([.52,.50,.46,.42,.37,.34]):
        z=.50+k*.155
        m.box(x-.04*k/5,y,w,.42-k*.02,z,z+.16,tint(seafoam,1.0+k*.039))
    m.box(x+.02,y,.31,.28,1.48,1.83,'8ccab2')
    m.box(x+.02,y,.36,.30,1.76,1.83,'74af9d')
    for k in range(7):
        angle=math.tau*k/7
        beam(m,(x+.02,y,1.79),(x+.02+math.cos(angle)*.27,y+math.sin(angle)*.24,1.99),.063,'a1d0b0')
    beam(m,(x+.11,y-.02,1.30),(x+.42,y-.025,2.04),.145,'91c4ac')
    m.box(x+.45,y-.025,.13,.13,2.02,2.27,'71aa98')
    m.box(x+.45,y-.025,.16,.16,2.25,2.40,'f2b871')
    beam(m,(x-.13,y-.01,1.33),(x-.33,y-.23,1.02),.13,'81b39e')
    m.box(x-.30,y-.225,.20,.12,.98,1.37,'539282')

def denali(m,x,y):
    for dx,dy,wide,height in [(-.87,.16,1.25,1.65),(.8,.21,1.32,1.9),(0,0,1.7,2.65)]:
        for k in range(13):
            fraction=k/13
            width=wide*(1-fraction)**.86
            z=k*height/13
            m.box(x+dx+.11*fraction,y+dy,width,width*.71,z-.013,z+height/13,
                  ['718087','8e9b98','b5beb4','e9ece0'][min(3,k//3)],.72)
    for dx,dy in [(-1,-.8),(-.6,-.67),(.92,-.65),(1.25,-.54)]:
        tree(m,x+dx,y+dy,.48,0,'577d69',False)

def space_needle(m,x,y):
    for dx,dy in [(0,.26),(-.24,-.15),(.24,-.15)]:
        beam(m,(x+dx,y+dy,.03),(x+dx*.26,y+dy*.26,1.6),.082,'e9d3ae')
    m.box(x,y,.17,.18,.23,1.59,'9ca99e')
    for rad,z,paint in [(.30,1.46,'efe7d3'),(.40,1.57,'58778b'),(.46,1.67,'e7dcbe'),(.33,1.77,'dac098')]:
        m.disk(x,y,z,rad,paint,n=16)
        for side in range(16):
            a=side*math.tau/16
            b=(side+1)*math.tau/16
            p=(x+rad*math.cos(a),y+rad*math.sin(a))
            q=(x+rad*math.cos(b),y+rad*math.sin(b))
            m.face([(*p,z),(*q,z),(*q,z-.11),(*p,z-.11)],tint(paint,.74+.20*side/16))
    m.box(x,y,.047,.047,1.72,2.16,'dedbc9')

def cabin(m,x,y,s,z=0,wall='b8865d',roof='865349'):
    m.box(x,y,s,s*.72,z,z+s*.57,wall)
    for k in range(6):
        m.box(x,y,s*1.12,s*(.81-k*.115),z+s*(.53+.055*k),z+s*(.59+.055*k),roof)
    m.box(x+s*.21,y+s*.11,s*.16,s*.15,z+s*.69,z+s*.94,'8e6558')
    for dx in [-.29,.25]:
        m.box(x+dx*s,y-s*.365,s*.13,.022,z+s*.23,z+s*.38,'f2cd82')

def banff(m,x,y):
    m.box(x,y,1.9,1.0,-.065,.095,'a4ad88')
    for dx,dy,s in [(-.56,.09,.77),(.56,.10,.77),(0,0,1.1)]:
        cabin(m,x+dx,y+dy,s,.09,'a89f8a','576c67')
    for dx,dy in [(-1.08,.47),(.94,.27),(.74,-.48),(-.8,-.56)]:
        tree(m,x+dx,y+dy,.56,.02,'4e7960',False)

def canyon(m,x,y):
    for i in range(14):
        dx=(i-6.5)*.174
        valley=y+.22*math.sin(i*.57)
        m.rect(x+dx,valley,.177,.24,.026,'6dbabd')
        for side in [-1,1]:
            for level in range(5):
                offset=(.145+.088*level+.11*math.sin(i*.55+side)**2)*side
                z=.13*level
                t=['d99564','ca8061','edb082','bd775e','e0a677'][level]
                m.box(x+dx,valley+offset,.177,.19,z-.10,z,tint(t,1-.02*math.sin(i*1.8)))

def rushmore(m,x,y):
    for i in range(7):
        dx=(i-3)*.26
        peak=.75+.29*math.cos(dx*1.9)
        m.box(x+dx,y+.14,.35,.47,-.02,peak,tint('a8a398',1+.07*math.sin(i)))
    for i in range(4):
        dx=(i-1.5)*.365
        z=.50+.08*math.sin(i*2)
        m.box(x+dx,y-.165,.276,.25,z,z+.47,'d6cbbc')
        m.box(x+dx-.02,y-.295,.091,.108,z+.16,z+.31,'c6b6a6')
        for side in [-1,1]:
            m.box(x+dx+side*.07,y-.295,.047,.033,z+.28,z+.325,'958d84')
    for dx in [-.95,.93]:
        tree(m,x+dx,y-.28,.53,0,'5e8464',False)

def gateway(m,x,y):
    m.box(x,y,1.84,.72,-.04,.033,'91af72')
    m.rect(x,y,1.64,.19,.036,'d9ccaa')
    points=[(x+dx,y,.19+1.38*(1-(abs(dx)/.79)**1.60)) for dx in [(-.79+i*.079) for i in range(21)]]
    for i,(a,b) in enumerate(zip(points,points[1:])):
        beam(m,a,b,.15+.13*abs(i-9.5)/9.5,'dce1d8')
    for dx in [-.79,.79]:
        m.box(x+dx,y,.33,.30,.016,.25,'b5b7ab')

def frontenac(m,x,y):
    m.box(x,y,1.56,.83,.01,.67,'a25f4a')
    for dx,dy,h in [(-.62,-.15,.96),(.61,-.16,.85),(-.41,.25,1.07),(.40,.22,1.13),(0,0,1.34)]:
        m.box(x+dx,y+dy,.32,.35,.10,h,'b17457')
        for k in range(6):
            width=.45-k*.061
            m.box(x+dx,y+dy,width,width,h+k*.076,h+(k+1)*.076,'607f71')
        m.box(x+dx,y+dy,.067,.066,h+.44,h+.61,'d49d5c')
    for i in range(9):
        m.box(x+(i-4)*.169,y-.426,.040,.024,.36,.55,'e8c48e')

def pyramid(m,x,y):
    for i in range(9):
        z=i*.087
        width=1.82-.158*i
        m.box(x,y,width,width,z-.027,z+.083,['cec5a3','d3c9a5','c5bd9d'][i%3])
        m.box(x,y-.93+.08*i,.30,.23,z+.018,z+.083,'e4d3ac')
    m.box(x,y,.53,.49,.76,1.10,'bdaf8c')
    m.box(x,y,.61,.55,1.09,1.18,'d6c7a1')
    m.box(x,y-.25,.147,.026,.79,1.00,'7d765f')

def canal(m,x,y):
    m.box(x,y,1.96,.78,-.08,.012,'69896e')
    m.rect(x,y,1.87,.45,.026,'64b2bf')
    for dx in [-.88,-.32,.31,.88]:
        m.box(x+dx,y,.079,.44,.03,.105,'e0dfca')
        for dy in [-.25,.25]:
            m.box(x+dx,y+dy,.16,.12,.014,.16,'b1b6a1')
    m.box(x,y,.43,.16,.048,.115,'6b695d')
    m.box(x+.04,y,.31,.14,.11,.18,'cc664f')
    m.box(x+.16,y,.08,.15,.175,.275,'f6e6ca')

def building(m,x,y,w,d,h,c):
    m.box(x,y,w,d,.018,h,c,.80)
    m.box(x,y,w*.83,d*.77,h,h+.034,tint(c,1.18))
    levels=max(0,int(h/.13)-1)
    for k in range(1,levels+1):
        z=k*.12
        for side in [-1,1]:
            m.box(x+side*w*.23,y-d/2-.003,w*.16,.008,z,z+.045,
                  'c6e4df' if (k+side)%3 else 'ead19e')

def palm(m,x,y,s):
    beam(m,(x,y,0),(x+s*.10,y,s*.71),s*.085,'b19364')
    for k in range(7):
        a=k*math.tau/7
        end=(x+s*(.10+.36*math.cos(a)),y+s*.31*math.sin(a),s*.62)
        beam(m,(x+s*.10,y,s*.75),end,s*.077,'8fa55d' if k%2 else '7a9b5c')

def skyline(m,city):
    x,down=city['position']; y=40-down
    key=city['id']
    rng=random.Random(key)
    distinct={
      'new-york':('acaaa0','697f91',2.32,21),
      'toronto':('88a5a9','8096a8',1.48,13),
      'san-francisco':('d1c0a4','a4aa9d',1.77,13),
      'los-angeles':('d9b68c','919e9a',1.78,14),
      'vancouver':('95afb2','699b9f',1.76,13),
      'chicago':('b89983','7d8b99',1.54,11),
      'seattle':('a79e8d','758fa0',1.18,8),
      'montreal':('a99c8b','7c9b98',1.15,8),
      'new-orleans':('ccac82','81a48d',.80,9),
      'mexico-city':('c9a984','c08369',1.17,11)
    }
    stone,glass,peak,quantity=distinct[key]
    span=1.35 if quantity<12 else 1.63
    m.box(x,y,span,.83,-.035,.023,'b2b39a',.73)
    m.rect(x,y-.19,span,.072,.026,'60727a')
    m.rect(x-.25,y,.072,.82,.028,'60727a')
    for i in range(quantity):
        row=i//6
        col=i%6-2.5
        px=x+col*span*.148
        py=y+.31-row*.25
        if abs(px-x)<.15 and row==0: continue
        height=rng.uniform(.17,peak*.58)*(1-.13*row)
        building(m,px,py,rng.uniform(.11,.21),rng.uniform(.12,.19),height,
                 tint(stone if rng.random()<.45 else glass,rng.uniform(.82,1.13)))
    if key=='toronto':
        m.box(x+.015,y+.28,.098,.098,0,1.98,'e1ddce')
        for rad,z,col in [(.17,1.48,'dfd7c3'),(.23,1.57,'6c9aa0'),(.17,1.66,'e2d8c5')]:
            m.box(x+.015,y+.28,rad*2,rad*1.6,z-.085,z,col)
        m.box(x+.015,y+.28,.033,.033,1.95,2.24,'e5c192')
    elif key=='san-francisco':
        for k in range(14):
            w=.42-k*.026
            m.box(x,y+.28,w,w,.13*k,.13*(k+1),'dedcc9')
        m.box(x,y+.28,.029,.029,1.80,2.02,'f6dfad')
    else:
        building(m,x,y+.28,.37,.29,peak*.73,glass)
        building(m,x,y+.28,.265,.205,peak*.94,stone)
        m.box(x,y+.28,.12,.12,peak*.94,peak*1.06,tint(stone,1.18))
        if key in ['new-york','chicago']:
            for off in ([-.051,.051] if key=='chicago' else [0]):
                m.box(x+off,y+.28,.027,.027,peak*1.03,peak*1.21,'e8d3a8')
    if key in ['vancouver','los-angeles','new-orleans']:
        for sign in [-1,1]:
            if key in ['los-angeles','new-orleans']:
                palm(m,x+sign*span*.53,y-.17,.39)
            else:
                tree(m,x+sign*span*.53,y-.17,.40,.025,'699467',False)
    if key in ['new-york','toronto','san-francisco','los-angeles','vancouver']:
        m.verts=[(x+(px-x)*1.35,y+(py-y)*1.18,z*1.29) for px,py,z in m.verts]

def windmill(m,x,y,scale):
    beam(m,(x,y,0),(x,y,scale*.9),scale*.078,'c0ad86')
    for k in range(4):
        a=k*math.pi/2+.38
        beam(m,(x,y-.015,scale*.79),(x+math.cos(a)*scale*.36,y-.035,scale*(.79+math.sin(a)*.36)),scale*.059,'e1c9a0')

def cactus(m,x,y,s):
    m.box(x,y,s*.13,s*.12,0,s,'64916a')
    for sign in [-1,1]:
        m.box(x+sign*s*.12,y,s*.19,s*.12,s*(.44+sign*.088),s*(.55+sign*.088),'739b70')
        m.box(x+sign*s*.22,y,s*.098,s*.105,s*(.44+sign*.088),s*(.72+sign*.088),'81a571')

def oak(m,x,y,s,paint):
    m.box(x,y,s*.12,s*.12,0,s*.70,'8d644b')
    for dx,dy,f,z in [(-.20,-.13,.57,.48),(.22,.02,.65,.52),(.06,.20,.62,.57),(0,-.06,.63,.69)]:
        m.box(x+dx*s,y+dy*s,s*f,s*f*.81,s*z,s*(z+.30),tint(paint,1+dx*.32))

def render_scene(name,resolution):
    scene=bpy.data.scenes.new(name)
    bpy.context.window.scene=scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=8
    scene.view_settings.view_transform='Standard'
    scene.render.resolution_x,scene.render.resolution_y=resolution
    scene.render.image_settings.file_format='PNG'
    scene.render.image_settings.color_mode='RGBA'
    return scene

def camera(scene,target,tilt,width):
    cam=bpy.data.objects.new('Camera',bpy.data.cameras.new('Orthographic'))
    scene.collection.objects.link(cam)
    focus=Vector(target)
    cam.location=focus+Vector((0,-math.sqrt(1-tilt*tilt)*90,tilt*90))
    cam.rotation_euler=(focus-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.type='ORTHO'
    cam.data.ortho_scale=width
    scene.camera=cam
    bpy.context.view_layer.update()
    return cam

def render(scene,path):
    bpy.context.window.scene=scene
    scene.render.filepath=path
    bpy.ops.render.render(write_still=True)

def relief(edition,scene,material):
    width,height=edition['width'],edition['height']
    sx,sy=64/width,40/height
    land={(x,y) for y,bounds in enumerate(edition['rows']) for a,b in zip(bounds[::2],bounds[1::2]) for x in range(a,b)}
    water=Mesh('Pacific, Atlantic and Great Lakes')
    coast=Mesh('Layered rock and coastal foam')
    ground=Mesh('Biome tiles and ground materials')
    assets=Mesh('Region props and settlement details')
    rng=random.Random(75313)

    def sea_color(x,y):
        wiggle=.052*math.sin(x*.31+y*.48)+.026*math.sin(y*.95-x*.76)
        north=.22+.28*math.exp(-((x-25)**2+(y-23)**2)/430)
        return blend('256583','74b8c7',north+wiggle)

    for y in range(-12,54,2):
        for x in range(-12,82,2):
            pts=[(x,y),(x+2,y),(x+2,y+2),(x,y+2)]
            water.face([(a,b,-1.33) for a,b in pts],sea_color(x+1,y+1))
            water.colors[-4:]=[sea_color(a,b) for a,b in pts]
    for _ in range(2650):
        x,y=rng.uniform(-4,67),rng.uniform(-1,42)
        if (math.floor(x/sx),math.floor((40-y)/sy)) in land: continue
        water.rect(x,y,rng.uniform(.11,.76),rng.uniform(.018,.040),-1.32,
                   blend(sea_color(x,y),'8dcad0',rng.uniform(.11,.34)))

    def biome(x,y):
        polar=.95-y/29+.30*math.sin(x*.121-y*.18)
        mountain=.96*math.exp(-((x-(16+.22*y))**2)/18)+.16*math.sin(y*.64-x*.42)
        south=smooth((y-22)/9)*smooth((27-x)/13)
        humid=smooth((x-26)/20)
        c=blend('91ac63','9fba68',humid)
        c=blend(c,'b0c4a2',smooth((polar-.35)*2)*.55)
        c=blend(c,'7b947d',smooth((mountain-.36)*1.65)*.69)
        c=blend(c,'c5a86b',south*.92)
        c=blend(c,'7ea66e',smooth((y-29)/8)*.48)
        return c, mountain, south, polar

    for col,row in sorted(land,key=lambda cell:(cell[1],cell[0])):
        x=(col+.5)*sx
        down=(row+.5)*sy
        y=40-down
        base,mountain,arid,polar=biome(x,down)
        variation=1+.045*math.sin(x*1.41+down*.72)+.029*math.sin(x*4.72-down*3.33)
        base=tint(base,variation+rng.uniform(-.025,.025))
        ground.rect(x,y,sx*.999,sy*.999,0,base)
        exposed=[(dx,dy) for dx,dy in [(-1,0),(1,0),(0,-1),(0,1)] if (col+dx,row+dy) not in land]
        if exposed:
            crag=.76+.24*math.sin(x*.811+down*.519)+rng.uniform(-.08,.08)
            for step in range(4):
                height_cut=-(4-step)*crag/4
                w=.70+step*.099
                shell=blend('756056','ac8566',step/3)
                coast.box(x,y,sx*w,sy*w,height_cut,height_cut+crag/4,shell,.74)
            for dx,dy in exposed:
                coast.rect(x+dx*sx*.59,y-dy*sy*.59,sx*.68,sy*.64,-1.30,
                           blend(sea_color(x,y),'a4d4ca',.52))
        # Props are spaced in art units, so their density stays close across editions.
        r=rng.random()
        relief_strength=sx*sy
        if r<.69*relief_strength:
            if arid>.44:
                cactus(assets,x,y,rng.uniform(.25,.49))
            elif mountain>.48 or polar>.55:
                tree(assets,x,y,rng.uniform(.35,.60),.005,'6a8c75',False)
            elif down>27 and (exposed or x>33):
                palm(assets,x,y,rng.uniform(.29,.49))
            else:
                oak(assets,x,y,rng.uniform(.30,.57),rng.choice(['76965c','688d5a','b39a58','8ba15c']))
        elif r<.99*relief_strength and mountain<.41 and polar<.49:
            if rng.random()<.26:
                windmill(assets,x,y,.61)
            elif rng.random()<.52:
                small_building = rng.choice(['townhouse','townhouse','rail-depot','factory','campus-hall','observatory'])
                BUILDINGS[small_building](assets,x,y,.21)
            else:
                for i in range(4):
                    ground.rect(x+(i-1.5)*.055,y,.027,.22,.008,tint(base,1.2))

    if "islands" in edition:
        for band, is_ice in [("islands", False), ("ice", True)]:
            cells={(col,row) for row,bounds in enumerate(edition[band])
                   for left,right in zip(bounds[::2],bounds[1::2]) for col in range(left,right)}
            for row, bounds in enumerate(edition[band]):
                y = 40 - (row + .5) * sy
                for left, right in zip(bounds[::2], bounds[1::2]):
                    for col in range(left, right):
                        x = (col + .5) * sx
                        if is_ice:
                            depth=sum((col+dx,row+dy) in cells for dx,dy in [(-3,0),(0,-3),(3,0),(0,3)])/4
                            snowdrift=.5+.5*math.sin(x*1.4+y*2.1+2*math.sin(y*.61))
                            surface=blend('8fa8ad','e6f0e7',depth*(.79+.19*snowdrift))
                            slope=-.22+depth*(.10+.02*snowdrift)
                        else:
                            surface='acb5a2' if row < height*.24 else '8bac78'
                            slope=-.49
                        shade = 1 + .045 * math.sin(x*.97+y*1.7) + .03 * math.cos(x*.26-y*2.1)
                        ground.box(x,y,sx*.995,sy*.995,-1.25,slope,tint(surface,shade),.71)
    else:
        for x,y,rx,ry in [(56,33,4.5,3.5),(48,9,2.2,.55),(52,7.9,1.05,.43),(55.4,8.9,1.4,.49)]:
            for ix in range(int((x-rx)*4),int((x+rx)*4)+1):
                for iy in range(int((y-ry)*4),int((y+ry)*4)+1):
                    px,py=ix/4,iy/4
                    if ((px-x)/rx)**2+((py-y)/ry)**2>.98: continue
                    ground.box(px,py,.252,.252,-1.28,-.91,
                              tint('a6b5a0' if y>20 else '8da574',rng.uniform(.88,1.06)))
    mascots=[] if "islands" in edition else [(6.6,13.0,False),(58.4,17.5,True)]
    for x,y,bird in mascots:
        for i in range(4):
            ground.box(x,y,2.3+i*.32,1.75+i*.19,-1.56+i*.38,-1.18+i*.38,
                       ['776753','8d6d52','a0835c','99af62'][i])
        voxel_figure(assets,x,y,bird)
        for sign in [-1,1]:
            oak(assets,x+sign*1.2,y+.39,.82,'8f9c61')
    for group in [water,coast,ground,assets]:
        group.make(scene,material)

def smooth(t):
    t=max(0,min(1,t))
    return t*t*(3-2*t)

def main():
    manifest,assets_dir,blend_file,metadata=sys.argv[sys.argv.index('--')+1:]
    data=json.load(open(manifest))
    os.makedirs(assets_dir,exist_ok=True)
    material=bpy.data.materials.new('Sunlit painted voxel surfaces')
    material.use_nodes=True
    nodes=material.node_tree.nodes
    nodes.clear()
    out=nodes.new('ShaderNodeOutputMaterial')
    attr=nodes.new('ShaderNodeVertexColor')
    attr.layer_name='Paint'
    em=nodes.new('ShaderNodeEmission')
    material.node_tree.links.new(attr.outputs['Color'],em.inputs['Color'])
    material.node_tree.links.new(em.outputs['Emission'],out.inputs['Surface'])
    default=bpy.context.scene
    full=(2880,1680)
    center=(30.7,19.6,0)
    tilt=.85
    scale=68.3
    models=dict(zip([point['id'] for point in data['landmarks']],
         [denali,space_needle,banff,golden_gate,canyon,rushmore,gateway,niagara,frontenac,liberty,pyramid,canal]))
    layout=render_scene('Landmarks and city overlay',full)
    layout.render.film_transparent=True
    asset_objects=[]
    for landmark in data['landmarks']:
        x,row=landmark.get('modelPosition',landmark['position'])
        y=40-row
        geometry=Mesh(landmark['name'])
        models[landmark['id']](geometry,x,y,'sunlit') if landmark['id'] in ['golden-gate','niagara','liberty'] else models[landmark['id']](geometry,x,y)
        obj=geometry.make(layout,material)
        asset_objects.append(obj)
        if data.get('geographic'):
            sprite=render_scene('Map sprite | '+landmark['name'],(240,240))
            sprite.render.film_transparent=True
            sprite.collection.objects.link(obj)
            bounds=[Vector(point) for point in obj.bound_box]
            focus=sum(bounds,Vector())/len(bounds)
            cam=camera(sprite,focus,.66,1)
            local=[cam.rotation_euler.to_matrix().transposed() @ (point-focus) for point in bounds]
            cam.data.ortho_scale=2.22*max(max(abs(point.x),abs(point.y)) for point in local)
            render(sprite,os.path.join(assets_dir,'map-'+landmark['id']+'.png'))
    for city in data['cities']:
        geometry=Mesh(city['name']+' skyline')
        skyline(geometry,city)
        asset_objects.append(geometry.make(layout,material))
    cam=camera(layout,center,tilt,scale)
    render(layout,os.path.join(assets_dir,'asset-overlay.png'))
    if data.get('geographic'):
        city_layout=render_scene('City skyline overlay',full)
        city_layout.render.film_transparent=True
        for obj in asset_objects[len(data['landmarks']):]:
            city_layout.collection.objects.link(obj)
        camera(city_layout,center,tilt,scale)
        render(city_layout,os.path.join(assets_dir,'city-overlay.png'))

    def project(x,y,z=0):
        pt=world_to_camera_view(layout,cam,Vector((x,y,z)))
        return [round(pt.x*full[0],5),round((1-pt.y)*full[1],5)]

    artifact_points={}
    artifact_anchors={}
    point_heights=[2.7,2.18,1.1,1.65,.70,1.1,1.65,.80,1.95,2.45,1.20,.28]
    for landmark,z in zip(data['landmarks'],point_heights):
        x,row=landmark.get('modelPosition',landmark['position'])
        artifact_points[landmark['id']]=project(x,40-row,z)
        artifact_anchors[landmark['id']]=project(x,40-row)
    coords={'width':full[0],'height':full[1],'origin':project(0,40),'right':project(64,40),
            'bottom':project(0,0),'pins':artifact_points}
    if data.get('geographic'):
        coords['anchors']=artifact_anchors
    with open(metadata,'w') as output:
        output.write('window.sunlitProjection = '+json.dumps(coords,indent=2)+';\n')

    for edition,board in data['editions'].items():
        scene=render_scene('Sunlit Quad | '+edition+' tiles',full)
        relief(board,scene,material)
        camera(scene,center,tilt,scale)
        render(scene,os.path.join(assets_dir,'terrain-'+edition+'.png'))
        for obj in asset_objects:
            scene.collection.objects.link(obj)

    closeups=[] if data.get('geographic') else zip(data['landmarks']+data['cities'],asset_objects)
    for place,obj in closeups:
        close=render_scene('Model | '+place['name'],(620,400))
        close.collection.objects.link(obj)
        x,row=place['position']
        y=40-row
        ground=Mesh('Display plinth | '+place['name'])
        ground.box(x,y,4.45,3.12,-.36,-.08,'8ead78',.80)
        water_width,water_depth=(18,16) if place['id']=='new-york' else (12,9)
        ground.rect(x,y,water_width,water_depth,-.43,'70a4b6')
        ground.make(close,material)
        large_city=place['id'] in ['new-york','toronto','san-francisco','los-angeles','vancouver']
        focus_z={'new-york':1.20,'denali':.96}.get(place['id'],1.02 if large_city else .57)
        framing=6.9 if place['id']=='new-york' else 6.0 if large_city or place['id']=='golden-gate' else 4.95
        camera(close,(x,y,focus_z),.66,framing)
        render(close,os.path.join(assets_dir,place['id']+'.png'))

    for building in ([] if data.get('geographic') else data['buildings']):
        key=building['id']
        name=building['name']
        close=render_scene('Kit | '+name,(620,400))
        model=Mesh(name)
        BUILDINGS[key](model,0,0)
        obj=model.make(close,material)
        plinth=Mesh('Display plinth | '+name)
        plinth.box(0,0,3.85,2.85,-.36,-.025,'8ead78',.80)
        plinth.rect(0,0,12,9,-.43,'70a4b6')
        plinth.make(close,material)
        camera(close,(0,0,.57),.64,4.65)
        render(close,os.path.join(assets_dir,key+'.png'))
        if key=='fort':
            token=render_scene('Kit | Fort map token',(240,240))
            token.render.film_transparent=True
            token.collection.objects.link(obj)
            camera(token,(0,0,.30),.70,2.85)
            render(token,os.path.join(assets_dir,'fort-token.png'))

    bpy.context.window.scene=bpy.data.scenes['Sunlit Quad | '+next(iter(data['editions']))+' tiles']
    bpy.data.scenes.remove(default)
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type=='VIEW_3D':
                space=area.spaces.active
                space.region_3d.view_perspective='CAMERA'
                space.shading.color_type='VERTEX'
                space.shading.light='FLAT'
                space.overlay.show_overlays=False
    for scene in bpy.data.scenes:
        stem=os.path.basename(scene.render.filepath)
        scene.render.filepath='//sunlit-renders/'+stem
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=blend_file,compress=True)

if __name__=='__main__':
    main()
