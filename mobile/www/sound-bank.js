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

// Spring stiffness, flutter speed and the overtone stack give each prop a
// different voice. The gesture controls how it winds up and releases.
family('Cartoon','cartoon comedy bounce spring elastic funny comic animation',
  'Jack spring|Rubber duck|Slide whistle|Toy robot|Bubble gum|Flex ruler|Tin toy|Balloon',
  'Boing|Double take|Tiptoe|Squash|Stretch|Hop away|Slip|Pop',
  [.76,.72,1.49,.64,1.18,1.56,.95,.43],({wave,noise,kick,ring},i,j)=>{
    const [f,wobble,edge,body]=[
      [237,16,.25,2.78],[602,26,.54,2.03],[1137,4,.02,2],[345,39,.5,3.44],
      [147,12,.19,1.5],[197,24,.46,4.3],[428,20,.33,3.56],[783,17,.18,1.26]
    ][i]
    const gesture=[
      [[0,.69,.43,1.2]],[[0,.2,1,1.55],[.31,.35,1.9,.92]],
      [[0,.11,.65,1],[.23,.11,.71,1.1],[.64,.12,.81,1.24],[1.01,.31,.65,1.7]],
      [[0,.53,1.52,.34]],[[0,.85,.34,1.88],[.86,.29,2.11,.6]],
      [[0,.32,.52,1.63],[.51,.29,.47,1.45],[.94,.22,.43,1.34],[1.3,.19,.41,1.27]],
      [[0,.14,.8,2.13],[.13,.67,2.13,.28]],[[0,.08,.95,2.98],[.09,.24,1.3,.49]]
    ][j]
    for(const [k,[at,len,from,to]] of gesture.entries()){
      const pan=j===5?-.46+.43*k:k%2?.2:-.11
      const gain=j===5?1/(1+k*.46):1
      wave(at,len,f*from,gain,pan,f*to,j===4&&!k?-2.5:2.4,edge,wobble)
      wave(at,len*.84,f*body*from,gain*(i===2?.04:.19),-pan,f*body*to,4,edge*.4,wobble*1.51)
      if(i===0||i===5||i===6)ring(at,len*.9,f*1.15,gain*.45,pan,[1,body,5.45])
      if(i===1||i===2||i===7)noise(at,len,f*2,.25*gain,pan,f*4,.41,.67,wobble)
      if(i===3)wave(at+len*.4,len*.56,2*f,.4*gain,pan,f,1.1,.26)
      if(i===4||j===3||j===7)kick(at,f*.39,.65*gain,pan,len*.51)
    }
    if(j===7)noise(.07,.149,5300,.93,0,950,.024)
    if(j===6)kick(.76,97,.89,0,.18)
  })

// Short stylised animal calls. The second voice in a duet has a distinct
// register. A chorus fans independent voices across the stereo field.
family('Wildlife','animal wildlife bird insect nature outdoors calls forest creature',
  'Pond frog|Marsh cricket|Wood owl|Reed warbler|Garden dove|Field mouse|Cicada|Harbor gull',
  'Call|Answer|Pair|Warning|Trill|Distant|Passing|Chorus',
  [.69,.87,1.43,1.07,1.23,1.86,2.14,2.68],({wave,noise,roll,series},i,j)=>{
    const f=[244,3560,417,1890,586,2780,2950,968][i]
    const count=[1,2,2,3,5,2,4,11][j]
    const span=[0,.31,.71,.68,.96,.87,1.64,2.11][j]
    const length=[.52,.42,.59,.28,.21,.63,.42,.41][j]
    series(count,span,(t,k,p)=>{
      if(j===7)t=k?roll()*span:0
      const pan=j===6?p*1.63-.81:j===7?roll()*1.5-.75:k%2?.36:-.25
      const gain=j===6?.42+.63*Math.sin(p*Math.PI):.84+roll()*.16
      const hz=f*(.97+roll()*.05)*(j===1?1.16:j===3?1.25:j===6?1.11-.22*p:j===7?.69+roll()*.68:k%2?.83:1)
      const len=length*(.91+roll()*.09)
      function voice(at,d,a,b,level,flutter=0,color=.05){
        wave(t+at*len,len*d,hz*a,level*gain,pan,hz*b,1.35,color,flutter)
        if(j===5)wave(t+.17+at*len,len*d,hz*a,level*gain*.32,-pan,hz*b,2.1,.02)
      }
      switch(i){
        case 0:
          voice(0,.9,1.5,.81,1,36,.4);voice(.09,.71,2.65,1.64,.32,33)
          noise(t,len,970,.38,pan,314,.24,.52,38)
          break
        case 1:
          for(let n=0;n<3;n++)voice(n*.32,.19,1.02,.98,.56,73,.12)
          break
        case 2:
          voice(0,.23,.9,1.13,.72);voice(.29,.7,1.12,.84,1,5)
          noise(t,len,hz,.11,pan,hz*2,.19)
          break
        case 3:
          voice(0,.29,.75,1.34,.73);voice(.26,.19,1.16,.81,.46)
          voice(.54,.46,1.41,.72,.82,29)
          break
        case 4:
          voice(0,.4,.9,1,.93,7);voice(.51,.49,1.13,.79,.68,9)
          voice(0,.37,1.8,2,.23)
          break
        case 5:
          voice(.03,.13,.61,1.52,.64);voice(.25,.31,1.4,.92,.51,21)
          noise(t,len*.37,2450,.32,pan,5010,.18)
          break
        case 6:
          noise(t,len,hz,.78,pan,hz*1.98,.61,.54,96)
          voice(.27,.59,1,1.06,.29,85,.24)
          break
        case 7:
          voice(0,.72,1.48,.83,1,12,.48);voice(.69,.3,.82,.58,.42)
          noise(t,len*.89,hz*3,.36,pan,hz,.27)
      }
    })
  })

