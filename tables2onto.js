import {esc,fmt,icon,notice,option} from './ui.js'
import {mountGraph} from './graph.js'
import {readModel,methods,graphProjection} from './tables2onto-data.js'
import {conceptTitle,conceptTree,relatedConcepts,loadDirectory,attachDirectory} from './tables2onto-tree.js'

const statuses={ready:'可整合',pending:'待核对',blocked:'已阻断',included:'已整合',selected:'已选入'}
const copy={
  partition:'按相同的字段顺序追加各分区，保留所有记录。',
  replica:'仅查询第一份数据，其他副本保留来源映射。',
  overlap:'按共同标识核对属性，重复记录只计一次。',
  vertical:'以主表为准，按唯一键连接补充表，保留没有补充信息的记录。',
  enrich:'按共同标识合并记录，补齐各来源独有的属性。'
}
const tabs={matches:['匹配建议','table'],concepts:['本体结构','layers'],relations:['外键关系','branch']}
const status=(state)=>'<span class="to-status" data-state="'+state+'">'+statuses[state]+'</span>'
const publishedTag=v=>v.status==='active'?'<span>已发布 v'+esc(v.number)+'</span>':''
const count=n=>Number.isFinite(n)?fmt(n):'—'
const method=m=>methods[m.kind]||m.item?.label?.split(' · ').at(-1)||'来源映射'
const escapedList=names=>names.map(esc).join('、')
const session=new WeakMap()
// One-shot links only. Never reuse a selection from a different project/version.
let destination
function goTo(ui,version,page,selection){
  destination={sid:ui.sid,version:version.id,page,selection}
  if(ui.show)ui.show(page)
  else location.hash=page
}
function takeSelection(ui,version,page){
  const next=destination
  destination=null
  if(next?.sid===ui.sid&&next.version===version.id&&next.page===page)return next.selection
}
function sourceLabel(name){
  const end=Math.max(name.lastIndexOf('.'),name.lastIndexOf(':'))
  return end<0?esc(name):'<span class="to-prefix">'+esc(name.slice(0,end+1))+'</span><wbr>'+esc(name.slice(end+1))
}
function card(iconKey,name,line,cls=''){
  return '<div class="to-node '+cls+'"><span class="to-symbol">'+icon(iconKey)+'</span><div><strong>'+
    sourceLabel(name)+'</strong> <small>'+line+'</small></div></div>'
}

// Draw each branch relative to its own source row, including groups of 3+.
// The shared bus spans the first and last ports, with a single output.
function flow(m,model,proposal){
  const unresolved=m.state==='pending'||m.state==='blocked'
  if(!m.names.length)return '<p class="to-help">'+esc(m.item.source)+'</p>'
  const sources=m.names.map((name,i)=>{
    const t=model.tables.get(name)
    const rows=m.validation?.source_rows?.[name]??t?.row_count
    return '<div class="to-branch">'+card('table',name,count(rows)+' 行'+
      (m.names.length>1?'　来源 '+(i+1):''))+'</div>'
  }).join('')
  const outcome=unresolved?card('branch','分别保留','暂不合并','to-stop'):
    card('layers',m.label,(Number.isFinite(m.rows)?fmt(m.rows)+' 行':'')+
      (m.fields.length?'　'+fmt(m.fields.length)+' 个属性':''),'to-result')
  return '<div class="to-flow'+(unresolved?' to-unresolved':'')+'">'+
    '<div class="to-caption">物理表</div><div class="to-caption">'+(unresolved?'当前处理':proposal?'建议概念':'业务概念')+'</div>'+
    '<div class="to-sources">'+sources+'</div><div class="to-link">'+icon('arrow')+'</div>'+outcome+'</div>'
}

