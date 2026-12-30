// SPDX-License-Identifier: AGPL-3.0-or-later
import {looks} from './catalog.js'
import {subjectStyles} from './visual-motion.js'

// Use the same editable controls as the mobile Filters sheet. No LUT file,
// new draft fields, or changes to a person's crop, retouch or key color.
const recipes={...looks,
  'Daybreak':[114,113,96,0,21], 'Late show':[83,139,68,0,27],
  'Candy shop':[119,114,173,0,14], 'Faded print':[96,75,74,8,44],
  'Snow light':[125,103,69,0,0], 'Holly':[92,139,173,0,12],
  'Gingerbread':[94,112,103,5,61], 'Mulled wine':[87,137,144,7,42],
  'Frosted pane':[118,82,68,12,6], 'Pine':[87,115,123,28,7],
  'Poolside':[108,121,158,0,7], 'Buttercream':[110,86,93,0,32],
  'Electric':[96,136,208,0,0], 'Street lights':[81,118,161,0,33],
  'Clay':[92,99,77,18,44], 'Quiet room':[110,74,100,0,4],
  'Cafe':[104,112,114,0,44], 'Fresh air':[114,106,103,0,1],
  'Sun porch':[119,103,109,0,27], 'Cloud cover':[99,83,64,0,0],
  'High key':[133,115,100,100,0], 'Darkroom':[75,156,100,100,0],
  'Charcoal':[86,104,100,100,8], 'Zinc':[99,169,100,100,0],
  'Curtain call':[88,146,116,0,14], 'Matinee':[99,120,91,0,6],
  'Projector':[98,127,81,12,45], 'Dawn haze':[115,76,89,0,20],
  'Copper':[98,144,139,6,64], 'Old postcard':[110,83,85,40,60],
  'Glass plate':[105,126,88,77,49], 'Sun bleach':[128,88,100,0,37],
  'Saffron':[107,123,159,0,41], 'Peach tea':[114,94,138,0,29],
  'Clay oven':[93,122,100,0,66], 'Loft':[108,108,96,0,20],
  'High tide':[89,124,105,0,0], 'Cloud nine':[126,89,111,0,0],
  'Reservoir':[91,117,49,0,0], 'Ice rink':[110,111,80,4,0]
}
export const visualFilters=Object.keys(recipes)
const channels=['light','contrast','sat','gray','sepia']
export function visualGrade(name,percent=100){
  const values={blur:0}
  for(const [i,key] of channels.entries()){
    const start=looks.Original[i]
    values[key]=start+(recipes[name][i]-start)*percent/100
  }
  return values
}

// Recover the intensity from the saved numbers. A hand-edited combination
// that doesn't match any preset should stay unselected.
export function currentGrade(clip){
  if(!clip||clip.blur)return null
  for(const name of visualFilters){
    const i=recipes[name].findIndex((value,i)=>value!==looks.Original[i])
    const amount=i<0?100:Math.round((clip[channels[i]]-looks.Original[i])*100/(recipes[name][i]-looks.Original[i]))
    if(amount<1||amount>100)continue
    const values=visualGrade(name,amount)
    if(channels.every(key=>Math.abs(clip[key]-values[key])<1e-7))return {name,amount}
  }
  return null
}