// Air, shell and contact noises with different rebound and friction per ball.
// Decaying bounces get closer together while a dribble stays in time.
family('Sports','sports foley ball court game bounce throw impact action',
  'Basketball|Table tennis|Beach ball|Tennis ball|Kickball|Handball|Volleyball|Rubber ball',
  'Dribble|Free bounce|Catch|Long pass|Roll|Deflect|Skid|Slam',
  [1.93,1.78,.59,1.51,1.72,.96,1.24,1.07],({noise,wave,kick,ring,series,roll},i,j)=>{
    const [f,shell,elastic,air]=[
      [124,339,.62,.17],[1014,3370,.83,.13],[98,381,.44,.82],[204,1250,.72,.57],
      [85,206,.65,.4],[174,710,.51,.29],[185,592,.57,.62],[281,404,.79,.09]
    ][i]
    function contact(t,gain,pan,muted=false){
      const hz=f*(.98+roll()*.047)
      const len=(muted?.43:1)*[.187,.069,.216,.093,.168,.117,.159,.125][i]
      wave(t,len,hz*(i===4?1.81:1.17),gain,pan,hz,4.5,.21)
      wave(t,len,shell,gain*.43,pan,shell*(muted?.8:.96),5.7,.15)
      noise(t,len*.45,shell*3,gain*(.13+air*.7),pan,hz*2,.04,.72)
      if(i===0||i===4)wave(t+.012,len,hz*.71,gain*.61,pan,hz*.61,3.8,.12)
      if(i===1||i===7)ring(t,len*.61,shell,gain*.59,pan,[1,1.61,2.75])
      if(i===2||i===6)noise(t+.023,len*.69,shell*1.4,gain*.41,pan,210,.21,.69,49)
      if(i===3||i===5)kick(t,hz*.94,gain*.51,pan,len*.55)
      if(!muted)noise(t+.026,len*1.06,f*3,gain*.18,-pan,f*5,.09,.54)
    }
    switch(j){
      case 0:
        for(const t of [0,.44,.88,1.12,1.53])contact(t*(.72+elastic*.38),.93+roll()*.17,t-.77)
        break
      case 1:{
        let t=0
        const gap=1.35*(1-elastic)/(1-elastic**6)
        for(let k=0;k<7;k++){contact(t,elastic**(k*.66),t*.32);t+=gap*elastic**k}
        break
      }
      case 2:
        noise(0,.29,272,.47,-.42,1430,.89);contact(.24,1,0,true)
        noise(.26,.23,shell,.67,0,190,.17,.79)
        break
      case 3:
        contact(0,.82,-.68)
        noise(.04,1.13,227+shell,.93*air,-.59,543,.3,.52,13)
        noise(.09,1.17,391,.81*air,.74,775,.87,.66,7)
        contact(1.17,1.03,.68,true)
        break
      case 4:
        noise(0,1.61,f*4,.8,0,f*1.1,.21,.61,7+elastic*12)
        series(22,1.42,(t,k,p)=>contact(t*(.6+.4*p),.31*(1-.93*p),p*1.4-.7,true),.013)
        break
      case 5:
        contact(0,.61,-.32);contact(.29,1,.46)
        noise(.29,.37,shell*4,.5,.31,f,.1,.81)
        contact(.68,.65,-.52)
        break
      case 6:
        contact(0,.81,.47)
        noise(.04,.79,shell,.83,.13,4120,.34,.7,17)
        wave(.21,.29,shell*1.5,.22,-.13,shell*2.21,1.9,.24,35)
        contact(.82,.54,-.51,true)
        break
      case 7:
        noise(0,.18,f,.86,.1,1290,.87);contact(.16,1.3,-.14)
        kick(.16,44+f*.12,.54,0,.19+air*.26)
        contact(.33+.36*elastic,.49,.43);contact(.58+.41*elastic,.22,.65,true)
    }
  })

