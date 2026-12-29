// SPDX-License-Identifier: AGPL-3.0-or-later
// Shared offline score and synthesizer. The web editor renders a selection on
// demand. The Studio packer calls the same code ahead of time for desktop.
// CC0-1.0 covers the rendered sounds only. See studio/AUDIO-LICENSE.md.
// No recordings, external samples, model weights or network requests.
const rate=48000, tau=2*Math.PI
const frames=t=>Math.round(t*rate)
const pool=new Map()
function register(key,name,category,tags,duration,kind,score){
  const id='studio-'+key
  if(pool.has(id))throw Error('Duplicate sound')
  pool.set(id,{info:Object.freeze({id,name,category,tags:Object.freeze(tags.split(' ')),duration:frames(duration)/rate,kind,license:'CC0-1.0'}),score})
}
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/-+$/,'')
function randomFor(key){
  let seed=17
  for(const c of key)seed=Math.imul(seed^c.charCodeAt(0),16777619)
  return ()=>{
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5
    return (seed>>>0)/4294967296
  }
}

// Each row pairs eight materials/sources with eight different actions.
// The clocks below are seconds, pitches in Hz. A material changes timbre,
// resonance and range. Actions change the event sequence and articulation.
function family(category,tags,sources,actions,times,play){
  const materials=sources.split('|'),events=actions.split('|')
  materials.forEach((source,i)=>events.forEach((action,j)=>{
    const name=source+' · '+action
    register('fx-'+slug(category)+'-'+slug(name),name,category,tags,times[j],'sfx',
      synth=>play(synth,i,j))
  }))
}

// A small score holds only events, never an audio element per row.
// Time-varying oscillators and resonant noise provide the source material.
function scoreKit(key){
  const roll=randomFor(key),events=[]
  const place=(wave,at,len,level,pan,low,high,shape,curve,flutter=0)=>{
    events.push({wave,at:frames(at),n:Math.max(2,frames(len)),level,pan,low,high,shape,curve,flutter})
  }
  const wave=(at,len,f,gain,pan=0,to=f,decay=4,color=0,flutter=0)=>
    place('wave',at,len,gain,pan,f,to,decay,color,flutter)
  const noise=(at,len,hz,gain,pan=0,to=hz,peak=.08,q=.55,flutter=0)=>
    place('noise',at,len,gain,pan,hz,to,peak,q,flutter)
  const ring=(t,len,f,gain,pan=0,ratios=[1,2.72,5.43,8.94])=>{
    ratios.forEach((r,k)=>{
      if(f*r<15300)wave(t,len/(1+k*.28),f*r,gain/(1+k*1.6),pan,f*r*.998,6+k*.4)
    })
    noise(t,.018,Math.min(9000,f*4),gain*.42,pan)
  }
  const kick=(at,f,gain,pan=0,len=.3)=>{
    // Keep the pitch bend on the beater; the shell rings at a stable pitch.
    wave(at,len,f*1.09,gain,pan,f,5,.08)
    wave(at,Math.min(len,.054),f*2.9,gain*.61,pan,f,6,.06)
    wave(at,len*.24,f*5,.38*gain,pan,f*1.4,5)
    noise(at,.022,2300,gain*.27,pan)
  }
  const series=(count,span,fn,jitter=0)=>{
    for(let k=0;k<count;k++){
      const p=count>1?k/(count-1):0
      fn(span*p+(k===0?0:roll()*jitter),k,p)
    }
  }
  return {roll,events,wave,noise,ring,kick,series}
}

family('Whooshes','swoosh sweep pan whip camera travel transition wind',
  'Silk ribbon|Paper fan|Palm leaf|Foam wand|Velvet cape|Jet trail|Blade edge|Dust plume',
  'Fly left|Fly right|Rush in|Pull away|Cross twice|Slow approach|Whip and stop|Pass overhead',
  [.56,.66,.43,.72,.88,1.35,.39,1.12],({wave,noise,series},i,j)=>{
    const base=[1150,2200,840,460,310,1700,3850,715][i]
    const d=[.52,.63,.4,.69,.38,1.31,.31,1.09][j]
    const stages=j===4?2:1
    for(let k=0;k<stages;k++){
      const t=k*.39,dir=j===0||k?-1:1
      const p=[.52,.37,.84,.16,.6,.87,.76,.5][j]
      for(const side of [-1,1]){
        noise(t,d,base*(j===3?2:.51),.72,side*dir*.88,base*(j===3?.28:2),p+side*.075,.5,2+i*2)
      }
      wave(t,d,110+i*17,.12,0,60+i*5,j===2||j===5?-2:2)
      if(i===6||i===5)wave(t,d,base*.35,.053,0,base*.17,1.7,.04)
      if(i===1||i===2||i===7)series(9,d*.68,(a,n)=>noise(t+.03+a,d*.14,2200+n*421,.1,Math.sin(n)))
    }
    if(j===6)noise(.28,.09,1760,.81,0,140)
  })
