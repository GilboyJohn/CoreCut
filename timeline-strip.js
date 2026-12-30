// SPDX-License-Identifier: AGPL-3.0-or-later
import {pictureSource} from './loading.js'
import {$,el,btn,icon,open,close,note,group} from './controls.js'
import {shortcuts} from './timeline-commands.js'
import {paneVideos} from './layouts.js'

const guides=[
  ['Trim','trim','Select a clip and drag its ends. Use the arrow keys on an end handle for precise cuts.'],
  ['Split','split','Move inside a clip, then choose Split. Undo joins the two pieces again.'],
  ['Zoom','zoom','Use the zoom controls or pinch the timeline. Fit brings the whole edit into view.'],
  ['Captions','captions','Choose a source and language. Review the generated text before applying it.']
]
export function showGuide(wide){
  const section=el('section',null,'tl-guide')
  const row=el('div',null,'tl-guide-tabs'),body=el('div',null,'tl-guide-body')
  row.setAttribute('role','group')
  row.setAttribute('aria-label','Help topics')
  const links=[]
  function show(n){
    for(const [idx,b] of links.entries())b.setAttribute('aria-pressed',String(idx===n))
    body.replaceChildren()
    if(!n){
      body.append(note('Use Command instead of Ctrl on a Mac. Shortcuts pause while typing.'))
      const keys=el('dl')
      const list=wide?[...shortcuts,['V / H','Select or pan']]:shortcuts
      for(const [key,text] of list)keys.append(el('dt',key),el('dd',text))
      body.append(keys)
      return
    }
    const [label,id,instructions]=guides[n-1]
    const img=el('img'),control=btn('',toggle)
    img.alt=label+' demonstration'
    img.width=520
    let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
    function render(){
      pictureSource(img,'help-'+id+(playing?'.gif':'.png'))
      control.replaceChildren(icon(playing?'pause':'play'),playing?'Stop animation':'Play animation')
    }
    function toggle(){playing=!playing;render()}
    body.append(img,note(instructions),control)
    render()
  }
  for(const [i,label] of ['Keys',...guides.map(g=>g[0])].entries()){
    const button=btn(label,()=>show(i))
    links.push(button);row.append(button)
  }
  section.append(row,body);show(0)
  open('Keyboard shortcuts',section,btn('Done',close))
}
const paths={
  cut:'M8 4H4v16h4M16 4h4v16h-4M12 2v20',
  mirror:'M12 3v18 M9 5 2 19h7ZM15 5l7 14h-7Z',
  extract:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  reverse:'M3 9a9 9 0 1 1 0 6M3 3v6h6M15 8l-6 4 6 4Z',
  rotate:'M20 9a8 8 0 1 0-1 8M20 3v6h-6M10 9l5 3-5 3Z',
  freeze:'M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4M20 14l-4 1 1 4M4 14l4 1-1 4M20 10l-4-1 1-4',
  left:'M12 2v20M9 6H3v12h6M21 6h-5v12h5Zm-18 0 6 6m0 0-6 6',
  right:'M12 2v20M3 6h5v12H3ZM21 6h-6v12h6M21 6l-6 6 6 6',
  snap:'M9 6H3v12h6M15 6h6v12h-6M12 2v20M5 12h3m8 0h3',
  follow:'M12 2v20M2 7h5v10H2M22 7h-5v10h5',
  fit:'M3 4v16m18-16v16M6 12h12m-9-3-3 3 3 3m6-6 3 3-3 3',
  caption:'M3 7Q3 4 6 4h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3ZM10 9a3 3 0 1 0 0 6m8-6a3 3 0 1 0 0 6',
  guides:'M3 3h18v18H3ZM9 3v18M15 3v18M3 9h18M3 15h18',
  help:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 10h.1M10 10h.1M14 10h.1M18 10h.1M7 15h10'
}
function glyph(button,id){
  button.querySelector('path').setAttribute('d',paths[id])
  return button
}
export function mountStrip({api,run,action,editor,cut,keys,strip,right,selection,move,pointer,active}){
  const {tools,halt}=api
  glyph(cut,'cut');glyph(keys,'help')
  glyph(selection.children[2],'mirror');glyph(selection.children[3],'rotate')
  const shortcut=(label,id,key)=>{
    const b=glyph(action(label,'edit',()=>run(id)),id)
    b.title=label+'  ·  '+key
    return b
  }
  const steps=[shortcut('Reverse clip','reverse','Video'),shortcut('Mirror clip','mirror','Transform'),
    shortcut('Freeze frame','freeze','F'),shortcut('Trim left to playhead','left','Q'),
    shortcut('Trim right to playhead','right','W'),shortcut('Generate captions','caption','Auto captions'),shortcut('Extract audio','extract','Clip sound')]
  const more=action('More timeline tools','dots',()=>{
    halt()
    open('Timeline tools',group(...[...strip.children,...steps].filter((b,i,a)=>b!==more&&a.indexOf(b)===i)
      .map(b=>{const item=btn(b.getAttribute('aria-label'),()=>{close();b.click()});item.disabled=b.disabled;return item})),
      btn('Keyboard shortcuts',()=>showGuide(true),'info'))
  })
  for(const b of steps)b.classList.add('tl-extra')
  strip.insertBefore(steps[0],strip.children[2])
  strip.append(...steps.slice(1),more)
  more.classList.add('tl-more')
  strip.setAttribute('role','group')
  strip.setAttribute('aria-label','Timeline tools')
  const snap=shortcut('Snap to edits','snap','N')
  const follow=glyph(action('Keep playhead centered','edit',()=>{
    const on=editor.classList.toggle('tl-center')
    follow.setAttribute('aria-pressed',String(on))
    api.align()
  }),'follow')
  follow.setAttribute('aria-pressed','false')
  const fit=shortcut('Fit timeline','fit','0')
  right.prepend(follow,snap)
  right.append(fit)
  const rail=el('nav',null,'tl-side')
  rail.setAttribute('aria-label','Clip inspector')
  const options=[
    ['Basic','adjust',tools.adjust],['Cutout','overlay',tools.cutout],['Retouch','face',tools.retouch],
    ['Audio','audio',tools.audio],['Motion','motion',tools.motion],['Speed','speed',tools.speed]
  ]
  for(const [label,id,fn] of options){
    const b=btn(label,()=>{halt();fn()},id)
    b.setAttribute('aria-label',label+' settings')
    if(label==='Cutout')b.title='Remove background'
    rail.append(b)
  }
  const stage=editor.querySelector('.stage')
  const lines=el('div',null,'tl-guides')
  lines.hidden=true;lines.setAttribute('aria-hidden','true')
  stage.append(rail,lines)
  const guides=glyph(action('Composition guides','adjust',()=>{
    lines.hidden=!lines.hidden;api.align()
    guides.setAttribute('aria-pressed',String(!lines.hidden))
  }),'guides')
  guides.setAttribute('aria-pressed','false')
  selection.insertBefore(guides,selection.lastElementChild)
  const scroll=$('scroll')
  scroll.addEventListener('wheel',event=>{
    if(!active()||!event.deltaY||event.metaKey||event.ctrlKey||api.busy())return
    if(event.altKey){
      event.preventDefault()
      api.scale(parseFloat($('zoomLevel').textContent)*Math.pow(1.15,-Math.sign(event.deltaY)))
    }else if(scroll.scrollWidth>scroll.clientWidth&&!event.deltaX&&scroll.scrollHeight<=scroll.clientHeight+2){
      event.preventDefault();scroll.scrollLeft+=event.deltaY*(event.deltaMode?18:1)
    }
  },{passive:false})
  return {
    sync(enabled){snap.setAttribute('aria-pressed',String(enabled))},
    selection(){
      const video=paneVideos(api.clip(),api.media.assets).length>0
      steps[0].disabled=steps.at(-1).disabled=!video
    },
    guidesVisible:()=>!lines.hidden,
    mode(pan){(pan?move:pointer).click()},
    frame(x,y,w,h){
      if(lines.hidden)return
      Object.assign(lines.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'})
    }
  }
}
