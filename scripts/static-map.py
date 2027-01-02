# Draws the fixed street map pictures for the website home (public/brand/mapa-*.webp).
# Usage: python3 scripts/static-map.py "Casa Aji" public/brand ; python3 scripts/static-map.py Mirchi public/brand/mirchi
import math, io, sys, urllib.request, numpy as np
from PIL import Image, ImageOps, ImageDraw, ImageFont, ImageFilter
name, out = sys.argv[1], sys.argv[2]
ME=(-33.37362,-70.51818); z=17; W,H=2400,1500
n=2**z
def f(la,lo): return ((lo+180)/360*n*256,(1-math.log(math.tan(math.radians(la))+1/math.cos(math.radians(la)))/math.pi)/2*n*256)
cx,cy=f(*ME); x0,y0=cx-W/2,cy-H/2
def px(la,lo): x,y=f(la,lo); return x-x0,y-y0
if not __import__("os").path.exists("big.png"):
  img=Image.new("RGB",(W,H))
  for tx in range(int(x0//256),int((x0+W)//256)+1):
    for ty in range(int(y0//256),int((y0+H)//256)+1):
      req=urllib.request.Request(f"https://tile.openstreetmap.org/{z}/{tx}/{ty}.png",headers={"User-Agent":"restaurant-site-map/1.0"})
      img.paste(Image.open(io.BytesIO(urllib.request.urlopen(req).read())).convert("RGB"),(int(tx*256-x0),int(ty*256-y0)))
  img.save("big.png")
src=Image.open("big.png").convert("RGB"); base=src.convert("L")
a=np.asarray(src).astype(int); R,G,B=a[...,0],a[...,1],a[...,2]
near=lambda c,t:(abs(R-c[0])<t)&(abs(G-c[1])<t)&(abs(B-c[2])<t)
clean=lambda m: np.asarray(Image.fromarray((m*255).astype("uint8")).filter(ImageFilter.MedianFilter(3)))>128
MAJ=clean(near((252,214,164),22)|near((249,178,156),22)|near((232,146,162),28)); SEC=clean(near((247,250,191),14))
def roads(img,cm,cs): x=np.asarray(img).copy(); x[MAJ]=cm; x[SEC]=cs; return Image.fromarray(x)
dark=roads(ImageOps.colorize(ImageOps.autocontrast(ImageOps.invert(base),cutoff=1),"#0b0b0b","#8a8a8a"),(214,160,0),(31,143,78))
light=roads(ImageOps.colorize(ImageOps.autocontrast(base,cutoff=1),"#909090","#f6f6f4"),(255,196,0),(46,170,96))
BF="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
big=ImageFont.truetype(BF,40); mid=ImageFont.truetype(BF,28); sm=ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",18)
LAND=[("McDonald's",-33.373646,-70.5188727,"#ffc400","left"),("Sodimac",-33.3718798,-70.5170720,"#1f8f4e","right")]
def draw(img,txt2,chip2):
  d=ImageDraw.Draw(img,"RGBA")
  for lab,la,lo,col,side in LAND:
    x,y=px(la,lo); d.ellipse((x-15,y-15,x+15,y+15),fill=col,outline=chip2,width=5)
    tw=d.textlength(lab,font=mid); bx=x+26 if side=="right" else x-26-tw-28; by=y-24
    d.rounded_rectangle((bx,by,bx+tw+28,by+48),12,fill=chip2); d.text((bx+14,by+7),lab,font=mid,fill=txt2)
  x,y=px(*ME); r=36
  d.ellipse((x-26,y-7,x+26,y+9),fill=(0,0,0,90))
  d.polygon([(x-r*0.86,y-r*1.9),(x+r*0.86,y-r*1.9),(x,y)],fill="#e5322d"); d.ellipse((x-r,y-r*2.9,x+r,y-r*0.9),fill="#e5322d")
  d.ellipse((x-13,y-r*1.9-13,x+13,y-r*1.9+13),fill="white")
  tw=d.textlength(name,font=big); bx=x+r+16; by=y-r*1.9-33
  d.rounded_rectangle((bx,by,bx+tw+36,by+66),16,fill="#e5322d"); d.text((bx+18,by+9),name,font=big,fill="white")
  return img
draw(dark,"white",(0,0,0,230)).save(f"{out}/mapa-oscuro.webp",quality=80)
draw(light,"black",(255,255,255,240)).save(f"{out}/mapa-claro.webp",quality=82)