family('Impacts','hit bass impact boom punch trailer drop action slam',
  'Granite|Clay|Padded glove|Oak slab|Steel plate|Stone wall|Steel drum|Concrete block',
  'Contact|Double hit|Aftershock|Bounce|Crack|Dive|Distant fall|Triple strike',
  [.61,.7,1.45,.98,.42,.81,1.32,1.18],({wave,noise,kick,ring},i,j)=>{
    const f=[58,75,93,115,226,44,88,63][i]
    const times=[[0],[0,.187],[0,.44,.73],[0,.31,.51,.65,.74],[0,.032],[.22],[0,.15,.38],[0,.16,.52]][j]
    if(j===5)noise(0,.24,3200,.53,0,240,.94)
    times.forEach((t,k)=>{
      const a=(j===7&&k===2?1.2:1)/(1+k*.53),tail=j===2||j===6?.67:.32
      kick(t,f*(1+k*.035),a,k%2?.23:-.08,tail)
      noise(t,.11+i*.015,1100+330*i,a*(j===4?1.4:.5),0,f*2,.007)
      if(i===4||i===6||i===3)ring(t,tail,f*1.9,a*.49,-.09)
      if(j===2||j===6)wave(t,tail,48,.33*a,.22,30,4.2,.15)
    })
  })
family('Buttons','ui interface switch button tap pop keyboard click menu',
  'Arcade pad|Rubber key|Tactile key|Glass control|Metal switch|Camera button|Plastic latch|Trackpad',
  'Press|Release|Double tap|Long press|Toggle|Quick sequence|Confirm|Lock',
  [.18,.16,.32,.52,.27,.59,.33,.42],({noise,ring,wave},i,j)=>{
    const f=[620,282,905,2190,1223,747,532,1599][i]
    ;[[0],[.01],[0,.132],[0,.36],[0,.064],[0,.06,.17,.28,.37,.45],[0,.094,.145],[0,.16,.213]][j].forEach((t,k)=>{
      const up=j===1||k%2
      const a=up?.62:1
      noise(t,.039,2400+411*i,a*.7,(k%3-1)*.14,580,.026)
      ring(t,.091,f*(up?1.36:1),a*.57,0,i===3?[1,2.01,4.1]:[1,1.6,3.45])
      wave(t,.056,260,a*.42,0,up?310:123,6)
      if(j===7&&k===2)noise(t,.127,153,.81)
    })
  })
family('Alerts','digital ui interface beep notification bell chime text message',
  'Mail|Reminder|Inbox|Beacon|Bubble|Chat|Radar|Locator',
  'Arrival|Dismiss|Pending|Success|Error|Unlock|Reconnect|Attention',
  [.55,.68,.87,.81,.62,.54,1.14,1.31],({wave,ring},i,j)=>{
    const f=[556,698,823,430,990,618,1120,347][i]
    const line=[[0,7], [3,-4], [0,0,0], [0,4,9], [1,0,-5], [-7,0,5],[0,7,0,12],[0,12,0,12,0]][j]
    line.forEach((step,k)=>{
      const at=k*[.104,.174,.23,.115,.113,.076,.19,.198][j]
      const n=f*2**(step/12)
      if(i%3===1)ring(at,.32,n,.81,0,[1,2.02,3.09])
      else wave(at,.34,n*(i===4?.53:1),1,.18*Math.sin(k*2),n,4.8,.027*i)
    })
  })
family('Footsteps','walking running footsteps step movement foley floor',
  'Cork floor|Gravel path|Wood stair|Hard tile|Packed snow|Sand trail|Wet pavement|Leaf litter',
  'Single step|Walking pair|Walk past|Jog|Sprint|Stumble|Stop short|Slow approach',
  [.44,.96,2.09,1.76,1.52,1.39,1.21,2.64],({kick,noise,roll,series,ring},i,j)=>{
    const f=[134,75,116,168,81,93,109,121][i]
    const times=[[0],[0,.46],[0,.51,1.02,1.52],[0,.3,.62,.94,1.26],[0,.21,.4,.61,.8,1,1.19],[0,.37,.55,.67,.91],[0,.3,.56,.69],[0,.7,1.41,2.08]][j]
    times.forEach((t,k)=>{
      const p=k/Math.max(times.length-1,1),pan=j===2?p*1.6-.8:k%2?.16:-.16
      const a=(.88+roll()*.12)*(j===7?.28+p*.72:1)
      kick(t,f*(1+roll()*.09),a,pan,.14)
      noise(t+.045,.116,[715,4300,1010,2630,1840,1210,3781,5430][i],.55*a,pan,1700,.44)
      if([1,4,5,6,7].includes(i))series(14,.144,(offset)=>noise(t+.036+offset,.023,1700+roll()*5800,a*.29,pan+roll()*.12),.015)
      else ring(t+.042,.17,f*3.1,.38*a,pan)
    })
    if(j===6)noise(.72,.401,411,.91,.23,2700,.44,.27,14)
  })
