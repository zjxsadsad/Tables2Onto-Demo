import {esc,fmt,icon} from './ui.js'
const pending=new WeakMap()
export function loadDirectory(ui,version){
  if(!version.tables2onto)return null
  if(!pending.has(version)){
    const sid=ui.sid
    const result=ui.api('t2o-tree',{version_id:version.id}).then(data=>{
      if(data.snapshot_id!==sid||data.version_id!==version.id||!data.directory?.concepts)throw Error()
      return data.directory
    }).catch(()=>{pending.delete(version);return null})
    pending.set(version,result)
  }
  return pending.get(version)
}

const short=name=>name.split('::').pop().split('.').pop()
const kind=s=>s.grain.group
// The section describes a table's role here. History and partition describe
// its contents. Older servers return just the latter in grain.group.
function section(s){
  if(s.grain.section)return s.grain.section
  if(s.candidate||['extension','embedded'].includes(kind(s)))return 'related'
  if(kind(s)==='replica'||/(备份|镜像)$/.test(s.table))return 'replica'
  return kind(s)==='similar'&&s.kind!=='mapped'?'related':'main'
}
const isMain=s=>section(s)==='main'
const describesHistory=c=>c.directory?.sources.some(s=>isMain(s)&&kind(s)==='history'&&c.names.includes(s.table))
const displayName=c=>describesHistory(c)?c.label:c.directory?.label||c.label
const sourceOrder=['main','replica','history','partition','extension','embedded','similar']
function sourceRank(s){
  const stem=short(s.table)
  return sourceOrder.indexOf(kind(s))*10+(stem===s.grain.record_concept?0:/[_-]/.test(stem)?2:1)
}
const cardinality=(e,inverse)=>inverse?({'N:1':'1:N','1:N':'N:1'}[e.cardinality]||e.cardinality):e.cardinality
const add=(map,k,value)=>{if(!map.has(k))map.set(k,[]);map.get(k).push(value)}
export function attachDirectory(model,directory){
  if(!directory)return
  const byId=new Map(),byTable=new Map(),edges=new Map(),neighbors=new Map()
  for(const entry of directory.concepts){
    for(const name of entry.aliases)if(name.startsWith('lc_'))byId.set(name,entry)
    for(const s of entry.sources)if(s.kind==='primary')byTable.set(s.table,entry)
  }
  for(const e of directory.relations){
    edges.set(e.id,e)
    if(e.binding_only)continue
    add(neighbors,e.source_label,{edge:e,peer:e.target_label,ratio:cardinality(e,false)})
    if(e.source_label!==e.target_label)add(neighbors,e.target_label,{edge:e,peer:e.source_label,ratio:cardinality(e,true)})
  }
  const prepared=new Map()
  for(const c of model.concepts){
    const entry=byId.get(c.id)||byTable.get(c.names[0])
    if(!entry)continue
    if(!prepared.has(entry)){
      const sources=[...entry.sources].sort((a,b)=>sourceRank(a)-sourceRank(b))
      const bySource=new Map(sources.map(s=>[s.table,s]))
      const grouped=new Map(),internal=new Set()
      // Display history keys and unique extension keys directly at their
      // sources. Keep one-to-many roles (and their exact FK columns) below.
      for(const s of sources)if(['history','replica','partition'].includes(kind(s))||s.grain.rows_per_parent==='at_most_one'){
        for(const id of s.grain.parent_links)internal.add(id)
      }
      for(const link of neighbors.get(entry.label)||[]){
        if(internal.has(link.edge.id))continue
        const e=link.edge,from=bySource.get(e.from_table)
        // A historical record can reference a table belonging to a broader
        // logical concept, e.g. a channel-specific profile of a customer.
        const target=from&&isMain(from)&&kind(from)==='history'?model.owners.get(e.to_table):null
        add(grouped,byId.get(target?.id)?.label||link.peer,link)
      }
      const search=[entry.label,...entry.aliases,...bySource.keys(),...(entry.query_rules||[]).map(r=>r.title),...entry.attributes.flatMap(a=>
        [a.label,a.name,...a.aliases,...a.sources.map(o=>o.table+'.'+o.column)])].join(' ').toLowerCase()
      prepared.set(entry,{...entry,sources,bySource,edges,grouped,search})
    }
    c.directory=prepared.get(entry)
  }
}

