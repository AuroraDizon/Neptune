"""Neptunia's logo: an antique typewriter before the planet Neptune: black enamel with gold lines, nickel, glass keys, the
open fan of typebars, ribbon spools and a return lever. Used by tools/emblem.py, whose metal this is made of."""
import numpy as np
from PIL import Image, ImageFilter
from emblem import K, N, box, draw, flat, larger, metal, pic, put, size, soft_
A=np.array
ENAMEL=(A([.010,.014,.028]),A([.10,.125,.195]),A([.80,.90,1.0]));NICKEL=(A([.10,.14,.22]),A([.62,.72,.84]),A([1,1,1]))
GOLD=(A([.28,.16,.04]),A([.86,.66,.30]),A([1,.95,.74]));CREAM=(A([.40,.35,.28]),A([1.0,.96,.87]),A([1,.99,.95]));RUBBER=(A([.01,.012,.02]),A([.16,.18,.23]),A([.62,.68,.78]));INKY=(A([.02,.03,.08]),A([.10,.14,.26]),A([.3,.4,.6]))
P=lambda d,pts:d.polygon([(x*K,y*K) for x,y in pts],fill=255)
def rnd(f,r=9):m=draw(f);return np.clip((soft_(m,r*K)-.5)*6+.5,0,1)
def el(d,x,y,rx,ry=None):ry=ry or rx;d.ellipse([(x-rx)*K,(y-ry)*K,(x+rx)*K,(y+ry)*K],fill=255)
def ln(d,pts,w):
    d.line([(x*K,y*K) for x,y in pts],fill=255,width=int(w*K),joint='curve')
    for x,y in pts:el(d,x,y,w/2)
def rows(big):
    return [(654,4,38,300),(734,4,38,336)] if big else [(620,9,20.5,404),(662,10,20.5,462),(706,9,20.5,452)]
def keys(big,s=1.0):
    def f(d):
        for y,n,r,w in rows(big):
            for i in range(n):el(d,512-w/2+w*i/(n-1),y,r*s)
    return f
