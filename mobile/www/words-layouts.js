// SPDX-License-Identifier: AGPL-3.0-or-later
import {layouts} from './title-catalog.js'
// These designs contain just ordinary CoreCut text layers. An exported backup
// needs neither a template catalogue nor new text properties to restore them.
import {captionStyles} from './caption-timing.js'

const white='#ffffff',gold='#ffe16b',sky='#9de8ff',rose='#ffb7c6',mint='#9bf4d8',peach='#ffc493'
const bold='sans-serif',book='serif',type='monospace'
const line=(value,size,y,color=white,font=bold,motion='Still',fade=0)=>({value,size,y,color,font,motion,fade})
const item=(category,name,...lines)=>({category,name,lines})

export const designs=[
  ...Object.entries(captionStyles).map(([name,style])=>
    item('Text styles',name,{value:name==='Typewriter'?'Aa_':'Aa',y:50,...style})),
  item('Text styles','Sunrise',line('Rise',14,50,peach,book,'Lift')),
  item('Text styles','Soda',line('POP!',15,50,rose,bold,'Pop')),
  item('Text styles','Ice',line('ICE',17,50,sky,bold,'Reveal')),
  item('Text styles','Proof',line('[A]',11,50,mint,type)),
  item('Text styles','Rose',line('Rose',14,50,rose,book,'Still',.35)),
  item('Text styles','Date',line('12.04',9,50,white,type,'Reveal')),
  item('Text styles','Headline',line('NEWS',14,50,gold,bold)),
  item('Animated text','Pop',line('Pop',17,50,gold,bold,'Pop')),
  item('Animated text','Reveal',line('Reveal',13,50,rose,book,'Reveal')),
  item('Animated text','Lift',line('Lift',17,50,mint,bold,'Lift')),
  item('Animated text','Fade',line('Fade',16,50,white,book,'Still',.5)),
  item('Animated text','Signal',line('ON AIR',12,50,peach,type,'Pop',.25)),
  item('Animated text','Encore',line('Encore',12,50,sky,book,'Lift',.4)),

  item('Titles','Tideline',line('A SHORT FILM',5,31,mint,type,'Reveal'),line('Tideline',20,50,white,book,'Lift',.25)),
  item('Titles','City lights',line('CITY',20,40,white,bold,'Lift'),line('L I G H T S',8,60,rose,type,'Reveal')),
  item('Titles','The long way',line('The long way',11,42,white,book,'Still',.4),line('PART ONE',5,58,gold,type,'Reveal')),
  item('Titles','Sunrise club',line('SUNRISE',16,42,peach,bold,'Pop'),line('running club',8,59,white,book,'Lift')),
  item('Titles','Altitude',line('↑  1,200 m',7,36,mint,type,'Lift'),line('Altitude',16,54,white,bold,'Lift')),
  item('Titles','First take',line('01 / 06',7,36,sky,type,'Reveal'),line('First take',14,52,white,book,'Reveal')),
  item('Holiday','Snow day',line('✳  ✳  ✳',7,34,sky,bold,'Pop'),line('Snow day',14,51,white,book,'Lift')),
  item('Holiday','Holidays',line('Happy',10,36,gold,book,'Lift'),line('Holidays',15,54,mint,book,'Still',.4)),
  item('Holiday','New year',line('MIDNIGHT',11,40,white,type,'Reveal'),line('Cheers!',14,56,gold,book,'Pop')),
  item('Holiday','Family time',line('HOME',16,42,peach,bold,'Lift'),line('for the holidays',6,59,white,book,'Still',.4)),
  item('Holiday','Gather',line('Gather',17,42,rose,book,'Lift'),line('AROUND THE TABLE',5,60,white,type,'Reveal')),
  item('Holiday','Winter',line('Winter',15,44,sky,book,'Still',.4),line('NOTES',6,61,white,type,'Lift')),
  item('Travel','Coast',line('THE',5,32,gold,type),line('Coast',21,50,white,book,'Lift'),line('SUMMER DIARY',5,69,gold,type)),
  item('Travel','Postcard',line('Greetings from',7,38,white,book,'Reveal'),line('Bali',21,56,rose,book,'Lift')),
  item('Travel','Layover',line('MNL → HND',13,42,mint,type,'Reveal'),line('Gate 17',7,60,white,type)),
  item('Travel','Mountain',line('DAY THREE',6,35,peach,type),line('Summit',18,54,white,bold,'Pop')),
  item('Travel','Boardwalk',line('06.45 AM',9,42,gold,type,'Reveal'),line('Boardwalk',12,57,white,book,'Lift')),
  item('Travel','Road trip',line('ROAD TRIP',13,43,sky,bold,'Lift'),line('km 028',7,60,white,type)),
  item('Lower thirds','Speaker',line('Sam Rivera',9,73,white,bold,'Lift'),line('Field producer',5,83,sky,type,'Reveal')),
  item('Lower thirds','Chapter',line('CHAPTER 02',5,72,mint,type,'Reveal'),line('A new start',10,82,white,book,'Lift')),
  item('Lower thirds','Location',line('North harbor',9,72,white,book,'Still',.3),line('PIER 08',5,83,gold,type,'Reveal')),
  item('Lower thirds','Interview',line('In conversation',5,72,rose,type,'Lift'),line('Alex Lee',10,83,white,bold,'Lift')),
  item('Lower thirds','Recipe',line('Step 1',10,72,peach,bold,'Pop'),line('Fold in the flour',6,83,white,book)),
  item('Lower thirds','Credits',line('Edited by',6,71,white,book,'Lift'),line('RIVER CREW',8,82,sky,type,'Reveal')),
  item('Social','New post',line('NEW!',18,41,gold,bold,'Pop'),line('On the blog',8,60,white,book,'Lift')),
  item('Social','Studio',line('Inside the',8,36,rose,book,'Reveal'),line('STUDIO',18,55,white,bold,'Pop')),
  item('Social','Unbox',line('UNBOX',18,41,mint,bold,'Reveal'),line('with me',9,60,white,book,'Lift')),
  item('Social','Quick tips',line('03',20,37,sky,type,'Pop'),line('Quick tips',12,59,white,bold,'Lift')),
  item('Social','How to',line('HOW TO',9,36,peach,type,'Reveal'),line('Make a zine',12,55,white,bold,'Lift')),
  item('Social','Next time',line('See you',10,36,white,book,'Lift'),line('next time!',14,54,gold,bold,'Pop')),
  item('Celebrations','Birthday',line('Happy',11,36,white,book,'Lift'),line('Birthday!',15,54,rose,bold,'Pop')),
  item('Celebrations','Anniversary',line('5 YEARS',13,42,gold,type,'Reveal'),line('Together',10,59,white,book,'Lift')),
  item('Celebrations','Save the date',line('Save the date',10,40,white,book,'Still',.4),line('06 / 18',11,58,peach,type,'Reveal')),
  item('Celebrations','Team win',line('WE DID IT',12,41,mint,bold,'Pop'),line('Season finale',7,58,white,book,'Lift')),
  item('Celebrations','Together',line('Kai & Mia',13,43,white,book,'Still',.3),line('UNDER THE STARS',5,59,sky,type,'Reveal')),
  item('Celebrations','Thank you',line('Thank you',13,43,gold,book,'Lift'),line('FOR BEING HERE',5,59,white,type,'Reveal'))
]

