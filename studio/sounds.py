"""Render original effects and instrumental loops to a CoreCut sound shelf.
Run with Python 3.12, NumPy and Node.js 22.13+. No downloads, recordings or sample libraries.
"""
from pathlib import Path
import argparse
import hashlib
import json
import re
import wave
import shutil
import subprocess
import numpy as np

RATE = 48000
PI = np.pi
SOUNDS = {}
rng = None


def clock(duration):
    return np.arange(max(1, round(duration*RATE))) / RATE


def unit(signal):
    return signal / max(np.abs(signal).max(), 1e-12)


def band(t, low, high):
    """Coloured air from a broad smooth two-sided spectral roll-off."""
    f = np.fft.rfftfreq(len(t), 1/RATE)
    u = np.fft.rfft(rng.normal(size=len(t)))
    u *= (1 - np.exp(-(f/low)**4)) * np.exp(-(f/high)**4)
    return unit(np.fft.irfft(u, n=len(t)))


def tone(hz, t):
    return np.sin(2*PI*np.cumsum(np.broadcast_to(hz, t.shape)) / RATE)


def env(t, attack=.001, tail=.1):
    return -np.expm1(-t/attack)*np.exp(-t/tail)


def pan(x, pos=0.0):
    a = (np.clip(pos, -1, 1) + 1) * (PI/4)
    return np.stack((x*np.cos(a), x*np.sin(a)), axis=1)


def mix(*parts):
    """Layer (delay seconds, sound, gain, left-right position) events."""
    end = max(round(delta*RATE)+len(x) for delta, x, *_ in parts)
    out = np.zeros((end, 2))
    for delay, x, gain, pos in parts:
        i = round(delay*RATE)
        out[i:i+len(x)] += (pan(x, pos) if x.ndim == 1 else x) * gain
    return out


def room(x, amount=.24, seconds=.35):
    """Decorrelated early reflections and a diffuse, damped tail."""
    start = x if x.ndim == 2 else pan(x)
    n = int(seconds*RATE)
    out = np.pad(start, ((0, n), (0, 0)))
    for i in range(2):
        t = np.arange(n)/RATE
        response = band(t, 140, 5600) * env(t, .008, seconds*.21)
        response = response / np.linalg.norm(response)
        dry = .84*start[:,i] + .16*start[:,1-i]
        k = 1 << (len(out)-1).bit_length()
        wet = np.fft.irfft(np.fft.rfft(dry,k)*np.fft.rfft(response,k),k)
        out[:,i] += amount*wet[:len(out)]
    return out


def hit(freq, decay=.07, rough=.18, brightness=1., modes=(1,1.51,2.32,3.77,5.21)):
    """A resonating surface struck by a short noise impulse."""
    t = clock(decay*6+.014)
    x = np.zeros_like(t)
    for i, m in enumerate(modes):
        if freq*m > 19000:
            continue
        x += tone(freq*m + freq*.07*np.exp(-t/.004), t) * env(t,.00042,decay/(1+i*.27)) * (.51*brightness)**i
    x += rough * band(t, max(130, freq*.52), min(19000, freq*6+3000))*env(t,.0003,.011)
    return unit(x)


def puff(duration, low, high, peak=.34, power=2):
    t = clock(duration)
    u = t/duration
    v = np.where(u < peak, u/peak, (1-u)/(1-peak))
    return unit(band(t, low, high)*np.sin(PI/2*v)**power)


def air(duration, low, high, peak, direction=1, strength=1, flutter=0):
    t = clock(duration)
    u = t/duration
    w = np.clip(np.where(u<peak,u/peak,(1-u)/(1-peak)),0,1)
    m = np.sin(PI*w*.5)**(1.5*strength)
    core = band(t,low,low*3) * m
    hiss = band(t,high*.38,high) * m**2.5
    bite = band(t,low*2, high*.6) * m**1.2
    x = core*.85 + bite*.73 + hiss*.4
    if flutter:
        x *= .69+.31*np.sin(t*2*PI*flutter+np.sin(PI*4*u))
    move = np.tanh((u-peak)*5)*.82*direction
    return pan(x, move)


