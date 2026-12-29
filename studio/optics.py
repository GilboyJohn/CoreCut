"""Studio masks, perspective cuts and optical effects for CoreCut."""
import argparse
from pathlib import Path
from textwrap import dedent
import camera_fx
import effects as fx
import transitions as tr
from transitions import Cut, Knob

CUTS = []
LOOKS = []
FEATHER = Knob("softness", "Edge softness", 0, 12, 100)
DEPTH = Knob("depth", "Depth", 0, 56, 100)
COLUMNS = Knob("columns", "Columns", 2, 7, 18, "")
BEND = Knob("bend", "Bend", 0, 54, 100)
BLUR = Knob("radius", "Blur radius", 0, 50, 100)


def cut(slug, title, category, desc, knobs, source, card=.5):
    CUTS.append(Cut(slug, title, category, desc, knobs, source, card))


def mask(slug, title, desc, knob, shape, card=.42):
    body = shape + """
    let feather = 1.5 * px + params.softness * 0.00095;
    let front = mix(-0.13, 1.13, t);
    return mix(from_at(uv), to_at(uv), 1.0 - smoothstep(front-feather,front+feather,dist));
    """
    cut(slug,title,"Mask",desc,(FEATHER,knob),body,card)


mask("valentine","Heart Opening","The incoming image expands inside a soft heart. Set its shape and edge softness.",
     Knob("cleft","Notch depth",0,48,100),"""
    let q = xy * 1.31;
    let dist = length(vec2f(q.x, q.y + (0.22 + params.cleft*0.004)*sqrt(abs(q.x)) - 0.112));
    """,.36)
mask("evening-star","Star Opening","A rotating star grows out from the center of the frame.",
     Knob("points","Star points",4,5,12,""),"""
    let angle = atan2(xy.x,-xy.y+0.000001) + (1.0-t)*0.7;
    let spoke = abs(fract(angle*params.points/6.2831853+0.5)-0.5)*2.0;
    let dist = length(xy)*(1.05+0.94*spoke);
    """,.39)
mask("scope","Binoculars","Two overlapping lens openings bring the next shot into focus.",
     Knob("gap","Lens spacing",0,63,100),"""
    let q = abs(xy)-vec2f(params.gap*axis.x*0.0026,0.0);
    let dist = length(q)*1.9;
    """,.38)
mask("blot","Wet Paint","Ripples of paint bloom from a mottled edge with a fine paper texture.",
     Knob("grain","Granulation",0,59,100),"""
    let angle = atan2(xy.x,xy.y+0.00001);
    let r = length(xy);
    let ridge = 0.44*sin(angle*9.0+2.0*t)+0.31*sin(angle*25.0)+0.17*cos(angle*48.0);
    let grain = hash(floor(uv*frame.size*0.45),2.0)-0.5;
    let dist = r*1.78 + params.grain*0.0013*(ridge+0.29*grain);
    """,.4)
mask("window-bars","Gallery Windows","Rounded frames open from the middle of each gallery pane.",COLUMNS,"""
    let dims = vec2f(params.columns,max(1.0,round(params.columns*axis.y/axis.x)));
    let q = abs(fract(uv*dims)-0.5);
    let dist = (length(max(vec2f(0.0), q-0.16)) + min(max(q.x,q.y),0.16))*1.49;
    """)
mask("tide","High Tide","Incoming footage rises in overlapping waves.",BEND,"""
    let wave = 0.62*sin(uv.x*13.0+progress*8.0)+0.38*sin(uv.x*29.0-progress*7.1);
    let dist = 1.0-uv.y + params.bend*0.00115*wave;
    """)
mask("vertical-comb","Comb Wipe","Opposing narrow strips interlock like the teeth of a zipper.",COLUMNS,"""
    let v = floor(uv.x*params.columns);
    let dist = select(uv.y,1.0-uv.y,fract(v*0.5)>0.1);
    """)
mask("frost-fracture","Crystal Front","Angular crystal cells replace the first shot in a sweeping freeze.",COLUMNS,"""
    let cell = uv*params.columns;
    let grid = floor(cell);
    var edge = 3.0;
    var rank = 0.0;
    for(var i=-1; i<=1; i++) {
        for(var j=-1; j<=1; j++) {
            let a = grid+vec2f(f32(i),f32(j));
            let point = a+vec2f(hash(a,4.0),hash(a,12.0))*0.7+0.15;
            let dist2 = dot(point-cell,point-cell);
            if(dist2<edge){ edge=dist2; rank=hash(a,13.0); }
        }
    }
    let dist = 0.64*uv.x + rank*0.25 + sqrt(edge)*0.08;
    """)