// Only the editable layers are saved. A renamed gallery item cannot change
// the appearance of a project that was made with a previous release.
for(const [category,name,text,sub,font,height,offset,motion,color,accent] of layouts){
  const size=height*100,center=50+offset*100
  const above=['Journal','Invitations','Cinema','Posters'].includes(category)
  const y=center+(above?1:-1)*size*.3
  const second=center+(above?-1:1)*size*.78
  const label=line(sub,Math.min(5.4,Math.max(3.5,size*.46)),second,accent,
    ['Technology','Retro','Field guides'].includes(category)?type:subtitleFont(category),
    motion==='Still'?'Still':'Lift',.22)
  designs.push(item(category,name,line(text,size,y,color,font,motion,motion==='Still' ? .32 : 0),label))
}
function subtitleFont(category){
  return category==='Invitations'||category==='Cinema'?book:bold
}

// Effects are composed of separate editable copies, so playback, save and
// export stay portable even in a browser without CSS filters.
export const effects=['Shadow','Raised','Echo','Split','Offset','Stack']
export function lettering(effect,value,color,accent,font,motion,size){
  const base=line(value,size,50,color,font,motion)
  const layers=[]
  function copy(x,y,ink=accent){
    layers.push({...base,x:50+x*size,y:50+y*size,color:ink})
  }
  switch(effect){
    case 'Shadow':copy(.12,.12);break
    case 'Raised':for(let i=4;i;i--)copy(i*.035,i*.055);break
    case 'Echo':copy(0,.52);copy(0,.26);break
    case 'Split':copy(-.1,0);copy(.1,0,'#3ddff1');break
    case 'Offset':copy(-.18,.04);break
    case 'Stack':copy(0,-.94);copy(0,.94);break
  }
  return item('Text effects',effect,...layers,base)
}
export const letterStyles=effects.map((name,i)=>lettering(name,['Sun','3D','Hi!','Mix','Cut','Go'][i],
  [gold,white,peach,white,mint,rose][i],['#e65230','#655ef7','#c73e75','#ff4960','#216e7f','#a24d67'][i],
  [book,bold,book,type,bold,bold][i],['Lift','Pop','Reveal','Still','Pop','Lift'][i],22))

export function makeTitles(design,values,start,end){
  if(!(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&start<end))
    throw Error('Set the end after the start.')
  return design.lines.map(({motion,...layer},i)=>{
    const value=values[i].trim()
    if(!value||value.length>240||value.split('\n').length>6)
      throw Error('Use 1–240 characters and up to six lines per layer.')
    return {...layer,value,start,end,...(motion&&motion!=='Still'?{motion}:{})}
  })
}