family('Water','droplet rain water splash liquid bubbles drip pour underwater',
  'Dew|Sink|Shallow pool|Drain|Spring|Cave pool|Glass jug|Hot pan',
  'One drop|Ripples|Slow drips|Bubbles|Pour|Splash|Trickle|Last drops',
  [.43,.92,1.84,1.36,2.29,.84,2.25,1.61],({roll,series,noise,wave},i,j)=>{
    const n=[1,5,3,17,59,24,37,6][j],d=[0,.57,1.44,1,1.96,.44,1.91,1.13][j]
    if(j===4||j===5||j===6)noise(0,d+.28,1700,.48,0,540,.28,.77,17)
    series(n,d,(t,k,p)=>{
      const f=[810,615,370,219,950,310,669,1670][i]*(.8+roll()*.49)*(j===4?1+p*.82:1)
      const pan=roll()*.9-.45
      wave(t,.136+roll()*.09,f,.57,pan,f*(1.72+roll()),5,.06)
      noise(t,.056,f*4,.29,pan,f,.016)
      if(i===5)wave(t+.094,.131,f,.18,-pan,f*1.64,4)
    },.036)
  })

family('Workshop','foley metal wood diy tool construction tap rattle work',
  'Tin roof|Aluminum tube|Brass plate|Iron gate|Steel bolt|Bench vise|Wood block|Hollow pipe',
  'Tap|Hammer blows|Rattle|Drag|Loose hinge|Drop and roll|Knock twice|Tighten',
  [.48,1.57,1.21,1.53,1.32,1.45,.89,1.65],({roll,ring,noise,series,wave},i,j)=>{
    const f=[304,550,976,164,779,420,351,229][i]
    const n=[1,4,23,8,3,9,2,16][j],span=[0,1.11,.83,1.12,.93,.99,.33,1.23][j]
    if(j===3||j===4)noise(0,span+.22,f*3,.56,0,f*4,.39,.58,16)
    series(n,span,(t,k,p)=>{
      if(j===5)t=(1-(1-p)**2)*span
      const hz=f*(.99+roll()*(j===2?.21:.02))*(j===7?.84+.6*p:1)
      ring(t,i===6?.14:.39,hz,.6+roll()*.44,Math.sin(k)*.26,i===6?[1,1.41,2.34]:[1,2.77,4.53,7.82])
      if(j===4||j===7)wave(t,.143,hz*2,.18,0,hz*2.44,1.6,.53,39)
    },.02)
  })
family('Fabric','cloth rustle tear clothing paper foley texture crackle',
  'Canvas|Denim|Wool|Tissue|Map paper|Packing film|Linen|Leather',
  'Brush|Unfold|Crumple|Rip|Fold and press|Flap|Shuffle|Roll up',
  [.36,.78,1.42,.61,.89,1.13,1.29,1.6],({noise,roll,series,kick},i,j)=>{
    const f=[1700,1170,760,5100,2800,6700,2310,460][i]
    const d=[.3,.7,1.32,.55,.81,1.04,1.2,1.51][j]
    const passes=[1,2,4,1,2,3,5,6][j]
    for(let k=0;k<passes;k++){
      const at=d*k/passes,len=d/passes
      noise(at,len,f,.63,k%2?.4:-.28,f*(k%2?.52:1.49),j===3?.15:.52,.83,8+i)
      if([0,1,4,7].includes(i))kick(at+.03,120+i*13,j===5?.44:.16,0,.09)
      series(j===3?41:j===0?4:13,len*.74,(t)=>{
        noise(at+t+len*.09,.009+.034*roll(),f*(.73+roll()),.45,roll()-.5)
      },.009)
    }
  })
family('Nature','ambience weather outdoors rain wind storm ocean stereo',
  'Coast|Tree canopy|Summer shower|Grassy field|Winter wind|Brook|Rain on glass|Distant thunder',
  'First gust|Swelling|Two waves|Moving left|Moving right|Slow fall|Near and far|Long bed',
  [1.44,2.35,3.48,2.53,2.92,3.02,3.71,4.89],({noise,wave,series,roll},i,j)=>{
    const d=[1.41,2.32,3.42,2.5,2.87,2.96,3.67,4.87][j]
    const hz=[390,1230,2980,1950,225,2020,3680,68][i]
    for(const side of [-1,1]){
      noise(0,d,hz*.68,.74,side*.86,hz*1.24,[.18,.81,.34,.48-.27*side,.5+.27*side,.09,.54,.42][j],.71,1+i*.32)
      if(j===2||j===6)noise(d*.37,d*.58,hz+.1*roll()*hz,.87,side*.65,hz*.71,.61)
    }
    if(i===4||i===7)wave(.042,d*.94,hz,.19,-.14,hz*.58,2.3,.08,3)
    if(i===0)noise(.12,d*.81,2400,.23,.12,5200,.68)
    if([1,2,3,5,6].includes(i))series(110,d-.17,(t,k)=>{
      const f=hz*(.42+1.4*roll())
      if(i===5||i===6)wave(t,.065,f*.28,roll()*.13,roll()*1.6-.8,f*.58,6)
      noise(t,.023+.071*roll(),f,roll()*.22,Math.sin(k+1)*.88)
    },.071)
  })
