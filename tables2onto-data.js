// This adapter only reads the current snapshot. The server owns matching, identity
// checks, proposal ids and SQL. A preview can be older than the structured layer.
export const methods={
  partition:'分区合并', replica:'副本去重', vertical:'属性补充', overlap:'同一身份去重',
  enrich:'按共同身份补齐属性', related:'独立关联', history:'历史版本', subset:'子集或子类',
  unknown:'证据不足', direct:'单表映射'
}

export function tableProject(info){
  const s=info.snapshot
  return !!s.tables?.length && !s.document_count && !s.documents?.length &&
    !!(info.draft?.tables2onto || info.active?.tables2onto || s.source_kind==='sqlite' ||
       s.sources?.some(source=>source.method==='sqlite_backup'))
}

const key=(a,b)=>JSON.stringify([a,b])
const signature=r=>JSON.stringify([r.from_table,r.from_columns,r.to_table,r.to_columns])
const compact=name=>name.split('::').pop().split('.').pop()
function title(names){
  // A display hint only. Never use a common prefix to infer a mapping.
  const first=compact(names[0]||'')
  const stripped=first.replace(/^(?:old|new|legacy)_/i,'').replace(/[_-](?:19|20)\d\d$/,'')
  return names.length>1&&stripped&&names.every(n=>compact(n).includes(stripped))?stripped:first
}
export function readModel(info,version,preview={}){
  const snap=info.snapshot
  const layer=version.tables2onto||{}
  const summary=layer.summary||preview.tables2onto||{}
  const tables=new Map(snap.tables.map(t=>[t.name,t]))
  const visible=new Map(snap.tables.map(t=>[t.name,new Map(t.columns.filter(c=>!c.samples_suppressed).map(c=>[c.name,c]))]))
  const allowed=(t,c)=>visible.get(t)?.has(c)
  const restricted=new Set(layer.restricted||[])
  const physical=new Map(version.concepts.map(c=>[c.table,c]))
  const attributes=(sources,attrs=[])=>{
    const byName=new Map(attrs.map(a=>[a.name,a]))
    const names=new Set()
    for(const src of sources){
      for(const [name,col] of Object.entries(src.columns||{}))if(allowed(src.table,col))names.add(name)
    }
    const order=new Set([...byName.keys(),...names])
    return [...order].filter(n=>names.has(n)).map(name=>{
      const a=byName.get(name)
      const origins=sources.map(s=>{
        const column=Object.hasOwn(s.columns||{},name)?s.columns[name]:null
        const c=visible.get(s.table)?.get(column)
        return c?{table:s.table,column,type:c.type||c.affinity,primary:c.primary_key}:null
      })
      return {name,label:a?.label||name,type:a?.datatype||origins.find(Boolean)?.type,origins}
    })
  }
  const mapped=layer.concepts?.length&&layer.mappings
  const direct=t=>({table:t.name,columns:Object.fromEntries([...visible.get(t.name).keys()].map(n=>[n,n]))})
  const raw=mapped?layer.concepts:snap.tables.map(t=>({
    id:t.name,label:physical.get(t.name)?.label||t.name,kind:'direct',tables:[t.name]
  }))
  const concepts=raw.map(c=>{
    const plan=layer.mappings?.[c.id]
    const sources=plan?.sources||c.tables.map(t=>direct(tables.get(t)))
    const fields=attributes(sources,Array.isArray(c.attributes)?c.attributes:[])
    return {id:c.id,label:c.label||title(c.tables),names:c.tables,kind:c.kind||plan?.kind||'direct',
      rows:c.rows??(sources.length===1?tables.get(c.tables[0])?.row_count:null),
      name:c.name,plan,fields,proposal:c.proposal}
  }).sort((a,b)=>b.names.length-a.names.length)
  const owners=new Map(concepts.flatMap(c=>c.names.map(t=>[t,c])))
  const declared=new Map(version.relations.filter(e=>e.kind==='declared').map(e=>[signature(e),e]))
  const relations=(layer.relations||snap.relationships.filter(e=>e.kind==='declared')).filter(e=>
    e.from_columns.every(n=>allowed(e.from_table,n))&&e.to_columns.every(n=>allowed(e.to_table,n))
  ).map((e,i)=>{
    const raw=declared.get(signature(e))
    return {...e,id:e.id||'fk'+i,label:raw?.label||e.label||e.from_columns.join(' + '),
      from:owners.get(e.from_table),to:owners.get(e.to_table),enabled:!!raw?.enabled,
      names:[e.from_table,e.to_table]}
  }).filter(e=>e.from&&e.to)
  const proposals=new Map((layer.proposals||[]).map(p=>[p.id,p]))
  const pairs=new Map(),groups=new Map()
  for(const d of layer.decisions||[]){
    if(d.restricted)continue
    pairs.set(key(d.left,d.right),d)
    if(d.proposal){
      if(!groups.has(d.proposal))groups.set(d.proposal,[])
      groups.get(d.proposal).push(d)
    }
  }
  const items=preview.items||[]
  const base=items.find(i=>i.integration==='base'&&i.selectable&&i.status==='ready')
  const matches=[]
  for(const item of items){
    if(item.kind!=='concept'||item.integration==='base')continue
    const proposal=proposals.get(item.integration)
    const plan=proposal?.plan
    const unresolved=pairs.get(key(item.source,item.target))
    if(!item.integration&&!(item.target&&['uncertain','blocked'].includes(item.status)&&
      (unresolved||item.label.startsWith('暂不合并'))))continue
    const split=item.source.split(' + ')
    const names=plan?.sources.map(s=>s.table)||
      (item.target?[item.source,item.target]:split.length>1&&split.every(t=>tables.has(t))&&!tables.has(item.source)?split:[])
    if(names.some(t=>restricted.has(t)||!tables.has(t)||visible.get(t).size!==tables.get(t).columns.length))continue
    const decisions=unresolved?[unresolved]:groups.get(item.integration)||[]
    const kind=plan?.kind||unresolved?.kind||Object.keys(methods).find(k=>item.label.endsWith(methods[k]))
    const existing=owners.get(names[0])
    const applied=!!item.integration&&existing?.proposal===item.integration
    const included=item.status==='unchanged'||applied
    const ready=!included&&item.selectable&&item.status==='ready'&&!!item.integration
    const state=ready?'ready':included?'included':item.status==='blocked'?'blocked':'pending'
    const fields=applied?existing.fields:plan?attributes(plan.sources):[]
    // The legacy API provides counts in evidence only. Never derive an
    // executable mapping or a selection decision from those strings.
    let rows=proposal?.validation?.rows,sourceCount
    if(!mapped&&ready&&names.length===2){
      const evidence=(item.evidence||[]).join('\n')
      const totals=evidence.match(/来源共 (\d+) 行，核验后 (\d+) 行/)
      const pair=evidence.match(/对齐 (\d+) 列，重叠 (\d+) 个键，冲突 (\d+) 个/)
      if(totals){rows=Number(totals[2]);sourceCount=Number(totals[1])}
      if(pair)decisions.push({left:names[0],right:names[1],matched:Number(pair[1]),
        stats:{shared:Number(pair[2]),conflicts:Number(pair[3])}})
    }
    matches.push({id:item.id,item,plan,fields,names,kind,state,decisions,validation:proposal?.validation,
      rows,sourceCount,label:included&&existing?existing.label:title(names)||item.source})
  }
  const rank={ready:0,pending:1,blocked:2,included:3}
  matches.sort((a,b)=>rank[a.state]-rank[b.state]||
    Number(b.kind==='overlap')-Number(a.kind==='overlap')||
    Number(hasAlias(b))-Number(hasAlias(a)))
  return {summary,tables,concepts,owners,relations,matches,base,mapped:!!mapped,
    title:version.status==='draft'?'草案':'已发布',number:version.number,
    hiddenRelations:Math.max(0,(summary.declared_links??declared.size)-relations.length)}
}

export const hasAlias=m=>m.fields.some(f=>f.origins.some(x=>x&&x.column!==f.name))

// Projection for the existing canvas. Avoid any change to the source version
// and keep parallel FK roles instead of collapsing edges by endpoints.
export function graphProjection(version,model){
  const nodes=model.concepts.map(c=>({
    id:c.id,label:c.label,table:c.names.join(' + '),columns:c.fields.map(a=>a.name),
    evidence:{rows:c.rows},sources:c.names,subject:c.directory?.label
  }))
  const edges=model.relations.filter(e=>!e.binding_only).map(e=>({
    id:e.id,kind:'declared',label:e.label,enabled:e.enabled,
    from_concept:e.from.id,to_concept:e.to.id,evidence:{type:'foreign_key'},
    from_table:e.from_table,to_table:e.to_table,
    from_columns:e.from_columns,to_columns:e.to_columns
  }))
  return {...version,tableProjection:true,concepts:nodes,relations:edges}
}
