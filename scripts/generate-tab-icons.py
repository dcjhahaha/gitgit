"""Generate original solid navigation icons; Pillow, transparent 81px PNGs."""
from pathlib import Path
from PIL import Image, ImageDraw

destination = Path(__file__).resolve().parents[1] / 'miniprogram' / 'assets'
destination.mkdir(exist_ok=True)
scale = 4
def box(values):
    return tuple(round(x * scale) for x in values)

for kind in ('home', 'categories', 'crew', 'messages', 'me'):
    for active in (False, True):
        ink = '#f4b518' if active else '#85868e'
        image = Image.new('RGBA', (81 * scale, 81 * scale))
        draw = ImageDraw.Draw(image)
        def poly(points, fill=ink):
            draw.polygon([box(p) for p in points], fill=fill)
        def rounded(rect, radius=7, fill=ink):
            draw.rounded_rectangle(box(rect), radius=radius*scale, fill=fill)
        if kind == 'home':
            poly([(13,34),(15,28),(34,12),(40,9),(47,12),(67,29),(68,35)])
            rounded((13,29,68,70),15)
            rounded((29,51,53,57),3,fill=(0,0,0,0))
        elif kind == 'categories':
            for rect in [(12,12,36,36),(12,44,36,68),(44,44,68,68)]:
                rounded(rect,7)
            poly([(54,10),(70,25),(57,39),(43,25)])
        elif kind == 'crew':
            for mirror in (False,True):
                def pts(points):
                    return [(81-x,y) if mirror else (x,y) for x,y in points]
                poly(pts([(13,10),(25,13),(57,48),(49,56),(16,24)]))
                poly(pts([(42,51),(47,46),(67,62),(62,68)]))
                poly(pts([(53,59),(59,53),(72,66),(66,72)]))
        elif kind == 'messages':
            draw.ellipse(box((34,7,47,20)),fill=ink)
            draw.ellipse(box((19,17,62,60)),fill=ink)
            rounded((19,37,62,57),4)
            poly([(20,43),(12,59),(69,59),(61,43)])
            rounded((10,58,71,64),3)
            draw.ellipse(box((33,63,49,75)),fill=ink)
            draw.rectangle(box((25,62,56,66)),fill=(0,0,0,0))
        else:
            draw.ellipse(box((26,9,55,38)),fill='#403d32' if active else ink)
            rounded((13,44,68,71),14)
            draw.ellipse(box((24,35,57,48)),fill=(0,0,0,0))
        image.resize((81,81),Image.Resampling.LANCZOS).save(destination/f'tab-{kind}{"-active" if active else ""}.png')
print('Generated ten navigation icons.')