cut("turnstile","Turnstile","3D","A wall of hinged signs turns over column by column. Perspective darkens the receding sides.",
    (COLUMNS,DEPTH),"""
    let x = uv.x*params.columns;
    let column = floor(x);
    let lag = column/max(1.0,params.columns-1.0);
    let turn = smoothstep(lag*0.42,lag*0.42+0.58,progress);
    let angle = turn*3.14159265;
    let face = cos(angle);
    let u = (fract(x)-0.5)/max(0.001,abs(face));
    let v = (uv.y-0.5)*(1.0+params.depth*0.006*sin(angle)*u*sign(face))+0.5;
    let at = vec2f((column+u+0.5)/params.columns,v);
    let ground = shade(mix(from_at(uv),to_at(uv),t),1.0-0.89*bell);
    if(abs(u)>0.5 || v<0.0 || v>1.0){return ground;}
    let c = select(to_at(at),from_at(at),face>0.0);
    return shade(c,1.0-0.48*sin(angle)*(1.0+u*sign(face)));
    """,.43)

cut("overpass","Overpass","3D","The first scene recedes toward the horizon while the next sweeps over the foreground.",
    (DEPTH,Knob("horizon","Horizon",10,47,90)),"""
    let pivot = vec2f(0.5,params.horizon*0.01);
    let size = 1.0+t*params.depth*0.018;
    let far = (uv-pivot)*size+pivot;
    let floor_color = shade(from_at(fold_uv(far)),1.0-t*0.82);
    let y = uv.y - 1.03*(1.0-t);
    if(y<0.0){return floor_color;}
    let w = 1.0 + params.depth*0.007*bell*(0.5-y);
    let near = vec2f(0.5+(uv.x-0.5)*w,y);
    if(abs(near.x-0.5)>0.5){return floor_color;}
    return shade(to_at(near),1.0-0.24*bell*(1.0-y));
    """)
cut("curved-reel","Curved Reel","3D","A horizontal film drum carries two shots past a glossy curved gate.",
    (BEND,Knob("gloss","Reflection",0,36,100)),"""
    let a = params.bend * 0.0096 * bell;
    let x = 2.0*uv.x-1.0;
    let curved = asin(x*a)/max(asin(a),0.0001);
    let v = 0.5+0.5*mix(x,curved,smoothstep(0.0,0.08,a))+t;
    let y = 0.5+(uv.y-0.5)*(1.0+0.21*x*x*a);
    let at = fold_uv(vec2f(fract(v),y));
    let c = select(from_at(at),to_at(at),v>=1.0);
    let shine = params.gloss*0.0035*bell*falloff((x-0.4)*9.0);
    return light_on(shade(c,1.0-a*0.38*x*x),vec3f(shine));
    """)

cut("counterspin","Twin Roll","3D","Upper and lower panels roll in opposite directions around horizontal pins.",
    (DEPTH,Knob("split","Split height",18,50,82)),"""
    let edge = params.split*0.01;
    let top = uv.y < edge;
    let h = select(1.0-edge,edge,top);
    let mid = select(edge+h*0.5,h*0.5,top);
    let q = select(smoothstep(0.1,1.0,progress),smoothstep(0.0,0.9,progress),top);
    let cs = cos(q*3.14159265);
    let y = (uv.y-mid)/max(abs(cs),0.001);
    let x = (uv.x-0.5)*(1.0+y*select(1.0,-1.0,top)*sin(q*3.14159)*params.depth*0.009)+0.5;
    let at = vec2f(x,y+mid);
    if (abs(y)>h*0.5 || abs(x-0.5)>0.5){return shade(mix(from_at(uv),to_at(uv),t),0.25);}
    return shade(select(from_at(at),to_at(at),cs<0.0),0.43+abs(cs)*0.57);
    """,.34)