function overlap(d,names){
  const s=d.stats
  if(!s||!Number.isFinite(s.shared))return ''
  const a=s.left_distinct??(s.left_unique?s.left_rows:null), b=s.right_distinct??(s.right_unique?s.right_rows:null)
  const all=Number.isFinite(a)&&Number.isFinite(b)?a+b-s.shared:0
  const fraction=s.jaccard??(all>0?s.shared/all:null)
  const segments=[a-s.shared,s.shared,b-s.shared]
  const labels=['来源 '+(names.indexOf(d.left)+1)+' 独有','两表共有','来源 '+(names.indexOf(d.right)+1)+' 独有']
  const show=all>0&&segments.every(n=>n>=0)
  return '<div class="to-overlap"><div class="to-subhead"><b>身份键重叠</b>'+
    '<span title="两表共有的键数 ÷ 两表去重后的键数">'+(Number.isFinite(fraction)?fmt(Math.round(1000*fraction)/10)+'% · ':'')+
    '共有 '+count(s.shared)+(show?' / '+fmt(all):'')+' 个键'+(Number.isFinite(s.conflicts)?'，'+count(s.conflicts)+' 个冲突':'')+'</span></div>'+
    (show?'<div class="to-meter" aria-hidden="true">'+segments.map(n=>'<i style="flex-grow:'+n+'"></i>').join('')+'</div>'+
    '<div class="to-legend">'+segments.map((n,i)=>'<span>'+labels[i]+' <b>'+fmt(n)+'</b></span>').join('')+'</div>':'')+'</div>'
}
function suggestedColumns(d){
  return Object.entries({...d.domain_suggestions,...d.value_suggestions,...d.columns})
}
function proof(m){
  const key=m.plan?.key||m.decisions[0]?.key
  const text=['pending','blocked'].includes(m.state)?m.item.evidence?.[0]:copy[m.kind]
  const details=m.decisions.map(d=>{
    // The matcher's orientation need not be the order used by the query plan.
    const ordered=m.names.indexOf(d.left)<m.names.indexOf(d.right)
    const reverse=!ordered&&d.stats
    const stats=reverse?{...d.stats,left_distinct:d.stats.right_distinct,right_distinct:d.stats.left_distinct,
      left_rows:d.stats.right_rows,right_rows:d.stats.left_rows,left_unique:d.stats.right_unique,right_unique:d.stats.left_unique}:d.stats
    return (m.names.length>2?'<p class="to-help">'+esc(ordered?d.left:d.right)+' 与 '+esc(ordered?d.right:d.left)+'</p>':'')+
      overlap(ordered?d:{left:d.right,right:d.left,stats},m.names)
  }).join('')
  const checks=m.validation?.checks||[]
  const facts=(m.item.evidence||[]).filter(x=>x!==text)
  const decision=m.decisions.length===1?m.decisions[0]:null
  const matched=decision?.matched??(decision?.columns?Object.keys(decision.columns).length:null)
  const candidates=!m.plan&&decision?suggestedColumns(decision):[]
  const sourceCount=m.sourceCount??Object.values(m.validation?.source_rows||{}).reduce((a,b)=>a+b,0)
  return (text?'<p class="to-reason">'+esc(text)+'</p>':'')+details+
    '<div class="to-facts">'+(key?.length?'<div><span>身份键</span><b>'+escapedList(key)+'</b></div>':'')+
    (matched!=null?'<div><span>字段匹配</span><b>'+fmt(matched)+' 对</b></div>':'')+
    (Number.isFinite(m.rows)?'<div><span>来源合计 → 结果</span><b>'+fmt(sourceCount)+' → '+fmt(m.rows)+' 行</b></div>':'')+'</div>'+
    (candidates.length?'<details class="to-proof"><summary>候选字段对照 · 未合并</summary>'+
      candidates.map(([a,b])=>'<div class="to-key"><span>'+esc(decision.left+'.'+a)+'</span>↔<span>'+esc(decision.right+'.'+b)+'</span></div>').join('')+'</details>':'')+
    (facts.length||checks.length?'<details class="to-proof" '+(!details?'open':'')+'><summary>核对明细'+
    (checks.length?' · '+checks.length+' 项校验通过':'')+'</summary><ul>'+facts.map(x=>'<li>'+esc(x)+'</li>').join('')+
    '</ul>'+(checks.length?'<p>'+escapedList(checks)+'</p>':'')+'</details>':'')
}