def pitch(start, end, duration, bend=1, grit=0, wobble=0):
    t = clock(duration)
    u = t / duration
    hz = end + (start-end)*(1-u)**bend
    hz *= 1+wobble*np.sin(2*PI*u*4.7)
    x = tone(hz,t) + .14*tone(hz*2.04,t)
    amp = np.minimum(1,t/.009)*np.minimum(1,(duration-t)/.035)
    return (x+grit*band(t,160,6500))*amp


def drop(base, size, down=True):
    t=clock(size)
    hz=base*(1+(.4 if down else -.47)*np.exp(-t/(size*.088)))
    return unit(tone(hz,t)*env(t,.0008,size*.16)+band(t,800,8600)*env(t,.001,.004)*.46)


def scatter(n, span, source, width=.45, jitter=.35, falloff=.35):
    parts=[]
    for i in range(n):
        pos=(i+rng.random()*jitter)/max(1,n-1+jitter)
        parts.append((span*pos,source(i),rng.uniform(.55,1)*(1-pos*falloff),rng.uniform(-width,width)))
    return mix(*parts)


def click(base, wood=0):
    return hit(base, .015+wood*.025, .78,.97,(1,1.66,2.8,4.24))


def type_keys(n, span, freq, depth):
    def key(i):
        f=freq*rng.uniform(.84,1.19)
        return mix((0,click(f),1.,-.2),(.005,hit(f*.48,.023,.54),depth,.08),
                   (rng.uniform(.034,.078),click(f*1.42),.46,.18))
    return scatter(n, span, key, jitter=.85,falloff=0)


def soft_rattle(n,span,lo,hi):
    return scatter(n,span,lambda _:puff(rng.uniform(.008,.04),lo*rng.uniform(.5,1.4),hi),jitter=.92,falloff=.12)


def bed(sec,lo,hi,swells,width=.55):
    t=clock(sec)
    f=np.sin(PI*t/sec)**.44
    g=.69+.21*np.sin(2*PI*swells*t/sec)+.1*np.cos(2*PI*swells*2.3*t/sec)
    return pan(f*g*band(t,lo,hi),-width)+pan(f*g*band(t,lo,hi),width)


def rumble(duration, freq, fade=.86, amount=.4):
    t=clock(duration)
    u=t/duration
    return (tone(freq*(1+.5*np.exp(-t/.19)),t)*.42+band(t,26,165)+amount*band(t,165,960))*env(t,.005,fade*duration*.31)*(1-u)**.34


