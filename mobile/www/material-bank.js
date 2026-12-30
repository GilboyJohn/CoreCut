// SPDX-License-Identifier: AGPL-3.0-or-later
// Atlas coordinates are fractions of the source, independent of device scale.
export const photos=[
  'Dancer','Palms','Trail','Pool','City','Sunset',
  'Crosswalk','Two step','Supper','Island breeze','Reef','Kickflip',
  'Vows','Lanterns','Studio','Retriever','Pink sails','Headphones',
  'Wake','Harbor lights','Autumn road','Puppy','Matcha','Tacos',
  'Breaker','Above the clouds','Disco','Afternoon','Together','Northern lights'
]
const keywords=[
  'dance stage portrait','palm tree beach travel','outdoors mountain forest','swimming water blue','skyline travel urban','ocean horizon sky',
  'manhattan taxi urban street','dance couple night','pasta food kitchen','sea dress portrait','ocean wave surf','skateboarding sunset sport',
  'love hands wedding','lights rain street night','woodwork workshop','dog animal grass','sailing boat sunset','music club night dj',
  'boat sea ocean turquoise','skyline night city harbor','forest fall orange','dog animal white','tea blossom green','shrimp food lunch',
  'wave blue sea ocean','jet plane travel sky','gold party music ball','smile portrait denim','couple sunset love','aurora snow winter cabin'
]
export function atlas(i){
  if(i<6)return {file:'stories.jpg',col:i,row:1,cols:6,rows:2}
  const base=i<18?6:18
  return {file:i<18?'scenes.webp':'places.webp',col:(i-base)%4,row:Math.floor((i-base)/4),cols:4,rows:3}
}
const clips=[
  ['Test signal','bars','Signal tear','analog television glitch'],
  ['Optical tunnel','tunnel','Drift zoom','black white abstract geometric'],
  ['Winter lodge',29,'Snow drift','white snow christmas'],
  ['City countdown',19,'Countdown','new year skyline'],
  ['Tidal pull',24,'Ripple lens','ocean water'],
  ['Deep space','midnight','Shooting stars','stars dark night'],
  ['Cab ride',6,'Film weave','city urban'],
  ['Dance floor',26,'Light bars','gold music party'],
  ['Bird’s eye',18,'Sun halo','travel water'],
  ['Late October',20,'Falling leaves','forest autumn'],
  ['Paper party','vanilla','Confetti','celebration new year'],
  ['After dark',13,'Rain streaks','street city'],
  ['Stay close',28,'Heart shower','romance'],
  ['Spring tea',22,'Falling petals','flower food'],
  ['Horizon',16,'Light prism','sunset'],
  ['Daybreak','peach','Fireflies','dreamy bokeh'],
  ['Night bloom','midnight','Fireworks','new year festival'],
  ['Soft focus',27,'Lens sweep','portrait'],
  ['On tape',11,'Camcorder','retro skate'],
  ['Rooftop',17,'Glitch','music party'],
  ['Takeoff',25,'Speed rays','plane'],
  ['Light show','aurora','Sparkles','teal particles'],
  ['Sundown',5,'Sun shutters','summer'],
  ['Vapor','tiles','Wave glass','purple retro']
]
const symbols={
  Pointer:'M8 39H58V21L94 50L58 79V61H8Z',
  Check:'M6 51L18 39L40 61L82 19L94 31L40 85Z',
  Heart:'M50 89C40 78 7 58 7 33C7 9 34 2 50 22C66 2 93 9 93 33C93 58 60 78 50 89Z',
  Spark:'M50 5Q54 47 96 50Q54 54 50 96Q46 54 4 50Q46 47 50 5Z',
  Bubble:'M20 11H80Q95 11 95 26V58Q95 73 80 73H48L20 91L25 73H20Q5 73 5 58V26Q5 11 20 11Z',
  Ribbon:'M8 20H92L76 50L92 80H8L24 50Z',
  Star:'M50 4L63 35L96 38L71 60L79 93L50 75L21 93L29 60L4 38L37 35Z',
  Target:'M50 6A44 44 0 1 1 49.9 6ZM50 18A32 32 0 1 1 49.9 18ZM50 40A10 10 0 1 1 49.9 40Z',
  Corners:'M8 36V8H36V17H17V36ZM64 8H92V36H83V17H64ZM83 64H92V92H64V83H83ZM8 64H17V83H36V92H8Z',
  Marker:'M50 96C41 81 17 61 17 37A33 33 0 0 1 83 37C83 61 59 81 50 96ZM50 22A15 15 0 1 1 49.9 22Z',
  Bolt:'M47 6H81L57 41H83L25 96L40 58H16Z',
  Ticket:'M6 20H94V40A10 10 0 0 0 94 60V80H6V60A10 10 0 0 0 6 40Z'
}
export const backdrops={
  'Brand solid':[],Sunrise:['#ffda86','#f55f77','#5e3977'],'Lagoon mist':['#9cffe4','#098bb4','#15234c'],
  Carbon:['#393e47','#21232b','#08080c'],Mint:['#fcffe1','#aceebb','#29ac97'],
  'Blue hour':['#af9cff','#255cba','#111c55'],Sand:['#fff2cf','#f4cc95','#b85435'],
  'Pink noise':['#ffcaea','#ff61a7','#99145d'],Twilight:['#f5c1ad','#9264cb','#14113a'],
  'Cobalt grid':['#3867ed','#14359d','#061539'],Blueprint:['#2c9dac','#255089','#10213f'],
  'Dot paper':['#f3f1ea','#efece0','#e3ddce'],
  black:['#000000'],white:['#ffffff'],green:['#00ff00'],blue:['#003fff'],
  bars:[],tunnel:[],tiles:[],midnight:['#060822','#292b60','#aa6086'],
  aurora:['#091731','#00686b','#52f2c0'],peach:['#ff7653','#ffc499','#fff5db'],
  iris:['#281353','#987cee','#ffbcda'],lagoon:['#122572','#3977d3','#7cf7f3'],
  fern:['#19342c','#648241','#e2edc4'],vanilla:['#fff9e3','#ffeeb8'],
  ruby:['#370924','#ec2854','#ff8451'],graphite:['#18191c','#40444d']
}
// Original vector stickers. Paths share a 100-unit viewBox with a margin for
// the white cut line. Save only a rasterized transparent image in the project.
export const marks=[
  ['Flash','#ffbd17','M54 9L16 59H43L36 93L85 38H57L68 9Z'],
  ['Double sparkle','#8d5bea','M39 9Q39 48 8 51Q38 54 39 91Q44 56 71 51Q44 47 39 9ZM75 7Q76 24 61 26Q75 29 75 43Q77 29 92 26Q77 24 75 7Z'],
  ['Love','#fa4666','M50 87C-30 31 27-10 50 28C73-10 130 31 50 87Z'],
  ['Speech','#0481cd','M14 13H86Q92 13 92 22V64Q92 73 83 73H50L25 92V73H16Q8 73 8 64V23Q8 13 14 13Z'],
  ['Marker','#ff5e38','M50 93Q14 56 14 41A36 36 0 0 1 86 41Q86 56 50 93ZM50 26A14 14 0 1 1 49.9 26Z'],
  ['Daisy','#fc7c97','M50 23C63-16 93 18 72 31C112 27 95 68 76 58C101 93 53 103 50 75C44 106-1 82 24 57C-13 63 1 19 30 32C1 10 42-6 50 23ZM50 38A11 11 0 1 1 49.9 38Z'],
  ['Verified','#08aa83','M10 51L26 35L42 50L76 14L92 29L42 84Z'],
  ['Pinwheel','#ec573a','M50 50L12 43Q7 6 50 10ZM50 50L57 12Q94 7 90 50ZM50 50L88 57Q93 94 50 90ZM50 50L43 88Q6 93 10 50Z'],
  ['Crown','#ffad09','M9 23L32 45L50 14L68 45L91 23L80 76H20ZM21 83H79V91H21Z'],
  ['Vinyl','#222236','M50 8A42 42 0 1 1 49.9 8ZM50 34A16 16 0 1 1 49.9 34Z'],
  ['Up right','#008cec','M12 71L58 25H24V10H88V74H73V36L24 85Z'],
  ['Return','#fc4829','M9 70L40 37V57C62 56 75 49 75 13Q111 73 40 76V91Z'],
  ['Pointer','#24242c','M13 10L89 49L62 54L79 80L62 91L45 63L24 84Z'],
  ['Twinkle','#14c3bc','M50 6Q55 45 94 50Q55 55 50 94Q45 55 6 50Q45 45 50 6Z'],
  ['Frame','#384dca','M9 14H91V86H9ZM17 22H83V78H17Z'],
  ['Ticket','#f76532','M8 21H92V40Q74 50 92 60V79H8V60Q26 50 8 40Z'],
  ['Circle','#8958ee','M50 8A42 42 0 1 1 49.9 8Z'],
  ['Triangle','#0b96b7','M50 10L94 87H6Z'],
  ['Star','#ffc01a','M50 5L62 35L95 38L70 59L78 91L50 74L22 91L30 59L5 38L38 35Z'],
  ['Banner','#ea3661','M7 30H93L81 50L93 70H7L19 50Z'],
  ['Play','#ef374f','M18 8L92 50L18 92Z'],
  ['Tag','#ac65dd','M9 28L32 9H91V91H32L9 72ZM27 42A8 8 0 1 1 26.9 42Z'],
  ['Diamond','#07b6c2','M50 5L95 50L50 95L5 50Z'],
  ['Badge','#ee9224','M50 5L61 17L76 13L80 29L94 35L86 50L94 65L80 71L76 87L61 83L50 95L39 83L24 87L20 71L6 65L14 50L6 35L20 29L24 13L39 17Z']
]
export const portraits=['Nico','Amara','James','Hana','Arjun','Ada']
export const materials=[
  ...clips.map(([name,source,effect,tags])=>({name,group:'Motion clips',source,effect,tags:tags+' '+effect+' video'})),
  ...[19,18,23,21,20,24,28,22,6,7,8,9,0,1,2,3,4,5,10,11,12,13,14,15,16,17,25,26,27,29].map(source=>
    ({name:photos[source],group:'Photos',source,tags:keywords[source]})),
  ...portraits.map((name,portrait)=>({name,group:'Avatars',portrait,tags:'headshot presenter portrait cutout overlay'})),
  ...marks.map(([name,color,path],i)=>({name,group:i<16?'Stickers':'Shapes',color,path,tags:'graphic overlay '+(i===10||i===11?'arrow':'')})),
  ...Object.entries(symbols).map(([name,path])=>({name:'Brand '+name,group:'Brand shapes',path,brand:true,tags:'stamp logo solid swatch '+name})),
  ...Object.keys(backdrops).map(source=>({name:source[0].toUpperCase()+source.slice(1),group:'Backgrounds',source,brand:source==='Brand solid',tags:'solid color gradient wallpaper'}))
]
export function backdrop(c,key,color='#16d9e5'){
  const colors=backdrops[key],{width:w,height:h}=c.canvas
  if(colors.length){
    const gradient=c.createLinearGradient(0,0,w*.55,h)
    colors.forEach((color,i)=>gradient.addColorStop(i/Math.max(1,colors.length-1),color))
    c.fillStyle=gradient
    c.fillRect(0,0,w,h)
    if(key==='Blueprint'||key==='Cobalt grid'){
      const step=key==='Blueprint'?25:10
      c.fillStyle='#ffffff42'
      for(let i=0;i<step;i++){
        c.fillRect(w*i/step,0,Math.max(1,w/1000),h)
        c.fillRect(0,h*i/step,w,Math.max(1,h/1000))
      }
    }else if(key==='Dot paper'){
      c.fillStyle='#25304e85'
      for(let y=1;y<40;y+=2)for(let x=1;x<72;x+=2){
        c.beginPath();c.arc(x*w/72,y*h/40,Math.max(.7,h/420),0,Math.PI*2);c.fill()
      }
    }
  }else if(key==='Brand solid'){
    c.fillStyle=color;c.fillRect(0,0,w,h)
  }else if(key==='bars'){
    const bands=['#e7e7e7','#f5d214','#11cfd7','#38c744','#e62f92','#eb2d2d','#2e38de']
    bands.forEach((color,i)=>{c.fillStyle=color;c.fillRect(Math.floor(w*i/7),0,Math.ceil(w/7)+1,h*.72)})
    c.fillStyle='#101018';c.fillRect(0,.72*h,w,.29*h)
    c.fillStyle='white';c.fillRect(w*.2,.72*h,w*.14,.28*h)
    c.fillStyle='#251d85';c.fillRect(w*.07,.72*h,w*.13,.28*h)
  }else if(key==='tunnel'){
    c.save();c.translate(w/2,h/2);c.rotate(-.42)
    for(let i=0;i<22;i++){
      const s=w*1.65*Math.pow(.83,i)
      c.fillStyle=i%2?'#fff':'#111118'
      c.fillRect(-s/2,-s/2,s,s)
    }
    c.restore()
  }else if(key==='tiles'){
    for(let i=0;i<16;i++)for(let j=0;j<9;j++){
      c.fillStyle=(i+j)%2?'#efc6ff':'#743bd0'
      c.fillRect(i*w/16,j*h/9,Math.ceil(w/16),Math.ceil(h/9))
    }
  }
}
