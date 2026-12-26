export function concepts(v) {
  const ids=new Map(v.concepts.map(c=>[c.table,c.id]))
  return {
    nodes:v.concepts.map(c=>({id:c.id,label:c.label,table:c.table,subject:v.tableProjection?c.subject:null,
      sub:(c.table===c.label&&c.evidence?.rows!=null?c.evidence.rows.toLocaleString('zh-CN')+' 行':c.table)+' · '+c.columns.length+' 字段'})),
    edges:v.relations.map(r=>({
      from:v.tableProjection?r.from_concept:ids.get(r.from_table),
      to:v.tableProjection?r.to_concept:ids.get(r.to_table),enabled:r.enabled,label:r.label,
      relation:r,left:r.from_columns.join(' + '),right:r.to_columns.join(' + ')
    })).filter(r=>r.from&&r.to)
  }
}

// Display-only index. Links can be followed in either direction here, but
// neither their original direction nor their approval state ever changes.
export function buildIndex({nodes,edges}) {
  const byId=new Map(nodes.map(n=>[n.id,n]))
  const adjacent=new Map(nodes.map(n=>[n.id,[]]))
  const valid=edges.filter(e=>byId.has(e.from)&&byId.has(e.to))
  for(const edge of valid){
    adjacent.get(edge.from).push({id:edge.to,edge})
    if(edge.from!==edge.to)adjacent.get(edge.to).push({id:edge.from,edge})
  }
  return {nodes,edges:valid,byId,adjacent}
}

function distances({adjacent},origin,hops,candidates,reverseOnly=false) {
  const distance=new Map()
  if(!adjacent.has(origin))return distance
  distance.set(origin,0)
  const queue=[origin]
  for(let i=0;i<queue.length;i++){
    const depth=distance.get(queue[i])+1
    if(depth>hops)break
    for(const {id,edge} of adjacent.get(queue[i])){
      if(reverseOnly&&edge.to!==queue[i])continue
      if(distance.has(id)||(!edge.enabled&&!candidates))continue
      distance.set(id,depth)
      queue.push(id)
    }
  }
  return distance
}

export function neighborhood(index,id,hops=1,includeCandidates=true) {
  const distance=distances(index,id,hops,includeCandidates)
  return {
    nodes:Array.from(distance.keys(),id=>index.byId.get(id)),
    // Induced subgraph, not just a BFS tree. Include alternate roles and loops.
    edges:index.edges.filter(e=>(e.enabled||includeCandidates)&&distance.has(e.from)&&distance.has(e.to)),
    distance
  }
}

// Search short simple paths. The reverse BFS gives an exact lower bound for
// each remaining suffix, so dead ends never consume the whole path budget.
export function routes(index,source,target,includeCandidates=false,{directed=false,depth=0,limit=12}={}) {
  const paths=[]
  const {byId,adjacent}=index
  if(!byId.has(source)||!byId.has(target))return {paths,truncated:false}
  let budget=50000+4*(index.nodes.length+index.edges.length)
  const mixed=includeCandidates&&index.edges.some(e=>!e.enabled)
  for(const candidates of mixed?[false,true]:[false]){
    const distance=distances(index,target,depth||Infinity,candidates,directed)
    if(!distance.has(source))continue
    const shortest=source===target?1:distance.get(source)
    const longest=source===target?1:Math.min(depth||shortest+2,index.nodes.length-1)
    for(let length=shortest;length<=longest;length++){
      const seen=new Set([source]),nodes=[byId.get(source)],edges=[]
      // Iterative DFS avoids overflowing the JS call stack on long chains.
      const stack=[{links:adjacent.get(source),next:0,hasCandidate:false}]
      while(stack.length){
        const frame=stack[stack.length-1]
        if(frame.next===frame.links.length){
          stack.pop()
          seen.delete(nodes.pop().id)
          edges.pop()
          continue
        }
        if(--budget<0)return {paths,truncated:true}
        const {id,edge}=frame.links[frame.next++]
        if(directed&&edge.from!==nodes[nodes.length-1].id)continue
        if(!candidates&&!edge.enabled)continue
        const remaining=length-edges.length-1
        const hasCandidate=frame.hasCandidate||!edge.enabled
        if(id===target){
          // The second pass must not duplicate all-approved paths.
          if(remaining||hasCandidate!==candidates)continue
          if(paths.length===limit)return {paths,truncated:true}
          paths.push({nodes:[...nodes,byId.get(id)],edges:[...edges,edge]})
        }else if(!seen.has(id)&&distance.get(id)<=remaining){
          seen.add(id)
          nodes.push(byId.get(id))
          edges.push(edge)
          stack.push({links:adjacent.get(id),next:0,hasCandidate})
        }
      }
    }
  }
  return {paths,truncated:false}
}

