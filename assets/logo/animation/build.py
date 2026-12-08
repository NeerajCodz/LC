from pathlib import Path
import re, ast, math, json, xml.etree.ElementTree as ET
import numpy as np, cv2, cairosvg
from PIL import Image
from io import BytesIO
import os, subprocess, sys
OUT=Path(__file__).resolve().parent
D='M 463 432 C 350 453 317 520 375 578 C 401 604 436 611 463 606 C 510 473 598 341 678 341 C 778 341 733 476 628 551 C 590 579 548 601 504 615 C 486 658 465 696 442 730 C 516 769 592 816 632 808 C 575 751 595 675 651 601 C 714 516 789 475 852 475 C 923 475 948 548 889 586 C 875 595 860 600 845 602 C 891 579 907 524 874 500 C 832 466 755 529 707 592 C 643 675 637 741 679 794 C 728 854 824 846 906 783 C 932 762 938 717 969 702 C 1001 683 1039 686 1067 669 C 1054 724 1029 762 974 771 C 946 776 931 780 912 795 C 827 865 723 882 654 822 C 611 849 528 795 429 750 C 378 819 315 865 248 864 C 177 863 152 809 195 755 C 242 697 337 688 408 716 C 429 680 446 648 459 620 C 386 624 330 586 327 538 C 323 483 382 439 463 432 Z M 512 599 C 597 568 699 468 707 396 C 714 350 686 343 659 360 C 604 391 552 498 512 599 Z M 396 736 C 333 711 253 717 210 761 C 174 799 191 845 235 849 C 289 857 348 801 396 736 Z M 937 770 C 961 742 990 724 1019 710 C 986 720 956 737 937 770 Z'
CLIPS={'L': 'M 463 432 C 350 453 317 520 375 578 C 401 604 436 611 463 606 C 510 473 598 341 678 341 C 778 341 733 476 628 551 C 590 579 548 601 504 615 C 486 658 465 696 442 730 C 516 769 592 816 632 808 L 650 804 L 664 816 L 654 822 C 611 849 528 795 429 750 C 378 819 315 865 248 864 C 177 863 152 809 195 755 C 242 697 337 688 408 716 C 429 680 446 648 459 620 C 386 624 330 586 327 538 C 323 483 382 439 463 432 Z M 512 599 C 597 568 699 468 707 396 C 714 350 686 343 659 360 C 604 391 552 498 512 599 Z M 396 736 C 333 711 253 717 210 761 C 174 799 191 845 235 849 C 289 857 348 801 396 736 Z', 'C': 'M 632 808 C 575 751 595 675 651 601 C 714 516 789 475 852 475 C 923 475 948 548 889 586 C 875 595 860 600 845 602 C 891 579 907 524 874 500 C 832 466 755 529 707 592 C 643 675 637 741 679 794 C 728 854 824 846 906 783 L 915 776 L 922 787 L 912 795 C 827 865 723 882 654 822 L 632 808 Z', 'L1': 'M 463 432 C 350 453 317 520 375 578 C 401 604 436 611 463 606 L 512 599 C 597 568 699 468 707 396 C 714 350 686 343 659 360 L 678 341 C 778 341 733 476 628 551 C 590 579 548 601 504 615 L 459 620 C 386 624 330 586 327 538 C 323 483 382 439 463 432 Z', 'L2': 'M 678 341 C 598 341 510 473 463 606 L 459 620 C 446 648 429 680 408 716 L 396 736 C 348 801 289 857 235 849 L 235 864 L 248 864 C 315 865 378 819 429 750 L 442 730 C 465 696 486 658 504 615 L 512 599 C 552 498 604 391 659 360 L 678 341 Z'}
LEAF='M 906 783 C 932 762 938 717 969 702 C 1001 683 1039 686 1067 669 C 1054 724 1029 762 974 771 C 946 776 931 780 912 795 L 902 801 L 898 791 Z M 937 770 C 961 742 990 724 1019 710 C 986 720 956 737 937 770 Z'
INK='#3C5906'; IVORY='#FEF9F3'; N=1248; FPS=30
# All successive path starts are exactly the previous endpoint. The C ascent is a hairline
# inside the left edge of the actual C, then the return follows the body with pen pressure.
# The small U-turn around the C hook is contiguous and remains inside the master.
STROKES=[
 ('L_flourish','L1',40,'M 463 432 C 395 441 329 486 337 539 C 342 588 397 618 465 613 C 543 608 628 550 677 489 C 710 446 729 394 716 367 C 708 351 694 346 679 346'),
 ('L_down','L2',88,'M 679 346 C 630 345 565 411 521 499 C 487 568 473 631 436 698 C 404 758 354 811 298 843 C 275 855 254 858 236 856'),
 ('L_lower_loop','L',46,'M 236 856 C 199 854 178 833 184 795 C 194 758 242 720 296 713 C 345 705 386 718 426 737 C 499 772 588 831 632 818'),
 ('C_up','C',16,'M 632 818 C 620 797 600 763 603 724 C 605 677 633 631 665 591 C 713 532 784 480 848 480 C 891 480 921 503 914 541 C 908 568 878 592 847 601'),
 ('C_hook_return','C',38,'M 847 601 C 873 590 900 561 900 532 C 900 503 876 485 848 483'),
 ('C_down','C',90,'M 848 483 C 782 480 711 536 667 590 C 622 645 602 705 628 764 C 639 790 653 804 670 817'),
 ('C_tail','C',48,'M 670 817 C 695 836 729 847 754 846 C 813 849 869 820 909 789'),
]
# sample cubic paths at fine arclength intervals for a stable pen velocity
def points(d):
    tokens=re.findall(r'[MC]|-?\d+(?:\.\d+)?',d); i=1; p=np.array([float(tokens[i]),float(tokens[i+1])]); i=3; result=[p.copy()]
    while i<len(tokens):
        assert tokens[i]=='C'; q=np.array([float(x) for x in tokens[i+1:i+7]]).reshape(3,2); i+=7
        steps=max(8,int(np.linalg.norm(np.diff(np.vstack([p,q]),axis=0),axis=1).sum()/0.7))
        for t in np.linspace(0,1,steps+1)[1:]: result.append((1-t)**3*p+3*(1-t)**2*t*q[0]+3*(1-t)*t*t*q[1]+t**3*q[2])
        p=q[2]
    a=np.array(result); lengths=np.r_[0,np.cumsum(np.linalg.norm(np.diff(a,axis=0),axis=1))]; count=math.ceil(lengths[-1]/0.65)+1
    l=np.linspace(0,lengths[-1],count); return np.column_stack([np.interp(l,lengths,a[:,j]) for j in range(2)]),l