function fields(m){
  if(!m.fields.length)return '<p class="to-help">当前版本没有可展示的字段映射。</p>'
  return '<div class="to-matrix" tabindex="0" aria-label="属性与物理字段对照"><table><thead><tr><th>业务属性</th>'+
    m.names.map((n,i)=>'<th title="'+esc(n)+'"><small>来源 '+(i+1)+'</small> '+sourceLabel(n)+' </th>').join('')+
    '</tr></thead><tbody>'+m.fields.map(f=>'<tr><th scope="row">'+esc(f.label)+
    (f.name!==f.label?'<small>'+esc(f.name)+'</small>':'')+'</th>'+
    f.origins.map(c=>c?'<td> '+esc(c.column)+' <small>'+esc(c.type)+(c.primary?' · 主键':'')+'</small></td>':'<td>—</td>').join('')+
    '</tr>').join('')+'</tbody></table></div>'
}
function conceptView(c,model,mode,term,context='model'){
  const toggle=['结构树','映射表'].map((name,i)=>'<button data-to-mode="'+i+'" aria-pressed="'+(i===mode)+'">'+name+'</button>').join('')
  const d=c.directory
  const different=d&&(d.sources.length!==c.names.length||d.sources.some(s=>s.candidate||!c.names.includes(s.table)))
  const graph=context!=='model',catalog=context==='catalog'
  const hint=!mode&&d&&(catalog||different)?'目录收录 '+fmt(d.sources.length)+' 张表 · 当前映射 '+fmt(c.names.length)+' 张表':
    (!catalog?fmt(c.names.length)+' 张来源表 · ':'')+esc(method(c))+((mode||catalog)&&c.rows!=null?' · '+fmt(c.rows)+' 行':'')
  const jump=graph?'':'<button class="to-locate" data-to-graph="'+esc(c.id)+'" title="在图谱中定位" aria-label="在图谱中定位'+esc(c.label)+'">'+icon('graph')+'</button>'
  return '<div class="to-concept-head">'+(graph?'<span class="to-symbol">'+icon('layers')+'</span>':'')+'<div><h2>'+(mode?esc(c.label):conceptTitle(c))+'</h2>'+
    '<small>'+hint+'</small></div>'+
    '<div class="to-switch" role="group" aria-label="概念视图">'+toggle+'</div>'+jump+'</div>'+
    (mode===1?(graph?'':flow(c,model,false))+fields(c):
      (d&&(catalog||different||d.label!==c.label)?'<div class="to-index-note">选中 '+esc(c.label)+'。目录包含候选来源，实际取数请看映射表。</div>':'')+
      conceptTree(c,relatedConcepts(c,model.relations),term,graph,model.relations))
}
function relationship(e){
  const side=(c,n,list)=>'<button class="to-end" data-to-concept="'+esc(c.id)+'">'+icon('layers')+'<span>'+
    '<b>'+esc(c.label)+'</b><small>'+esc(n)+'</small><strong>'+esc(list.join(' + '))+'</strong></span>'+icon('diagonal')+'</button>'
  return '<div class="to-head"><h2>'+esc(e.label)+'</h2><span class="to-tag">'+
    (e.binding_only?'内部映射':'声明外键')+'</span></div>'+
    '<div class="to-fk">'+side(e.from,e.from_table,e.from_columns)+icon('arrow')+side(e.to,e.to_table,e.to_columns)+'</div>'+
    '<div class="to-subhead"><b>按声明顺序配对</b><span>'+esc(e.cardinality||'')+'</span></div>'+
    e.from_columns.map((n,i)=>'<div class="to-key"><span>'+esc(n)+'</span>'+icon('arrow')+'<span>'+esc(e.to_columns[i])+'</span></div>').join('')+
    '<p class="to-help">'+(e.binding_only?'两张来源表已归入同一概念，外键用于内部映射。':
      '只显示数据库声明的关联。相同起点和终点的不同外键分别保留。')+'</p>'
}

function inspection(m,model,tab,selected,mode,term){
  if(!m)return '<div class="to-empty">'+icon('search')+'没有符合条件的项目</div>'
  if(tab==='relations')return relationship(m)
  if(tab==='concepts')return conceptView(m,model,mode,term)
  const picked=selected.has(m.id)
  const head='<h2>'+esc(method(m))+'</h2>'+status(picked?'selected':m.state)
  const actions=''
  return '<div class="to-head">'+head+actions+'</div>'+flow(m,model,m.state!=='included')+
    '<div class="to-subtabs">'+(!m.plan?'<h3>匹配依据</h3>':
    ['匹配依据','属性映射 · '+m.fields.length].map((n,i)=>
      '<button data-to-mode="'+i+'" aria-pressed="'+(mode===i)+'">'+esc(n)+'</button>').join(''))+'</div>'+
    (mode===1&&m.plan?fields(m):proof(m))
}

