import {esc} from './ui.js'
import {layoutGraph} from './graph-layout.js'

// The same renderer also serves path previews and the original cluster view.
const interactive=view=>view.interactive&&(view.mode==='global'||view.mode==='local')

// Sibling references need distinct curves even when their directions differ.
function paths(view,world) {
  const groups=new Map()
  for(const [index,edge] of view.edges.entries()){
    const key=JSON.stringify([edge.from,edge.to].sort())
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push({edge,index})
  }
  let hits='',html='',front=''
  const center=view.distance?world.points.find(p=>p.level===0):null
  for(const siblings of groups.values())siblings.forEach(({edge:e,index},i)=>{
    const a=world.byId.get(e.from),b=world.byId.get(e.to)
    let d,lx,ly
    if(a===b){
      const side=a.y>42?-1:1
      const h=(a.r+12+i*8)*side
      d='M'+(a.x-a.r*.75)+' '+(a.y+side*a.r*.65)+' c'+(-a.r*2)+' '+h+' '+(a.r*3.5)+' '+h+' '+(a.r*1.5)+' 0'
      lx=a.x;ly=a.y+h*1.15+6*side
    }else{
      const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1
      const gap=Math.min(60,len*.33)
      let offset=(i-(siblings.length-1)/2)*gap*(e.from<e.to?1:-1)
      if(center&&a!==center&&b!==center&&view.nodes.length<=42){
        // A chord through the centre must not cover both radial connections.
        const across=((center.x-a.x)*dx+(center.y-a.y)*dy)/len
        const clearance=((center.y-a.y)*dx-(center.x-a.x)*dy)/len
        if(across>0&&across<len&&Math.abs(clearance)<center.r+7){
          offset+=(clearance>0?-1:1)*Math.min(len*.42,world.h*.32)
        }
      }
      const cx=(a.x+b.x)/2-dy/len*offset,cy=(a.y+b.y)/2+dx/len*offset
      function end(p){
        const t=Math.min(.8,(p.r+1.5)/(Math.hypot(cx-p.x,cy-p.y)||1))
        return (p.x+(cx-p.x)*t)+' '+(p.y+(cy-p.y)*t)
      }
      d='M'+end(a)+' Q'+cx+' '+cy+' '+end(b)
      lx=(a.x+2*cx+b.x)/4;ly=(a.y+2*cy+b.y)/4
    }
    const cross=world.boxes.size&&a.group!==b.group
    const label=a.node.label+' · '+e.label+' → '+b.node.label+(e.enabled?'':'（候选）')
    const traced=view.mode==='route'||view.highlight?.has(e)
    // Draw all wider targets underneath the real strokes. A thin visible edge
    // then wins over an adjacent target, even for parallel keys and self-loops.
    const target=interactive(view)?' data-edge-index="'+index+'" cursor="pointer"':''
    if(target)hits+='<path class="gx-edge-hit"'+target+' d="'+d+'" fill="none" stroke="transparent" '+
      'stroke-width="14" vector-effect="non-scaling-stroke" pointer-events="stroke" aria-hidden="true"/>'
    const stroke='<path class="kg-edge'+(e.enabled?'':' candidate')+(cross?' cross':'')+(traced?' traced':'')+
      '"'+target+' data-from="'+esc(e.from)+'" data-to="'+esc(e.to)+'" data-label="'+esc(e.label)+'" d="'+d+'"><title>'+esc(label)+'</title></path>'
    if(traced)front+=stroke
    else html+=stroke
    if((view.mode!=='cluster'||traced)&&view.nodes.length<=12&&view.edges.length<=14&&(world.w>500||siblings.length>1||a===b||traced)){
      const text=Array.from(e.label)
      const caption=text.length>18?text.slice(0,17).join('')+'…':e.label
      front+='<text class="gx-verb"'+target+' x="'+lx+'" y="'+(ly-6)+'">'+esc(caption)+'<title>'+esc(label)+'</title></text>'
    }
  })
  return hits+html+front
}