// Each new score is four bars in 4/4. Read one digit per eighth note,
// relative to that bar's chord: root, third, fifth, octave, ninth, seventh.
// Dashes let the preceding note ring. The harmony uses scale degrees 0..5.
// Independent lead phrases keep cues distinct even within the same ensemble.
const albums=[
  ['Felt Piano','warm chill solo piano intimate quiet',[
    ['Porch Letters',76,48,'0354','1--2--31 0---2--- 1--2--41 2-1---0-'],
    ['Autumn Study',68,50,'5213','2---10-- -1-2--0- 3---1-2- --4-3---'],
    ['Ink Bottle',85,47,'1304','0--1--2- -3-20--- 1-2--3-- 4---2-1-'],
    ['A Quiet Map',73,45,'3105','3-2-10-- 2-----1- 3-2-04-- 3-------'],
    ['Covered Steps',81,49,'4010','0---1--- 2-1-32-- 1--0---2 1--4--3-'],
    ['North Garden',70,46,'0243','-0-2--3- --2-1--- 0----4-- -2--1-0-'],
    ['Velvet Notebook',78,52,'1530','1--4-3-- 2--0--2- 1-4-3--1 2-0-----'],
    ['Sunroom',88,51,'3450','2-30-1-- -4--2--- 3-21-0-- 2-4--3--'],
    ['Beneath the Rail',64,48,'5201','2-----1- -3---2-- 1--2-3-- --2---0-'],
    ['Porcelain Bird',92,50,'0514','1-201-3- 4---3-2- 0-214-3- 2---1---']
  ]],
  ['Jazz','swing lounge cafe upright bass piano brushes',[
    ['Amber Club',113,48,'1403','-15--2-1 4---3-2- -15--2-4 3--2-01-'],
    ['Back Booth',96,46,'2501','2--43-1- --2--0-1 2--43--5 3-0--1--'],
    ['Pepper Mill',129,50,'0351','0--2-153 -2-0--31 --24-130 1--5-2--'],
    ['Train Car Five',121,47,'5214','1-5--42- -32-1--0 2-5--41- -3--203-'],
    ['Open Table',104,45,'4130','-10-23-- 4-2--351 --3-21-- 2-1--0--'],
    ['Side Street Cat',134,49,'3041','23-54-1- --0--12- 32--45-1 0--1-0-5'],
    ['Plum Jacket',109,51,'1540','-32--51- 2--4--1- -23--40- 1--5-23-'],
    ['After Hours',86,48,'0254','2---1-5- --4-3-2- --1-2--0 3--5--1-'],
    ['Small Plates',118,46,'5021','-4-32--5 3--2--01 1--423-- 2-13---5'],
    ['Drop In',126,52,'3504','1-2--3-5 --412-3- -21-5--2 0--43--1']
  ]],
  ['Bossa','latin nylon guitar soft summer clave lounge',[
    ['Lemon Press',108,48,'0314','1--23-1- -42--3-2 1--20-4- -3-2--0-'],
    ['Rattan Chair',99,47,'5140','2--1-3-- 4-23--10 -2-1-0-- 1-2--3--'],
    ['Open Balcony',116,50,'1430','0-1--23- -4--3-21 --3-120- 1-24--3-'],
    ['Tangerine Sky',121,45,'3104','1-0--2-1 3--2-4-- --0-32-1 4--2-0-1'],
    ['Surf Glass',103,49,'0521','-2--03-2 1--0-2-- 4-3--1-2 3-21--0-'],
    ['Shell Path',111,51,'1345','3--12--0 -2--41-3 2--10--2 -3--14-2'],
    ['Green Shutters',94,52,'2150','2-3-1--2 -1-0--2- -3-4--10 3--2--0-'],
    ['Papaya Stand',124,46,'4031','1--0-24- 3--1-0-2 1--0-21- 4--3-2--'],
    ['Lagoon Picnic',106,48,'3540','-3-2-4-- 1-2--0-1 --2-41-- 2-3--10-'],
    ['Sea Salt',114,50,'0143','2--0-1-- 3--42--1 -2--3--0 4-3--21-']
  ]],
  ['Funk','groove clavinet syncopated bass pop energetic',[
    ['Cable Car',109,46,'0323','0--2-0-1 -32-0--4 0-2--3-0 1-20--3-'],
    ['City Skates',117,48,'5141','-13-2--0 0-1--2-4 -3-21--3 0--1-23-'],
    ['Double Parked',102,49,'3104','20--0-13 --2-1--2 20--3-24 --1--30-'],
    ['Sharp Shoes',123,45,'5043','01--2-03 -0-1-24- 10--2-04 -3-2-01-'],
    ['Grass Court',98,50,'1530','0-2-10-- -30--4-3 2-1-0--2 -1-03--1'],
    ['Clean Cut',114,47,'4301','2--3--21 -4-0-10- 2--1--02 -3-4-21-'],
    ['Hot Pavement',112,51,'0134','-2-30-1- 0-2--13- 3--01-2- 1-0--41-'],
    ['Mustard Seed',105,46,'4045','-10--23- 4-21--0- -10--30- 2-34--1-'],
    ['Neon Diner',119,52,'1540','1-3--0-1 2--024-- -1-3-40- 1--0-32-'],
    ['Bus Lane',126,48,'0234','21-0--32 --30-1-4 -1-2--43 0-1--2-0']
  ]],
  ['Synthwave','electronic retro night drive synth bass analog',[
    ['Sunset Interchange',103,45,'0532','0-20-31- 2--40-2- 3-21-04- 3--21-0-'],
    ['Purple Exit',116,47,'3120','2---0-23 -2-1--43 2--0-321 -4--3---'],
    ['Eastbound',129,50,'0514','01-230-2 4-3--12- 02-310-4 3-2--10-'],
    ['Satellite Town',92,46,'2053','3--2-14- --2--10- 3--1-24- --3--21-'],
    ['Night Circuit',124,48,'0145','0-3-20-1 2-4-30-2 1-3-02-0 4-3-21-0'],
    ['Violet Coast',108,52,'4310','-1-2-30- 4--312-- -2-3-10- 3--210--'],
    ['Taxi Light',112,49,'5054','3-10-2-- 3-04-2-- 3-10-3-2 1-02-4--'],
    ['Pocket Console',135,51,'1523','20-03-01 21-24-32 31-20-30 42-31-02'],
    ['Low Horizon',94,45,'4230','2--0-2-- --4-3-0- 2--0-21- --3-1-0-'],
    ['Parallel Wires',118,47,'0251','0-2--31- -42-3--1 0-2--13- -04-3--2']
  ]],
  ['Baroque','chamber harpsichord classical strings elegant',[
    ['The Clockmaker',111,50,'0421','01213210 2-103-21 01214321 3-214-32'],
    ['Painted Vault',98,48,'5140','2-312-10 1210232- 3-241-02 2132010-'],
    ['Courtyard Dance',126,49,'0314','10-123-2 123210-- 21-024-1 232101--'],
    ['Golden Thread',105,46,'1305','2-430121 0-212310 3-214323 1-23210-'],
    ['Pageant',116,47,'5013','3-21-012 10-232-1 4-32-123 21-012-0'],
    ['Parchment',94,52,'3240','1-2-310- 1210-13- 2-4-321- 2321-20-'],
    ['Pearl Buttons',122,45,'1034','01-21203 23-12102 12-32310 23-4321-'],
    ['Boxwood Arch',113,51,'2530','2-123-01 2-103210 3-214-12 3-214321'],
    ['Gallery Steps',132,48,'0124','012-3210 123-2120 234-3212 123-010-'],
    ['Silver Inlay',107,50,'4023','3-120-21 4-210-12 3-210-32 1-2010--']
  ]],
  ['Chiptune','arcade game digital pixels synth fast cheerful',[
    ['Tin Comet',144,48,'0214','03021312 0-31-420 03120423 103-210-'],
    ['Marble Maze',138,46,'5034','012-03-1 2-043-12 210-03-2 1-234-32'],
    ['Pixel Pond',128,49,'1304','0-23-102 34-20--1 0-14-320 21-32--0'],
    ['Checkpoint Flag',156,45,'0345','1-103021 3-421-20 2-214032 1-320-13'],
    ['Copper Coin',142,51,'3040','210-132- 032-140- 231-042- 103-201-'],
    ['Bonus Round',148,47,'1540','0243-210 3120-314 0132-041 3210-120'],
    ['Paper Rocket',133,50,'4103','3-02-031 2-30-421 3-21-042 1-20-123'],
    ['Pocket Planet',125,48,'5302','013--421 0-23-1-2 032--410 3-21-0-1'],
    ['Jump Circuit',153,52,'3145','2-30-120 134-3210 1-42-310 024-1230'],
    ['Blue Cartridge',140,46,'0140','01-23021 04-32103 12-03102 34-2101-']
  ]],
  ['Soul','rhythm blues warm electric piano mellow smooth',[
    ['Sidewalk Shade',89,46,'1405','1--5--32 -4--1--2 0--1--43 2--1-0--'],
    ['Honey Jar',82,48,'5130','-2-43-1- 2---15-- 0--1-2-- -4-3--2-'],
    ['Dinner Bell',96,51,'0312','2-0--13- --5-2-4- 3---0-12 -2-5---1'],
    ['Midday Break',91,49,'2450','0--12--- 3-4--2-1 -3--5-24 3---2---'],
    ['Orange Lamp',85,52,'0514','3-2-10-- --1-2-5- 3-2-15-- --4-3-2-'],
    ['Woven Chair',102,45,'4035','1--3-2-- -15--42- --1-02-- 3-2--1--'],
    ['Indigo Seat',74,47,'1430','2---1--5 4---3--- -1-5--2- 1-4---3-'],
    ['Lazy Tram',94,50,'5210','-5--1-2- 3--2--40 1--2--35 2--3-1--'],
    ['Late Checkout',98,46,'3054','0-1--53- -2-14--- 1-2--30- 5--42---'],
    ['Toast and Tea',80,48,'3501','1---43-- --2--51- 3--2-14- 2---1--0']
  ]],
  ['Garage','uk shuffle electronic two step bass club',[
    ['Bent Key',132,45,'0254','0-3--02- --12-3-0 1-20--4- --3-21-0'],
    ['Tunnel Lights',138,48,'5103','-2-0-31- 2--10--3 -4-3-02- 1--30--1'],
    ['City Ladder',136,49,'3510','1--20-1- 4-3--20- 1--32-4- 0-12-3--'],
    ['Courier Line',129,46,'0134','2-3--0-2 -13--0-4 0-2--1-3 -42--1-0'],
    ['Right Turn',141,52,'1530','0-21--30 -4-2-13- -0-2-314 3-10--2-'],
    ['Lantern Stop',130,50,'3021','-12-3--0 2--40--3 2-30--14 -2--103-'],
    ['Night Ferry',134,47,'4150','3-0--23- --41-2-- 3-1--02- -4-3--12'],
    ['Orange Arrow',140,45,'5204','01--3-21 -23--40- 03--2-10 -41--23-'],
    ['Glass Tunnel',127,51,'4302','1-30--2- --41-32- 1-20--3- -0-23--1'],
    ['Last Stop',135,48,'1035','2--0-13- 4--3--02 -1-3-04- 3--2-10-']
  ]],
  ['Dub','reggae delay offbeat bass chill island',[
    ['Tide Pool',81,48,'0350','0---2-1- --3----- 1---2--4 --3-0---'],
    ['Painted Canoe',72,46,'2403','--3-1--- 2--0--1- 2---4--- -3-1--0-'],
    ['Outer Pier',89,47,'0514','1--2---3 -2--0--- -1-2--0- --4---3-'],
    ['Low Tide Cafe',76,50,'3103','-2---1-0 --2--3-- 4----2-3 --1--0--'],
    ['Coconut Lane',87,45,'5140','3---0-2- --10--3- 4--3-2-- -1---02-'],
    ['Old Jetty',69,51,'0135','2----0-- 1---2--3 --1--4-- 2--1--0-'],
    ['Warm Rain',84,49,'1504','0--3--2- --1---0- -4--32-- 0--2---1'],
    ['Island Letter',92,52,'3401','1---24-- 3--10--- 2--3-4-- -0--1--2'],
    ['Cargo Deck',77,48,'4105','-3---2-0 1--4---- -2--0--3 1---2---'],
    ['Cooler Box',80,46,'0354','2--0---1 --30--2- --2--4-3 0---1-0-']
  ]],
  ['Folk','acoustic guitar strum mandolin warm travel road',[
    ['Meadow Road',105,50,'0340','0-12-321 0---201- 1-20-432 1---02--'],
    ['Paper Atlas',96,48,'3150','1-2-13-- 2-10--21 3-4-31-- 2-01--0-'],
    ['Pine Bench',121,45,'5043','21-023-- 4-3-21-0 12-034-- 3-2-10--'],
    ['Sunflower Patch',114,51,'0143','3-012--1 0-2--34- 3-120--2 1-0--13-'],
    ['Farm Gate',128,46,'1304','0-2-1-32 10--3-12 1-3-2-43 21--0-10'],
    ['Almond Tree',92,52,'4103','1--2-10- 3--4--2- 1--2-03- -1--2-0-'],
    ['First Frost',87,49,'5210','2--3--10 1--2--0- 4-3--201 3--2-1--'],
    ['Footbridge',117,47,'3014','1-02-134 3-2-1--0 2-13-210 1--2-0--'],
    ['House on a Hill',102,50,'0351','0--3-2-1 3-12--0- 4--3-2-0 1-23--1-'],
    ['River Bend',110,48,'1540','-1-0-213 2---1-20 1-2--304 3--2--0-']
  ]],
  ['House','dance club bass driving four on floor bright',[
    ['Floor Lights',124,45,'0534','-0-3-1-2 -0-4-3-- -2-3-0-1 4-3--2--'],
    ['Turnstile',128,50,'3104','1-13-20- -4--21-0 1-13-02- -4--30-2'],
    ['Afterimage',120,48,'2510','0--3-021 -2--4-30 1--3-102 -4--3-21'],
    ['Sunlit Roof',126,51,'0345','-3-0-2-- 13--04-- -3-1-2-- 24--31--'],
    ['Crossover',132,47,'5130','01--2-03 0-4-21-- 12--0-34 3-1-02--'],
    ['Lift Ticket',119,46,'0143','2--3-0-1 --4-3-21 0--2-3-4 -13-2--0'],
    ['Open Wire',127,49,'4520','-2-1-0-3 2-04---1 -2-1-3-0 4-23---2'],
    ['Coast Run',123,52,'4103','0-2-30-- -4-1-20- 0-3-40-- -2-1-30-'],
    ['Cherry Ice',130,45,'1045','1-32-0-- 2-34-01- 3-21-4-- 0-12-30-'],
    ['Corner Lights',125,48,'3501','3--0-2-1 -4-0--2- 1--0-3-4 -3-1--0-']
  ]],
  ['Chillhop','lofi chill study keys late soft drums',[
    ['Window Seat',79,45,'5104','1---25-- --4-3--2 -1--0-2- --5-1---'],
    ['Skylight',84,46,'1340','-2-3---1 5---2--0 4-3--12- -0---2--'],
    ['Cold Brew',92,48,'0513','0--1-25- 4-3----- 2--1-04- 3--2--1-'],
    ['Margin Notes',88,52,'3015','3-2--5-- 1--4-32- --2-1-0- 5--2-3--'],
    ['Wool Coat',75,47,'2041','1--0-2-- --5--4-3 -2-5--0- 1----2--'],
    ['Ferry Ticket',81,49,'1405','2----13- -4--2--5 3---10-- --2-3-0-'],
    ['Blank Cassette',90,51,'4253','-10--52- 4--2-3-- 1--5-0-4 3---1---'],
    ['Slow Pages',71,50,'5132','3-----2- 1-0---5- --2--4-- 3---1-0-'],
    ['Corner Studio',86,45,'3540','-1-23--- 5--0-1-- 4--2-51- -3--0---'],
    ['Small Hours',77,48,'0142','2--1-0-- 3----52- --1-2--4 3--0--1-']
  ]],
  ['Minimal','calm ambient soft meditation mallet clean instrumental',[
    ['Moving Shade',73,47,'0043','0-----2- ----1--- -3------ 2---4---'],
    ['Paper Lantern',86,50,'0313','1---0--- --2---1- 3---0--- --4---2-'],
    ['Rain Garden',78,45,'5030','2--1---- --3----- 4----2-- -0---1--'],
    ['Slow Light',67,48,'3010','0------- 1---2--- --4----- 3---1---'],
    ['Small Waves',95,52,'1403','2---0-1- ---2--3- 1---0-2- ---4--3-'],
    ['Clay Vase',81,51,'0240','-1--2--- -1--3--- --4--2-- 0-----1-'],
    ['Tracing Paper',88,46,'4501','3---2--- --1---0- 4---3--- --2-1---'],
    ['Oval Mirror',76,49,'1510','0--2---- 1------3 --1-2--- --4---0-'],
    ['Still Courtyard',64,48,'5103','--2----- 3----4-- --2----- 1---0---'],
    ['Waterline',90,50,'0134','1----2-- -4-3---- 0----1-- -2-0----']
  ]],
  ['Trap','hip hop sub bass hats dark beat half time',[
    ['Night Gate',138,45,'0521','2---3-20 --1--0-- 2---4-32 --0--1--'],
    ['Side Mirror',148,47,'0154','0---0-24 -3--2--- --1-032- -4--3---'],
    ['Hard Angle',142,51,'3204','1-2--0-- 4--32-1- 0-3--1-- 2--41-0-'],
    ['Train Yard',132,46,'5014','-0--2-3- -0--4--- -1--3-2- -4--1---'],
    ['Downshift',157,48,'0543','3---01-2 0--31--2 4---12-3 1--20--1'],
    ['Deep Lane',145,50,'2301','2--10--- --3--2-4 0--12--- --4--3-1'],
    ['Stairwell',130,52,'1405','0-3----- 2-1--4-- 1-3---0- 4-3--21-'],
    ['Wind Tunnel',153,49,'0315','12--0-3- --2--401 23--0-1- --4--320'],
    ['Blacktop',136,46,'1053','3--0--2- 4----310 2--0--1- 3----210'],
    ['Lower Deck',149,45,'3102','-2--010- 3-41---- -2--343- 0-12----']
  ]],
  ['Orchestral','score strings horns cinematic film dramatic adventure',[
    ['Highland Trail',96,48,'0354','0--1-2-- 3---4-3- 2--3-1-- 0---2---'],
    ['City of Paper',108,50,'1304','1-21--03 2--3-4-- 3-21--02 1--0-3--'],
    ['First Ascent',124,45,'5041','0-120-32 4-3---21 0-132-04 3-2---10'],
    ['Ice Bridge',80,51,'0523','2---0--- --1--3-2 4---1--- -3--2---'],
    ['Distant Peak',91,47,'3140','1--3--4- 3---2-1- 0--2-3-- 4---3---'],
    ['Lost Compass',112,49,'4201','3-2--0-1 2--4-31- 3-2--1-0 4--2-10-'],
    ['Night Watch',84,46,'5304','0-----2- 3---1--0 4---3-2- 1-----0-'],
    ['Valley Run',130,52,'0143','12-3-210 21-4-321 01-2-103 32-1-0--'],
    ['Sea of Flags',118,48,'1504','2--3-1-0 1--2-34- 2--3-0-1 4--3-2--'],
    ['Final Ridge',102,50,'3010','0--12-3- -4-32--- 1--03-2- 4-3-----']
  ]]
]