family('Machines','motor vehicle transport engine electric mechanical start idle',
  'Lift motor|Small fan|Scooter|Turbine|Propeller|Cargo train|Electric cart|Factory belt',
  'Spin up|Power down|Drive by|Approach|Depart|Idle|Brake|Overdrive',
  [1.49,1.73,2.38,2.54,2.47,2.02,1.7,2.31],({wave,noise,series},i,j)=>{
    const f=[127,68,109,408,88,52,225,64][i],d=[1.43,1.67,2.34,2.51,2.42,1.99,1.63,2.27][j]
    const from=f*[.28,1.75,1.21,.65,1.44,.99,1.51,1.29][j],to=f*[1.64,.19,.69,1.32,.66,1.03,.53,2.1][j]
    for(const side of [-1,1]){
      const pan=j===2?.94*side:.31*side
      const peak=j===2?.51+side*.16:[.85,.17,.6,.87,.12,.5,.34,.74][j]
      noise(0,d,from*7,.83,pan,to*6,peak,.41,3+i*2.1)
      for(let h=1;h<=4;h++)wave(.005,d-.03,from*h*(1+side*.004),.39/h,pan,to*h,j===0||j===3?-1.7:1.1,.12,8+i)
    }
    if(i===5||i===7)series(12,d-.1,t=>noise(t,.084,933,.5))
    if(j===6)wave(d*.5,d*.44,2280,.23,0,1020,.9,.43,23)
  })
family('Robotics','servo robot gear shutter focus camera mechanical technology sci fi',
  'Lens|Shutter|Scanner|Hydraulic arm|Drone|Antenna|Air lock|Micro servo',
  'Open|Close|Refocus|Calibrate|Stuck|Retract|Sweep|Reboot',
  [.51,.43,.79,1.28,1.17,.74,1.13,1.69],({ring,noise,wave,series},i,j)=>{
    const f=[760,1384,2190,251,488,675,182,1611][i]
    const d=[.49,.41,.76,1.23,1.12,.7,1.07,1.61][j]
    const n=[1,1,3,5,8,2,1,4][j],len=(d-.13)/n
    series(n,(n-1)*len,(t,k,p)=>{
      const up=(j+k)%2===0
      const h=f*(j===7?.52+p*.74:1)
      wave(t,len*.86,h,.33,0,h*(up?1.81:.42),1.67,.21,35+i*3)
      noise(t,len*.89,h*2,.73,.25,h*3,.41,.35,25+j)
      ring(t+len*.81,.12,f*.5,.72,-.18)
    })
  })
family('Digital','glitch stutter pixel error digital glitch static data buffer',
  'Pixel dust|Packet loss|Radio scan|Tape jam|Data burst|Broken signal|Screen jitter|Short circuit',
  'Interrupt|Stutter|Freeze|Scatter|Dropout|Fast forward|Rewind|Break apart',
  [.29,.79,.65,1.03,.83,.98,1.24,1.58],({roll,series,noise,wave},i,j)=>{
    const f=[1669,286,672,164,883,119,221,1320][i]
    const d=[.24,.73,.59,.95,.76,.91,1.16,1.5][j],n=[5,15,11,19,8,27,22,32][j]
    series(n,d-.024,(t,k,p)=>{
      if(j===4&&p>.28&&p<.68)return
      const hz=f*(j===5?.32+p*2:j===6?2.4-p*1.8:j===2?1:.46+roll()*2)
      const s=d/n*(j===1?.45:.24+roll()*.86)
      const side=roll()-.5
      wave(t,s,hz,.63,side,hz*(i%2?1.4:.97),1,.43,21)
      noise(t,s,6350*roll()+215,.49,side,1675,.2,.36)
    })
  })
family('Interface','interface game arcade score notification cursor level menu synth',
  'Pixel coin|Energy cell|Laser beam|Menu marker|Portal|Pulse cannon|Life token|Power gauge',
  'Select|Spend|Level up|Level down|Deflect|Charge|Burst|Collect',
  [.27,.35,.81,.74,.41,1.12,.64,.91],({wave,noise,series},i,j)=>{
    const f=[1210,840,1720,760,332,156,1060,427][i]
    const n=[1,2,5,4,3,8,7,6][j],span=[0,.116,.48,.46,.2,.91,.44,.52][j]
    series(n,span,(t,k,p)=>{
      const h=f*2**([0,-5*p,12*p,-12*p,k%2?5:-5,9*p,7*(k%3)/3,4*k][j]/12)
      const dest=h*[1.4,.65,1.01,.93,1.31,1.2,.4,1.03][j]
      wave(t,.21,h,.9,.41*Math.sin(k),dest,4,.17,2+i*2)
      noise(t,.026,2600,.18,0,4520,.3)
    })
  })