sampled=[points(x[3]) for x in STROKES]
for (p,l),(q,m) in zip(sampled,sampled[1:]): assert np.linalg.norm(p[-1]-q[0])<1e-5
lengths=[l[-1] for _,l in sampled]; total=sum(lengths)
START=.20; WRITE=8.1; LEAF_DUR=1.55; HOLD=1.35
END_WRITE=START+WRITE; FINISH=END_WRITE+LEAF_DUR; DURATION=11.2; COUNT=round(DURATION*FPS)
starttimes=[START+WRITE*sum(lengths[:i])/total for i in range(len(lengths))]
durations=[WRITE*l/total for l in lengths]
print('stages',[(x[0],round(t,3),round(dt,3)) for x,t,dt in zip(STROKES,starttimes,durations)],'total',total,flush=True)
# Masks in original vector coordinates. Cairo supplies subpixel AA on the master edge.
def alpha_for(d):
    s=f'<svg xmlns="http://www.w3.org/2000/svg" width="{N}" height="{N}" viewBox="0 0 {N} {N}"><path fill="black" fill-rule="evenodd" d="{d}"/></svg>'
    return np.asarray(Image.open(BytesIO(cairosvg.svg2png(bytestring=s.encode()))).convert('RGBA'))[:,:,3].copy()
master=alpha_for(D); clips={k:alpha_for(v)>0 for k,v in CLIPS.items()}; leaf_alpha=alpha_for(LEAF)
# The leaf uses a common overlap at the stem base; no white seam can open during growth.
# Record first time each pixel is swept by the continuous, round pen. A subframe ramp
# avoids temporal aliasing on the animated leading edge while retaining master AA.
reveal=np.full((N,N),np.inf,dtype=np.float32)
for (name,clip,width,d),(p,l),start,dt in zip(STROKES,sampled,starttimes,durations):
    r=width/2
    for (x,y),dist in zip(p,l):
        x0=max(0,int(x-r-2)); x1=min(N,int(x+r+3)); y0=max(0,int(y-r-2)); y1=min(N,int(y+r+3))
        yy,xx=np.ogrid[y0:y1,x0:x1]
        # rasterize disk at subpixel position; include edge pixels of the master
        sel=((xx+0.5-x)**2+(yy+0.5-y)**2 <= (r+1.0)**2)&clips[clip][y0:y1,x0:x1]&(master[y0:y1,x0:x1]>0)
        a=reveal[y0:y1,x0:x1]; t=start+dt*dist/l[-1]; np.minimum(a,t,out=a,where=sel)