// Attack (ms), body and brightness decay (seconds^-1), then harmonic levels
// 2, 3, 4, 5 and 7. Upper partials fade early on a pluck and hold on a reed.
// A phase recurrence keeps the pitched parts inexpensive on older phones.
const timbres={
  felt:[7,2.1,2.9,.54,.18,.07,.11,.026],tine:[4,2.4,4.8,.1,.46,.03,.11,.06],
  reed:[27,.93,.56,.19,.55,.15,.23,.06],nylon:[3,3.1,3.7,.68,.27,.06,.14,.05],
  steel:[3,2.95,1.67,.57,.31,.24,.25,.18],clav:[2,7.7,3.6,.29,.68,.34,.36,.22],
  chip:[2,.43,0,0,-.34,0,.2,-.14],saw:[6,2,.83,.51,.31,.24,.2,.14],
  square:[3,2.5,1.3,.04,-.41,.06,.24,-.15],pluck:[2,5.4,2,.65,.38,.36,.41,.27],
  bell:[4,2,1.9,.04,.09,.47,.1,.08],flute:[37,1.26,.63,.19,.073,.03,.11,.04],
  bass:[6,2.3,4.1,.47,.14,.04,0,0],sub:[12,1.17,2.2,.22,.17,.04,0,0],
  organ:[10,.86,.33,.68,.26,.38,.1,.1],strings:[90,.48,.46,.49,.3,.25,.12,.09],
  pad:[103,.48,1.9,.14,.11,.05,.02,.01],horn:[44,.73,.66,.66,.43,.27,.21,.09]
}
function* renderNote({at,n,low,level,pan,voice},left,right){
  const [attack,decay,damping,h2,h3,h4,h5,h7]=timbres[voice]
  const gainL=level*Math.cos((pan+1)*tau/8),gainR=level*Math.sin((pan+1)*tau/8)
  const step=Math.cos(tau*low/rate),sustain=Math.exp(-decay/rate),falloff=Math.exp(-damping/rate)
  const onset=1/Math.min(n*.31,attack*.001*rate),release=1/Math.min(n*.34,rate*.091)
  let previous=step,c=1,body=1,bright=1,j=at%left.length
  for(let i=0;i<n;i++){
    if(i&&i%16384===0)yield
    // Multiple angle identities. Even the highest partial is below Nyquist.
    const second=2*c*c-1,third=c*(2*second-1),fourth=2*second*second-1
    const fifth=2*second*third-c,seventh=2*second*fifth-third
    const overtones=h2*second+h3*third+h4*fourth+h5*fifth+h7*seventh
    const envelope=Math.min(1,i*onset,(n-1-i)*release)
    const value=(c+bright*overtones)*body*envelope*envelope*(3-2*envelope)
    left[j]+=value*gainL;right[j]+=value*gainR
    if(++j===left.length)j=0
    const next=2*step*c-previous
    previous=c;c=next;body*=sustain;bright*=falloff
  }
}