family('Percussion','beat drum rhythm acoustic foley snare kick rim tambourine',
  'Bass drum|Tight snare|Side stick|Steel hat|Shaker|Frame drum|Floor tom|Wood claves',
  'Dry hit|Flam|Three beats|Roll|Build|Accent|Fill|Shuffle',
  [.5,.61,.94,1.16,1.94,1.37,1.29,1.64],({series,noise,ring,kick,roll},i,j)=>{
    const n=[1,2,3,14,19,5,6,8][j]
    series(n,[0,.05,.44,.81,1.57,.97,.88,1.26][j],(t,k,p)=>{
      const f=[54,185,552,4100,5500,289,92,912][i]*(1+roll()*.024)
      const a=j===4?.12+p*.91:j===1&&!k?.32:k%3?.58:1
      if(j===7&&k%2)t+=.052
      if(j===6)t=.88*p**.63
      const pan=k%2?.22:-.22
      if(i===3||i===4)noise(t,i===3?.185:.098,f,a,pan,f*1.4,i===4?.38:.069,.85)
      else if(i===7||i===2)ring(t,.137,f,a,pan,[1,1.7,3.7])
      else{
        kick(t,f,a,pan,.318)
        if(i===1||i===5)noise(t,.196,i===1?3400:2240,a,pan,1100,.063,.86)
      }
    },.004)
  })
family('Risers','trailer riser drop swell reverse build tension reveal transition',
  'Jet vapor|Metal choir|Shifting sand|Night lift|Hot wire|Wavefront|Sub surge|Siren climb',
  'Quick rise|Mounting|Long ramp|Spin down|Stop time|Tremolo|Fall and rise|Payoff',
  [.64,1.34,2.57,1.82,1.67,2.36,1.94,2.6],({wave,noise,kick},i,j)=>{
    const d=[.61,1.3,2.53,1.77,1.31,2.3,1.9,1.99][j],f=[176,391,84,137,546,232,52,275][i]
    for(const side of [-1,1]){
      const start=f*(1+side*.01)
      wave(0,d,start*(j===3?3:1),.36,side*.81,start*(j===3?.4:2.7),j===3?4:-3,.034*i,j===5?12:0)
      noise(0,d,f*3,.58,side*.77,4300+i*270,j===3?.07:.91,.65,j===5?26:2)
      if(j===6)wave(0,d*.46,2*f,.34,side*.87,f/2,2,.24)
    }
    if(j===4||j===7)kick(d,51,1.21,0,.44)
    if(j===7)noise(d,.49,3100,.66,0,175,.03)
  })
family('Crowd','human applause audience clap stadium room ceremony crowd cheers',
  'Small studio|Theater seats|Wood hall|Open air|Tiny crowd|Stone chamber|Front row|Public square',
  'Handclap|Slow claps|Rapid pair|Cheer|Ripple|Rhythmic claps|Ovation|Fade out',
  [.41,1.74,.68,1.89,2,1.76,3.51,2.41],({roll,series,noise,ring},i,j)=>{
    const count=[1,3,2,41,23,6,120,66][j]
    const crowd=count>10
    if(crowd)for(const side of [-1,1]){
      noise(0,[0,0,0,1.81,1.9,0,3.46,2.3][j],650,.23,side*.9,740,j===7?.03:.55,.64,3)
    }
    series(count,[0,1.38,.28,1.57,1.65,1.38,3.18,2.05][j],(t,k,p)=>{
      const pan=roll()*1.7-.85,f=816+i*153+roll()*307
      if(crowd)t=roll()*[0,0,0,1.57,1.65,0,3.18,2.05][j]
      const g=(.32+roll()*.68)*(j===7?1-t/2.11:1)
      for(let hand=0;hand<3;hand++)noise(t+hand*.005,.019+roll()*.035,f*1.7,g,pan,f,.062,.62)
      ring(t,.064,f*.48,g*.32,pan,[1,1.34])
      for(let v=1;v<4;v++)noise(t+v*(.014+i*.004),.16,f,g*.41/v,-pan,f*.64)
    },j===5?.01:.071)
  })
family('Foley','household everyday kitchen object glass door foley practical',
  'Porcelain cup|Bottle cap|Glass bowl|Key ring|Small coin|Frying pan|Tin lid|Silver spoon',
  'Set down|Tink twice|Clatter|Scrape|Spin|Tumble|Little nudge|Shake',
  [.6,.87,1.18,.84,1.53,1.11,.42,1.42],({roll,noise,series,ring},i,j)=>{
    const f=[827,1354,692,1881,2310,424,256,1531][i]
    const n=[1,2,9,2,17,6,1,14][j]
    if(j===3||j===6)noise(0,j===3?.64:.17,f*.68,.64,0,f*1.7,.41,.62,18)
    series(n,[0,.25,.77,.34,1.1,.66,0,1][j],(t,k,p)=>{
      const amp=j===6?.35:j===4?1-p*.83:.5+roll()*.5
      const hz=f*(1+(i===3?.24:.015)*roll())
      if(j===4||j===5)t*=2-p
      ring(t,j===6?.113:.323,hz,amp,.42*Math.sin(5*p),[1,1.74+i*.09,3.83,5.625])
      noise(t,.048,hz,.42*amp)
    },.017)
  })