cut("flying-frame","Fly Through","3D","The two shots meet through a backlit picture frame that rushes past the camera.",
    (DEPTH,Knob("border","White rim",0,24,100)),"""
    let size = exp2(3.6*t)*t*0.33;
    let q = rotate_xy(xy,(1.0-t)*params.depth*0.006)/max(size,0.00001)/axis;
    let d = max(abs(q.x),abs(q.y));
    let old = from_at(fold_uv((uv-0.5)/(1.0+t*0.28)+0.5));
    if (d > 0.5+0.00044*params.border) {return shade(old,1.0-0.41*t);}
    if (d>0.5) {return vec4f(0.98,0.94,0.88,1.0);}
    return to_at(fold_uv(q*max(size,1.0)+0.5));
    """)
cut("lens-rake","Lens Rake","Blur","A narrow band of sharp detail moves across a soft directional blend.",
    (BLUR,Knob("tilt","Slope",-100,18,100)),"""
    let v = vec2f(1.0,params.tilt*0.01);
    let dist = dot(uv-0.5,v)+1.23-2.46*t;
    let spread = bell * params.radius*0.0016 * smoothstep(0.0,0.24,abs(dist));
    let mix_amount = 1.0-smoothstep(-0.14,0.14,dist);
    var total=vec4f(0.0);
    for(var i=-5;i<=5;i++){
        let at = fold_uv(uv+v*spread*f32(i)*0.2);
        total += mix(from_at(at),to_at(at),mix_amount);
    }
    return total/11.0;
    """)
cut("iris-ghost","Soft Halo","Blur","A ring of ghost images spins through the cut like an opening lens.",
    (BLUR,Knob("spread","Rotation",0,31,100)),"""
    var total = vec4f(0.0);
    let radius = params.radius*0.0005*bell;
    for (var i=0;i<12;i++){
        let a = f32(i)*0.5235988+progress*3.14;
        let q = rotate_xy(xy,bell*sin(a)*params.spread*0.00145)+vec2f(cos(a),sin(a))*radius;
        let pos = fold_uv(q/axis+0.5);
        total += mix(from_at(pos),to_at(pos),smoothstep(0.24,0.76,t));
    }
    return total/12.0;
    """)
cut("rush-lines","Vertical Rush","Blur","The picture smears into vertical streaks before snapping into the new shot.",
    (BLUR,COLUMNS),"""
    let x = floor(uv.x*params.columns*6.0);
    let stretch = hash(vec2f(x,0.0),42.0);
    let amp = params.radius*0.0019*bell*(0.55+stretch);
    var total = vec4f(0.0);
    for(var i=-7;i<=7;i++){
        let y = f32(i)*0.142857;
        let at = fold_uv(uv+vec2f(0.0,amp*(y+stretch-0.5)));
        total += mix(from_at(at),to_at(at),smoothstep(0.28,0.59,t+stretch*0.17));
    }
    return total/15.0;
    """)

cut("bookshelf","Bookshelf","Slide","Staggered strips pull onto the screen like drawers at different speeds.",
    (Knob('rows','Rows',2,6,16,''),DEPTH),"""
    let j=floor(uv.y*params.rows);
    let lag = 0.46*hash(vec2f(j,2.0),4.0);
    let u = smoothstep(lag,lag+0.54,progress);
    let x=uv.x+u;
    let at=vec2f(fract(x),uv.y);
    return shade(select(from_at(at),to_at(at),x>=1.0),1.0-params.depth*0.007*bell*falloff((x-1.0)*22.0));
    """)
cut("diagonal-slice","Diagonal Slice","Slide","The two triangular halves of a picture slip open along the diagonal.",
    (Knob("tilt","Diagonal",-100,75,100),DEPTH),"""
    let v = normalize(vec2f(1.0,params.tilt*0.01));
    let direction = sign(dot(uv-0.5,v)+0.000001);
    let at = uv-direction*v*t*1.5;
    if (direction*dot(at-0.5,v) > 0.0) {return from_at(at);}
    return shade(to_at((uv-0.5)*(1.0-(1.0-t)*params.depth*0.003)+0.5),0.7+0.3*t);
    """)
cut("pendulum","Pendulum","Slide","An incoming photograph hangs from a top corner and settles after a slight overshoot.",
    (Knob("swing","Overshoot",0,38,100),DEPTH),"""
    let a = -1.67*(1.0-t)+sin(t*3.14159)*t*params.swing*0.012;
    let q = rotate_xy(uv*axis,a)/axis;
    let old = shade(from_at(uv),1.0-bell*params.depth*0.0041);
    if (q.x<0.0||q.y<0.0||q.x>1.0||q.y>1.0) {return old;}
    return to_at(q);
    """)