// Legacy projects without a directory keep their original direct mappings.
export function relatedConcepts(current,relations){
  if(current.directory)return current.directory.grouped
  const groups=new Map()
  for(const edge of relations){
    if(edge.binding_only||!edge.enabled||edge.from!==current&&edge.to!==current)continue
    const inverse=edge.from!==current
    add(groups,(inverse?edge.from:edge.to).label,{edge,ratio:cardinality(edge,inverse)})
  }
  return groups
}

const count=n=>'<span class="to-branch-count">'+fmt(n)+'</span>'
const detailText=text=>'<small>'+esc(text)+'</small>'
const leaf=(content,extra='')=>'<div class="to-leaf">'+content+extra+'</div>'
const tag=(glyph,name,n)=>'<span class="to-tree-icon">'+icon(glyph)+'</span><b>'+name+'</b>'+count(n)
function folder(cls,label,content,open=true){
  return '<details class="'+cls+'"'+(open?' open':'')+'><summary>'+icon('down')+label+
    '</summary><div class="to-children">'+content+'</div></details>'
}
export function conceptTitle(c){
  const d=c.directory,label=displayName(c)
  const base=d?.sources.find(isMain)
  const alias=base?short(base.table):c.name||short(c.names[0]||'')
  const show=alias&&alias!==label&&(/[\u4e00-\u9fff]/.test(label)&&/^[A-Za-z][a-zA-Z]*$/.test(alias)||!base&&c.name)
  return esc(label)+(show?'<span>（'+esc(alias[0].toUpperCase()+alias.slice(1))+'）</span>':'')
}

function evidence(e,graph){
  const left=esc(e.from_table+'.'+e.from_columns.join(' + ')),right=esc(e.to_table+'.'+e.to_columns.join(' + '))
  return graph?'<div class="edge"><span>'+left+'</span><b>→</b><span>'+right+'</span></div>':
    '<button type="button" class="to-leaf to-route" data-to-edge="'+esc(e.id)+'"><span>外键　'+left+' → '+right+'</span>'+icon('diagonal')+'</button>'
}
function sourceRow(s,d,query,graph){
  const system=s.grain.scope?.system
  const base=section(s)==='replica'?'疑似备份':isMain(s)&&kind(s)==='similar'?'已映射来源':s.grain.description||d.label
  const role=system&&!base.includes(system)?system+' · '+base:base
  const table=icon('table')+'<code>'+esc(s.table)+'</code>'
  const keys=s.grain.parent_links.map(id=>d.edges.get(id)).filter(Boolean)
  const extra=keys.map(e=>evidence(e,graph)).join('')
  if(section(s)!=='related'){
    const description=detailText(role)
    return extra?folder('to-source',table+description,extra,false):leaf(table,description)
  }
  const extension=kind(s)==='extension'||s.kind==='extension'
  const label=kind(s)==='extension'?role:s.grain.record_concept
  const description=detailText(extension?({many_possible:'可有多条 · 1:N',at_most_one:'至多一条 · 0 或 1'}[s.grain.rows_per_parent]||'基数待核对'):role)
  const note=s.grain.rows_per_parent==='at_most_one'?'每个主体至多一条':
    s.grain.rows_per_parent==='many_possible'?'每个主体可有多条':s.candidate?'候选来源':'已映射'
  return folder('to-source','<b>'+esc(label)+'</b><code>'+esc(s.table)+'</code>'+description,
    leaf(detailText(kind(s)==='history'?'历史记录 · '+note:note))+extra,
    !!query&&[label,s.table].some(v=>v.toLowerCase().includes(query)))
}

const origins=a=>a.sources||a.origins.filter(Boolean)
const fieldKey=col=>JSON.stringify([col.table,col.column])