family('Cinema','cinematic suspense drama bass scary reveal drone pulse dark trailer',
  'Locked vault|Night corridor|Low orbit|Fog bank|Deep shaft|Midnight bridge|Lost signal|Black tide',
  'Strike|Suspense|Heartbeat|Slow pulse|Shiver|Dread|Hover|Reveal',
  [1.08,2.22,1.67,2.5,1.45,2.81,3.18,2.69],({kick,wave,noise,series},i,j)=>{
    const f=[61,83,49,99,37,72,157,53][i],d=[1.06,2.18,1.61,2.47,1.42,2.78,3.13,2.61][j]
    const end=[.6,1.17,.77,.99,1.43,.48,1.01,2][j]
    for(const side of [-1,1]){
      const h=f*(1+side*.008)
      wave(0,d,h,.67,side*.72,h*end,j===0?4:1.86,.17,j===4?19:3)
      wave(.09,d-.134,h*2.018,.25,side*.84,h*end*1.49,2,.15)
      noise(0,d,f*1.5,.76,side*.86,f*5,j===0?.1:.64,.29,4+j)
    }
    if(j===2||j===3)series(j===2?2:4,d-.58,t=>{kick(t,62,1.1);kick(t+.153,45,.91)})
    if(j===0||j===7)kick(j===0?0:d-.44,55,1.32)
  })
family('Retro','analog tape record film old vinyl record vintage pop static',
  'Film reel|Vinyl record|Pocket radio|Cassette|Slide projector|Old TV|Shortwave|Gramophone',
  'Start|Power off|Crackle|Skip|Slow down|Scan|Loop snag|Overload',
  [.65,.89,1.79,1.17,1.87,2.29,1.76,1.49],({noise,wave,roll,series},i,j)=>{
    const f=[85,260,551,403,137,1070,723,355][i],d=[.61,.86,1.76,1.14,1.83,2.25,1.73,1.45][j]
    noise(0,d,f*7,.41,0,f*2,j===0?.8:.16,.88,9+i)
    wave(0,d,f,.14,0,f*[1.6,.43,1,1.03,.29,1.86,1,1.19][j],1,.26,i*3+1)
    const n=[6,9,61,4,14,17,11,29][j]
    series(n,d-.103,(t,k,p)=>{
      if(j===4)t*=p
      noise(t,.033+roll()*.044,2100+roll()*6100,.52,roll()-.5,230,.01)
      if(j===5||j===7||j===3)wave(t,.091,f*2+roll()*1093,.18,0,f,3,.34)
    },.02)
  })
family('Signals','sci fi spaceship radio sonar laser sweep radar ping pulse energy',
  'Deep sea sonar|Starlight|Tractor beam|Orbital gate|Space dock|Gravity well|Starship|Satellite',
  'Launch|Pulse|Transmit|Warp|Spin|Return|Orbit|Disappear',
  [1.09,1.21,1.57,1.68,1.81,2.04,2.25,1.43],({wave,noise,series},i,j)=>{
    const f=[761,1389,157,486,333,73,216,994][i],d=[1,1.16,1.52,1.62,1.76,1.98,2.18,1.41][j]
    const n=[2,4,8,3,8,5,7,4][j]
    series(n,d*.68,(t,k,p)=>{
      const z=f*(1+p*[3.1,0,1.25,3,.8,1.1,1.36,.8][j])
      const pan=Math.sin(p*tau)*.86
      wave(t,d*.3,z,(1-.52*p),pan,z*[1.85,.84,1,.25,2.1,.57,1.4,.21][j],4,.074*i,i+4)
      noise(t,d*.22,z,.29,-pan,z*1.5,.21,.39)
    })
  })