def machine(big=False):
    o=Image.new('RGBA',(N,N));L=[]
    def add(f,edge,pal,dark=.6,off=(0,5),**k):
        nonlocal o;m=f if isinstance(f,np.ndarray) else draw(f);o=put(o,metal(m,edge,pal=pal,**k),dark,off)
    # the page, and the plate it leans on
    add(rnd(lambda d:P(d,[(338,318),(686,318),(704,410),(320,410)])),12,ENAMEL)
    add(rnd(lambda d:P(d,[(398,176),(626,170),(632,420),(392,420)]),5),7,CREAM,bright=.20)
    def txt(d):
        for y,x0,x1 in ((226,432,590),(262,432,566),(298,432,594),(334,432,520)) if not big else ((246,430,594),(318,430,560)):box(d,x0,y,x1,y+(11 if not big else 28),5)
    add(txt,4,INKY,0)
    # the carriage: lever, knobs, roller, rail
    add(lambda d:ln(d,[(300,426),(236,392),(206,330)],17 if not big else 24),9,NICKEL);add(lambda d:el(d,206,326,17 if not big else 22),12,NICKEL)
    add(lambda d:(box(d,226,386,268,458,13),box(d,756,386,798,458,13)),14,ENAMEL);add(lambda d:(box(d,266,392,284,452,5),box(d,740,392,758,452,5)),8,NICKEL)
    add(lambda d:box(d,284,384,740,456,14),32,RUBBER,.5)
    add(lambda d:box(d,262,452,762,476,7),11,NICKEL,.8,(0,7),sheen=.15)
    if not big:add(lambda d:[box(d,x,457,x+3,466,1) for x in range(300,728,14)],2,INKY,0)
    # the body: two shoulders, and between them the open fan of typebars
    add(rnd(lambda d:P(d,[(286,474),(738,474),(764,612),(260,612)]),8),16,ENAMEL,.7)
    def hole(d):d.pieslice([(512-158)*K,(606-124)*K,(512+158)*K,(606+124)*K],180,360,fill=255)
    h=draw(hole)*(0 if big else 1);a=flat(o).copy();hh=flat(size(pic(h),N));a[...,:3]*=(1-.92*hh)[...,None];o=pic(a)
    if not big:
        def bars(d):
            for t in np.linspace(188,352,21):
                c,s=np.cos(np.radians(t)),np.sin(np.radians(t));d.line([((512+52*c)*K,(604+40*s)*K),((512+146*c)*K,(604+113*s)*K)],fill=255,width=int(6.5*K))
        add(bars,4,NICKEL,.5,(0,3));add(lambda d:d.arc([(512-160)*K,(606-126)*K,(512+160)*K,(606+126)*K],180,360,fill=255,width=9*K),5,NICKEL,.4)
        add(lambda d:d.pieslice([(512-56)*K,(604-44)*K,(512+56)*K,(604+44)*K],180,360,fill=255),12,ENAMEL)
    else:add(lambda d:d.pieslice([(512-120)*K,(590-84)*K,(512+120)*K,(590+84)*K],180,360,fill=255),14,NICKEL,.3)
    # ribbon spools on the shoulders
    if not big:add(lambda d:(el(d,322,492,50,19),el(d,702,492,50,19)),13,NICKEL,.7);add(lambda d:(el(d,322,488,30,10),el(d,702,488,30,10)),8,ENAMEL,0)
    # the front, in a wide black frame on feet
    add(lambda d:(box(d,228,772,292,806,10),box(d,732,772,796,806,10)),12,RUBBER)
    add(rnd(lambda d:P(d,[(252,592),(772,592),(810,790),(214,790)]),10),18,ENAMEL,.8,(0,-3))
    if not big:
        add(lambda d:d.line([(x*K,y*K) for x,y in ((270,602),(754,602),(789,776),(235,776),(270,602))],fill=255,width=int(4*K),joint='curve'),2,GOLD,0,bright=.1)
        add(lambda d:[d.line([(x*K,y*K) for x,y in q],fill=255,width=int(3.4*K)) for q in (((302,520),(288,582)),((722,520),(736,582)),((302,520),(342,520)),((722,520),(682,520)))],2,GOLD,0,bright=.1)
    add(keys(big),8 if not big else 11,NICKEL,.9,(0,8),bright=.08);add(keys(big,.70),7,CREAM,0,bright=.02)
    if not big:add(lambda d:box(d,372,742,652,764,10),11,NICKEL if big else (A([.16,.07,.03]),A([.50,.29,.17]),A([1,.84,.68])),.9,(0,6))
    return o
def stage(pl,t):                                 # faint light round it, so black stands out from the night side
    a=t.getchannel('A').filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.GaussianBlur(16));b=pl.getchannel('A')
    g=Image.new('RGBA',(N,N),(120,178,255,0));g.putalpha(a.point(lambda v:int(v*.50)));y,x=np.mgrid[0:N,0:N];cl=(np.hypot(x-512,y-512)<404)
    ga=np.asarray(g).copy();ga[...,3]=ga[...,3]*cl;return put(Image.alpha_composite(pl,Image.fromarray(ga)),t,.55,(6,12))
def dawn(pl):                                    # some blue light on the night side
    a=flat(pl).copy();y,x=np.mgrid[0:N,0:N];u,v=(x-512)/404,(y-512)/404;q=np.hypot(u,v);z=np.sqrt(np.clip(1-q*q,0,1));inside=np.clip((1-q)*404,0,1)
    l=a[...,:3].max(-1);want=np.clip(.30+.26*z-.10*(u+v),.0,.62)*np.clip(z*2.2,0,1);more=np.clip(want-l,0,1)*inside
    a[...,:3]=np.clip(a[...,:3]+more[...,None]*A([.16,.46,1.0]),0,1);return pic(a)
def both():                                      # the logo, its simpler form for 32 pixels and less, and the typewriter alone
    planet=dawn(Image.open('tools/logo/planet.png').convert('RGBA'));m=machine()
    return stage(planet,larger(m,.95,0,20)),stage(planet,larger(machine(True),1.13,0,14)),m