// Only use declared keys visible in the current mapping. A directory hit
// alone never establishes a relationship, even for identically named fields.
function indexTargets(relations){
  const targets=new Map()
  for(const edge of relations){
    if(!edge.id||edge.from_columns.length!==edge.to_columns.length)continue
    edge.from_columns.forEach((column,i)=>{
      const key=fieldKey({table:edge.from_table,column})
      add(targets,key,{edge,i})
    })
  }
  return targets
}
function targetLink({edge,i}){
  const target=edge.to_table+'.'+edge.to_columns[i]
  const part=edge.from_columns.length>1?'（复合键 '+(i+1)+'/'+edge.from_columns.length+'）':''
  return '<button type="button" class="to-field-link" data-to-edge="'+esc(edge.id)+'" aria-label="查看外键 '+
    esc(edge.from_table+'.'+edge.from_columns[i]+' 指向 '+target+part)+'">'+icon('arrow')+'<span>'+esc(target+part)+'</span></button>'
}
function originHint(columns,number){
  const tables=[...new Set(columns.map(c=>c.table))]
  const text=tables.length===1?esc(tables[0]):fmt(tables.length)+' 张表'
  const candidates=new Set(columns.filter(c=>c.candidate).map(c=>c.table)).size
  const extra=candidates?(candidates===tables.length?' · 候选':' · 含 '+fmt(candidates)+' 张候选'):''
  return '<span class="to-origin-hint">'+text+extra+'</span><span class="to-origin-count">'+number+'</span>'
}
function attribute(a,d,query,expand,targets){
  const columns=origins(a)
  const primary=[],other=[]
  let showOther=false
  for(const col of columns){
    const s=d?.bySource.get(col.table)
    const secondary=s&&(section(s)==='replica'||col.role==='reference'||(!isMain(s)&&['history','similar'].includes(kind(s))))
    const note=secondary?(col.role==='reference'?'外键引用':s.grain.description):
      col.primary||col.role==='primary_key'?'主键':s?.grain.rows_per_parent==='many_possible'?'一对多':
      s?.grain.rows_per_parent==='at_most_one'?'至多一条':col.candidate?'待核对':
      s&&['history','partition'].includes(kind(s))?s.grain.description:col.type
    const destinations=targets?.get(fieldKey(col))
    const column='<code>'+esc(col.table)+'.<strong>'+esc(col.column)+'</strong></code>'
    const scope=s?.kind==='extension' && col.role==='value'?s.grain.description:''
    const badge=[scope,targets&&col.candidate&&note!=='待核对'?'候选':'',note].filter(Boolean).join(' · ')
    const row=destinations?'<div class="to-leaf to-field-origin">'+column+destinations.map(targetLink).join('')+
      (badge?detailText(badge):'')+'</div>':leaf(column,badge?detailText(badge):'')
    if(secondary){
      other.push(row)
      if(query&&(col.table+'.'+col.column).toLowerCase().includes(query))showOther=true
    }
    else if(s&&s===d.sources[0])primary.unshift(row)
    else primary.push(row)
  }
  const matched=query&&[a.name,a.label,...(a.aliases||[]),...columns.map(c=>c.table+'.'+c.column)].some(n=>n.toLowerCase().includes(query))
  const number=other.length&&primary.length?fmt(primary.length)+' 个字段 · 另有 '+fmt(other.length)+' 处':fmt(columns.length)+' 个字段'
  const title='<b>'+esc(a.label)+'</b>'+(!d&&a.name!==a.label?detailText(a.name):'')+
    '<span class="to-tree-note">'+(targets?originHint(columns,number):number)+'</span>'
  const more=other.length&&primary.length?folder('to-more-sources','其他来源'+count(other.length),other.join(''),showOther):other.join('')
  return folder('to-attribute',title,primary.join('')+more,expand||matched)
}

function ruleRow(r,d,query,graph){
  const tables=r.tables.map(esc).join('、')
  const body='<p>'+esc(r.detail)+'</p>'+r.links.map(id=>d.edges.get(id)).filter(Boolean)
    .map(e=>evidence(e,graph)).join('')
  return folder('to-rule','<b>'+esc(r.title)+'</b><small>'+tables+'</small>',body,
    !!query&&r.title.toLowerCase().includes(query))
}