// Original four-bar arrangements for a repeatable editorial bed. Chord roots
// are degrees of a seven-note scale. Each digit in a phrase chooses a note
// in the current chord or one of its extensions. A dash leaves a rest.
const scores=[
  ['Pocket Sun','Beat',96,48,'0435','0-23-1--4--2-0-3','warm bounce drums'],
  ['Glass Bus','Beat',88,50,'5013','2--0-34-3-10--21','late swing bass'],
  ['City Loops','Beat',108,46,'1524','01-2--0-3--43-2-','urban funky kit'],
  ['Green Signal','Beat',102,51,'0314','3--44-1-0--12-3-','breakbeat syncopation'],
  ['Little Lanterns','Acoustic',114,50,'0243','0-12-3-24-2-10--','light plucks indie'],
  ['Picnic Table','Acoustic',92,53,'4110','4--102-4--31--20','folk mallets sunny'],
  ['Harbor Postcard','Acoustic',78,48,'3130','1-2---30--42--0-','gentle travel'],
  ['Hillside Shop','Acoustic',120,45,'3024','12-40-3--0--123-','cheerful vlog'],
  ['Snow Window','Ambient',68,50,'0513','2-----0----3-4--','soft slow pad'],
  ['Evening Swim','Ambient',74,46,'2310','4---2--1--0-----','calm air dream'],
  ['Blue Hour Ferry','Ambient',72,53,'4510','0---12------1-2-','reflective mellow'],
  ['Moss Light','Ambient',64,48,'0123','1---2----4--0---','meditation airy'],
  ['Night Arcade','Neon',128,45,'5023','0-1-202-13-2--4-','synth chase retro'],
  ['Faster Lanes','Neon',136,52,'5302','04-2-1-013-4-2-3','electronic upbeat'],
  ['Midnight Soda','Neon',122,47,'1534','3-1-4--03--2--13','electro pop'],
  ['Metro Pulse','Neon',132,48,'4105','0--1-320-24-0-21','dance run bright'],
  ['Sundial Steps','Mallets',106,48,'0140','102-4--321--0-1-','wood toys bright'],
  ['Kite Parade','Mallets',116,52,'3154','3-21-3--023--4--','happy kids playful'],
  ['Shell Market','Mallets',99,53,'2130','21--0-3-40--2--1','marimba beach'],
  ['Paper Bridge','Mallets',124,46,'0415','0-1-3-0-2--14-12','bouncy bells'],
  ['Slow Orbit','Score',80,45,'5021','0---4---2----3--','drama wide film'],
  ['Vault Below','Score',84,48,'1035','1---0-11----2-0-','tension cinematic'],
  ['Dawn Patrol','Score',112,50,'4235','0-24---2-44---01','adventure percussion'],
  ['Weather Map','Score',90,47,'5142','2--1---3-2--0---','documentary suspense'],
  ['Corner Booth','Lo-fi',86,48,'1320','1-3--20---12--30','study jazz soft'],
  ['Page Twelve','Lo-fi',77,46,'0351','2--4--1-3--2-10-','keys vinyl cafe'],
  ['Rain Check','Lo-fi',82,51,'2514','3---12-0--1-4---','relaxed slow'],
  ['Garden Tape','Lo-fi',70,50,'3210','0--21--0-4-1--2-','laid back warm'],
  ['Cyan Lines','Dance',126,49,'5024','0-02--3-14-3-02-','club bass groove'],
  ['Crew Call','Dance',130,45,'3450','023-4--21-30--21','athletic high energy'],
  ['Beach Lantern','Dance',118,48,'4120','1-0-1-20--3-14-2','summer pop bounce'],
  ['Daylight Relay','Dance',140,53,'2540','3-2-01-4-3-2-104','fast sports house']
]
function arrange({wave,noise,kick,ring},bpm,root,harmony,phrase,style,variation){
  const beat=60/bpm,slow=style==='Ambient',film=style==='Score'
  const dance=style==='Dance'||style==='Neon',wood=style==='Mallets'||style==='Acoustic'
  const scale=film||style==='Neon'?[0,2,3,5,7,8,10]:[0,2,4,5,7,9,11]
  const hz=(degree,oct=0)=>440*2**((root+scale[degree%7]-69)/12+oct+Math.floor(degree/7))
  const swing=!dance&&!film&&!slow?.105:0
  for(let bar=0;bar<4;bar++){
    const degree=Number(harmony[bar]),start=4*bar*beat
    const bass=hz(degree,-1)
    const pads=slow||film?[0,2,4,6]:[0,2,4]
    for(const [k,voice] of pads.entries()){
      const f=hz(degree+voice)
      const pan=(k-1.5)*.37
      const length=beat*(slow||film?4.34:2.48)
      const time=start+k*(wood?.038:.01)
      wave(time,length,f,.163,pan,f*.998,slow?1.3:3.2,wood?.13:.046,2.1)
      wave(time,length,f*1.002,.063,-pan,f*1.001,2.1,.04)
      if(!slow&&!film)wave(time+2.5*beat,1.26*beat,f,.125,-pan,f,3.8,.086)
    }
    const bassHits=slow?[0]:film?[0,2.5]:dance?[.5,1.5,2.5,3.5]:
      [[0,1.5,2.75],[0,.75,2,3.5],[0,1.25,2.5],[0,1.75,3]][variation]
    for(const t of bassHits){
      const f=t>3&&bar%2?bass*1.5:bass
      wave(start+t*beat,beat*(slow?4.2:dance?.47:1.33),f,.412,0,f,slow?1.6:2.4,.21)
    }
    for(let n=0;n<8;n++){
      const p=(n+8*(bar%2)+2*Math.floor(bar/2))%16
      const at=start+(n*.5+(n%2?swing:0))*beat
      if(phrase[p]!=='-'){
        const note=degree+[0,2,4,6,8][Number(phrase[p])]
        const f=hz(note,1),pan=Math.sin(n*2)*.35
        if(wood)ring(at,.57,f,.215,pan,style==='Mallets'?[1,3,6.05]:[1,2,3,4.1])
        else wave(at,(slow?2.73:film?1.33:.64)*beat,f,.218,pan,f,3.75,dance?.26:.084,3)
        wave(at+.75*beat,beat*.55,f,.046,-pan,f,4.9)
      }
      if(slow)continue
      if(dance?n%2===0:n===0||n===3+variation%3||bar===3&&n===6)
        kick(at,film?46:58,.75,0,.23)
      if(!film&&(n===2||n===6)){
        noise(at,.124,2850,.285,-.16,1520,.05,.69)
        wave(at,.098,231,.183,0,168,5)
      }
      if(!film&&n%2)noise(at,n===7&&dance?.15:.068,7000,.151,.41,8900,.013,.67)
      if(bar===3&&variation%2&&n>5&&!film)noise(at+beat*.25,.046,5520,.12,-.34)
    }
  }
}
scores.forEach(([name,style,bpm,root,chords,phrase,tags],i)=>{
  register('loop-'+slug(name),name,style,'music loop instrumental '+tags+' '+bpm+' bpm',960/bpm,'music',
    kit=>arrange(kit,bpm,root,chords,phrase,style,i%4))
})
export const soundBank=Object.freeze(Array.from(pool.values(),item=>item.info))

