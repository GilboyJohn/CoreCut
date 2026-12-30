// SPDX-License-Identifier: AGPL-3.0-or-later
// Original CoreCut storyboards. The title and closing card are ordinary,
// editable layers. Each sequence specifies its own rhythm and framing.
const scores=[
  // name, shelf, opening, closing, format, look, entrance, treatment, zoom, pan, art, seconds
  ['Night train diary','City','AFTER HOURS','The city stays up','16:9','Cobalt','Spin in','Rain',113,4,[13,4,6,7],[2.5,1.1,1.2,3]],
  ['Daybreak run','City','06:00','One more block','9:16','Cinema','Staircase','Push pulse',120,-5,[11,6,13,11,1],[2,1.2,.8,1.1,2.5]],
  ['Night market','City','LATE PLATES','See you next Friday','4:5','Amber','Chevron','Lens flare',112,3,[13,8,4],[2.4,2.8,2]],
  ['Street portraits','City','FACES','Meet the neighborhood','3:4','Carbon','Curtain','Film wear',104,1,[0,6,7,12],[3,1.6,2,2.8]],
  ['At the reef','Outdoors','AT THE REEF','Leave only ripples','16:9','Marine','Ripple','Prism',115,-3,[16,9,10,3,16],[3,1.5,2.5,1.7,3]],
  ['Campfire journal','Outdoors','CAMP JOURNAL','The long way home','4:3','Archive','Box out','Fireflies',107,2,[2,5,14,2],[2,2,2.6,3]],
  ['Snow line','Outdoors','SNOW LINE','Above the clouds','2:1','Silver','Down wipe','Snowfall',110,4,[2,1,2],[3.4,2,3.7]],
  ['Sun chaser','Outdoors','SUN CHASER','From dawn to dusk','9:16','Sunset','Ribbon','Afterglow',118,-4,[9,3,1,5,16],[2.2,1,1,1.4,2.8]],
  ['Courtyard vows','Celebrations','YES','Together from here','9:16','Linen','Flip up','Sun dust',110,2,[12,7,12],[3.5,2.2,3]],
  ['In good company','Celebrations','CHEERS','Here’s to next year','1:1','Rose','Pinwheel','Confetti',117,3,[7,8,0,12],[2.1,1.1,1.3,2.5]],
  ['First recital','Celebrations','OPENING NIGHT','Take a bow','16:9','Dusk','Shutters','Stars',113,-3,[17,0,11,0,17],[3,1.8,1.4,1.8,3]],
  ['The invitation','Celebrations','SAVE THE DATE','Join us at sunset','4:5','Velvet','Diamond','Portrait frame',106,1,[5,12],[3.5,4]],
  ['Material study','Studio','MATERIALS','Made in small batches','4:5','Paper','Split rails','Print grid',114,4,[14,2,14],[2.2,1.6,3]],
  ['Plate by plate','Studio','ON THE MENU','Fresh from the kitchen','1:1','Citrus','Checkerboard','Halftone',107,-1,[8,13,8,7],[2,1.5,1.5,2.4]],
  ['Uncut proof','Studio','FIRST PROOF','From the archive','3:4','Ink','Backslash','Contact sheet',118,-5,[6,0,14,6,0],[2.4,.7,1.7,1.1,2.4]],
  ['Launch trailer','Studio','THE DROP','Available today','9:16','Vivid','Flip across','Shutter',125,7,[1,14,0,6,17,14],[1.6,.6,.5,.5,.8,2.2]],
  ['At the rail','Live','FRONT ROW','Encore','2:1','Cinema','Zoom out','Handheld',116,2,[17,7,0,17],[2.4,1.3,1.6,3.1]],
  ['Season opener','Live','GAME DAY','See you in the stands','16:9','Original','Right wipe','Scope',119,4,[11,10,17,11,17],[1.9,.8,1,1.8,2.3]],
  ['Studio session','Live','TAKE ONE','Recorded live','4:3','Newsprint','Slide back','Film gate',105,0,[14,17,7],[3.2,2.1,3.3]],
  ['Sound in motion','Live','IN MOTION','Keep dancing','9:16','Cobalt','Zigzag','Sway',124,-7,[0,17,0,11,7,0],[2,.65,.7,.65,1.3,2.25]],
  ['Beach roll','Everyday','ON FILM','See you next summer','4:3','Sand','Honeycomb','Projector',110,-2,[3,9,7,10,3],[2.25,1.2,2,1.25,2.5]],
  ['Paw prints','Everyday','OUT FOR A WALK','Best part of the day','9:16','Lush','Drop','Frosted edge',114,3,[15,2,15,1],[2.2,1.6,1.7,2.8]],
  ['Between trains','Everyday','IN TRANSIT','Until the next stop','2:1','Mist','Lattice','Film wear',108,2,[6,13,1,6],[2.8,1.5,1.2,2.7]],
  ['Weekend reset','Everyday','DO LESS','Make time for this','1:1','Quartz','Up wipe','Sun dust',106,1,[1,3,5],[3.1,2.6,3.5]]
]
export const storyboards=scores.map(([name,category,title,closing,ratio,look,transition,effect,zoom,pan,art,durations],i)=>({
  name,category,title,closing,ratio,look,transition,effect,zoom,pan,art,durations,seconds:durations[0],
  font:['sans-serif','monospace','serif'][i%3],y:[68,28,79,48][i%4],entrance:['Lift','Reveal','Pop'][i%3]
}))