def add(cat,name,fn,tags):
    global rng
    key = 'studio-' + re.sub('[^a-z0-9]+','-',name.lower()).strip('-')
    assert key not in SOUNDS
    seed = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8],'little')
    rng = np.random.default_rng(seed)
    samples = fn()
    if samples.ndim==1:
        samples=pan(samples)
    assert samples.shape[1]==2 and np.isfinite(samples).all() and np.max(np.abs(samples))>0.00001
    samples -= samples.mean(axis=0)
    # Avoid a DC edge and click when cutting directly to silence.
    samples[:48] *= np.sin(np.linspace(0,PI*.5,48))[:,None]**2
    n = min(1056, len(samples)//5)
    samples[-n:] *= np.cos(np.linspace(0,PI*.5,n))[:,None]**2
    # Preserve transients but control outliers and leave at least 3 dB of headroom.
    x = unit(np.tanh(unit(samples)*1.65))
    energy = np.max([np.mean(z*z) for z in np.array_split(x,max(1,len(x)//4800))])
    x *= min(.70,.19/np.sqrt(energy))
    pcm=np.rint(x*32767).astype('<i2')
    waveform=[float(np.max(np.abs(z))) for z in np.array_split(pcm,64)]
    bars=[round(v/max(waveform),4) for v in waveform]
    meta=dict(id=key,name=name,file=key+'.wav',category=cat,duration=len(pcm)/RATE,bars=bars,tags=tags.split())
    SOUNDS[key]=meta,pcm


def build():
    SOUNDS.clear()
    for name,d,lo,hi,pk,lr,bend,flutter in [
        ('Ribbon swipe',.38,570,11100,.51,-1,2,0),('Cut through air',.22,145,8200,.43,1,2.6,0),
        ('Heavy pass',.99,59,2800,.52,-1,1.32,0),('Foil swish',.52,1150,14400,.59,1,1.35,32),
        ('Short push',.18,175,4400,.65,0,1.2,0),('Whip pan',.63,128,12800,.37,1,2.42,0),
        ('Feather drift',1.31,820,7800,.6,-1,.7,9),('Vacuum pull',1.06,130,6200,.93,0,.8,0),
        ('Propeller pass',1.43,87,2900,.43,1,1,24),('Crosswind',2.05,128,5500,.69,-1,1.02,5),
        ('Blade swipe',.29,410,13600,.28,-1,2.2,0),('Low rush',.68,52,1520,.75,1,1.68,15),
        ('Close brush',.49,320,6700,.25,-1,.7,13),('Lens pull',.72,235,4200,.76,1,1,0)]:
        add('Swooshes',name,lambda:air(d,lo,hi,pk,lr,bend,flutter),'transition whoosh motion wind zoom')
    add('Swooshes','Double whip',lambda:mix((0,air(.4,130,5800,.5),1,0),(.18,air(.45,250,9100,.62,-1),.78,0)),'swipe whip transition')
    add('Swooshes','Bass flyby',lambda:room(mix((0,air(.93,75,3800,.5,-1),1,0),(.12,pitch(140,42,.7,1.6)*np.hanning(round(.7*RATE)),.58,0)),.14,.39),'pass cinematic low')

    for name,n,d,f,depth in [('Keyboard typing',23,2.95,760,.51),('Laptop keys',16,1.56,1440,.2),
                              ('Mechanical keys',9,1.25,510,.91),('Space bar',1,0,288,1.27)]:
        add('ASMR',name,lambda:type_keys(n,d,f,depth),'click type computer foley')
    for name,l,h,n,d in [('Paper rub',770,9100,90,1.6),('Crinkled foil',3400,13400,127,1.2),
                         ('Soft fingertips',290,3500,75,2.1),('Fine sand',1600,9600,195,2.3)]:
        add('ASMR',name,lambda:mix((0,soft_rattle(n,d,l,h),1,0),(0,bed(d,l,h,3),.43,0)),'rustle texture close')
    add('ASMR','Water droplets',lambda:room(scatter(8,2.7,lambda i:drop(rng.uniform(460,1350),.155,False),jitter=.99),.28,.43),'water drop tap wet')
    add('ASMR','Fingernail taps',lambda:scatter(6,.89,lambda i:hit(840+i*13,.037,.64),jitter=.39),'table tap wood')
    add('ASMR','Glass rub',lambda:mix((0,bed(1.79,3900,12200,3),1,0),(.1,pitch(2810,2720,1.47,1,.06,.033),.08,0)),'glass smooth squeak')

    for name,base,dec,bright,space in [
        ('Desk bell',1092,.53,1.19,.47),('Glass ping',1875,.19,1.17,.32),('Counter bell',778,.33,1.2,.2),
        ('Porcelain tap',2440,.11,.92,.11),('Door chime',583,.5,.78,.66),('Tiny notification',1650,.116,.51,.13),
        ('Crystal strike',2508,.54,.72,.31),('Soft confirmation',895,.105,.53,.16),('Hollow bell',447,.65,1.52,.84),
        ('Silver ring',3095,.25,.95,.44)]:
        add('Ding',name,lambda:room(hit(base,dec,.04,bright,(1,2.69,3.05,4.75,6.14)),.19,space),'notification bell metal ping')
    add('Ding','Bicycle bell',lambda:room(mix((0,hit(1632,.29,.2),1,0),(.13,hit(1614,.38,.38),.88,.1)),.21,.41),'bike ring')

    add('Vlog','Open bottle cap',lambda:mix((0,click(2200),.8,0),(.018,drop(430,.14),1.,-.03),(.027,puff(.68,4100,15500,.05),.43,.18),(.24,soft_rattle(46,.48,3600,11900),.098,0)),'drink cork fizz bottle pop')
    add('Vlog','Camera shutter',lambda:mix((0,click(1280),1,-.22),(.016,click(420),1,.18),(.047,puff(.093,100,5630),.49,0),(.091,click(1240),.6,.24),(.109,hit(680,.018,.67),.57,0)),'photo snap camera')
    add('Vlog','Can tab and fizz',lambda:mix((0,hit(1960,.029,.4,1.32),.62,.1),(.128,click(1090),1,0),(.14,puff(1.05,3100,15600,.03),.93,0),(.21,soft_rattle(65,.69,3800,13000),.23,0)),'drink soda open')
    add('Vlog','Page turn',lambda:mix((0,air(.53,1290,12000,.49),.88,0),(.089,soft_rattle(23,.34,1200,12800),.5,0),(.391,hit(145,.046,.78),.62,.38)),'paper book turn')
    for name,n,gap,base in [('Mouse click',2,.077,1130),('Double click',4,.092,1400),('Pen click',2,.159,1830),
                            ('Toggle switch',2,.028,640),('Camera dial',9,.059,1880)]:
        add('Vlog',name,lambda:mix(*[(i*gap,click(base*(1-.33*(i%2))),.9-.27*(i%2),0) for i in range(n)]),'click computer switch desktop interface')
    add('Vlog','Zip up',lambda:mix((0,scatter(38,.52,lambda i:click(600+i*20),jitter=.17),1,0),(.46,hit(1370,.073,.5),1,.24)),'zip zipper bag')
    add('Vlog','Finger snap',lambda:room(mix((0,puff(.043,750,7100,.1),.64,0),(.003,hit(505,.024,.62),1,0)),.3,.23),'snap hands transition')


    for name,a,b,d,k,w in [('Laser bolt',3200,74,.19,4,.006),('Plasma ray',1660,210,.66,1.7,.16),
                           ('Force shield',125,1420,.46,.84,.078),('Arcade zap',1040,55,.13,1.1,.055),
                           ('Pulse scan',116,2800,.85,1.25,.05),('Gravity well',398,44,1.2,.95,.084)]:
        add('Gaming',name,lambda:room(pitch(a,b,d,k,.035,w),.33,.27),'sci-fi game energy sci-fi zap')
    add('Gaming','Power outage',lambda:mix((0,pitch(861,53,.62,2.8,.08,.07),.9,0),(.53,rumble(.48,67),1,0)),'game over glitch')
    add('Gaming','Static portal',lambda:mix((0,air(1.45,84,11150,.57,0,1.2,29),1,0),(.22,pitch(90,710,.88,.77,.25,.103),.22,0)),'electric space phase')
    add('Gaming','Digital interference',lambda:scatter(36,.72,lambda i:pitch(rng.uniform(100,3800),rng.uniform(180,2100),rng.uniform(.009,.035),1,.24),jitter=.8),'glitch computer data')
    add('Gaming','Servo reload',lambda:mix((0,click(343),1,-.2),(.045,pitch(742,850,.15,1.3,.48),.42,.1),(.204,hit(283,.029,.83),1.08,.15)),'robot action mechanical')
    add('Gaming','Shield break',lambda:mix((0,drop(190,.39),1,0),(.03,scatter(14,.28,lambda i:hit(rng.uniform(1100,3400),.08,.05,.66)),.44,0)),'glass break crack')

    for name,f,spd,d,noise in [('Engine idle',57,26,3.5,1),('Projector',125,18,2.8,.74),('Old fan',47,11,3.7,.5),
                               ('Drill motor',291,71,1.6,.83),('Electric razor',138,109,2.2,.87),('Small drone',191,46,2.4,.75)]:
        def motor():
            t=clock(d)
            u=t/d
            speed=np.minimum(1,u/.095)*np.clip((1-u)*6,0,1)
            rate=f*(.52+.48*speed+.021*np.sin(13*t)+.012*np.sin(7*t))
            buzz=sum(tone(rate*i,t)/(1+i*.43) for i in (1,2,3,6,10))
            return (buzz*.23+band(t,80,4600)*noise)*(.7+.3*np.cos(2*PI*t*spd))*speed**.72
        add('Machines',name,motor,'motor machine whirr loop mechanical')
    add('Machines','Hydraulic piston',lambda:mix((0,hit(108,.071,.83),1,0),(.035,puff(.92,1300,11300,.06),1,0),(.83,hit(156,.049,.93),.8,.05)),'hiss air pressure release')
    add('Machines','Ratchet wheel',lambda:scatter(27,1.26,lambda i:hit(690+(i%2)*75,.011,.86,1.29),jitter=.11),'metal gear crank')
    add('Machines','Mechanical latch',lambda:mix((0,click(538),.7,0),(.079,hit(197,.09,.78),1,0),(.118,click(892),.48,0)),'door lock machine')
    add('Machines','Circuit relay',lambda:mix((0,click(1627),.7,0),(.013,click(703),1,0),(.382,click(1005),.6,0)),'power switch relay')

    for name,a,b,d,k,w in [('Rubber stretch',240,1380,.47,.66,.089),('Cartoon fall',1540,127,.92,1.43,.008),
                            ('Slide whistle',390,2010,.57,1.25,.026),('Wobbly spring',124,650,.71,1.3,.33),
                            ('Slinky drop',911,114,.54,1.03,.29),('Tiny squeak',2630,1360,.153,.66,.16)]:
        add('Cartoon',name,lambda:pitch(a,b,d,k,.021,w),'toon funny swoop rubber')
    add('Cartoon','Bubble burst',lambda:scatter(9,.54,lambda i:drop(rng.uniform(450,1220),.127,False),jitter=.8),'bubble soap liquid pop')
    add('Cartoon','Cork pop',lambda:drop(238,.19,False),'bottle cork pop')
    add('Cartoon','Rubber bounce',lambda:mix(*[(.82*(1-.62**i),drop(202+i*39,.18,False),.84**i,.1*i-.2) for i in range(7)]),'ball bounce cartoon')

    for name,f,d,bend in [('Quick boing',390,.43,.4),('Bent ruler',155,.82,.23),('Doorstop wobble',103,1.26,.28),
                           ('Googly eyes',785,.385,.27),('Elastic twang',338,.7,.17)]:
        def spring():
            t=clock(d)
            freq=f*(1+.51*np.exp(-28*t)+bend*np.sin(2*PI*(9+f/54)*t)*np.exp(-5*t))
            return (tone(freq,t)+.31*tone(2.4*freq,t))*env(t,.0007,d*.25)
        add('Funny',name,spring,'comic spring joke cartoon')
    add('Funny','Squeaky toy',lambda:mix((0,pitch(814,1790,.17,.7,.044,.044),.9,-.1),(.17,pitch(1811,1021,.21,2,.023,.036),.7,.1)),'squeak toy')
    add('Funny','Duck feet',lambda:scatter(6,1.39,lambda i:pitch(159+i*14,354,.116,1,.07,.08),width=.32,jitter=.12,falloff=.05),'comic walk waddle')
    add('Funny','Marble clatter',lambda:scatter(17,.7,lambda i:hit(rng.uniform(675,1180),.034,.34),jitter=.94,falloff=.91),'drop roll fail')

    for name,f,d in [('Awkward cricket',4480,.53),('Double take',2670,.27),('Tiny protest',3200,.63)]:
        def chirp():
            t=clock(d)
            return tone(f*(1+.044*np.sin(2*PI*t*18)),t)*np.maximum(0,np.sin(t*2*PI*18))**3*np.sin(PI*t/d)**.42
        add('Comedy',name,lambda:mix((0,chirp(),1,-.34),(d+.18,chirp(),.63,.34)),'pause awkward chirp cricket')
    add('Comedy','Record brake',lambda:mix((0,pitch(1260,67,.29,1.82,.65,.149),.55,0),(.15,puff(.28,560,8300,.14),.75,0)),'rewind scratch stop')
    add('Comedy','Flat buzzer',lambda:np.tanh(4*pitch(145,138,.68,1,.002,.015)),'incorrect wrong game show')
    add('Comedy','Comic thwack',lambda:mix((0,air(.167,247,6900,.69),.9,0),(.114,hit(171,.055,.91),1,0),(.117,puff(.096,960,13500,.075),.99,0)),'slap punch impact')
    add('Comedy','Comic tumble',lambda:scatter(10,.88,lambda i:hit(rng.uniform(80,480),rng.uniform(.028,.077),.7),jitter=.96),'fall crash stumble')
    add('Comedy','Tiny deflation',lambda:mix((0,pitch(337,61,.95,1.12,.048,.26),.72,0),(.08,puff(1.04,1500,6800,.08),.62,0)),'air joke fizz')

    for name,f,dec,r,ambient in [('Slate clap',467,.02,.99,.2),('Studio knock',208,.05,.47,.27),
                                ('Reveal punch',98,.19,.64,.33),('Desk slam',121,.086,.92,.46),
                                ('Spotlight switch',584,.031,.9,.52),('Wood block',650,.055,.72,.25)]:
        add('Variety Show',name,lambda:room(hit(f,dec,r,1.22),.43,ambient),'show emphasis impact comedy hit')
    add('Variety Show','Correct button',lambda:room(drop(1230,.4,False),.21,.4),'pop answer game')
    add('Variety Show','Time out',lambda:mix((0,pitch(294,290,.23,1,.05),1,0),(.29,pitch(294,290,.27,1,.05),1,0)),'timeout buzzer')
    add('Variety Show','Voting clicks',lambda:mix(*[(.9*(i/24)**1.8,click(810),1-i*.019,0) for i in range(24)]),'tick game wheel spin')
    add('Variety Show','Curtain sweep',lambda:mix((0,air(1.27,191,5100,.44,-1,.9,7),1,0),(.08,soft_rattle(49,1.02,580,6300),.23,0)),'show entrance wipe')


    def clap():
        parts=[(i*rng.uniform(.001,.003),puff(rng.uniform(.025,.06),rng.uniform(310,1150),rng.uniform(4900,11200),.045),1.-i*.11,0) for i in range(4)]
        return mix(*parts)[:,0]
    for name,count,span,tail in [('Single hand clap',1,0,.2),('Three hand claps',3,.51,.27),('Small audience',42,2.1,.51),
                                 ('Theater applause',189,4.7,1.05),('Crowd ovation',368,5.2,1.43),('Polite applause',24,2.8,.37)]:
        def audience():
            sounds=scatter(count,span,lambda _:clap(),width=.9 if count>4 else .12,jitter=.99 if count>3 else .13)
            return room(sounds,.54,tail)
        add('Cheers',name,audience,'audience applause crowd clap')
    add('Cheers','Stadium roar',lambda:room(mix((0,bed(4,180,1450,1),.97,0),(.2,bed(3.53,600,3400,1),.75,0),(.42,scatter(126,2.4,lambda _:clap(),.88,.98),.13,0)),.68,1.48),'crowd audience stadium wash')
    add('Cheers','Air horn',lambda:room(np.tanh(2*pitch(458,433,.86,1,.13,.003)),.43,.94),'celebrate horn sports')
    add('Cheers','Party popper',lambda:mix((0,hit(181,.07,.8),1,0),(0,puff(.15,870,13200,.04),1,0),(.07,soft_rattle(64,1.25,2100,10200),.22,0)),'confetti firework pop')

    for name,sec,f1,f2,hiss in [('Distant freeway',5.7,56,1700,.31),('Train tunnel',4.5,38,330,.23),
                                ('Elevator room',3.4,65,258,.12),('Roadside rain',5.6,84,3060,.81)]:
        add('City',name,lambda:mix((0,bed(sec,f1,f2,1.5),1,0),(.11,bed(sec-.14,950,9450,2.6),hiss,0),(.33,air(sec*.61,170,4710,.5,-1),.39,0)),'traffic street urban background')
    add('City','Train crossing',lambda:mix((0,air(4.1,58,2800,.47,1,1,8),1,0),(.47,scatter(14,2.81,lambda i:hit(139+i%2*22,.044,.4),jitter=.11),.36,0)),'train rail wheels pass')
    add('City','Passing scooter',lambda:mix((0,air(2.7,150,2800,.48,-1),1,0),(.1,pitch(320,159,2.32,1.8,.18,.056)*np.hanning(round(RATE*2.32)),.39,np.linspace(.8,-.8,round(RATE*2.32)))),'moped traffic engine')
    add('City','Subway brakes',lambda:mix((0,bed(3.1,69,853,1.72),1,0),(.5,pitch(2610,2230,1.65,1,.18,.015),.147,.18),(1.85,puff(.9,1400,7110,.08),.67,0)),'train station metal squeal')
    add('City','Car horn',lambda:room(np.tanh(pitch(362,350,.34,2,.02)*2+pitch(452,443,.34,1)*1.2),.33,.6),'traffic honk')
    add('City','Street footsteps',lambda:room(scatter(8,2.94,lambda i:mix((0,hit(124+(i%2)*26,.035,.47),1,0),(.034,puff(.119,710,7500,.12),.52,0))[:,0],width=.29,jitter=.11),.32,.35),'walk concrete steps')

    for name,sec,lo,hi,speed in [('Quiet interior',5.78,54,510,1.44),('Gale in the trees',6.33,186,2420,2.64),
                                ('Sea wash',6.15,144,6300,1.12),('Shower water',4.33,1790,13100,6.2),
                                ('Deep underwater',5.09,36,216,1.26),('Dry leaves',3.93,1260,8580,1.73)]:
        add('Ambience',name,lambda:mix((0,bed(sec,lo,hi,speed),1,0),(.104,air(sec-.13,lo*.6,hi,.43,-1,.87),.65,0)),'ambient nature background air')
    add('Ambience','Rolling thunder',lambda:room(mix((0,rumble(3.5,36,.96),1,0),(.4,rumble(4.3,42,1.45),.65,.29),(1.5,rumble(2.7,57,.9),.45,-.23)),.74,1.53),'thunder storm rumble weather')
    add('Ambience','Rain on glass',lambda:mix((0,bed(5.85,1730,13800,1),1,0),(.08,scatter(280,5.59,lambda i:drop(rng.uniform(570,2780),.058),width=.92,jitter=.99,falloff=.12),.34,0)),'rain drops window storm')
    add('Ambience','Campfire',lambda:mix((0,bed(5.45,112,1430,3.17),.79,0),(.1,scatter(71,5.15,lambda i:puff(rng.uniform(.012,.047),300,9000,.073),.79,.97),.5,0)),'fire crackle camping warmth')
    add('Ambience','Stream and bubbles',lambda:mix((0,bed(5.1,1100,8210,2.61),1,0),(.05,scatter(84,4.91,lambda i:drop(rng.uniform(450,1150),.082,False),.66,.88,.15),.25,0)),'water flowing river')

    for name,d,f,a in [('Trailer slam',1.38,46,.6),('Cavern impact',2.49,59,.79),('Low thump',.61,73,.37),
                       ('Deep shock',2.17,36,.59),('Sharp reveal',.78,122,.85)]:
        add('Stings',name,lambda:room(mix((0,rumble(d,f,1.03,a),1,0),(.001,hit(f*2.7,.086,a),.74,0),(.012,puff(.2,325,8300,.08),a,0)),.4,d*.54),'impact cinematic hit punch')
    add('Stings','Reverse impact',lambda:room(rumble(1.63,79)[::-1],.2,.25),'reverse anticipation whoosh')
    add('Stings','Drop and scatter',lambda:mix((0,hit(83,.21,.64),1,0),(.066,scatter(21,.94,lambda i:hit(rng.uniform(430,1950),.062,.65),.76,.91,.88),.48,0)),'impact debris smash')
    add('Stings','Metal scrape',lambda:room(mix((0,pitch(1650,320,.79,1.45,.86,.093),.36,0),(.05,air(.71,520,10700,.52,1,1.17,47),.86,0)),.32,.53),'scratch metal slide')
    add('Stings','Flash cut',lambda:mix((0,air(.33,310,7200,.73),1,0),(.24,hit(284,.075,.69),1.,0),(.26,puff(.42,2400,13400,.03),.58,0)),'flash transition whoosh light')
    add('Stings','Lens streak',lambda:mix((0,air(.84,790,13300,.31,-1),1,0),(.18,hit(2640,.38,.067,.57),.29,.17)),'transition flare bright')

    for name,d,n in [('Heartbeat',2.47,3),('Racing heart',2.6,5),('Slow heartbeat',3.89,3)]:
        def beat(i):
            return mix((0,hit(67,.071,.057,.64),1,0),(.145,hit(53,.095,.053,.78),.65,0))[:,0]
        add('Tense',name,lambda:room(scatter(n,d-d/n,beat,width=.09,jitter=.046,falloff=0),.2,.35),'pulse heart suspense')
    add('Tense','Countdown clock',lambda:scatter(5,4,lambda i:click(1630 if i%2 else 990),width=.09,jitter=0,falloff=0),'clock tick tock')
    add('Tense','Accelerating ticks',lambda:mix(*[(2.51*(1-.85**i),click(911 if i%2 else 675),.68+.01*i,0) for i in range(22)]),'timer tension suspense')
    add('Tense','Vacuum rise',lambda:mix((0,air(2.6,76,8200,.975,0,.69),1,0),(.4,rumble(2.17,46)[::-1],.7,0)),'transition tense buildup')
    add('Tense','Dark tremor',lambda:room(rumble(3.6,38,1.45,.035),.8,.94),'dark cinematic tension')
    add('Tense','Tunnel echo',lambda:room(mix((0,hit(210,.061,.68),1,0),(.28,hit(210,.073,.46),.61,-.7),(.58,hit(196,.071,.4),.33,.7)),1.11,2.3),'metal echo distant suspense')
    add('Tense','Warning buzz',lambda:mix(*[(i*.357,np.tanh(2.4*pitch(521,503,.189,1,.055)),1,0) for i in range(3)]),'alarm alert security')
    add('Tense','Rising friction',lambda:mix((0,air(2.08,274,12340,.91,1,.7,47),.82,0),(.26,pitch(112,1456,1.58,1.3,.22,.028)*np.linspace(0,1,round(1.58*RATE)),.24,0)),'riser build transition')

def render(folder):
    folder=Path(folder)
    folder.mkdir(exist_ok=True,parents=True)
    if folder.is_symlink() or any(folder.iterdir()):
        raise FileExistsError('Choose an empty new output folder')
    node=shutil.which('node')
    if not node:
        raise RuntimeError('Install Node.js 22.13 or later to render the shared sound bank')
    module=Path(__file__).resolve().with_name('render_bank.mjs')
    # Only internal IDs become paths. Call the runtime directly and keep
    # the original WAVs and IDs intact for projects made in earlier editors.
    result=subprocess.run([node,str(module),str(folder.resolve())],check=True,stdout=subprocess.PIPE,timeout=600)
    shared=json.loads(result.stdout)
    if (len(shared)!=1664 or sum(item.get('kind')=='music' for item in shared)!=192
            or sum(item.get('kind')=='sfx' for item in shared)!=1472
            or any(item.get('license')!='CC0-1.0' for item in shared)):
        raise ValueError('Incomplete shared sounds')
    build()
    rows=[]
    for key,(info,pcm) in SOUNDS.items():
        digest=hashlib.sha256(pcm.tobytes()).hexdigest()
        info['file']=key+'-'+digest[:12]+'.wav'
        with wave.open(str(folder/info['file']),'wb') as stream:
            stream.setnchannels(2)
            stream.setframerate(RATE)
            stream.setsampwidth(2)
            stream.writeframes(pcm.tobytes())
        info['sha256']=hashlib.sha256((folder/info['file']).read_bytes()).hexdigest()
        rows.append(info)
    rows.extend(shared)
    for key in ('id','file','sha256','name'):
        if len({row[key] for row in rows})!=len(rows):
            raise ValueError('Duplicate '+key+' in library')
    data={'version':1,'sounds':rows}
    with (folder/'library.json').open('x',encoding='utf-8') as f:
        json.dump(data,f,indent=2,ensure_ascii=False)
    print(len(rows),'stereo sounds in',len(set(r['category'] for r in rows)),'categories')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination',type=Path)
    render(parser.parse_args().destination)