function searchText(m,tab){
  const candidates=!m.plan&&m.decisions?.length===1?suggestedColumns(m.decisions[0]).flat():[]
  return [m.label,m.name,...m.names,...candidates,m.directory?.search,tab==='relations'?m.from_columns.join(' ')+' '+m.to_columns.join(' ')+' '+m.from.label+' '+m.to.label:
    method(m)+' '+m.fields.map(f=>[f.name,f.label,...f.origins.map(o=>o&&o.table+'.'+o.column)].join(' ')).join(' ')].join(' ').toLowerCase()
}
function row(m,tab,active,selected){
  const current=selected.has(m.id)?'selected':m.state
  const mark=tab==='matches'?status(current):tab==='concepts'?'<small>'+m.names.length+' 张表</small>':''
  const text=tab==='relations'?m.names.join(' → '):m.names.join(' + ')||m.item.source
  const simple=tab==='concepts'&&m.names.length===1
  const sub=simple&&m.label===text?fmt(m.fields.length)+' 个可见属性 · '+esc(method(m)):esc(text)
  return '<button class="to-row" data-t2o-row="'+esc(m.id)+'" title="'+esc(text)+'" aria-current="'+active+'">'+
    '<span>'+icon(tab==='relations'?'branch':simple?'cube':tab==='concepts'?'layers':'table')+'<b>'+esc(m.label)+'</b>'+mark+'</span>'+
    '<small>'+sub+'</small></button>'
}

