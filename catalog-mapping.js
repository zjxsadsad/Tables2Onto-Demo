import {details,esc,grid} from './ui.js'
import {methods} from './tables2onto-data.js'

const headings=[['column','来源字段'],['concept','业务概念'],['attribute','业务属性']]

function versionMapping(version,table){
  const layer=version.tables2onto
  const columns=new Set(table.columns.filter(c=>!c.samples_suppressed).map(c=>c.name))
  const rows=[],sources=[]
  if(layer){
    for(const concept of layer.concepts||[]){
      const plan=layer.mappings?.[concept.id]
      const source=plan?.sources?.find(s=>s.table===table.name)
      if(!source)continue
      // A plan maps logical names to local columns, including renamed fields.
      for(const attribute of concept.attributes||[]){
        if(!Object.hasOwn(source.columns||{},attribute.name))continue
        const column=source.columns[attribute.name]
        if(columns.has(column))rows.push({column,concept:concept.label,attribute:attribute.label||attribute.name})
      }
      const peers=plan.sources.filter(s=>s!==source).map(s=>s.table)
      if(peers.length)sources.push((methods[plan.kind]||'多表映射')+' · 其他来源 '+peers.join('、'))
    }
  }else{
    // Older versions record physical concepts and optional per-column labels.
    for(const c of version.concepts||[]){
      if(c.table!==table.name)continue
      const bound=new Set(c.columns)
      for(const column of columns)if(bound.has(column)){
        rows.push({column,concept:c.label,attribute:c.attributes?.[column]?.label||column})
      }
    }
  }
  let body=rows.length?grid(rows,headings):'<p class="muted">该版本暂无可展示的字段映射。</p>'
  for(const text of sources)body+='<p class="muted">'+esc(text)+'</p>'

  // The frozen directory may predate review of individual relationships.
  // Only display alternate labels of this table's own entry, never use a
  // suggested join or another table's matching column as a query binding.
  const mapped=new Map(rows.map(row=>[row.column,row]))
  const candidates=[]
  for(const entry of layer?.directory?.concepts||[]){
    if(!entry.sources.some(s=>s.table===table.name&&s.kind==='primary'))continue
    for(const a of entry.attributes)for(const src of a.sources){
      if(src.table!==table.name)continue
      const row=mapped.get(src.column)
      if(!row||(row.concept===entry.label&&row.attribute===a.label))continue
      candidates.push({column:src.column,concept:entry.label,attribute:a.label})
    }
  }
  if(candidates.length)body+=details('目录候选 · 仅供查找',grid(candidates,[
    ['column','来源字段'],['concept','候选概念'],['attribute','候选属性']
  ]))
  return body
}

export function catalogMapping(info,table){
  const current=v=>v&&!v.stale&&v.snapshot_id===info.snapshot.id
  const active=current(info.active)&&info.active.status==='active'?info.active:null
  const pending=info.draft||info.latest
  const draft=current(pending)&&pending.status==='draft'?pending:null
  const message=info.draftError?'无法加载待审核草案。':'当前表暂无本体映射。'
  const version=active||draft
  if(!version)return '<p class="muted">'+message+'</p>'
  const draftTitle=draft?'草案 v'+draft.number+' · 尚未发布':''
  const title=active?'已发布 v'+active.number:draftTitle
  return '<section class="catalog-mapping"><div class="catalog-mapping-heading">'+esc(title)+'</div>'+
    versionMapping(version,table)+(active&&draft?details(draftTitle,versionMapping(draft,table)):'')+
    (active&&info.draftError?'<p class="muted">'+message+'</p>':'')+'</section>'
}