cut("negative-strip","Film Leader","Film","A bright negative strip separates the scenes with small moving sprocket holes.",
    (Knob('width','Leader width',4,22,45),Knob('holes','Perforations',3,12,25,'')),"""
    let x = uv.x-(-0.37+t*1.74);
    let w = params.width*0.005;
    if(x< -w) {return to_at(uv);}
    if(x> w) {return from_at(uv);}
    let neg=1.0-min(vec3f(1.0),mix(from_at(uv).rgb,to_at(uv).rgb,t));
    let hole = abs(fract(uv.y*params.holes+progress*2.0)-0.5);
    if(abs(x)>w*0.68 && abs(x)<w*0.91 && hole<0.26){return vec4f(vec3f(0.017),1.0);}
    return vec4f(neg*vec3f(0.92,0.68,0.39),1.0);
    """)

def look(slug,name,group,desc,amount,knobs,program):
    controls=(("amount","Strength",amount),*knobs)
    LOOKS.append(fx.Effect(slug,name,group,desc,controls,dedent(program).strip()))

SPEED=("speed","Speed",48)
SCALE=("scale","Size",52)
TINT=("tint","Tint",60)
DEP=("depth","Depth",60)
GRAIN=("grain","Grain",52)

look("tilt-lens","Miniature Street","Lens","A band of sharp detail with soft foreground and background haze.",87,
     (("focus","Focus height",54),("aperture","Aperture",51)),"""
    let d = smoothstep(0.066,0.42,abs(uv.y-focus));
    var blur = base.rgb;
    for (var i=0;i<15;i++){
        let a = f32(i)*2.39996;
        let radius = sqrt(f32(i)+0.5)*d*aperture*0.008;
        blur += sample(reflect_uv(uv+radius*vec2f(cos(a),sin(a))/span)).rgb;
    }
    let avg = blur/16.0;
    let paint = mix(vec3f(luma(avg)),avg,1.28)+vec3f(0.045*d);
    """)
look("split-diopter","Split Diopter","Lens","Two different focal lengths share a soft angled boundary.",80,
     (("tilt","Angle",36),("magnify","Magnification",56)),"""
    let angle=(tilt-0.5)*3.14159;
    let pos=dot(p,vec2f(cos(angle),sin(angle)));
    let right=sample(p/(span*(1.0+magnify*0.67))+0.5).rgb;
    let left=sample(reflect_uv(0.5+(uv-0.5)*(1.0+magnify*0.11))).rgb;
    let paint=mix(left,right,smoothstep(-0.022,0.022,pos))*(1.0-0.22*exp(-abs(pos)*47.0));
    """)
look("freeze-line","Rolling Slit","Distort","A traveling slit stretches a thin section of the frame into a polished reflection.",82,
     (SPEED,SCALE),"""
    let y=0.5+0.35*sin(t*2.6);
    let h=0.03+scale*0.18;
    let k=1.0-smoothstep(0.75*h,h,abs(uv.y-y));
    let paint=sample(vec2f(uv.x,mix(uv.y,y,k*0.96))).rgb+vec3f(k*0.05);
    """)
look("grid-hud","Contact Grid","Screen","Thin drafting lines, alignment crosses and an oscillating scanner for technical footage.",62,
     (SPEED,SCALE),"""
    let spacing=0.06+scale*0.21;
    let q=abs(fract(p/spacing+0.5)-0.5)*spacing;
    let lines=1.0-smoothstep(0.3*px,1.3*px,min(q.x,q.y));
    let crosshair=lines*(1.0-smoothstep(0.009,0.012,max(q.x,q.y)));
    let y=fract(t*0.32);
    let bar=exp(-abs(uv.y-y)*90.0);
    let tint=vec3f(0.24,0.94,0.91);
    let paint=mix(mix(vec3f(luma(base.rgb))*tint,base.rgb,0.58),tint,clamp(0.24*lines+0.68*crosshair+bar*0.75,0.0,1.0));
    """)
look("lcd-matrix","LCD Matrix","Screen","Enlarged red, green and blue display elements behind a narrow black grid.",72,
     (SCALE,("contrast","Contrast",64)),"""
    let pitch=max(3.0*px,0.004+0.017*scale);
    let cell=p/pitch;
    let at=(floor(cell)+0.5)*pitch/span+0.5;
    let color=sample(clamp(at,vec2f(0.0),vec2f(1.0))).rgb;
    let phase=fract(cell)*vec2f(3.0,1.0);
    let dotmask=1.0-smoothstep(0.39,0.49,max(abs(fract(phase.x)-0.5),abs(phase.y-0.5)));
    let sub=1.0-smoothstep(vec3f(0.46),vec3f(0.54),abs(vec3f(0.5,1.5,2.5)-phase.x));
    let paint=color*(sub*1.79+vec3f(1.0-contrast*0.65))*(0.23+0.77*dotmask);
    """)