// Rhythms use hexadecimal sixteenth-note positions (0 = downbeat, 8 = beat
// three, f = final sixteenth). Staggered chords simulate a hand or pick.
const ensemble={
  // mode, lead, chords, bass hits, chord hits, kick, backbeat, cymbal, swing
  'Felt Piano':['major','felt','felt','08','0368be','','','',.032],
  Jazz:['major','reed','tine','048c','069e','08','4c','02468ace',.15],
  Bossa:['major','nylon','nylon','068e','036ad','06e','36a','02468ace',.019],
  Funk:['dorian','clav','organ','03689e','27ad','069b','4c','024678acef',.05],
  Synthwave:['minor','saw','pad','02468ace','08','048c','4c','26ae',0],
  Baroque:['minor','pluck','pluck','048c','02468ace','','','',0],
  Chiptune:['major','chip','square','02468ace','13579bdf','06a','4c','26ae',0],
  Soul:['major','tine','organ','078a','03ae','07a','4c','02468ace',.094],
  Garage:['minor','square','tine','037ac','26bd','079','4c','2369ade',.079],
  Dub:['dorian','organ','nylon','0378c','26ae','8','8','02468ace',.058],
  Folk:['major','steel','nylon','08','0468ce','08','4c','268ace',.042],
  House:['minor','saw','clav','26ae','369e','048c','4c','26ae',0],
  Chillhop:['major','tine','felt','069d','089','069','4c','02468ace',.121],
  Minimal:['major','bell','pad','0','0','','','',.023],
  Trap:['minor','flute','bell','039d','06a','039d','8','024678abce',0],
  Orchestral:['minor','horn','strings','068c','08','06c','','',.01]
}
const modes={
  major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],dorian:[0,2,3,5,7,9,10]
}
function playScore({events,noise,kick,ring,roll},style,bpm,key,harmony,phrase){
  const [mode,lead,chord,bass,comp,drum,snare,hats,swing]=ensemble[style]
  const beat=60/bpm
  const hz=degree=>440*2**((key+modes[mode][degree%7]-69)/12+Math.floor(degree/7))
  const hit=(at,len,low,level,pan,voice)=>{
    events.push({at:frames(at),n:frames(len),low,level,pan,voice})
  }
  const soft=style==='Minimal'||style==='Felt Piano',jazz=style==='Jazz'
  const seventh=jazz||style==='Soul'||style==='Chillhop'||style==='Bossa'
  const sub=style==='Trap'||style==='Garage'||style==='Dub'||style==='House'
  const picked=style==='Baroque'||style==='Chiptune'||style==='Felt Piano'
  const echo=style==='Dub'?.31:style==='Synthwave'?.18:soft?.1:0
  for(let bar=0;bar<4;bar++){
    const root=Number(harmony[bar]),start=bar*4*beat
    const time=n=>start+beat*(n/4+(n%4===2?swing:n%2?swing*.42:0))
    const rhythm=(pattern,play)=>{
      for(let k=0;k<pattern.length;k++){
        const slot=parseInt(pattern[k],16),end=k===pattern.length-1?16:parseInt(pattern[k+1],16)
        play(time(slot),time(end)-time(slot),k,slot)
      }
    }
    rhythm(bass,(t,len,k)=>{
      const move=jazz?[0,2,4,6][k]:k%3===1&&bar%2?4:0
      const f=hz(root+move)/2
      hit(t,len*(soft?1.14:sub?.95:.8),f>115?f*.5:f,soft?.21:.35,0,sub?'sub':soft?'felt':'bass')
    })
    rhythm(comp,(t,len,k)=>{
      const held=chord==='pad'||chord==='strings'
      const degrees=seventh?[2,4,6]:[0,2,4]
      if(picked){
        const part=[0,4,2,7,4,2,7,4][k]
        hit(t,len*(style==='Felt Piano'?2.56:.95),hz(root+part),.19,k%2?-.31:.22,chord)
      }else{
        const length=held?len+.08:Math.min(len*.89,beat*(style==='Dub'?.33:style==='Folk'?.81:1.23))
        for(const [v,part] of degrees.entries()){
          const f=hz(root+part)
          const pan=(v-1)*.48
          const at=t+v*(chord==='nylon'?.014:.004)
          hit(at,length,f,held?.151:.118,pan,chord)
          if(held)hit(at+.017,length,f*1.003,.062,-pan,chord)
        }
      }
    })
    const line=phrase[bar]
    for(let i=0;i<8;i++){
      if(line[i]==='-')continue
      const at=time(i*2)
      let end=i+1
      while(end<8&&line[end]==='-')end++
      const degree=[0,2,4,7,8,6][Number(line[i])]
      const f=hz(root+degree)*(root>=4?1:2)
      const length=(time(end*2)-at)*(soft?1.21:lead==='chip'?.77:.95)
      const pan=bar%2?.09:-.11
      const gain=(lead==='chip'?.17:.28)*(i%2?.81:.93+roll()*.14)
      hit(at,length,f,gain,pan,lead)
      if(lead==='felt'||lead==='steel'||lead==='nylon'){
        noise(at,.029,lead==='felt'?630:2920,.055,pan,f,.041)
        hit(at+.003,length*.81,f*1.002,.055,-.33,lead)
      }
      if(lead==='flute'||lead==='reed')noise(at,length,f*3,.038,pan,f*5,.26,.62,7)
      if(echo)hit(at+beat*.75,length*.73,f,gain*echo,-pan*5,lead)
      if(lead==='horn'||lead==='saw')hit(at+.012,length,f*.997,gain*.35,-pan*3,lead)
    }
    rhythm(drum,(t,len,k)=>{
      kick(t,style==='Orchestral'?47:51+key%11,(k?.54:.63)*(jazz?.53:1),0,Math.min(len,.28))
    })
    rhythm(snare,(t,len,k)=>{
      if(style==='Bossa'||style==='Dub'){
        ring(t,.109,style==='Dub'?483:724,.21,.32,[1,1.71,3.08])
        if(style==='Dub')ring(t+.75*beat,.109,483,.087,-.57,[1,1.71,3.08])
      }else{
        noise(t,jazz?.25:.135,2550+key%7*177,jazz?.122:.227,-.18,1540,jazz?.28:.034,.75)
        hit(t,.112,179+k*17,.147,0,'clav')
      }
    })
    rhythm(hats,(t,len,k,slot)=>{
      const open=slot===14&&bar%2
      noise(t,open?.164:.059,6720,k%2?.093:.068,.43,9600,.038,.71)
      if(style==='Trap'&&slot===14)for(let n=1;n<4;n++)noise(t+n*len/4,.031,6700,.11,-.34)
    })
  }
}
for(const [style,tags,tracks] of albums){
  for(const [name,bpm,key,chords,melody] of tracks){
    if(!ensemble[style]||!/^[0-5]{4}$/.test(chords)||!/^[0-5-]{8}( [0-5-]{8}){3}$/.test(melody))
      throw Error('Invalid score: '+name)
    register('loop-'+slug(name),name,style,'music loop instrumental '+tags+' '+bpm+' bpm',960/bpm,'music',
      kit=>playScore(kit,style,bpm,key,chords,melody.split(' ')))
  }
}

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
    const samples=event.voice?renderNote(event,left,right):renderVoice(event,left,right,kit.roll,loop)
    for(const _ of samples){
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