// Seed likely modules with repeated schema names or leading name tokens.
// Skip ubiquitous prefixes such as a database-wide namespace.
function stems(nodes) {
  const counts=new Map(),names=new Map()
  for(const {id,table,label} of nodes){
    const namespace=(table||label||id).split('.')
    const words=namespace.pop().replace(/([a-z])([A-Z])/g,'$1 $2')
      .replace(/^(\p{Script=Han}{2})(?=\p{Script=Han})/u,'$1 ')
      .split(/[^\p{L}\p{N}]+/u).filter(Boolean)
    const keys=[]
    for(const word of [...namespace,...words].slice(0,3)){
      if(/^\d+$/.test(word))break
      const key=(keys.length?keys[keys.length-1]+'.':'')+word.toLowerCase()
      keys.push(key)
      counts.set(key,(counts.get(key)||0)+1)
    }
    names.set(id,keys)
  }
  const maxSize=Math.min(nodes.length/2,Math.max(12,Math.sqrt(nodes.length)*3))
  const groups=new Map()
  for(const [id,keys] of names){
    const key=keys.find(k=>counts.get(k)>=3&&counts.get(k)<=maxSize)
    if(key)groups.set(id,key)
  }
  return groups
}

// Keep stable naming anchors, then move other tables into communities using
// weighted modularity. A shared reference to a global hub is weak evidence.
export function clusters({nodes,edges,adjacent}) {
  const roots=stems(nodes)
  const group=new Map(),degree=new Map(),mass=new Map(),weight=new Map()
  const plus=(map,key,value)=>map.set(key,(map.get(key)||0)+value)
  for(const node of nodes){
    group.set(node.id,roots.get(node.id)||node)
    degree.set(node.id,0)
  }
  let total=0
  for(const e of edges){
    if(e.from===e.to)continue
    const value=(e.enabled?1:.1)/Math.sqrt(adjacent.get(e.from).length*adjacent.get(e.to).length)
    weight.set(e,value)
    for(const id of [e.from,e.to]){
      plus(degree,id,value)
      plus(mass,group.get(id),value)
      total+=value
    }
  }
  const free=nodes.filter(n=>!roots.has(n.id)&&degree.get(n.id))
    .sort((a,b)=>degree.get(b.id)-degree.get(a.id))
  for(let pass=0;pass<10;pass++){
    let moved=0
    for(const {id} of free){
      const own=group.get(id),strength=degree.get(id),links=new Map()
      for(const item of adjacent.get(id)){
        if(item.id!==id)plus(links,group.get(item.id),weight.get(item.edge))
      }
      plus(mass,own,-strength)
      const score=k=>(links.get(k)||0)-mass.get(k)*strength/total
      let best=own
      for(const k of links.keys())if(score(k)>score(best)+1e-10)best=k
      if(best!==own){group.set(id,best);moved++}
      plus(mass,best,strength)
    }
    if(!moved)break
  }
  // An isolated source can accompany a unique directory family without
  // creating a join. Don't pick between competing connected communities.
  const families=new Map(),placement=new Map()
  for(const n of nodes)if(n.subject){
    if(!families.has(n.subject))families.set(n.subject,[])
    families.get(n.subject).push(n)
  }
  for(const [label,family] of families){
    if(family.length<2)continue
    const linked=new Set(family.filter(n=>degree.get(n.id)).map(n=>group.get(n.id)))
    if(linked.size>1)continue
    const target=linked.size?[...linked][0]:{label}
    for(const n of family)if(!degree.get(n.id))placement.set(n.id,target)
  }
  const buckets=new Map(),other={}
  for(const n of nodes){
    const key=placement.get(n.id)??(roots.has(n.id)||degree.get(n.id)?group.get(n.id):other)
    if(!buckets.has(key))buckets.set(key,[])
    buckets.get(key).push(n)
  }
  const used=new Set(),result=[]
  for(const [key,members] of buckets){
    members.sort((a,b)=>Number(roots.has(b.id))-Number(roots.has(a.id))||degree.get(b.id)-degree.get(a.id))
    const name=key===other?'未分组':typeof key==='string'?key:(!key.id&&key.label)||members[0].label||members[0].table||members[0].id
    let label=name
    for(let i=2;used.has(label);i++)label=name+' · '+i
    used.add(label)
    result.push({label,nodes:members})
  }
  return result.sort((a,b)=>b.nodes.length-a.nodes.length)
}