look("contact-edges","Rough Film Border","Retro","A dark hand-cut border with unstable film weave and a warm edge.",94,
     (GRAIN,SCALE),"""
    let j=floor(frame.time*12.0);
    let pos=abs(p)-0.5*span;
    let d=max(pos.x,pos.y)+0.012+scale*0.048;
    let rough=(hash(floor(uv*frame.size/2.5),j)-0.5)*grain*0.012;
    let black=smoothstep(-px,px,d+rough);
    let warm=exp(-abs(d+rough)*115.0);
    let paint=mix(base.rgb+warm*vec3f(0.66,0.25,0.07),vec3f(0.036,0.027,0.022),black);
    """)
look("public-tv","Signal Loss","Retro","Short analog dropouts with a rolling snow band and chroma drift.",74,
     (SPEED,GRAIN),"""
    let row=floor(uv.y*frame.size.y);
    let change=floor(t*21.0);
    let n=hash(vec2f(row,change),4.0);
    let band=exp(-abs(fract(uv.y-t*0.49)-0.48)*14.0);
    let d=vec2f((n-0.5)*0.056*band,0.0);
    let color=sample(reflect_uv(uv+d)).rgb;
    let snow=hash(floor(uv*frame.size*0.58),change);
    let paint=mix(vec3f(sample(reflect_uv(uv-d)).r,color.gb),vec3f(snow),grain*(0.055+0.89*band));
    """)
look("tracing","White Pencil","Comic","Layered chalk contours on dark textured paper.",87,
     (("line","Pencil width",42),GRAIN),"""
    let d=vec2f((0.9+2.7*line)*px,0.0)/span;
    let e=vec2f(0.0,(0.9+2.7*line)*px)/span;
    let a=luma(sample(reflect_uv(uv+d)).rgb)-luma(sample(reflect_uv(uv-d)).rgb);
    let b=luma(sample(reflect_uv(uv+e)).rgb)-luma(sample(reflect_uv(uv-e)).rgb);
    let noise=hash(floor(uv*frame.size),9.0)-0.5;
    let strength=clamp(2.4*length(vec2f(a,b)),0.0,1.0);
    let paint=mix(vec3f(0.046,0.081,0.12),vec3f(0.99,0.98,0.88),strength)+noise*grain*0.14;
    """)
look("cmyk-print","Offset Ink","Comic","Staggered cyan and magenta ink layers over a warm paper background.",83,
     (("shift","Offset",39),GRAIN),"""
    let offset=vec2f(0.014,-0.007)*shift/span;
    let a=sample(reflect_uv(uv-offset)).rgb;
    let b=sample(reflect_uv(uv+offset)).rgb;
    let c=vec3f(luma(a),luma(b),luma(base.rgb));
    let paper=vec3f(1.0,0.96,0.84)+(hash(floor(uv*frame.size),1.0)-0.5)*grain*0.095;
    let paint=paper*mix(vec3f(0.1),vec3f(1.0),smoothstep(vec3f(0.24),vec3f(0.64),c));
    """)
look("spot-follow","Stage Light","Light","A warm cone of light searches across the frame through soft atmospheric haze.",71,
     (SPEED,SCALE),"""
    let apex=vec2f(0.5,-0.17);
    let slope=(uv.x-apex.x)/(uv.y-apex.y);
    let d=abs(slope-0.42*sin(t*1.64));
    let spread=0.08+scale*0.39;
    let cone=1.0-smoothstep(0.22*spread,spread,d);
    let paint=base.rgb*(0.53+0.67*cone)+vec3f(1.0,0.81,0.48)*(cone*0.21*(1.0-0.46*uv.y));
    """)