export function mountTables(panel,ui,version){
  panel.classList.add('t2o')
  panel.setAttribute('aria-label','Tables2Onto 自动建模')
  let initial=takeSelection(ui,version,'modeling')
  const sid=ui.sid
  const live=()=>panel.isConnected&&sid===ui.sid&&version===(ui.info.draft||ui.info.active)
  const q=s=>panel.querySelector(s)
  let preview,model,busy=false,tab='matches',mode=0,warning=''
  const selected=new Set(),views={}
  for(const id of Object.keys(tabs))views[id]={term:'',status:'',focus:null,limit:50}
  panel.innerHTML='<div class="to-top">'+
    '</div>'+
    '<div class="to-summary" role="status">正在核对表结构与匹配依据…</div>'+
    '<div class="to-message" role="alert" hidden></div><div class="to-body"></div>'
  const error=q('.to-message'),body=q('.to-body')
  const showError=msg=>{error.hidden=!msg;error.textContent=msg}
  function working(on){
    busy=on;body.inert=on
    panel.setAttribute('aria-busy',String(on))
  }
  function selectedRows(){return model.matches.filter(m=>selected.has(m.id))}
  function summary(){
    const picks=selectedRows()
    const n=model.concepts.length, total=model.tables.size
    const size=model.summary.logical_attributes??model.concepts.reduce((a,c)=>a+c.fields.length,0)
    const change=picks.every(m=>m.names.length>1)?picks.reduce((n,m)=>n+m.names.length-1,0):null
    const ready=model.matches.filter(m=>m.state==='ready')
    const potential=ready.every(m=>m.names.length>1)?ready.reduce((a,m)=>a+m.names.length-1,0):null
    const readyButton=q('[data-to-ready]')
    if(readyButton){
      readyButton.hidden=!!picks.length||!potential
      readyButton.innerHTML=fmt(ready.length)+' 组可整合'+icon('diagonal')
      readyButton.title='全部选入后 '+fmt(n-potential)+' 个概念'
    }
    const counts='<span class="to-counts"><b>'+fmt(total)+'</b> 张物理表 '+icon('arrow')+' <b>'+fmt(n)+'</b> 个概念</span>'+
      '<span class="to-attr">'+fmt(size)+' 个属性</span>'+
      (change?'<span class="to-delta">选入后 '+fmt(n-change)+' 个概念</span>':'')
    q('.to-summary').innerHTML=publishedTag(version)+counts

  }
  function view(){
    body.innerHTML=warning+'<div class="to-nav" role="group" aria-label="本体建模">'+Object.entries(tabs).map(([id,[label,glyph]])=>
      '<button data-t2o-tab="'+id+'" aria-pressed="'+(id===tab)+'">'+icon(glyph)+label+'<span>'+fmt(model[id].length)+'</span></button>').join('')+
      '<button class="to-picked" data-to-ready hidden></button><button class="to-picked" data-to-picked hidden></button></div>'+
      '<div class="to-split"><div class="to-rail"><div class="to-search">'+icon('search')+
      '<input type="search" id="t2o-filter" aria-label="搜索表、概念或字段" placeholder="搜索概念、表或字段" autocomplete="off"></div>'+
      '<div class="to-filters"><label for="to-state">'+({matches:'状态',concepts:'来源',relations:'类型'})[tab]+'</label>'+
      '<select id="to-state"></select><small class="to-found" role="status"></small></div><div class="to-list" aria-label="匹配结果"></div></div>'+
      '<section data-t2o-detail aria-label="映射详情"></section></div>'
    if(tab==='relations'&&model.hiddenRelations)q('.to-nav').insertAdjacentHTML('afterend',
      '<p class="to-help">另有 '+fmt(model.hiddenRelations)+' 组外键涉及受限字段，已隐藏。</p>')
    summary()
    const v=views[tab],input=q('#t2o-filter'),select=q('#to-state')
    const filters=tab==='matches'?[['','全部建议'],...Object.entries(statuses).filter(([s])=>s==='selected'||model.matches.some(m=>m.state===s))]:
      tab==='concepts'?[['','全部概念'],['multi','多表映射'],['single','单表映射'],
        ...[...new Set(model.concepts.map(c=>c.kind))].filter(k=>k!=='direct'&&methods[k]).map(k=>[k,methods[k]])]:
      [['','全部声明外键'],['multi','复合外键'],['external','概念间外键'],['binding','概念内部映射']]
    select.innerHTML=filters.map(([s,label])=>option(s,label)).join('')
    select.value=v.status;input.value=v.term
    input.oninput=()=>{v.term=input.value;v.limit=50;list(true)}
    select.onchange=()=>{v.status=select.value;v.limit=50;list(true)}
    list(true)
  }
  function detail(){
    const focus=model[tab].find(m=>m.id===views[tab].focus)
    q('[data-t2o-detail]').innerHTML=inspection(focus,model,tab,selected,mode,views[tab].term)
  }
  function list(reset=false){
    const v=views[tab],term=v.term.trim().toLowerCase(),scope=v.status
    const rows=model[tab].filter(m=>{
      if(term&&!m.search.includes(term))return false
      if(!scope)return true
      if(tab==='matches')return scope===(selected.has(m.id)?'selected':m.state)
      if(tab==='concepts')return scope==='multi'?m.names.length>1:scope==='single'?m.names.length===1:m.kind===scope
      return scope==='multi'?m.from_columns.length>1:scope==='external'?!m.binding_only:m.binding_only
    })
    if(tab==='concepts'&&term){
      const rank=m=>[m.label,...m.names].some(n=>n.toLowerCase()===term)?0:
        m.directory?.label===m.label?1:2
      rows.sort((a,b)=>rank(a)-rank(b))
      if(reset){v.focus=rows[0]?.id;mode=0}
    }
    if(!rows.some(m=>m.id===v.focus)){v.focus=rows[0]?.id;mode=0}
    const index=rows.findIndex(m=>m.id===v.focus)
    if(index>=v.limit)v.limit=index+1
    const el=q('.to-list')
    q('.to-found').textContent=fmt(rows.length)+({matches:' 组',concepts:' 个概念',relations:' 条'})[tab]
    if(reset)el.scrollTop=0
    const pager=(offset,label)=>'<button class="to-page" aria-label="'+label+'" data-step="'+offset+'"'+
      (rows[index+offset]?' data-focus="'+esc(rows[index+offset].id)+'"':' disabled')+'>'+icon('arrow')+'</button>'
    el.innerHTML=(rows.length>1?pager(-1,'上一项'):'')+
      rows.slice(0,v.limit).map(m=>row(m,tab,m.id===v.focus,selected)).join('')+
      (rows.length>1?pager(1,'下一项'):'')+
      (v.limit<rows.length?'<button class="to-more" data-to-more>显示更多 · 还有 '+fmt(rows.length-v.limit)+' 项</button>':'')+
      (!rows.length?'<p class="to-help">'+(term||scope?'无匹配项，试试其他条件。':'暂无可展示的项目。')+'</p>':'')
    detail()
    if(tab==='matches'&&!model.matches.length)q('[data-t2o-detail]').innerHTML=
      '<div class="to-empty">'+icon('layers')+'本次没有可展示的整合建议<button data-t2o-tab="concepts">查看本体结构</button></div>'
    if(tab==='relations'&&!model.relations.length)q('[data-t2o-detail]').innerHTML='<div class="to-empty">没有可见的声明外键。</div>'
  }
  function switchTo(id,focus){
    const keepProbe=id==='concepts'&&tab===id&&focus&&q('.to-probe')
    tab=id;mode=0
    if(focus)Object.assign(views[id],{focus,term:'',status:'',limit:Math.max(50,model[id].findIndex(m=>m.id===focus)+1)})
    if(keepProbe){
      q('#t2o-filter').value='';q('#to-state').value=''
      list(true)
    }else view()
    q('.to-row[aria-current=true]')?.scrollIntoView({block:'nearest'})
    q('[data-t2o-tab="'+tab+'"]')?.focus({preventScroll:true})
  }
  body.onclick=e=>{
    const b=e.target.closest('button')
    if(!b||busy)return
    const d=b.dataset,v=views[tab]
    if(d.t2oTab)return switchTo(d.t2oTab)
    if(d.toReady!==undefined){
      Object.assign(views.matches,{term:'',status:'ready',focus:null})
      return switchTo('matches')
    }
    if(d.toGraph)return goTo(ui,version,'graph',{id:d.toGraph})
    if(d.toPicked!==undefined){
      Object.assign(views.matches,{term:'',status:'selected',focus:null})
      return switchTo('matches')
    }
    if(d.toConcept)return switchTo('concepts',d.toConcept)
    if(d.toEdge)return switchTo('relations',d.toEdge)
    if(d.toMore!==undefined){v.limit+=50;list();return}
    if(d.step&&d.focus){
      v.focus=d.focus;mode=0;list()
      q('.to-page[data-step="'+d.step+'"]:not(:disabled)')?.focus({preventScroll:true})
      return
    }
    if(d.t2oRow){
      v.focus=d.t2oRow;mode=0
      for(const x of body.querySelectorAll('[data-t2o-row]'))x.setAttribute('aria-current',String(x===b))
      detail()
      if(panel.clientWidth<680)q('[data-t2o-detail]').scrollIntoView({block:'start'})
    }
    if(d.toMode!==undefined){
      mode=Number(d.toMode);detail()
      q('[data-to-mode="'+mode+'"]').focus({preventScroll:true})
    }
  }
  async function load(){
    if(busy||!live())return
    working(true);showError('')
    try{
      const [data,directory]=await Promise.all([ui.api('modeling',{version_id:version.id,text:''}),loadDirectory(ui,version)])
      if(!live())return
      if(data.version_id!==version.id||data.snapshot_id!==sid||!data.fingerprint)throw new Error('预览已过期，请刷新工作台。')
      const previous=session.get(version)
      const next=readModel(ui.info,version,data)
      attachDirectory(next,directory)
      for(const id in tabs)for(const m of next[id])m.search=searchText(m,id)
      if(!model&&next.concepts.some(c=>c.names.length>1))tab='concepts'
      model=next;preview=data
      const valid=previous?.fingerprint===data.fingerprint
      const restore=new Set(valid?previous.selected:[])
      selected.clear()
      for(const m of model.matches)if(m.state==='ready'&&restore.has(m.id))selected.add(m.id)
      session.set(version,{fingerprint:data.fingerprint,selected})
      if(previous&&!valid)showError('匹配依据已更新，请重新选择。')
      if(!model.matches.length)tab='concepts'
      if(initial){
        tab=initial.tab
        Object.assign(views[tab],{focus:initial.id,status:initial.status||''})
        initial=null
      }
      if(ui.importCatalog?.sid===sid)tab='concepts'
      const notices=[]
      if(version.tables2onto&&!directory)notices.push('概念目录未加载，仅显示当前映射。请刷新页面。')
      if(!data.tables2onto&&!version.tables2onto)notices.push('当前服务未提供 Tables2Onto 结果，仅展示原表结构。')
      if(model.base)notices.push('旧版项目，可直接选入整合建议，或先建立单表映射。')
      if(version.tables2onto?.unresolved_constraints?.length)notices.push('部分声明外键未通过结构核验，已隔离。')
      warning=notices.length?'<div class="to-warning">'+notices.map(esc).join(' ')+
        (model.base?'<button data-to-base>仅生成基础映射</button>':'')+'</div>':''
      view()
      if(views[tab].focus)q('.to-row[aria-current=true]')?.scrollIntoView({block:'nearest'})
    }catch(e){
      if(!live())return
      showError(e.message)
      if(!model)q('.to-summary').textContent='分析未完成，请刷新页面。'
      else {selected.clear();session.delete(version);preview=null;body.replaceChildren();model=null;q('.to-summary').textContent='请刷新页面。'}
    }finally{if(live()){working(false);if(model)summary()}}
  }

  load()
}