// Bind preview evidence to complete physical keys. A changed label, a partial
// match, or a selectable proposal can never promote an edge into the version.
export function pathIndex(version,items=[]){
  const {nodes,edges}=concepts(version)
  const ids=new Map(nodes.map(n=>[n.table,n.id]))
  const key=r=>JSON.stringify([r.from_table,r.from_columns,r.to_table,r.to_columns])
  const existing=new Map(edges.map(e=>[key(e.relation),e]))
  const blocked=new Map()
  for(const item of items){
    if(item.kind!=='relation')continue
    if(!item.from_columns?.length||!item.to_columns?.length){
      if(item.status==='blocked')blocked.set(JSON.stringify([item.source,item.target]),item)
      continue
    }
    const from=ids.get(item.from_table),to=ids.get(item.to_table)
    if(!from||!to)continue
    const found=existing.get(key(item))
    if(found){
      found.item=item
      found.label=item.label||found.label
    }else{
      edges.push({from,to,left:item.from_columns.join(' + '),right:item.to_columns.join(' + '),
        label:item.label,enabled:false,item})
    }
  }
  // Some rejection notices have only display text. Attach these as warnings
  // on known candidates, never infer a missing edge by splitting a label.
  const side=(t,cols)=>t+'.'+(cols.length===1?cols[0]:'('+cols.join(', ')+')')
  for(const e of edges){
    if(e.item||e.enabled)continue
    const r=e.relation
    e.item=blocked.get(JSON.stringify([side(r.from_table,r.from_columns),side(r.to_table,r.to_columns)]))
  }
  return buildIndex({nodes,edges})
}

export function comparisonPair(path,depth){
  const source=path.nodes[0].table,target=path.nodes[path.nodes.length-1].table
  const pair={source,target,depth:depth===4?4:6}
  if(source===target)pair.reason='自关联只供浏览。'
  else if(path.edges.some(e=>!e.enabled))pair.reason='刚查看的路径含候选关系，不能用于核对。'
  else if(path.edges.some((e,i)=>e.from!==path.nodes[i].id))pair.reason='刚查看的路径包含反向关联，不能用于归属核对。'
  else if(path.edges.length>6)pair.reason='刚查看的路径超过 6 步，只供浏览。'
  else pair.edgeIds=path.edges.map(e=>e.relation.id)
  return pair
}

// Declared composite foreign keys can be valid version edges without any
// editable proposal. Keep their original column order and database evidence.
export function pathEvidence(edge){
  if(edge.item)return edge.item
  const r=edge.relation,proof=r.evidence||{},joint=r.from_columns.length>1
  const matched=r.matched_rows??proof.matched_rows,total=r.non_null_rows??proof.non_null_rows
  const evidence=[]
  if(Number.isInteger(matched)&&Number.isInteger(total)){
    evidence.push((joint?'完整复合键匹配 ':'非空来源行匹配 ')+matched+'/'+total+' 行')
  }
  if(proof.type==='foreign_key')evidence.push('来源数据库已声明外键')
  if(joint)evidence.push('连接时必须按顺序同时匹配 '+r.from_columns.length+' 个字段。')
  if(r.risk)evidence.push(r.risk)
  evidence.push('当前版本的只读关联，没有需要勾选的预览项。')
  return {kind:'relation',id:r.id,label:r.label,status:r.enabled?'unchanged':'uncertain',
    source:r.from_table+'.'+edge.left,target:r.to_table+'.'+edge.right,evidence,selectable:false}
}