// Limit filter cutoff below Nyquist and both noise poles inside the unit
// circle. Stable per-id randomness keeps exports independent of browse order.
function* renderVoice({wave,at,n,level,pan,low,high,shape,curve,flutter},left,right,roll,loop){
  const gainL=level*Math.cos((pan+1)*tau/8),gainR=level*Math.sin((pan+1)*tau/8)
  const count=loop?n:Math.min(n,left.length-at)
  const oscillator=wave==='wave'
  const pole=f=>1-Math.exp(-tau*Math.min(17000,Math.max(35,f))/rate)
  const c0=pole(low),c1=pole(high),drift=c1-c0
  const omega=tau/rate
  const attack=shape<0?.12:loop&&n>rate?.06:.003
  const edge=1/Math.min(n*.13,rate*.011)
  let phase=0,outer=0,inner=0
  for(let i=0;i<count;i++){
    if(i&&i%16384===0)yield
    const x=i/n
    let v
    if(oscillator){
      const freq=high+(low-high)*(1-x)**4
      phase+=omega*Math.min(15200,freq)
      const s=Math.sin(phase)
      // Avoid strong upper harmonics on the highest notes.
      v=s*(1+curve*(freq<4700?1.5-2*s*s:0))
      const envelope=shape<0?Math.exp(shape*(1-x)):Math.exp(-shape*x)
      v*=envelope*Math.min(1,i/(rate*attack))
    }else{
      const a=c0+x*drift
      outer+=a*(roll()*2-1-outer)
      inner+=(a*(1-curve))*(outer-inner)
      v=(outer-inner)*1.52/Math.sqrt(a)
      v*=x<shape?x/shape:((1-x)/(1-shape))**2
    }
    v*=Math.min(1,(n-1-i)*edge)
    if(flutter)v*=.8+.2*Math.cos(omega*i*flutter)
    const j=at+i<left.length?at+i:(at+i)%left.length
    left[j]+=v*gainL;right[j]+=v*gainR
  }
}

function header(length){
  const data=new ArrayBuffer(44+4*length)
  const view=new DataView(data)
  const ascii=(at,text)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i))}
  ascii(0,'RIFF');view.setUint32(4,data.byteLength-8,true);ascii(8,'WAVEfmt ')
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,2,true)
  view.setUint32(24,rate,true);view.setUint32(28,rate*4,true)
  view.setUint16(32,4,true);view.setUint16(34,16,true)
  ascii(36,'data');view.setUint32(40,length*4,true)
  return view
}

// Chunking matters for slow phones. No audio permissions, external requests
// or AudioContext are needed to make a clip. Only explicit Preview plays it.
const rest=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0))
export async function renderSound(id){
  const record=pool.get(id)
  if(!record)throw new RangeError('Unknown sound')
  const {info,score}=record
  const kit=scoreKit(id),loop=info.kind==='music'
  score(kit)
  const n=frames(info.duration),left=new Float32Array(n),right=new Float32Array(n)
  let start=performance.now()
  for(const event of kit.events){
    for(const _ of renderVoice(event,left,right,kit.roll,loop)){
      if(typeof window!=='undefined'&&performance.now()-start>10){await rest();start=performance.now()}
    }
    if(typeof window!=='undefined'&&performance.now()-start>10){await rest();start=performance.now()}
  }
  let peak=0,dcL=0,dcR=0,energy=0
  for(let i=0;i<n;i++){
    if(i%16384===0&&typeof window!=='undefined'&&performance.now()-start>10){await rest();start=performance.now()}
    const a=left[i],b=right[i]
    dcL+=a;dcR+=b;energy+=a*a+b*b
    peak=Math.max(peak,Math.abs(a),Math.abs(b))
  }
  if(!Number.isFinite(peak)||peak===0)throw Error('Could not create this sound')
  dcL/=n;dcR/=n
  const view=header(n)
  // Leave headroom on the soundtrack. Trim only the seam on musical loops.
  const volume=Math.min(.67/peak,.147/Math.sqrt(energy/(n*2)))
  const gain=32767*volume,fade=loop?96:Math.min(1008,n/6)
  for(let i=0;i<n;i++){
    if(i%16384===0&&typeof window!=='undefined'&&performance.now()-start>10){await rest();start=performance.now()}
    const edge=Math.min(1,i/48,(n-1-i)/fade)
    const g=gain*edge*edge*(3-2*edge)
    view.setInt16(44+i*4,Math.round((left[i]-dcL)*g),true)
    view.setInt16(46+i*4,Math.round((right[i]-dcR)*g),true)
  }
  return new File([view.buffer],info.name+'.wav',{type:'audio/wav',lastModified:0})
}