// Keep physical and logical endpoints separate. A projected graph is for
// inspection only; it must never feed synthetic table names into the API.
export async function tableGraph(ui,version){
  const host=document.querySelector('#content')
  const info=ui.info, model=readModel(info,version)
  const combined=model.concepts.filter(c=>c.names.length>1)
  const initial=takeSelection(ui,version,'graph')
  const internal=model.relations.filter(e=>e.binding_only).length
  const goModel=selection=>goTo(ui,version,'modeling',selection)
  host.innerHTML='<div class="to-graph-title">'+publishedTag(version)+
    '<span class="to-counts"><b>'+fmt(model.tables.size)+'</b> 张物理表 '+icon('arrow')+' <b>'+fmt(model.concepts.length)+'</b> 个概念</span>'+
    '<span>概念间外键 <b>'+fmt(model.relations.length-internal)+'</b> 条</span>'+
    (internal?'<button data-to-internal>概念内外键 '+fmt(internal)+' 条'+icon('diagonal')+'</button>':'')+'</div>'+
    '<div class="to-graph-layout"><section id="kg" aria-label="本体概念与声明外键"></section>'+
    '<section id="edges" class="to-review" aria-label="概念详情"></section></div>'
  const edges=host.querySelector('#edges')
  const kg=host.querySelector('#kg')
  if(initial?.id)kg.dataset.initialConcept=initial.id
  host.querySelector('[data-to-internal]')?.addEventListener('click',()=>goModel({tab:'relations',status:'binding'}))
  const directory=await loadDirectory(ui,version)
  if(!edges.isConnected)return
  attachDirectory(model,directory)
  const graph=graphProjection(version,model)
  if(version.tables2onto&&!directory)edges.parentNode.insertAdjacentHTML('beforebegin',
    '<p class="to-help">概念目录未加载，仅显示当前映射。请刷新页面。</p>')
  const byRelation=new Map(model.relations.map(e=>[e.id,e]))
  function inspect(id,reset,visible,tools){
    const c=model.concepts.find(item=>item.id===id)
    const edge=tools?.edge&&byRelation.get(tools.edge.relation.id)
    edges.classList.toggle('to-selected',!!(c||edge))
    edges.classList.toggle('to-drawer',!!tools)
    edges.hidden=!!tools&&!c&&!edge
    edges.onclick=null
    if(edges.hidden){edges.replaceChildren();return}
    const close='<button id="reset-graph" type="button" title="关闭详情" aria-label="关闭详情">'+icon('close')+'</button>'
    if(edge){
      const others=tools.parallel||[]
      edges.setAttribute('aria-label','外键详情')
      edges.innerHTML='<div class="to-scope"><h2>'+esc(edge.from.label)+' → '+esc(edge.to.label)+'</h2>'+close+'</div>'+
        '<div class="to-edge-type">声明外键 · '+esc(edge.cardinality||'基数未标注')+'</div>'+
        edge.from_columns.map((key,i)=>'<div class="to-pair">'+
          '<div><small>外键字段</small>'+esc(edge.from_table+'.'+key)+'</div>'+
          '<span>'+icon('arrow')+' 引用'+(edge.from_columns.length>1?' · 第 '+(i+1)+' 对':'')+'</span>'+
          '<div><small>目标字段</small>'+esc(edge.to_table+'.'+edge.to_columns[i])+'</div></div>').join('')+
        '<div class="to-endpoints">'+[...new Set([edge.from,edge.to])].map(n=>
          '<button data-to-node="'+esc(n.id)+'">'+icon('cube')+esc(n.label)+'</button>').join('')+'</div>'+
        '<button class="to-relation-link">查看完整外键'+icon('diagonal')+'</button>'+
        (others.length?'<div class="to-direct"><h3>这两个概念之间的其他外键</h3>'+others.map((r,i)=>{
          const e=byRelation.get(r.relation.id)
          return '<button data-parallel="'+i+'"><span>'+esc(e.from_table+'.'+e.from_columns.join(' + '))+
            '<small>引用 '+esc(e.to_table+'.'+e.to_columns.join(' + '))+'</small></span>'+icon('diagonal')+'</button>'
        }).join('')+'</div>':'')
      edges.scrollTop=0
      edges.onclick=e=>{
        const b=e.target.closest('button')
        if(!b)return
        if(b.id==='reset-graph')reset()
        else if(b.dataset.toNode)tools.select(b.dataset.toNode)
        else if(b.dataset.parallel!==undefined)tools.edgeDetail(others[Number(b.dataset.parallel)])
        else if(b.classList.contains('to-relation-link'))goModel({tab:'relations',id:edge.id})
      }
      return
    }
    edges.setAttribute('aria-label','概念详情')
    if(!c){
      edges.innerHTML='<p>点击图中的概念，查看资料来源、属性映射与业务关系。</p>'+(combined.length?'<h2>多表概念</h2>':'')
      mappingList(edges,combined)
      return
    }
    const render=mode=>{
      const header=tools?'<button class="to-structure-link">'+icon('layers')+'查看本体结构'+icon('diagonal')+'</button>'+close:
        '<span>概念详情 · 当前版本</span><button id="reset-graph">取消选择</button>'
      edges.innerHTML='<div class="to-scope">'+header+'</div>'+
        conceptView(c,model,mode,'',tools?'drawer':'catalog')
      if(tools){
        edges.querySelector('.to-concept-head').after(tools.actions)
        if(!mode&&visible.length){
          const direct=document.createElement('div')
          direct.className='to-direct'
          direct.innerHTML='<h3>当前图中的直接外键 <small>'+fmt(visible.length)+'</small></h3>'+
            visible.map((r,i)=>{
              const e=byRelation.get(r.relation.id)
              return '<button data-direct="'+i+'"><span>'+esc(e.from.label)+' → '+esc(e.to.label)+
                '<small>'+esc(e.from_table+'.'+e.from_columns.join(' + '))+'</small></span>'+
                '<small>'+esc(e.cardinality||'')+'</small>'+icon('diagonal')+'</button>'
            }).join('')
          edges.append(direct)
        }
      }
      edges.scrollTop=0
    }
    render(0)
    edges.onclick=e=>{
      if(e.target.closest('#reset-graph'))return reset()
      if(e.target.closest('.to-structure-link'))return goModel({tab:'concepts',id:c.id})
      const direct=e.target.closest('[data-direct]')
      if(direct)return tools.edgeDetail(visible[Number(direct.dataset.direct)])
      const button=e.target.closest('[data-to-mode]')
      if(button){
        render(Number(button.dataset.toMode))
        edges.querySelector('[aria-pressed=true]').focus({preventScroll:true})
      }
    }
  }
  mountGraph(kg,ui,graph,inspect,true)
}
function mappingDetails(c,open=false){
  return '<details class="to-binding"'+(open===true?' open':'')+'><summary>'+esc(c.label)+' · '+esc(method(c))+
    ' · '+fmt(c.names.length)+' 张表'+(c.rows!=null?' · '+fmt(c.rows)+' 行':'')+
    '</summary>'+(open?fields(c):'')+'</details>'
}
// A large snapshot may have hundreds of multi-table concepts. Build the
// attribute rows on demand instead of adding every hidden matrix to the DOM.
function mappingList(host,concepts){
  host.insertAdjacentHTML('beforeend',concepts.map(c=>mappingDetails(c)).join(''))
  host.querySelectorAll('.to-binding').forEach((binding,i)=>{
    binding.ontoggle=()=>{
      if(!binding.open)return
      binding.insertAdjacentHTML('beforeend',fields(concepts[i]))
      binding.ontoggle=null
    }
  })
}
export function tableReview(host,info,version){
  if(!version?.tables2onto)return
  const model=readModel(info,version)
  const multi=model.concepts.filter(c=>c.names.length>1)
  host.className='to-review'
  host.innerHTML='<h3>概念与来源映射</h3><p>'+
    fmt(model.tables.size)+' 张物理表 '+icon('arrow')+' '+fmt(model.concepts.length)+' 个概念　'+
    count(model.summary.logical_attributes)+' 个属性　'+fmt(multi.length)+' 组整合</p>'
  mappingList(host,multi)
}
