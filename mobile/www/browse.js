// SPDX-License-Identifier: AGPL-3.0-or-later
import {$,icon,el,btn,open,close,note,primary} from './controls.js'

// Contact sheet: one landscape banner, then six portrait stills.
// Templates use normal clips. Users can adjust every setting after creation.
const templates=[
  {name:'Move in color',category:'Dance',art:[0,3,0],seconds:2,transition:'Flash',zoom:121,sat:115},
  {name:'Sunset drive',category:'Travel',art:[1],seconds:5,transition:'Cut',zoom:116,sat:118},
  {name:'Above the clouds',category:'Travel',art:[2,5],seconds:4,transition:'Rise',zoom:112,sat:92},
  {name:'Summer break',category:'Lifestyle',art:[3,0,1],seconds:2,transition:'Wipe',zoom:106,sat:115},
  {name:'After midnight',category:'Travel',art:[4,1],seconds:2,transition:'Slide',zoom:124,sat:105},
  {name:'Pastel skies',category:'Lifestyle',art:[5],seconds:7,transition:'Cut',zoom:109,sat:90},
]
const lengthOf=t=>t.art.length*t.seconds
const nClips=t=>t.art.length===1?'1 clip':t.art.length+' clips'
function thumb(i){
  const view=el('span',null,'still still-'+i),pic=el('img')
  pic.src='stories.jpg';pic.alt='';pic.draggable=false;view.append(pic)
  return view
}
async function stills(t){
  const sheet=new Image()
  sheet.src='stories.jpg'
  await sheet.decode()
  const w=sheet.naturalWidth/6,h=sheet.naturalHeight/2
  return Promise.all(t.art.map(async(i,j)=>{
    const c=el('canvas')
    c.width=Math.floor(w)-6;c.height=Math.floor(h)-6
    c.getContext('2d').drawImage(sheet,i*w+3,h+3,c.width,c.height,0,0,c.width,c.height)
    const data=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg',.94))
    if(!data)throw Error('Could not prepare the sample. Try your own media.')
    return new File([data],'scene-'+(j+1)+'.jpg',{type:data.type})
  }))
}