look("dust-trails","Meteor Shower","Sparkle","Long diagonal sparks with bright heads drift over the original picture.",83,
     (SPEED,SCALE),"""
    var paint=base.rgb;
    for(var i=0;i<3;i++){
        let j=f32(i);
        let q=turn(p,0.73)*vec2f(6.0+j*1.7,1.32+0.26*j)+vec2f(j*1.7,-t*(0.64+j*0.26));
        let seed=hash(floor(q),j);
        let center=fract(q)-vec2f(0.24+seed*0.52,0.83);
        let w=0.004+0.013*scale;
        let tail=exp(-abs(center.x)/w+min(0.0,center.y)/(0.044+0.31*scale))*(1.0-smoothstep(0.0,0.012,center.y));
        let tip=exp(-length(center*vec2f(1.0,4.0))*24.0);
        paint+=mix(vec3f(1.0,0.58,0.26),vec3f(0.6,0.82,1.0),seed)*(tip+tail)*smoothstep(0.22,0.78,seed);
    }
    """)
look("window-reflection","Passing Windows","Light","Repeating oblique reflections travel across a glass surface.",54,
     (SPEED,TINT),"""
    let u=fract(1.73*(p.x+0.44*p.y)-t*0.48);
    let bar=smoothstep(0.04,0.18,u)*(1.0-smoothstep(0.28,0.41,u));
    let edge=exp(-abs(u-0.48)*92.0);
    let ghost=sample(reflect_uv(uv+vec2f(0.024,0.015))).rgb;
    let color=mix(vec3f(1.0,0.79,0.5),vec3f(0.59,0.88,1.0),tint);
    let paint=base.rgb+(ghost*0.37+color*0.41)*(bar*0.6+edge*0.78);
    """)
look("paper-flecks","Newsprint Flecks","Texture","Animated specks of dark ink and torn paper fibers flicker over a soft print.",61,
     (GRAIN,SCALE),"""
    let q=p*vec2f(147.0,234.0)/(0.63+scale*1.33);
    let n=hash(floor(q),floor(frame.time*8.0));
    let a=length(fract(q)-0.5);
    let speck=step(0.955,n)*(1.0-smoothstep(0.08,0.46,a));
    let shade=select(-0.71,0.77,n>0.978);
    let tooth=hash(floor(uv*frame.size),1.0)-0.5;
    let paint=base.rgb*vec3f(0.98,0.92,0.79)+vec3f(0.054+grain*tooth*0.22+shade*speck);
    """)
look("pixel-surf","Liquid Pixels","Glitch","Moving pixel blocks stretch outward and sample the picture on either side.",75,
     (SPEED,SCALE),"""
    let h=0.012+0.072*scale;
    let block=floor(p/h);
    let rand=hash(block,7.0);
    let m=0.5+0.5*sin(block.y*0.81+t*6.0+rand*5.0);
    let at=reflect_uv((block+0.5+vec2f((m-0.5)*6.0,0.0))*h/span+0.5);
    let paint=mix(base.rgb,sample(at).rgb,smoothstep(0.25,0.83,m));
    """)


