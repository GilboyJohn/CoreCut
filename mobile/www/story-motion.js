// SPDX-License-Identifier: AGPL-3.0-or-later
// Additional storyboard treatments. Draw into the same graded canvas as
// the other effects, using source time for deterministic seeks and exports.
export const storyEffects=[
  'Film gate','Contact sheet','Portrait frame','Scope','Lens flare','Prism',
  'Afterglow','Projector','Push pulse','Sway','Shutter','Snowfall',
  'Sun dust','Rain','Stars','Film wear','Halftone','Print grid',
  'Frosted edge'
]
export const storyMoving=[
  'Lens flare','Prism','Afterglow','Projector','Push pulse','Sway',
  'Shutter','Snowfall','Sun dust','Rain','Stars','Film wear'
]
export const storyEntrances=[
  'Split rails','Box out','Right wipe','Down wipe','Up wipe','Backslash',
  'Chevron','Slide back','Spin in','Flip across','Pinwheel','Checkerboard',
  'Staircase','Honeycomb','Zigzag','Lattice'
]

const pi=Math.PI,turn=2*pi
const noise=i=>{const x=Math.sin(i*153.172+22.37)*24783.33;return x-Math.floor(x)}
const wrap=n=>n-Math.floor(n)
function polygon(ctx,points){
  for(let i=0;i<points.length;i+=2)ctx[i?'lineTo':'moveTo'](points[i],points[i+1])
  ctx.closePath()
}
function burst(ctx,x,y,r,points){
  const path=[]
  for(let j=0;j<points*2;j++){
    const a=pi*j/points,d=r*(j%2?.24:1)
    path.push(x+Math.cos(a)*d,y+Math.sin(a)*d)
  }
  polygon(ctx,path)
}
// Entry transforms are clipped to the incoming image. At the end of the
// entrance no transform remains and the original clip fills the viewport.
export function storyEntrance(ctx,name,f,w,h){
  if(f>=1)return
  const p=f*f*(3-2*f),q=1-p,x=w/2,y=h/2,r=Math.hypot(x,y)
  function pivot(kx,ky,a=0){
    ctx.translate(x,y);ctx.rotate(a);ctx.scale(kx,ky);ctx.translate(-x,-y)
  }
  ctx.beginPath()
  switch(name){
    case 'Split rails':
      // Two pairs of vertical rails meeting from opposite ends.
      for(let i=0;i<4;i++)ctx.rect(w*i/4,i%2?h*q:0,w/4+.2,h*p)
      break
    case 'Box out':ctx.rect(x*q,y*q,w*p,h*p);break
    // The old linear wipes stay available. These have a leading sliver
    // of the incoming picture, separated from the main reveal by a gap.
    case 'Right wipe':case 'Up wipe':case 'Down wipe':{
      const k=p*1.12,edge=Math.max(0,k-.12)
      if(name==='Right wipe'){
        ctx.rect(w*(1-edge),0,w*edge,h);ctx.rect(w*(1-k),0,w*.064,h)
      }else{
        if(name==='Up wipe'){ctx.translate(0,h);ctx.scale(1,-1)}
        ctx.rect(0,0,w,h*edge);ctx.rect(0,h*(k-.064),w,h*.064)
        if(name==='Up wipe'){ctx.scale(1,-1);ctx.translate(0,-h)}
      }
      break
    }
    case 'Backslash':{
      const crossing=(1.65*p-.65)*w
      polygon(ctx,[0,0,crossing,0,crossing+.65*w,h,0,h])
      break
    }
    case 'Chevron':{
      const edge=1.32*w*p
      polygon(ctx,[0,0,edge-.32*w,0,edge,y,edge-.32*w,h,0,h]);break
    }
    case 'Slide back':ctx.translate(-w*q,0);pivot(1+.15*q,1+.15*q);return
    case 'Spin in':pivot(p,p,-pi*q*.56);return
    case 'Flip across':pivot(Math.sin(p*pi/2),1+q*.16);return
    case 'Pinwheel':
      for(let i=0;i<5;i++){
        const start=i*turn/5-p*pi/2
        ctx.moveTo(x,y);ctx.arc(x,y,r,start,start+p*turn/5);ctx.closePath()
      }
      break
    case 'Staircase':case 'Zigzag':
      for(let i=0;i<12;i++){
        const u=Math.min(1,Math.max(0,p*1.6-.6*(name==='Staircase'?i/11:i%2)))
        ctx.rect(0,h*i/12,w*u,h/12+.3)
      }
      break
    case 'Checkerboard':case 'Honeycomb':case 'Lattice':
      for(let i=0;i<8;i++)for(let j=0;j<6;j++){
        const cx=(i+.5)*w/8,cy=(j+.5)*h/6
        const a=name==='Checkerboard'?(i+j)%2:0
        const k=Math.min(1,Math.max(0,p*1.62-a*.62))
        if(name==='Honeycomb'){
          const rad=k*Math.hypot(w/16,h/12)
          const pts=[]
          for(let z=0;z<6;z++)pts.push(cx+rad*1.16*Math.cos(z*pi/3),cy+rad*1.16*Math.sin(z*pi/3))
          polygon(ctx,pts)
        }else if(name==='Lattice'){
          ctx.rect(cx-w*k/16,cy-h/12,w*k/8,h/6+.3)
          ctx.rect(cx-w/16,cy-h*k/12,w/8+.3,h*k/6)
        }else ctx.rect(cx-w*k/16,cy-h*k/12,w*k/8+.3,h*k/6+.3)
      }
      break
    default:ctx.globalAlpha=f;return
  }
  ctx.clip()
}
function air(g,name,t,w,h,u){
  const n=name==='Rain'?124:60
  for(let i=0;i<n;i++){
    const seed=noise(i+123),v=.3+.7*noise(i+42)
    const d=v*u
    let x=w*wrap(seed+Math.sin(t+i)*.017),y=h*wrap(noise(i)+t*.19*v)
    g.beginPath()
    if(name==='Rain'){
      g.strokeStyle='#d7efffa8';g.lineWidth=u*(v+.5)
      y=h*wrap(noise(i)+t*.94*v);x=w*wrap(seed-y/h*.12)
      g.moveTo(x,y);g.lineTo(x+4*d,y-31*d);g.stroke()
    }else if(name==='Stars'){
      g.fillStyle='#fff9eb';burst(g,w*seed,h*noise(i),d*(6+5*Math.sin(t*4+i)),4);g.fill()
    }else{
      g.fillStyle=name==='Snowfall'?'#ffffffe0':'#ffe29388'
      if(name==='Sun dust')y=h*wrap(noise(i)-t*.033*v)
      g.arc(x,y,d*(name==='Snowfall'?4:6),0,turn);g.fill()
    }
  }
}
export function storyLayer(g,name,t,w,h){
  const u=Math.min(w,h)/720
  if(['Snowfall','Sun dust','Rain','Stars'].includes(name))return air(g,name,t,w,h,u)
  if(name==='Push pulse'||name==='Sway'){
    const angle=name==='Sway'?.04*Math.sin(t*2.4):0
    const zoom=name==='Sway'?1+Math.abs(angle)*Math.max(w/h,h/w):1.075+.075*Math.sin(4*pi*t)
    g.translate(w/2,h/2);g.rotate(angle);g.scale(zoom,zoom)
    g.drawImage(g.canvas,-w/2,-h/2)
    return
  }
  switch(name){
    case 'Film gate':
      g.fillStyle='#0d0c0c'
      for(const x of [0,w-36*u]){
        g.fillRect(x,0,36*u,h);g.fillStyle='#f7e5c2'
        for(let j=0;j<18;j++)g.fillRect(x+8*u,(j+.23)*h/18,20*u,h/36)
        g.fillStyle='#0d0c0c'
      }
      break
    case 'Portrait frame':
      g.strokeStyle='#fff8df';g.lineWidth=18*u;g.strokeRect(10*u,10*u,w-20*u,h-20*u)
      g.lineWidth=2*u;g.strokeRect(29*u,29*u,w-58*u,h-58*u);break
    case 'Contact sheet':
      g.fillStyle='#fffaf3';g.fillRect(0,h*.49,w,10*u)
      for(let i=1;i<3;i++)g.fillRect(w*i/3,0,9*u,h)
      break
    case 'Scope':
      g.fillStyle='#051018a0';g.beginPath();g.rect(0,0,w,h);g.arc(w/2,h/2,300*u,0,turn);g.fill('evenodd')
      g.strokeStyle='#e8f9f7';g.lineWidth=1.6*u;g.beginPath();g.moveTo(0,h/2);g.lineTo(w,h/2);g.moveTo(w/2,0);g.lineTo(w/2,h);g.stroke();break
    case 'Lens flare':case 'Afterglow':case 'Frosted edge':{
      const edge=name==='Frosted edge'
      const x=edge?w*.5:w*(.52+.43*Math.sin(t*1.8)),y=name==='Afterglow'?h:edge?h/2:h*.27
      const grad=g.createRadialGradient(x,y,0,x,y,Math.hypot(w,h)*(edge?.54:.48))
      grad.addColorStop(0,edge?'#ffffff00':'#ffedce')
      grad.addColorStop(.48,edge?'#ffffff00':name==='Afterglow'?'#fe684885':'#ffc65955')
      grad.addColorStop(1,edge?'#ffffffed':'#f0742c00')
      g.globalCompositeOperation='screen';g.fillStyle=grad;g.fillRect(0,0,w,h)
      if(name==='Lens flare')for(let i=1;i<=5;i++){
        g.beginPath();g.arc(x+(w/2-x)*i/2,y+(h/2-y)*i/2,(12+i*7)*u,0,turn)
        g.fillStyle=i%2?'#8ccfff66':'#fce58955';g.fill()
      }
      break
    }
    case 'Prism':{
      const dx=w*.3*Math.sin(1.8*t),grad=g.createLinearGradient(dx,0,w+dx,h*.38)
      ;['#ff26c455','#ff674488','#f8eb50a1','#62fdde77','#659bff77','#af76fa44'].forEach((c,i)=>grad.addColorStop(i/5,c))
      g.fillStyle=grad;g.globalCompositeOperation='screen';g.fillRect(0,0,w,h);break
    }
    case 'Projector':case 'Shutter':
      g.globalAlpha*=name==='Projector'?.13+.13*noise(Math.floor(t*15)):.38*(.5+.5*Math.cos(t*4*pi))
      g.fillStyle=name==='Projector'?'#ffe8ba':'#000';g.fillRect(0,0,w,h);break
    case 'Film wear':{
      const frame=Math.floor(t*15)
      g.fillStyle='#fff6d293';g.fillRect(noise(frame)*w,0,1.8*u,h)
      for(let i=0;i<240;i++)g.fillRect(noise(i+frame*631)*w,noise(i+frame*431)*h,1.6*u,2.2*u)
      break
    }
    case 'Print grid':case 'Halftone':{
      const step=Math.max(w,h)/60
      g.fillStyle='#0a10228c';g.beginPath()
      for(let x=step/2;x<w;x+=step){
        if(name==='Print grid')g.rect(x,0,1.3*u,h)
        else for(let y=step/2;y<h;y+=step){g.moveTo(x+step*.19,y);g.arc(x,y,step*.19,0,turn)}
      }
      if(name==='Print grid')for(let y=step/2;y<h;y+=step)g.rect(0,y,w,1.3*u)
      g.fill();break
    }
  }
}