// Assign each choice one primary shelf. A consistent picture within each
// row lets people compare similar recipes at a glance.
export const sections={
  Effects:[
    ['Trending',5,['Glitch','Soft focus','Orbit','Sparkles','Countdown','Lightning','Pixel blocks','Handheld']],
    ['Holiday',7,['Snow drift','Frost','Star dust','Candlelight','Fireworks','Falling petals','Confetti','Heart shower']],
    ['Motion',11,['Lens sweep','Double vision','Zoom trails','Dream pulse','Drift zoom','Ripple lens','Shutter jump',
      'Spin echo','Speed rays','Rolling mirror','Echo tunnel','Bubble rise']],
    ['Light',1,['City bokeh','Sun halo','Light leak','Light prism','Flare ring','Light bars','Sun shutters','Fireflies']],
    ['Glitch',5,['Wave glass','Signal tear','Scanlines','Prism shift','Tape roll','Negative','X-ray']],
    ['Film',0,['Film weave','Camcorder','Gate dust','Newsprint','Film strip','Focus guides','Silver matte']],
    ['Nature',10,['Rain streaks','Falling leaves','Shooting stars','Apricot sky','Twilight']],
    ['Split',4,['Four up','Mirror wall','Twin screen','Edge echo']],
    ['Color',8,['Night neon','Neon print','Cyan print','Warm wash','Cool wash']],
    ['Frame',3,['None','Vignette','Letterbox','Soft matte','Paper border','White mount','Round lens','Corner tape']],
    ['Cinema',2,['Film gate','Contact sheet','Portrait frame','Scope','Lens flare','Prism','Afterglow','Projector']],
    ['Atmosphere',10,['Snowfall','Sun dust','Rain','Stars','Film wear','Frosted edge']],
    ['Studio',6,['Push pulse','Sway','Shutter','Halftone','Print grid']]
  ],
  Body:[
    ['Outline',5,subjectStyles.slice(0,4)],['Subject',3,subjectStyles.slice(4)]
  ],
  Transitions:[
    ['Trending',3,['Fade','Slide','Flash','Blinds','Zoom out','Iris','Card turn','Cut']],
    ['Holiday',7,['Gold dust','Frost wipe','Star','Heart','Snowball','Shards','Bubble grid']],
    ['Motion',5,['Slide left','Drop','Rise','Drift right','Drift up','Whip down','Whip left','Rebound']],
    ['Light',11,['Glint','Film burn','Aurora','Prism','Sunrise']],
    ['Shape',4,['Diamond','Wheel','Corners','Center split','Portholes','Hexagon','Venus','Split circle','Clock back','Folding fan']],
    ['Camera',0,['Corkscrew','Bounce','Push in','Snap zoom','Turn left','Turn right','Flip up','Swing','Fold corner','Swing open','Tilt in']],
    ['Wipe',10,['Wipe','Diagonal','Doors','Wipe left','Wipe up','Wipe down','Slant','Curtain','Cross cut','Pinch','Brush','Ripple']],
    ['Pattern',6,['Mosaic','Cascade','Sawtooth','Venetian','Shutters','Checker','Rain tiles','Ladder','Pixels','Ribbon','Zipper']],
    ['Reveals',1,['Split rails','Box out','Right wipe','Down wipe','Up wipe','Backslash','Chevron','Slide back']],
    ['Storyboard',2,['Spin in','Flip across','Pinwheel','Checkerboard','Staircase','Honeycomb','Zigzag','Lattice']]
  ],
  Filters:[
    ['Featured',3,['Daybreak','Late show','Candy shop','Faded print','Original','Gallery','Hard light','Sea glass']],
    ['Holiday',7,['Snow light','Holly','Gingerbread','Mulled wine','Frosted pane','Pine','Honey','Desk lamp']],
    ['Hits',11,['Poolside','Buttercream','Electric','Street lights','Trackside','Cherry','Night bus','Cobalt']],
    ['Life',9,['Cafe','Fresh air','Sun porch','Cloud cover','Clay','Quiet room','Sunroom','Orchard']],
    ['Cinema',0,['Cinema','Velvet','Dusk','Mist','Curtain call','Matinee','Projector','Dawn haze']],
    ['Black and white',1,['Mono','Carbon','Silver','Ink','Newsprint','Woodcut','Pearl','High key','Darkroom','Charcoal','Zinc']],
    ['Retro',8,['Archive','Linen','Paper','Sand','Amber','Sienna','Halftone','Copper','Old postcard','Glass plate','Sun bleach']],
    ['Warm',2,['Citrus','Rose','Sunset','Vivid','Lush','Saffron','Peach tea','Clay oven','Loft']],
    ['Cool',4,['Marine','Quartz','Porcelain','Slate','Chalk','High tide','Cloud nine','Reservoir','Ice rink']]
  ]
}

const aliases={
  'Soft focus':'blur diffusion defocus','Pixel blocks':'blur mosaic pixelate','Dream pulse':'blur glow',
  'Lens sweep':'lens flare','Drift zoom':'lens zoom camera','Zoom trails':'lens zoom blur',
  'Countdown':'timer counter numbers','Orbit':'kaleidoscope loop','Handheld':'shake wobble camera',
  'Snow drift':'winter weather','Rain streaks':'weather storm','Gate dust':'noise grain',
  'Film weave':'vintage grain noise VHS','Signal tear':'VHS distortion','Tape roll':'retro VHS',
  'Sparkles':'sparkle stars glitter','Sun halo':'flare sunshine','City bokeh':'blur light',
  'Mono':'monochrome grayscale','Silver':'monochrome grayscale','White outline':'stroke contour',
  'Neon outline':'glow stroke contour','Echo outline':'stroke contour','Ember outline':'stroke contour',
  'Fade':'fade black dissolve','Flash':'fade white exposure','Corkscrew':'spin rotate','Wipe':'reveal',
  'Cut':'none clear remove','None':'clear remove original','Original':'none clear remove'
}
export function matches(name,group,query){
  const terms=(name+' '+group+' '+(aliases[name]||'')).toLowerCase()
  return query.toLowerCase().trim().split(/\s+/).every(word=>terms.includes(word))
}