const tone=i=>'var(--gx-'+(i%7)+')'
function mapMarkup(view,world){
  const {w,h,points,boxes,strip,isolates}=world
  let regions='',headers=''
  for(const [g,b] of boxes){
    const id=view.groups.indexOf(g)
    const len=Math.max(3,Math.floor((b.w-42)/7))
    const name=g.label.length>len?g.label.slice(0,len-1)+'…':g.label
    regions+='<rect class="gx-zone" style="--tone:'+tone(id)+'" x="'+(b.x+3)+'" y="'+(b.y+3)+'" width="'+(b.w-6)+'" height="'+(b.h-6)+'" rx="10"/>'
    headers+='<text class="gx-zone-name" data-group="'+id+'" x="'+(b.x+12)+'" y="'+(b.y+21)+'">'+esc(name)+' · '+g.nodes.length+
      '<title>'+esc(g.label)+' · '+g.nodes.length+' 个概念</title></text>'
  }
  if(strip)headers+='<text class="gx-isolated" x="14" y="'+(h-strip+13)+'">无直接关联 · '+isolates+' 个概念</text>'
  const dots=points.map(p=>{
    const n=p.node
    const mark=view.stops?.has(n.id)?'gx-stop':p.level===0?'gx-origin':''
    return '<g class="'+mark+'" transform="translate('+p.x+' '+p.y+')" role="button" aria-pressed="false" aria-label="'+esc(n.label)+'" '+
      'data-concept="'+esc(n.id)+'" data-table="'+esc(n.table)+'" style="--tone:'+tone(p.group)+'">'+
      '<circle class="gx-hit" r="'+Math.max(8,p.r+3)+'"/><circle class="gx-dot" r="'+p.r+'"/>'+
      '<circle class="gx-ring" r="'+(p.r+3.5)+'"/></g>'
  }).join('')
  const arrow=(name,ink)=>'<marker id="'+name+'" viewBox="0 0 8 8" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">'+
    '<path d="M0,0 8,4 0,8Z" fill="'+ink+'"/></marker>'
  return '<defs>'+arrow('gx-end','var(--green)')+arrow('gx-pending','var(--warning)')+'</defs><g class="gx-world">'+regions+
    '<g class="gx-lines">'+paths(view,world)+'</g>'+headers+dots+'</g><g class="gx-labels"></g>'
}

