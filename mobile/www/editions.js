// SPDX-License-Identifier: AGPL-3.0-or-later
// Each storyboard defines a deliberate sample shot order, type treatment,
// colour grade and tempo. A cut changes the rhythm, framing and camera path.
// Keeping these as scores avoids shipping 500 repeated JSON documents.
const stories=[
  // name, shelf, opening text, look, beats per minute, shot IDs, title height
  ['City in a minute','Travel','DOWNTOWN','Cinema',118,[6,13,4,1,6,7],60],
  ['Two step','Dance','TWO STEP','Amber',124,[7,0,11,17,7,0],74],
  ['Street eats','Food','STREET EATS','Citrus',108,[8,13,6,8,7,13],28],
  ['Island light','Travel','ISLAND LIGHT','Linen',86,[9,16,3,10,9,5],76],
  ['Point break','Sport','OUT TO SEA','Marine',136,[10,3,16,9,10,5],32],
  ['Concrete park','Sport','LAST TRICK','Carbon',144,[11,6,0,1,11,4],23],
  ['Our vows','Wedding','WITH YOU','Rose',82,[12,16,7,5,12,9],69],
  ['After the rain','Cinema','NIGHT WALK','Cobalt',96,[13,4,8,6,13,17],66],
  ['In the workshop','Craft','HANDMADE','Sand',104,[14,2,6,14,0,2],72],
  ['The good boy','Pets','FETCH','Lush',128,[15,10,3,15,2,5],30],
  ['Evening tide','Travel','AT ANCHOR','Velvet',76,[16,5,9,1,10,16],21],
  ['Headliner','Events','LIVE SET','Vivid',132,[17,7,4,0,17,13],73],
  ['One more round','Dance','ENCORE','Silver',116,[0,7,17,11,0,4],33],
  ['Lantern festival','Events','LANTERNS','Dusk',112,[13,8,7,17,4,13],74],
  ['First anniversary','Wedding','YEAR ONE','Porcelain',90,[7,12,9,16,5,12],28],
  ['Beach picnic','Food','LUNCH BREAK','Sunset',100,[8,9,3,16,8,10],71],
  ['Little adventures','Pets','OFF LEASH','Paper',122,[15,1,2,10,15,12],21],
  ['Mountain journal','Travel','UP HIGH','Mist',84,[2,16,5,14,2,1],62],
  ['Sidewalk runway','Fashion','STREET STYLE','Ink',126,[0,6,11,17,0,7],77],
  ['Blue hour','Cinema','BLUE HOUR','Mono',80,[4,13,6,1,16,4],30],
  ['Good weekend','Lifestyle','DAYS OFF','Quartz',106,[3,9,8,15,12,5],26],
  ['Sound check','Events','BACKSTAGE','Newsprint',140,[17,4,13,7,0,17],64],
  ['Sunlit linen','Fashion','RESORT','Linen',92,[9,3,0,7,9,1],75],
  ['From scratch','Craft','IN PROGRESS','Archive',98,[14,6,8,14,13,6],33],
  ['Coastal morning','Lifestyle','DAYBREAK','Original',94,[1,10,15,3,16,5],71],
]

// A beat is 60 / tempo seconds. Fractional beats give quick inserts.
// The first shot holds the title. Negative pans move left, positive right.
const cuts=[
  // label, beat lengths, ratio, transition, end zoom, pan, title entrance
  ['', [4,2,2,4,3,5],'9:16','Fade',113,4,'Lift'],
  ['Quick three',[2,1,3],'9:16','Flash',121,0,'Pop'],
  ['Diptych',[3,5],'4:5','Doors',112,-4,'Reveal'],
  ['Beat switch',[4,1,1,2,1,1,4],'9:16','Wipe',128,6,'Pop'],
  ['Letterbox',[6,4,4,8],'2:1','Fade',106,-2,'Still'],
  ['Loop',[2,2,2,2],'1:1','Iris',117,4,'Lift'],
  ['Travelogue',[5,3,2,3,6],'16:9','Slide',114,-5,'Reveal'],
  ['Stop motion',[2,1,1,1,1,1,1,1,3],'4:5','Cut',100,0,'Still'],
  ['Soft opening',[8,3,3,2,2,6],'3:4','Fade',108,-2,'Lift'],
  ['Fast forward',[3,2,1,1,.5,.5,3],'9:16','Push in',133,6,'Pop'],
  ['Postcard',[6,6,4],'4:3','Wipe',110,2,'Reveal'],
  ['Mini reel',[3,1,2,1,3],'9:16','Rise',119,-5,'Lift'],
  ['Double take',[3,1,3,1,4,2],'1:1','Blinds',116,5,'Pop'],
  ['Opening credits',[8,6,8],'16:9','Fade',112,3,'Still'],
  ['Countdown',[5,4,3,2,1,4],'9:16','Wheel',125,-7,'Pop'],
  ['Crossfade',[4,2,6,2,4],'4:5','Fade',115,4,'Lift'],
  ['Spotlight',[3,6],'3:4','Iris',123,-6,'Reveal'],
  ['Trailer',[6,2,2,3,1,1,1,5],'2:1','Diagonal',118,5,'Lift'],
  ['Interlude',[4,2,4,6],'4:3','Doors',114,-4,'Still'],
  ['Finale',[2,1,1,2,2,1,1,2,2,6],'9:16','Slide',126,8,'Reveal'],
]

export const editions=cuts.flatMap(([variant,beats,ratio,transition,zoom,pan,entrance],cut)=>
  stories.map(([name,category,title,look,bpm,order,y],story)=>{
    const durations=beats.map(n=>Math.round(n*6000/bpm)/100)
    const art=beats.map((_,i)=>order[(i+Math.floor(cut/4))%order.length])
    const font=['sans-serif','serif','monospace'][(story+Math.floor(cut/3))%3]
    return {name:variant?name+' · '+variant:name,category,art,ratio,transition,zoom,look,title,y,font,
      durations,seconds:durations[0],pan,entrance}
  }))