# Test body coverage and locate any misses. No end-frame replacement is permitted.
miss=(master>0)&(~np.isfinite(reveal))&(leaf_alpha==0)
print('missed body pixels',int(miss.sum()),'out of',int((master>0).sum()),flush=True)
if miss.any():
    ys,xs=np.where(miss); print('missing bounds',xs.min(),xs.max(),ys.min(),ys.max(),flush=True)
    diag=np.zeros((N,N,3),np.uint8)+245; diag[master>0]=[80,120,30]; diag[miss]=[0,0,255]; cv2.imwrite(str(OUT/'diagnostic.png'),diag)
    # Diagnostics only, fix path widths/regions before generating deliverables.
    if '--check' in sys.argv: sys.exit(0)
    if miss.sum()>80: raise SystemExit('Body coverage failed')
if '--check' in sys.argv: sys.exit(0)
# Match mask animation to vector: the same continuous cubic paths and timing.
# No abrupt final path swap. The master only clips the accumulating strokes.
# Use pathLength=1, dashoffset 1->0; each animation begins exactly when its previous segment ends.
# The leaf scales about the base in the botanical axis, longitudinal growth precedes width expansion.
AXIS=-math.degrees(math.atan2(120,158)); BASE=(909,789)
css='''
.pen {fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:1;stroke-dashoffset:1;visibility:hidden;}
@keyframes draw {0% {stroke-dashoffset:1;visibility:visible;}100% {stroke-dashoffset:0;visibility:visible;}}
.leaf-growth {transform:scale(0,0);transform-origin:0 0;animation:leaf-grow 1.55s 8.30s cubic-bezier(.25,.1,.25,1) both;}
@keyframes leaf-grow {0%{transform:scale(0,0);} 28%{transform:scale(.42,.15);} 65%{transform:scale(.78,.60);} 100%{transform:scale(1,1);}}
@media (prefers-reduced-motion: reduce) {.pen {animation:none!important;stroke-dashoffset:0;visibility:visible;} .leaf-growth {animation:none!important;transform:scale(1,1);}}
'''
for i,(start,dt) in enumerate(zip(starttimes,durations)):
    css+=f'.s{i} {{animation:draw {dt:.7f}s {start:.7f}s linear forwards;}}\n'
def svg(bg):
    defs=''.join(f'<clipPath id="clip-{key}"><path d="{d}" clip-rule="evenodd"/></clipPath>' for key,d in CLIPS.items())
    strokes='\n'.join(f'<path class="pen s{i}" clip-path="url(#clip-{cl})" pathLength="1" stroke-width="{w}" d="{d}"/>' for i,(_,cl,w,d) in enumerate(STROKES))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="1248" height="1248" viewBox="0 0 1248 1248" role="img" aria-labelledby="title desc">