# Regression samples from CoreCut's DX12 painter on constant input frames.
tr.INTERIOR.update({
    "blot": [[0.17883301,0.35375977,0.54003906],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "bookshelf": [[0.75,0.25,0.125],[0.061187744,0.3671875,0.6118164],[0.0625,0.375,0.625]],
    "counterspin": [[0.703125,0.234375,0.1171875],[0.1015625,0.078125,0.09375],[0.05859375,0.3515625,0.5859375]],
    "curved-reel": [[0.75,0.25,0.125],[0.062561035,0.37402344,0.6230469],[0.06274414,0.3737793,0.6225586]],
    "diagonal-slice": [[0.04827881,0.28955078,0.48266602],[0.053100586,0.31860352,0.53125],[0.05795288,0.34765625,0.57958984]],
    "evening-star": [[0.11035156,0.36621094,0.58984375],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "flying-frame": [[0.0625,0.375,0.625],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "frost-fracture": [[0.75,0.25,0.125],[0.5961914,0.27783203,0.2364502],[0.0625,0.375,0.625]],
    "iris-ghost": [[0.7495117,0.25,0.125],[0.40625,0.3125,0.375],[0.0625,0.37475586,0.6245117]],
    "lens-rake": [[0.75,0.25,0.125],[0.65234375,0.26757813,0.19567871],[0.0625,0.375,0.625]],
    "negative-strip": [[0.75,0.25,0.125],[0.54589844,0.46728516,0.24365234],[0.0625,0.375,0.625]],
    "overpass": [[0.6010742,0.20043945,0.10021973],[0.048187256,0.2890625,0.4819336],[0.05493164,0.32958984,0.5493164]],
    "pendulum": [[0.75,0.25,0.125],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "rush-lines": [[0.6074219,0.2758789,0.22851563],[0.118774414,0.3647461,0.5839844],[0.0625,0.375,0.625]],
    "scope": [[0.20214844,0.34936523,0.5229492],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "tide": [[0.75,0.25,0.125],[0.11639404,0.36499023,0.5854492],[0.0625,0.375,0.625]],
    "turnstile": [[0.75,0.25,0.125],[0.044677734,0.034362793,0.041229248],[0.041809082,0.25073242,0.4182129]],
    "valentine": [[0.06964111,0.37353516,0.6196289],[0.0625,0.375,0.625],[0.0625,0.375,0.625]],
    "vertical-comb": [[0.75,0.25,0.125],[0.19641113,0.35058594,0.52734375],[0.0625,0.375,0.625]],
    "window-bars": [[0.75,0.25,0.125],[0.75,0.25,0.125],[0.13757324,0.36132813,0.5703125]],
})

fx.REFERENCE.update({
    "cmyk-print": [0.73828125,0.64453125,0.44848633,0.75],
    "contact-edges": [0.37475586,0.25,0.125,0.75],
    "dust-trails": [0.37475586,0.25,0.125,0.75],
    "freeze-line": [0.43286133,0.29589844,0.15625,0.75],
    "grid-hud": [0.1895752,0.3017578,0.19519043,0.75],
    "lcd-matrix": [1.953125,0.10638428,0.05319214,0.75],
    "paper-flecks": [0.39453125,0.2446289,0.103637695,0.75],
    "pixel-surf": [0.37475586,0.25,0.125,0.75],
    "public-tv": [0.26904297,0.17932129,0.089660645,0.75],
    "split-diopter": [0.3371582,0.22485352,0.11242676,0.75],
    "spot-follow": [0.68896484,0.45361328,0.2133789,0.75],
    "tilt-lens": [0.40576172,0.24682617,0.100097656,0.75],
    "tracing": [0.010284424,0.013343811,0.016571045,0.75],
    "window-reflection": [0.63916016,0.46411133,0.25341797,0.75],
})

fx.MAXIMUM.update({
    "cmyk-print": [0.9267578,0.8388672,0.60546875,1],
    "contact-edges": [0.0625,0.37475586,0.78125,1],
    "dust-trails": [0.0625,0.37475586,0.78125,1],
    "freeze-line": [0.08898926,0.44628906,0.88916016,1],
    "grid-hud": [0.03353882,0.41455078,0.5654297,1],
    "lcd-matrix": [0.38793945,0.030181885,0.06286621,1],
    "paper-flecks": [0.06951904,0.3322754,0.47509766,1],
    "pixel-surf": [0.0625,0.37475586,0.78125,1],
    "public-tv": [0.0234375,0.140625,0.29296875,1],
    "split-diopter": [0.060760498,0.36450195,0.75927734,1],
    "spot-follow": [0.22143555,0.8261719,1.4199219,1],
    "tilt-lens": [0.0463562,0.46289063,1.0722656,1],
    "tracing": [0.0035095215,0.0074539185,0.013999939,1],
    "window-reflection": [0.20129395,0.99853516,1.921875,1],
})


# Append so the established packages keep their shelf order and card signatures.
CUTS.extend(camera_fx.CUTS)
LOOKS.extend(camera_fx.EFFECTS)
tr.INTERIOR.update(camera_fx.INTERIOR)
fx.REFERENCE.update(camera_fx.REFERENCE)
fx.MAXIMUM.update(camera_fx.MAXIMUM)


def generate(directory):
    fx.ensure_folder(directory)
    for i,cut in enumerate(CUTS,200):
        fx.write_package(directory/cut.package_id, {
            "effect.toml":tr.manifest(cut,i),
            "effect.wgsl":tr.shader(cut),
            "fixtures.toml":tr.fixtures(cut),
        })
    for i,e in enumerate(LOOKS,200):
        fx.write_package(directory/e.identifier, {
            "effect.toml":fx.manifest(e,i),
            "effect.wgsl":fx.shader(e),
            "fixtures.toml":fx.fixtures(e),
        })


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output',type=Path)
    generate(parser.parse_args().output)
    print("Generated",len(CUTS),"transitions and",len(LOOKS),"effects")