// Labels occupy screen pixels, independent of zoom. Reserve the selected node first.
function placeLabels(layer,world,camera,focus,neighbors,view,edge) {
  const {x,y,z,width,height}=camera
  const show=world.points.filter(p=>p.x*z+x>=0&&p.x*z+x<=width&&p.y*z+y>=0&&p.y*z+y<=height)
  const enhanced=interactive(view)
  const isolated=p=>enhanced&&world.strip&&!p.degree&&world.isolates<=4
  const priority=p=>p.id===focus?1e6:p.level===0||view.stops?.has(p.id)?5e5:neighbors.has(p.id)?1e5+p.degree:isolated(p)?1e4:p.degree
  show.sort((a,b)=>priority(b)-priority(a))
  const crowded=show.length>28
  const max=crowded?Math.max(6,Math.floor(width*height/(enhanced?14500:20000))):show.length
  const used=[],html=[]
  if(enhanced&&world.strip){
    const baseline=y+(world.h-world.strip+13)*z
    used.push({left:x,right:x+155*z,top:baseline-14*z,bottom:baseline+3*z})
  }
  const ctx=layer.ownerDocument.createElement('canvas').getContext('2d')
  ctx.font='600 12px -apple-system, sans-serif'
  for(const p of show){
    if(html.length>=max)break
    const active=p.id===focus||p.level===0||view.stops?.has(p.id),near=neighbors.has(p.id)
    if(view.stops&&!active&&!near)continue
    if(crowded&&!p.degree&&!active&&!isolated(p))continue
    // Keep clickable names inside their cluster and clear of its group heading.
    const box=world.boxes.get(view.groups[p.group])
    const left=box?Math.max(3,x+(box.x+4)*z):3
    const right=box?Math.min(width-3,x+(box.x+box.w-4)*z):width-3
    const name=p.node.label
    let text=name
    const limit=Math.min(right-left-12,!crowded?205:box?84:132)
    while(text.length>1&&ctx.measureText(text).width+16>limit)text=text.slice(0,-1)
    if(text!==name)text+='…'
    const size=ctx.measureText(text).width+12
    if(right-left<size)continue
    const cx=p.x*z+x,cy=p.y*z+y
    const pad=p.r*z+5
    const spots=[[cx-size/2,cy+pad],[cx-size/2,cy-pad-21],[cx+pad,cy-10],[cx-pad-size,cy-10]]
    if(isolated(p))spots.unshift(...spots.splice(2,2))
    if(view.distance&&p.level&&cy<height/2)spots.unshift(spots.splice(1,1)[0])
    let chosen
    for(const [sx,ty] of spots){
      if(box&&(ty<y+(box.y+27)*z||ty+21>y+(box.y+box.h-4)*z))continue
      const tx=Math.max(left,Math.min(sx,right-size))
      if(ty<1||ty+21>height||used.some(b=>tx<b.right+2&&tx+size+2>b.left&&ty<b.bottom+1&&ty+22>b.top))continue
      if(show.some(q=>{
        const r=q.r*z,qx=q.x*z+x,qy=q.y*z+y
        return qx+r>tx&&qx-r<tx+size&&qy+r>ty&&qy-r<ty+21
      }))continue
      chosen={left:tx,right:tx+size,top:ty,bottom:ty+21}
      break
    }
    if(!chosen)continue
    used.push(chosen)
    html.push('<g data-node-label="'+esc(p.id)+'" transform="translate('+chosen.left+' '+chosen.top+')" class="'+(active?'current':(focus||edge)&&!near?'quiet':'')+
      '"><rect width="'+size+'" height="21" rx="5"/><text x="6" y="14.5">'+esc(text)+'</text></g>')
  }
  layer.innerHTML=html.join('')
}

function conceptAt(target){
  const data=target.closest('[data-concept],[data-node-label]')?.dataset
  return data?.concept||data?.nodeLabel||null
}

