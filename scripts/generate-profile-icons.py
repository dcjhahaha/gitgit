"""Original outline icons for the reference-inspired profile page."""
from pathlib import Path
from PIL import Image, ImageDraw
import math
ROOT=Path(__file__).resolve().parents[1]/'miniprogram/assets/profile'
ROOT.mkdir(parents=True,exist_ok=True)
S=4
def render(kind):
    im=Image.new('RGBA',(96*S,96*S))
    d=ImageDraw.Draw(im)
    ink='#292929' if kind in ('payment','waiting','service','finish','refund','settings') else '#777777'
    gold='#efbd12'
    def pts(p):return [(int(x*S),int(y*S)) for x,y in p]
    def box(b):return tuple(int(x*S) for x in b)
    def line(p,color=ink,w=5):d.line(pts(p),fill=color,width=w*S,joint='curve')
    def rect(b,color=ink,r=6,w=5):d.rounded_rectangle(box(b),radius=r*S,outline=color,width=w*S)
    def ellipse(b,color=ink,w=5,fill=None):d.ellipse(box(b),outline=color,width=w*S,fill=fill)
    def arc(b,a,z,color=ink,w=5):d.arc(box(b),a,z,fill=color,width=w*S)
    if kind=='avatar':
        d.rounded_rectangle(box((0,0,96,96)),radius=20*S,fill='#d8d9dc')
        ellipse((31,18,65,52),color='#ededeb',fill='#ededeb',w=0)
        d.ellipse(box((15,60,81,105)),fill='#ededeb')
    elif kind=='payment':
        rect((13,23,82,77));line([(15,33),(78,33)])
        rect((61,47,87,62),gold,4,4)
    elif kind=='waiting':
        line([(16,34),(26,16),(70,16),(80,34),(80,80),(16,80),(16,34),(80,34)])
        line([(48,17),(48,32)],gold)
    elif kind=='service':
        arc((12,15,54,57),145,305);arc((42,15,84,57),235,395)
        line([(15,48),(48,82),(81,48)])
        line([(28,33),(43,48),(53,38),(68,47),(52,64),(42,54)],gold,5)
    elif kind=='finish':
        line([(25,15),(62,15),(79,34),(79,81),(25,81),(25,15)])
        line([(61,16),(61,36),(77,36)])
        line([(19,74),(26,57),(48,35),(59,46),(36,69),(19,74)],gold)
    elif kind=='refund':
        arc((15,15,81,81),25,325);line([(72,18),(80,19),(79,35)])
        line([(35,29),(48,47),(61,29)],gold)
        line([(35,48),(61,48)],gold);line([(35,58),(61,58)],gold);line([(48,45),(48,73)],gold)
    elif kind=='settings':
        p=[]
        for i in range(32):
            a=i*math.pi/16;r=35 if i%4 in (0,1) else 28
            p.append((48+math.cos(a)*r,48+math.sin(a)*r))
        line(p+[p[0]],w=4);ellipse((34,34,62,62),w=4)
    elif kind=='support':
        arc((18,14,78,77),180,360);rect((13,44,28,72),r=5);rect((68,44,83,72),r=5)
        line([(75,72),(68,84),(51,84)]);ellipse((44,78,54,88),fill=ink,w=1)
    elif kind in ('coupon','tickets'):
        rect((13,25,83,73),r=7);line([(35,37),(63,37)]);line([(35,51),(63,51)])
        if kind=='tickets':line([(24,17),(75,17),(88,28)])
    elif kind=='member':
        line([(17,27),(32,75),(64,75),(79,27),(60,43),(48,17),(36,43),(17,27)])
        line([(30,84),(66,84)])
    elif kind=='ranking':
        p=[]
        for i in range(10):
            a=-math.pi/2+i*math.pi/5;r=36 if i%2==0 else 17
            p.append((48+math.cos(a)*r,48+math.sin(a)*r))
        line(p+[p[0]])
    elif kind=='gift':
        rect((18,43,78,81),r=2);rect((12,32,84,45),r=3)
        ellipse((26,13,49,32),w=4);ellipse((48,13,71,32),w=4);line([(48,32),(48,81)])
    elif kind=='recruit':
        line([(27,20),(69,20),(85,40),(48,80),(11,40),(27,20)])
        line([(31,36),(65,36)])
    elif kind=='feedback':
        line([(20,71),(27,49),(64,13),(79,29),(42,65),(20,71)])
        line([(56,22),(71,37)]);line([(20,82),(79,82)])
    im.resize((96,96),Image.Resampling.LANCZOS).save(ROOT/(kind+'.png'))
for kind in ('avatar','settings','payment','waiting','service','finish','refund','support','coupon','tickets','member','ranking','gift','recruit','feedback'):
    render(kind)
print('Generated 15 original profile icons.')