<title id="title">Living Colors — continuous handwriting</title><desc id="desc">One continuous handwriting stroke rises from the L into the C, sweeps down, and ends in a leaf that grows from its base.</desc>
<style>{css}</style><defs>{defs}<mask id="ink-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="1248" height="1248" style="mask-type:luminance">{strokes}
<g transform="translate({BASE[0]} {BASE[1]}) rotate({AXIS:.6f})"><g class="leaf-growth"><path fill="white" fill-rule="evenodd" d="{LEAF}" transform="rotate({-AXIS:.6f}) translate({-BASE[0]} {-BASE[1]})"/></g></g></mask></defs>
{f'<rect width="1248" height="1248" fill="{IVORY}"/>' if bg else ''}<path d="{D}" fill="{INK}" fill-rule="evenodd" mask="url(#ink-mask)"/></svg>'''
for bg,tag in [(False,'transparent'),(True,'ivory')]:
    path=OUT/f'lc-logo-continuous-{tag}.svg';path.write_text(svg(bg));ET.parse(path)
# Video renderer: same stage masks and timings. Preserve master silhouette at completion.
ink=np.array([60,89,6],dtype=np.uint8); ivory=np.array([254,249,243],dtype=np.uint8)
base=np.array(BASE,dtype=float); a=math.radians(AXIS); rot=np.array([[math.cos(a),-math.sin(a)],[math.sin(a),math.cos(a)]])
# leaf warp is crop-only to keep render efficient; maintain exact unscaled leaf alpha at t=1.
ly0,ly1,lx0,lx1=655,810,890,1080
leaf_crop=leaf_alpha[ly0:ly1,lx0:lx1]; leaf_base=base-np.array([lx0,ly0]);
def ease(t): return t*t*(3-2*t)
def leaf_shape(t):
    if t<=0: return np.zeros_like(leaf_crop)
    if t>=1: return leaf_crop
    # interpolating the same three growth keyframes; smooth within each interval
    key=[(0,0,0),(.28,.42,.15),(.65,.78,.60),(1,1,1)]
    for (t0,x0,y0),(t1,x1,y1) in zip(key,key[1:]):
        if t<=t1:
            u=ease((t-t0)/(t1-t0)); sx=x0+(x1-x0)*u; sy=y0+(y1-y0)*u; break
    m=rot@np.diag([sx,sy])@rot.T; off=leaf_base-m@leaf_base
    return cv2.warpAffine(leaf_crop,np.column_stack([m,off]),(leaf_crop.shape[1],leaf_crop.shape[0]),flags=cv2.INTER_LINEAR,borderMode=cv2.BORDER_CONSTANT)
# mask follows original alpha; body and leaf union uses max to prevent double AA on edges.
masterf=master.astype(np.float32)/255
reveal=np.where(np.isfinite(reveal),reveal,1e6).astype(np.float32)
FRAME=OUT/'frames'; FRAME.mkdir(exist_ok=True)
for frame in range(COUNT):
    t=frame/FPS
    visible=np.clip((t-reveal)*FPS+.5,0,1)
    alpha=np.rint(visible*master).astype(np.uint8)
    if t>=END_WRITE:
        leaf_frame=leaf_shape((t-END_WRITE)/LEAF_DUR)
        area=alpha[ly0:ly1,lx0:lx1]; np.maximum(area,np.minimum(leaf_frame,master[ly0:ly1,lx0:lx1]),out=area)
    rgba=np.empty((N,N,4),np.uint8); rgba[:,:,:3]=ink; rgba[:,:,3]=alpha
    # Lossless frame sequence; actual MP4/WebM use exact 30fps timestamps.
    cv2.imwrite(str(FRAME/f'{frame:04d}.png'),cv2.cvtColor(rgba,cv2.COLOR_RGBA2BGRA),[cv2.IMWRITE_PNG_COMPRESSION,1])
    if frame%60==0: print('rendered',frame,flush=True)
last=np.asarray(Image.open(FRAME/f'{COUNT-1:04d}.png').convert('RGBA'))[:,:,3]
diff=np.abs(last.astype(int)-master.astype(int));print('final diff pixels > 2:',int((diff>2).sum()),'max',int(diff.max()),flush=True)
if (diff>2).sum()>80: raise SystemExit('final mismatch')
# contact sheet: 12 evenly spaced checkpoints across the write & growth.
thumbs=[]
for k in [0,30,60,90,120,150,180,210,235,258,280,310]:
    im=Image.open(FRAME/f'{k:04d}.png').convert('RGBA'); bg=Image.new('RGBA',im.size,IVORY); bg.alpha_composite(im); bg=bg.convert('RGB').resize((312,312),Image.Resampling.LANCZOS); thumbs.append(bg)
from PIL import ImageDraw
sheet=Image.new('RGB',(312*4,340*3),'#ffffff'); draw=ImageDraw.Draw(sheet)
for i,(k,im) in enumerate(zip([0,30,60,90,120,150,180,210,235,258,280,310],thumbs)):
    x=(i%4)*312;y=(i//4)*340;sheet.paste(im,(x,y));draw.text((x+12,y+315),f'{k/FPS:.2f}s',fill='black')
sheet.save(OUT/'checkpoints.png')
(OUT/'timing.json').write_text(json.dumps({'fps':FPS,'frames':COUNT,'duration':DURATION,'write_end':END_WRITE,'leaf_end':FINISH,'path_continuous':True,'stages':[{'name':s[0],'start':st,'duration':dt} for s,st,dt in zip(STROKES,starttimes,durations)]},indent=2))