export function drawMap(host,view,choose,openGroup,updateScale,callbacks={}) {
  const svg=host.querySelector('.gx-map'),tip=host.querySelector('.gx-tip')
  const camera={width:0,height:0,z:1,x:0,y:0}
  const enhanced=interactive(view)
  let world,focus=view.focus,neighbors=new Set(),pending,stopped=false
  let picked=-1,clickTimer,hovered,locating=false
  const touches=new Map()
  let origin,dragged=false
  const edgeAt=target=>enhanced?target.closest('[data-edge-index]')?.dataset.edgeIndex:undefined
  function hover(index){
    if(hovered?.dataset.edgeIndex===index)return
    hovered?.classList.remove('gx-hover')
    hovered=index===undefined?null:svg.querySelector('.kg-edge[data-edge-index="'+index+'"]')
    hovered?.classList.add('gx-hover')
  }
  const loc=e=>{
    const r=svg.getBoundingClientRect()
    return {x:e.clientX-r.left,y:e.clientY-r.top}
  }
  function paint(){
    const {width,height,z}=camera
    // Leave part of the scene in reach even after a very long drag.
    camera.x=Math.max(width*.15-world.w*z,Math.min(width*.85,camera.x))
    camera.y=Math.max(height*.15-world.h*z,Math.min(height*.85,camera.y))
    svg.querySelector('.gx-world').setAttribute('transform','translate('+camera.x+' '+camera.y+') scale('+z+')')
    svg.classList.toggle('gx-detailed',z>1.7||view.nodes.length<=24)
    updateScale(camera.zoom)
    cancelAnimationFrame(pending)
    pending=requestAnimationFrame(()=>{
      if(!stopped)placeLabels(svg.querySelector('.gx-labels'),world,camera,focus,neighbors,view,picked>=0)
    })
  }
  function zoom(factor,at={x:camera.width/2,y:camera.height/2}){
    locating=false
    const prev=camera.zoom
    camera.zoom=factor?Math.min(Math.max(6,3/camera.fit),Math.max(.45,prev*factor)):1
    camera.z=camera.fit*camera.zoom
    camera.x=factor?at.x+(camera.x-at.x)*camera.zoom/prev:0
    camera.y=factor?at.y+(camera.y-at.y)*camera.zoom/prev:0
    paint()
  }
  function highlight(){
    neighbors=new Set()
    for(const el of svg.querySelectorAll('.kg-edge')){
      const {from,to,edgeIndex}=el.dataset
      const near=picked>=0?Number(edgeIndex)===picked:from===focus||to===focus
      if(near){neighbors.add(from);neighbors.add(to)}
      el.classList.toggle('gx-near',near)
      if(enhanced)el.classList.toggle('gx-picked',picked>=0&&near)
    }
    for(const el of svg.querySelectorAll('[data-concept]')){
      el.setAttribute('aria-pressed',String(el.dataset.concept===focus))
      el.classList.toggle('gx-near',neighbors.has(el.dataset.concept))
    }
    svg.classList.toggle('gx-focused',!!focus||picked>=0)
  }
  // A jump from the directory should keep the linked concepts on screen
  // when the inspector opens. User zoom and pan take precedence afterwards.
  function frameSelection(){
    const p=world.byId.get(focus)
    if(!p)return
    let left=p.x,right=p.x,top=p.y,bottom=p.y
    for(const id of neighbors){
      const q=world.byId.get(id)
      left=Math.min(left,q.x);right=Math.max(right,q.x)
      top=Math.min(top,q.y);bottom=Math.max(bottom,q.y)
    }
    const {width,height,fit}=camera
    camera.z=Math.max(fit*.8,Math.min(fit*1.55,(width-64)/(right-left||1),(height-72)/(bottom-top||1)))
    camera.zoom=camera.z/fit
    camera.x=width/2-(left+right)*camera.z/2
    camera.y=height/2-(top+bottom)*camera.z/2
  }
  function select(id,locate=false){
    clearTimeout(clickTimer)
    focus=id
    picked=-1
    locating=enhanced&&locate
    if(!world)return
    highlight()
    if(locating)frameSelection()
    else if(locate&&world.byId.has(id)){
      const p=world.byId.get(id)
      camera.zoom=Math.max(camera.zoom,1.55)
      camera.z=camera.fit*camera.zoom
      camera.x=camera.width/2-p.x*camera.z
      camera.y=camera.height/2-p.y*camera.z
    }
    paint()
  }
  function selectEdge(edge){
    if(!enhanced)return
    clearTimeout(clickTimer)
    focus=null
    locating=false
    picked=view.edges.indexOf(edge)
    if(!world)return
    highlight()
    paint()
  }
  function size(){
    if(!svg.isConnected){destroy();return}
    const width=svg.clientWidth,height=svg.clientHeight
    if(!width||!height||width===camera.width&&height===camera.height)return
    // Opening the inspector changes the viewport. Keep a searched node
    // centred and retain the current zoom, instead of resetting the camera.
    const prev=enhanced&&world
    const anchorId=focus??view.edges[picked]?.from
    const prior=prev&&prev.byId.get(anchorId)
    const zoom=prev?camera.zoom:1
    const wasMoved=prev&&(zoom!==1||camera.x||camera.y)
    world=layoutGraph(view,width,height)
    const anchor=world.byId.get(anchorId)
    const fit=width/world.w,z=fit*zoom
    let x=0,y=0
    if(wasMoved){
      x=camera.x*width/camera.width
      y=camera.y*height/camera.height
      if(prior&&anchor){
        x+=prior.x*camera.z*width/camera.width-anchor.x*z
        y+=prior.y*camera.z*height/camera.height-anchor.y*z
      }
    }
    Object.assign(camera,{width,height,z,fit,x,y,zoom})
    hover(undefined)
    tip.hidden=true
    svg.classList.toggle('gx-context',!!view.highlight)
    svg.innerHTML=mapMarkup(view,world)
    highlight()
    if(locating)frameSelection()
    paint()
  }
  const observer=new ResizeObserver(size)
  function destroy(){stopped=true;observer.disconnect();cancelAnimationFrame(pending);clearTimeout(clickTimer)}
  size()
  observer.observe(svg)
  svg.onpointerdown=e=>{
    if(e.button!==0)return
    if(!touches.size)dragged=false
    origin=loc(e)
    touches.set(e.pointerId,origin)
    tip.hidden=true
  }
  function end(e){
    touches.delete(e.pointerId)
    if(!touches.size)svg.classList.remove('moving')
  }
  svg.onpointerup=svg.onpointercancel=svg.onlostpointercapture=end
  svg.onpointerleave=e=>{tip.hidden=true;hover(undefined);if(!svg.hasPointerCapture(e.pointerId))end(e)}
  svg.onpointermove=e=>{
    const pos=loc(e)
    const prior=touches.get(e.pointerId)
    if(prior){
      if(!dragged&&Math.hypot(pos.x-origin.x,pos.y-origin.y)<4)return
      dragged=true
      locating=false
      svg.setPointerCapture(e.pointerId)
      svg.classList.add('moving')
      touches.set(e.pointerId,pos)
      const other=[...touches.values()].find(t=>t!==pos)
      if(other){
        const gap=p=>Math.max(1,Math.hypot(p.x-other.x,p.y-other.y))
        zoom(gap(pos)/gap(prior),other)
      }else{
        camera.x+=pos.x-prior.x;camera.y+=pos.y-prior.y;paint()
      }
      return
    }
    const id=conceptAt(e.target)
    const index=edgeAt(e.target)
    hover(index)
    tip.hidden=!id&&!hovered
    if(id||hovered){
      const p=world.byId.get(id)
      tip.textContent=p?p.node.label+' · '+p.degree+' 条关联':hovered.querySelector('title').textContent
      tip.style.left=Math.max(5,Math.min(camera.width-tip.offsetWidth-6,pos.x+12))+'px'
      tip.style.top=Math.max(5,Math.min(camera.height-tip.offsetHeight-5,pos.y+14))+'px'
    }
  }
  svg.onclick=e=>{
    if(dragged)return
    clearTimeout(clickTimer)
    const group=e.target.closest('[data-group]')
    if(group){openGroup(Number(group.dataset.group));return}
    const index=edgeAt(e.target)
    if(index!==undefined&&callbacks.onEdge){callbacks.onEdge(view.edges[index]);return}
    const id=conceptAt(e.target)
    // Let a double click finish before opening the inspector can move
    // its target. Programmatic clicks from the agent are immediate.
    if(enhanced&&id&&callbacks.onLocal&&e.detail>0){
      if(e.detail===1)clickTimer=setTimeout(()=>{if(svg.isConnected)choose(id)},250)
      return
    }
    choose(id)
  }
  if(enhanced&&callbacks.onLocal)svg.ondblclick=e=>{
    const id=conceptAt(e.target)
    if(!id||dragged)return
    clearTimeout(clickTimer)
    callbacks.onLocal(id)
  }
  svg.onwheel=e=>{
    if(!e.ctrlKey&&!e.metaKey&&document.activeElement!==svg)return
    e.preventDefault()
    tip.hidden=true
    zoom(e.deltaY<0?1.15:1/1.15,loc(e))
  }
  svg.onkeydown=e=>{
    if(e.key==='Escape'){clearTimeout(clickTimer);choose(null);return}
    if(['+','=','-','0'].includes(e.key)){e.preventDefault();zoom(e.key==='0'?0:e.key==='-' ? .8 : 1.25);return}
    const dir={ArrowUp:[0,1],ArrowDown:[0,-1],ArrowLeft:[1,0],ArrowRight:[-1,0]}[e.key]
    if(dir){e.preventDefault();locating=false;camera.x+=dir[0]*50;camera.y+=dir[1]*50;paint()}
  }
  return {select,selectEdge,zoom,destroy}
}
