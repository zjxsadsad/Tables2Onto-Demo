// Screen-space coordinates. Every table, including a disconnected one, gets a position.
// Only nearby points repel one another. No all-pairs matrix or per-edge routing scan.
const sweep=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0
const turn=Math.PI*(3-Math.sqrt(5))

function scatter(points,links,box,iterations) {
  const {x,y,w,h}=box
  const n=points.length
  if(!n)return
  const gap=Math.min(98,Math.sqrt(w*h/n)*.78)
  const cols=Math.ceil(w/gap)+2
  const bins=new Map()
  for(let k=0;k<iterations;k++){
    const settle=k/iterations
    bins.clear()
    for(const p of points){
      const cell=Math.floor((p.y-y)/gap)*cols+Math.floor((p.x-x)/gap)
      p.dx=(p.homeX-p.x)*.035
      p.dy=(p.homeY-p.y)*.035
      // Only process pairs once. Point order does not follow the grid.
      for(let j=-1;j<=1;j++)for(const offset of [-1,0,1]){
        const bucket=bins.get(cell+j*cols+offset)
        if(!bucket)continue
        for(const q of bucket){
          const dx=p.x-q.x,dy=p.y-q.y
          const d=Math.sqrt(dx*dx+dy*dy)||.01
          const stop=Math.max((p.r+q.r)*1.5,gap*.82)
          const push=(stop-d)/d
          if(push<=0)continue
          const scale=push*.36
          p.dx+=dx*scale;p.dy+=dy*scale
          q.dx-=dx*scale;q.dy-=dy*scale
        }
      }
      if(!bins.has(cell))bins.set(cell,[])
      bins.get(cell).push(p)
    }
    for(const [a,b,weight] of links){
      const dx=b.x-a.x,dy=b.y-a.y,d=Math.sqrt(dx*dx+dy*dy)
      if(d<gap)continue
      const pull=(1-gap/d)*weight*(1-settle**3)
      a.dx+=dx*pull;a.dy+=dy*pull
      b.dx-=dx*pull;b.dy-=dy*pull
    }
    const speed=gap*(.26*(1-settle)+.008)
    for(const p of points){
      const s=Math.min(.82,speed/(Math.hypot(p.dx,p.dy)||1))
      p.x=Math.max(x+p.r,Math.min(x+w-p.r,p.x+p.dx*s))
      p.y=Math.max(y+p.r,Math.min(y+h-p.r,p.y+p.dy*s))
    }
  }
}

// Spread the settled network across the available area. A final collision pass
// separates small neighbours of hubs without changing the graph's topology.
function spread(points,{x,y,w,h}){
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
  for(const p of points){
    l=Math.min(l,p.x);r=Math.max(r,p.x)
    t=Math.min(t,p.y);b=Math.max(b,p.y)
  }
  const full=points.length>3
  for(const p of points){
    p.x=x+w*(.5+(p.x-(l+r)/2)*(full?.96:.65)/Math.max(10,r-l))
    p.y=y+h*(.5+(p.y-(t+b)/2)*(full?.96:.65)/Math.max(10,b-t))
  }
  separate(points,{x,y,w,h})
}

function separate(points,{x,y,w,h}){
  const grid=new Map(),stride=Math.ceil(w/44)+3
  for(let k=0;k<18;k++){
    let moved=false
    grid.clear()
    for(const p of points){
      const cell=Math.floor((p.x-x)/44)+Math.floor((p.y-y)/44)*stride
      for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
        const nearby=grid.get(cell+j*stride+i)
        if(!nearby)continue
        for(const q of nearby){
          let dx=p.x-q.x,dy=p.y-q.y
          if(!dx&&!dy)dx=1
          const d=Math.hypot(dx,dy),overlap=p.r+q.r+4-d
          if(overlap<.05)continue
          const push=overlap/d*.52
          p.x+=dx*push;p.y+=dy*push
          q.x-=dx*push;q.y-=dy*push
          moved=true
        }
      }
      if(!grid.has(cell))grid.set(cell,[])
      grid.get(cell).push(p)
    }
    for(const p of points){
      p.x=Math.max(x+p.r,Math.min(x+w-p.r,p.x))
      p.y=Math.max(y+p.r,Math.min(y+h-p.r,p.y))
    }
    if(!moved)break
  }
}

// Split each rectangle by member count. A small group still gets room for its name.
function mosaic(groups,b,boxes) {
  if(groups.length===1){boxes.set(groups[0],b);return}
  const mass=g=>Math.sqrt(g.nodes.length+2)
  const total=groups.reduce((a,g)=>a+mass(g),0)
  let i=1,m=mass(groups[0])
  while(i<groups.length-1&&m+mass(groups[i])/2<total/2)m+=mass(groups[i++])
  const split=b.w>b.h*1.45
  const size=(split?b.w:b.h)*m/total
  mosaic(groups.slice(0,i),{...b,...(split?{w:size}:{h:size})},boxes)
  mosaic(groups.slice(i),split?{...b,x:b.x+size,w:b.w-size}:{...b,y:b.y+size,h:b.h-size},boxes)
}