export function conceptTree(c,links,term='',graph=false,relations=[]){
  const d=c.directory,search=term.trim().toLowerCase()
  const label=displayName(c)
  const query=search===label.toLowerCase()?'':search
  const sources=d?.sources||c.names.map(table=>({table,grain:{group:'main',primary_key:[],parent_links:[]}}))
  const branchClass=(name,size)=>'to-'+name+'-branch'+(!graph&&!size?' to-branch-empty':'')
  const branch=(css,name,items,refs=[])=>{
    const total=items.length+refs.length
    if(!total)return ''
    const heading='<b>'+name+'</b>'+count(total)
    return folder(branchClass(css,total),heading,
      items.map(s=>sourceRow(s,d||{label},query,graph)).join('')+refs.join(''),
      css==='table'||css==='extension'||items.some(s=>query&&s.table.toLowerCase().includes(query))||
        (sources.length<=5&&total<=3))
  }
  const attrs=[...(d?.attributes||c.fields)]
  if(d){
    const rank=a=>{
      const primary=a.sources.filter(s=>isMain(d.bySource.get(s.table)))
      if(primary.some(s=>s.role==='primary_key'))return 0
      if(primary.length&&a.sources.length>1)return 1
      if(a.sources.some(s=>d.bySource.get(s.table).grain.rows_per_parent==='at_most_one'&&s.role==='value'))return 2
      if(primary.length)return 3
      return a.sources.every(s=>section(d.bySource.get(s.table))==='replica')?5:4
    }
    attrs.sort((a,b)=>rank(a)-rank(b))
  }
  // Only reference the parent here. Do not add its fields or rows to the
  // history's actual sources. Keep all foreign-key roles under 业务关系.
  const parents=new Map()
  if(describesHistory(c))for(const rows of links.values())for(const {edge:e} of rows){
    const src=d.bySource.get(e.from_table)
    if(src&&isMain(src)&&kind(src)==='history'&&c.names.includes(e.from_table)&&!d.bySource.has(e.to_table))
      add(parents,e.to_table,e)
  }
  const refs=[...parents].map(([name,edges])=>folder('to-source',icon('table')+'<code>'+esc(name)+'</code>'+
    detailText('外键关联 · '+[...new Set(edges.map(e=>e.cardinality))].join(' / ')),edges.map(e=>evidence(e,graph)).join(''),!graph&&parents.size===1))
  const relationships=[...links].map(([peer,rows])=>{
    const ratios=[...new Set(rows.map(r=>r.ratio).filter(Boolean))]
    const title='<b>'+esc(label)+' → '+esc(peer)+'</b>'+detailText(ratios.join(' / ')+(rows.length>1?' · '+fmt(rows.length)+' 条外键':''))
    return folder('to-business',title,rows.map(({edge})=>evidence(edge,graph)).join(''),false)
  }).join('')
  const targets=graph?null:indexTargets(relations)
  // Show one real reference, not a duplicate key used for internal binding.
  // When searching, open only matching attributes instead.
  const example=targets&&!query&&attrs.find(a=>{
    const columns=origins(a)
    return columns.length>0&&columns.every(col=>col.role!=='primary_key'&&!col.primary)&&
      columns.some(col=>!col.candidate&&targets.get(fieldKey(col))?.some(({edge})=>!edge.binding_only))
  })
  const rules=d?.query_rules||[]
  const roles={table:[],extension:[],period:[],history:[],system:[],related:[]}
  for(const s of sources){
    const group=section(s)==='replica'||s.grain.scope?.replica?'history':
      ['history','partition'].includes(kind(s))||s.grain.scope?.history?'period':
      s.grain.rows_per_parent==='at_most_one'&&s.kind==='extension'?'extension':
      isMain(s)?(s.grain.scope?.system?'system':'table'):'related'
    roles[group].push(s)
  }
  const mapping=branch('table','主体资料',roles.table)+
    branch('extension','扩展资料',roles.extension)+
    branch('period','历史与分区',roles.period)+
    branch('history','冗余资料',roles.history)+
    branch('system','其他系统',roles.system)+
    branch('related','关联资料',roles.related,refs)
  const matchingAttr=query&&attrs.some(a=>[a.label,a.name,...(a.aliases||[])].some(n=>n.toLowerCase().includes(query)))
  const matchingRule=query&&rules.some(r=>r.title.includes(query))
  return '<div class="to-tree">'+
    folder('to-mapping-branch',tag('data','概念映射',sources.length),mapping||leaf('暂无可见来源。'),!matchingAttr&&!matchingRule)+
    folder(branchClass('attr',attrs.length),tag('layers','属性映射',attrs.length)+(graph?'':detailText('来源表')),
      attrs.map(a=>attribute(a,d,query,graph?attrs.length<=4:a===example,targets)).join('')||leaf('没有可见的属性映射。'),
      !!query||attrs.length<=4||!!example&&sources.length<=5)+
    folder(branchClass('relation',links.size),tag('branch','业务关系',links.size),
      relationships||leaf('没有其他已启用的直接业务关系。'),!graph&&links.size>0&&(!d||!!query||links.size<=2))+
    folder(branchClass('rules',rules.length),tag('adjust','查询规则',rules.length),
      rules.map(r=>ruleRow(r,d,query,graph)).join('')||leaf('尚无可核对的来源规则。'),!!matchingRule)+'</div>'
}