export function createBrowser({library,openDraft,start,run,add,choose,tools}){
  const tabs=Array.from($('dock').querySelectorAll('button'))
  const show=page=>{
    for(const tab of tabs){
      const active=tab.dataset.page===page
      $(tab.dataset.page).hidden=!active
      if(active)tab.setAttribute('aria-current','page')
      else tab.removeAttribute('aria-current')
    }
    window.scrollTo(0,0)
  }
  for(const tab of tabs)tab.onclick=()=>show(tab.dataset.page)
  $('find').onclick=()=>{show('library');library.search()}
  $('photo').onclick=()=>start('1:1',tools.adjust,'image/*')
  $('myProjects').onclick=()=>{show('library');library.reset()}
  $('storage').onclick=()=>open('Local storage',note('Your drafts live in this app on this device. Clearing app data or site storage deletes them. Export a copy before you switch devices.'),
    note('Trash keeps media until you delete it permanently. Your original files stay where they are.'),primary('Done',close))

  function use(t){
    const style=m=>{
      m.name=t.name
      m.clips.forEach((c,i)=>{
        c.end=Math.min(c.end,t.seconds)
        c.toZoom=t.zoom;c.curve='Smooth';c.sat=t.sat
        if(i)c.transition=t.transition
      })
    }
    const sample=()=>run(async()=>{
      const images=await stills(t)
      close()
      await add(images,'9:16',null,false,m=>{
        style(m)
        for(const c of m.clips)c.end=t.seconds
      })
    })
    const select=()=>choose('video/*,image/*',t.art.length>1,async files=>{
      if(files.length!==t.art.length)throw Error('Select exactly '+nClips(t)+' for this template.')
      close()
      await add(files,'9:16',null,false,m=>{
        style(m)
        m.clips.forEach((c,i)=>{if(files[i].type.startsWith('image/'))c.end=t.seconds})
      })
    })
    const row=el('div',null,'sample-sequence')
    for(const i of t.art)row.append(thumb(i))
    open(t.name,row,note(nClips(t)+' · 9:16 · up to '+t.seconds+'s each. Choose media in playback order. Shorter videos keep their duration.'),
      primary('Use my media',select),btn('Try template',sample,'play'))
  }
  const montage=()=>choose('image/*,video/*',true,files=>add(files,'9:16',null,false,m=>{
    m.clips.forEach((c,i)=>{c.end=Math.min(c.end,2);c.toZoom=112;c.curve='Smooth';if(i)c.transition='Wipe'})
  }))
  $('mix').onclick=montage
  const shortcuts=[
    ['Montage','mix',montage],['Adjust','tone',()=>start(null,tools.adjust)],
    ['Trim video','edit',()=>start(null,tools.trim,'video/*')],
    ['Photo tools','photo',$('photo').onclick],['Transform','crop',()=>start(null,tools.transform)],
    ['Filters','wand',()=>start(null,tools.filter)],['Motion','motion',()=>start(null,tools.motion)],
    ['Captions','title',()=>start(null,tools.captions)],['Transitions','transition',()=>start(null,tools.transitions)],
    ['Audio','audio',()=>start(null,tools.sound)],['Overlay','overlay',()=>start(null,tools.overlay)],
    ['Speed','speed',()=>start(null,tools.speed,'video/*')],['Stickers','sticker',()=>start(null,tools.stickers)],
    ['Text','text',()=>start(null,tools.labels)],['Auto enhance','wand',()=>start(null,tools.enhance)],
  ]
  const make=([name,ico,action])=>btn(name,action,ico)
  $('quick').prepend(...shortcuts.slice(0,8).map(make))
  $('quick').append(...shortcuts.slice(8,11).map(make))
  $('actions').append(...shortcuts.map(make),btn('Import from CapCut',()=>$('migrate').click(),'import'))
  for(const [label,ratio,ico] of [['Story','9:16','portrait'],['Post','1:1','square'],['Film','16:9','movie']]){
    const b=btn(label,()=>start(ratio),ico);b.append(el('small',ratio));$('formats').append(b)
  }

  let active='For you'
  const categories=['For you','Travel','Dance','Lifestyle']
  const topics=categories.map(name=>btn(name,()=>{active=name;filter()}))
  $('topics').append(...topics)
  function filter(){
    for(const b of topics)b.setAttribute('aria-pressed',b.textContent===active)
    const q=$('query').value.trim().toLowerCase(),count=Number($('amount').value),time=$('times').value
    const gallery=$('gallery')
    gallery.replaceChildren()
    for(const t of templates){
      if(active!=='For you'&&active!==t.category)continue
      if(count&&t.art.length!==count)continue
      if(time&&(lengthOf(t)<6?'short':'long')!==time)continue
      if(q&&!(t.name+' '+t.category).toLowerCase().includes(q))continue
      const b=btn('',()=>use(t)),poster=thumb(t.art[0])
      const stamp=el('span',lengthOf(t)+'s','sample-time')
      stamp.prepend(icon('play'));poster.append(stamp)
      b.append(poster,el('strong',t.name),el('small',t.category+' · '+nClips(t)))
      gallery.append(b)
    }
    if(!gallery.children.length)gallery.append(el('p','No templates found.'),btn('Clear filters',reset))
  }
  function reset(){
    for(const id of ['amount','times','query'])$(id).value=''
    active='For you';filter()
  }
  $('query').oninput=filter
  $('times').onchange=$('amount').onchange=filter
  $('clearFilters').onclick=reset
  filter()
  return {render(cards){
    const recent=$('recents')
    recent.replaceChildren()
    $('myCount').textContent=cards?String(cards.length):'Unavailable'
    if(!cards)recent.append(note('Draft storage unavailable. Export before closing.'))
    else if(cards.length){
      for(const card of cards.slice(0,4)){
        const b=btn('',()=>openDraft(card.id)),p=el('img')
        p.alt='';p.src=card.cover
        const label=el('span',card.name,'recent-label')
        label.prepend(icon('edit'));b.append(p,label);recent.append(b)
      }
    }else{
      for(const t of [templates[5],templates[2],templates[1],templates[0]]){
        const b=btn('',()=>use(t)),label=el('span',t.name.split(' ')[0],'recent-label')
        b.setAttribute('aria-label','Try '+t.name+' template')
        label.prepend(icon('play'));b.append(thumb(t.art[0]),label);recent.append(b)
      }
    }
    if(cards){
      const more=btn('',()=>show(cards.length?'library':'templates'),'arrow','all-projects')
      more.setAttribute('aria-label',cards.length?'All projects':'All templates')
      recent.append(more)
    }
  }}
}