function rings(points,width,height){
  const levels=new Map()
  for(const p of points){
    if(!levels.has(p.level))levels.set(p.level,[])
    levels.get(p.level).push(p)
  }
  const count=levels.size-1
  for(const [level,nodes] of levels){
    const r=count?level/count:0
    nodes.sort(sweep).forEach((p,i)=>{
      const t=i*2*Math.PI/nodes.length-(nodes.length%2?Math.PI/2:0)
      p.x=width/2+r*(width/2-Math.min(90,width*.15))*Math.cos(t)
      p.y=height/2+r*(height/2-50)*Math.sin(t)
    })
  }
}

// Keep the logical world roomy on small screens. The camera fits it to the viewport.
export function layoutGraph(view,width,height) {
  const {nodes,edges,groups,distance,mode}=view
  const byId=new Map(nodes.map(node=>[node.id,{id:node.id,node,degree:0,level:distance?.get(node.id)}]))
  for(const e of edges){
    byId.get(e.from).degree++
    if(e.from!==e.to)byId.get(e.to).degree++
  }
  const boxes=new Map()
  const n=nodes.length
  const expanded=mode==='cluster'&&groups.length>1
  const factor=Math.max(1,Math.sqrt(n*(mode==='route'?16500:1350)/width/height),
    expanded?Math.sqrt(groups.length*22000/width/height):1)
  const w=width*factor,h=height*factor
  const points=[...byId.values()]
  const ungrouped=points.filter(p=>!p.degree)
  const detached=mode==='global'&&ungrouped.length>0&&ungrouped.length<n
  const columns=Math.max(1,Math.floor((w-30)/20))
  const strip=detached?Math.min(h*.35,Math.ceil(ungrouped.length/columns)*18+28):0
  const primary=detached?points.filter(p=>p.degree):points
  const rows=Math.ceil(ungrouped.length/columns)
  const links=edges.filter(e=>e.from!==e.to).map(e=>{
    const a=byId.get(e.from),b=byId.get(e.to)
    const weight=(e.enabled ? .26 : .11)/Math.sqrt(Math.max(1,a.degree,b.degree))
    return [a,b,weight]
  })
  for(const [index,g] of groups.entries())for(const node of g.nodes){
    const p=byId.get(node.id)
    if(!p)continue
    p.group=index
    p.r=Math.min(18,(n<15?8:n<60?6:3.6)+Math.sqrt(p.degree)*1.12)
  }
  if(mode==='route'&&n){
    const cols=Math.min(n,Math.max(1,Math.floor(w/165)))
    const rows=Math.ceil(n/cols)
    points.forEach((p,i)=>{
      const row=Math.floor(i/cols),col=row%2?cols-1-i%cols:i%cols
      p.x=(col+.5)*w/cols
      p.y=(row+.5)*h/rows
      p.r=12
    })
  }else if(mode==='local'&&n<=42){
    rings(points,w,h)
    separate(points,{x:15,y:15,w:w-30,h:h-30})
  }else if(expanded){
    mosaic(groups,{x:5,y:5,w:w-10,h:h-10},boxes)
    const internal=groups.map(()=>[])
    for(const link of links)if(link[0].group===link[1].group)internal[link[0].group].push(link)
    for(const [idx,g] of groups.entries()){
      const box=boxes.get(g)
      const members=g.nodes.map(node=>byId.get(node.id)).filter(Boolean)
      const b={x:box.x+9,y:box.y+29,w:Math.max(16,box.w-18),h:Math.max(16,box.h-39)}
      members.forEach((p,i)=>{
        const r=.45*Math.sqrt(i/members.length)
        p.x=p.homeX=b.x+b.w*(.5+r*Math.cos(turn*i))
        p.y=p.homeY=b.y+b.h*(.5+r*Math.sin(turn*i))
      })
      scatter(members,internal[idx],b,40)
      separate(members,b)
    }
  }else{
    const innerHeight=h-strip
    primary.sort((a,b)=>b.degree-a.degree||sweep(a,b))
    primary.forEach((p,i)=>{
      const angle=turn*i
      const r=.48*Math.sqrt((i+.1)/primary.length)
      p.x=w*(.5+r*Math.cos(angle))
      p.y=innerHeight*(.5+r*Math.sin(angle))
      const phase=turn*p.group
      const attract=mode==='local' ? .1 : .28
      p.homeX=w*(.5+attract*Math.cos(phase))
      p.homeY=innerHeight*(.5+attract*Math.sin(phase))
      if(p.level===0){p.homeX=w/2;p.homeY=innerHeight/2}
    })
    scatter(primary,links,{x:18,y:18,w:w-36,h:innerHeight-36},n>1500?34:78)
    spread(primary,{x:24,y:28,w:w-48,h:innerHeight-56})
    if(detached)ungrouped.forEach((p,i)=>{
      p.x=18+(i%columns)*(w-36)/Math.max(1,Math.min(columns,ungrouped.length)-1)
      p.y=h-strip+22+(Math.floor(i/columns)+.5)*(strip-22)/rows
    })
  }
  return {byId,points,w,h,boxes,strip,isolates:ungrouped.length}
}
