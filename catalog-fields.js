import {details,esc,fmt,grid,icon} from './ui.js'
function reference(edge,names,indices){
  const i=indices.get(edge.to_table)
  const label=esc(edge.to_table)+'.'+names.map(n=>esc(n||'？')).join(' + ')
  if(i===undefined||edge.status==='conflict'||!names.length||names.some(n=>!n))return label
  return '<button class="db-ref" data-reference="'+i+'">'+label+icon('diagonal')+'</button>'
}

function schema(table,indices){
  const refs=new Map()
  for(const edge of table.foreign_keys||[]){
    edge.from_columns.forEach((name,i)=>{
      if(!refs.has(name))refs.set(name,[])
      refs.get(name).push(reference(edge,[edge.to_columns[i]],indices))
    })
  }
  const samples=c=>c.samples_suppressed?'已隐去':c.samples.join('、')
  const rows=table.columns.map(c=>{
    const keys=(c.primary_key?'<small>主键</small>':'')+(refs.has(c.name)?'<small>外键</small>':'')
    const value=refs.size?refs.get(c.name)?.join('<br>'):esc(samples(c))
    return '<tr><td>'+esc(c.name)+keys+'</td><td>'+esc(c.type||c.affinity)+'</td><td>'+(value||'—')+'</td></tr>'
  }).join('')
  const stats=grid(table.columns.map(c=>({field:c.name,missing:fmt(c.null_count),distinct:fmt(c.distinct_count),
    ratio:c.null_fraction==null?'—':(c.null_fraction*100).toFixed(1)+'%',samples:samples(c)})),
    [['field','字段'],['missing','空值'],['ratio','空值率'],['distinct','不同值'],['samples','样例']])
  return '<div class="db-structure"><table><thead><tr><th>字段</th><th>类型</th><th>'+
    (refs.size?'外键指向':'样例')+'</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
    details('字段统计与样例',stats)
}

function foreignKeys(table,indices){
  const keys=table.foreign_keys||[]
  if(!keys.length)return '<p class="muted">这张表没有声明外键。</p>'
  return keys.map(edge=>{
    const warning=edge.status==='conflict'?'约束冲突':edge.status==='unverified'?'未验证':''
    return '<div class="db-key"><span>'+edge.from_columns.map(esc).join(' + ')+'</span>'+icon('arrow')+
      '<div>'+reference(edge,edge.to_columns,indices)+(warning?'<small>'+warning+'</small>':'')+'</div></div>'
  }).join('')
}

export {schema,foreignKeys}
