// Render facts returned by the workbench. A candidate page is not a record
// of model attention. Executed SQL and directory suggestions stay separate.
import {esc,fmt,icon} from './ui.js'

const uniq=items=>[...new Set(items.filter(Boolean))]
const table=t=>'<code>'+esc(t)+'</code>'
const tables=items=>items.map(table).join('、')
const secs=ms=>Number.isFinite(ms)?(ms<1?'不足 1 毫秒':ms>=1000?(ms/1000).toFixed(2)+' 秒':fmt(Math.round(ms))+' 毫秒'):''
const dim=t=>'<small>'+esc(t)+'</small>'
const group=(name,body)=>'<div class="qt-group"><span>'+esc(name)+'</span><div>'+body+'</div></div>'
const fold=(title,content,cls='')=>'<details class="qt-fold '+cls+'"><summary>'+icon('down')+
  '<span>'+esc(title)+'</span></summary>'+content+'</details>'
const route=(key,title,info,body)=>'<details class="query-trace" data-trace="'+key+'"><summary>'+
  icon(key==='selection'?'layers':'branch')+'<strong>'+esc(title)+'</strong><span>'+esc(info)+'</span>'+
  icon('down')+'</summary><div class="qt-body">'+body+'</div></details>'

const phaseNames={
  evidence:'首轮候选',topics:'业务主题',concepts:'概念目录',contents:'完整目录',chapters:'目录章节',
  pages:'目录页',scope:'来源核对',scopes:'来源核对',options:'业务口径',peers:'同类来源核对',
  bridge:'关联路径核对',source_cards:'表结构',review:'字段复核',decision:'来源判断',
  independent:'独立来源核对',titles:'名称摘要',packed:'字段摘要',sources:'来源核对'
}
const decisions={back:'返回目录补查',missing:'依据不足',clarify:'有多个合理来源',open:'展开候选'}

function candidates(rows,picked){
  const list=rows.map(r=>{
    const title='<span>'+esc(r.concept)+'</span>'+table(r.table)+
      (picked.includes(r.table)?'<span class="qt-mark">选中</span>':'')
    const info=r.fields?.length?dim(r.full?'全部可见字段':'首轮展示的字段')+
      '<p>'+r.fields.map(table).join(' · ')+'</p>':''
    return info?'<details><summary>'+icon('down')+title+'</summary><div>'+info+'</div></details>':
      '<div>'+title+'</div>'
  }).join('')
  return '<div class="qt-sources" tabindex="0" role="region" aria-label="提供给模型的候选来源">'+list+'</div>'
}

function rounds(calls,selected){
  return '<ol class="qt-list">'+calls.map((r,i)=>{
    const opened=uniq(r.opened||[]), chapters=uniq(r.chapters||[])
    const info=[chapters.length&&fmt(chapters.length)+' 个目录项',
      opened.length?'展开 '+fmt(opened.length)+' 张表':r.visible_ids?fmt(r.visible_ids)+' 项可选':'',
      r.field_count?fmt(r.field_count)+' 个字段':''].filter(Boolean)
    const summary=decisions[r.action]||''
    let content=''
    if(r.lookup_terms?.length)content+=fold('本机双语检索 · '+fmt(r.lookup_terms.length)+' 个备选词',
      '<p>'+tables(r.lookup_terms)+'</p>'+dim('仅用于查找候选，模型看到的是原问题和可见的表结构。'))
    if(r.sources?.length){
      const active=selected.filter(t=>r.sources.some(s=>s.table===t))
      const ordered=[...r.sources].sort((a,b)=>Number(active.includes(b.table))-Number(active.includes(a.table)))
      content+=fold('查看候选概念、表和字段',candidates(ordered,active),'qt-pool')
    }else{
      if(chapters.length)content+=group('查阅目录',chapters.map(esc).join('、'))
      if(opened.length)content+=group('展开来源',tables(opened))
    }
    if(r.initial?.length&&r.action==='select'&&(calls.length>1||!selected.length)){
      content+=group('本轮提出',tables(r.initial))
    }
    if(r.group_checked)content+=dim('已核对同名表，其他同名来源未覆盖本组的完整外键路径。')
    const size=r.prompt_tokens?fmt(r.prompt_tokens)+' 输入词元':''
    return '<li><div class="qt-line"><b>第 '+(i+1)+' 轮 · '+esc(phaseNames[r.phase]||'目录查阅')+
      '</b>'+dim([size,secs(r.elapsed_ms)].filter(Boolean).join(' · '))+'</div>'+
      (info.length||summary?'<p>'+esc([...info,summary].filter(Boolean).join(' · '))+'</p>':'')+content+'</li>'
  }).join('')+'</ol>'
}

export function selectionTrace(selection,actual=[],visits=[]){
  if(!selection)return ''
  const calls=selection.calls||[], visible=selection.visible||selection.catalog?.visible
  const chosen=uniq(selection.selected||[]), used=uniq(actual)
  const opened=uniq(calls.flatMap(c=>c.opened||[]))
  const status=({clarify:'待确认口径',missing:'未找到来源',partial:'待核对路径'})[selection.status]||
    (chosen.length?'选中 '+fmt(chosen.length)+' 张':'尚未选定')
  const duration=secs(selection.total_ms??selection.elapsed_ms)
  const summary=[opened.length?'展开 '+fmt(opened.length)+' 张':'',status,
    calls.length&&fmt(calls.length)+' 轮',duration].filter(Boolean).join(' · ')
  const concepts=selection.concepts||{}
  const shown=chosen.map(t=>{
    const name=Object.hasOwn(concepts,t)&&concepts[t]||calls.flatMap(r=>r.sources||[]).find(r=>r.table===t)?.concept
    return '<div class="qt-pair">'+(name&&name!==t?'<span>'+esc(name)+'</span>'+icon('arrow'):'')+table(t)+'</div>'
  }).join('')
  let body=visible?group('目录范围',fmt(visible)+' 张可见表'):''
  if(chosen.length)body+=group('目录选中',shown)
  if(selection.status==='clarify'){
    if(selection.pending_sources?.length)body+=group('待核对表',tables(selection.pending_sources))
    else body+=group('待确认',(selection.options||[]).map(o=>
      '<div>'+(o.tables?.length===1&&o.label===o.tables[0]?'':esc(o.label)+' · ')+
      tables(o.tables||[])+'</div>').join('')||'有多种合理来源')
  }
  if(used.length){
    const same=used.length===chosen.length&&used.every(t=>chosen.includes(t))
    body+=group('实际读取',same?'与目录选中一致':tables(used))
  }
  if(calls.length)body+=rounds(calls,chosen)
  if(visits.length)body+=lookups(visits)
  return route('selection','本体选表',summary,body)
}

function lookups(items){
  return items.map(x=>group(x.concept?'查阅概念':'查阅表结构',
    x.names?.length?tables(x.names):'目录第 '+fmt(x.page||1)+' 页')).join('')
}

export function tableTrace(result){
  const meta=result.assistant||{}
  const used=result.trace?.tables||[]
  const visits=meta.inspected||[]
  if(meta.selection)return selectionTrace(meta.selection,used,visits)
  if(!used.length&&!visits.length)return ''
  const reuse=result.execution?.mode==='reuse'
  const method=reuse?'沿用已核验的函数，重新读取当前数据':meta.catalog_view?.mode||
    (result.execution?'按函数步骤读取':'按查询读取')
  const labels=meta.catalog_view?.concepts||{}
  const concepts=uniq(used.flatMap(t=>Object.hasOwn(labels,t)?labels[t]:[]))
  let body=group('查表方式',method)
  if(concepts.length)body+=group('对应概念',concepts.map(esc).join('、'))
  body+=lookups(visits)
  if(used.length)body+=group('实际读取',tables(used))
  return route('selection','表来源',[(reuse?'复用函数':visits.length?visits.length+' 次补查':''),
    used.length&&'读取 '+fmt(used.length)+' 张',used.length<=3&&used.join('、')].filter(Boolean).join(' · '),body)
}

const methods={
  one:'核对唯一记录',link:'关联来源',rows:'引用表',where:'添加筛选',part:'引用已验证步骤',
  empty:'检查有无记录',missing:'检查缺失值',multiple:'检查多条匹配',count:'计数',
  total:'求和',mean:'求平均',minimum:'取最小值',maximum:'取最大值',show:'展示明细',
  group_count:'分组计数',value:'引用上一步'
}

function outcome(step,result){
  if(step.kind==='test')return step.passed?'条件成立':'条件不成立'
  if(step.kind==='return'&&step.returned!=null){
    const first=result.rows?.[0]
    if(!step.depth&&step.returned===1&&first&&Object.keys(first).length===1){
      const [k,v]=Object.entries(first)[0]
      if(typeof v==='number')return k+' '+fmt(v)
    }
    return '返回 '+fmt(step.returned)+' 行'
  }
  if(step.unique)return '已核实唯一记录'
  if(step.link)return (step.at_least?'至少 ':'')+fmt(step.keys)+' 组关联键'
  if(step.field)return '按 '+step.field+' 筛选，取数时生效'
  if(step.op==='rows')return '已指定来源'
  if(step.op==='part')return '已引用'
  return '已完成'
}

function sql(op,i){
  const stats=[Number.isFinite(op.returned)&&'返回 '+fmt(op.returned)+' 行',secs(op.elapsed_ms)].filter(Boolean)
  return fold(['SQL '+(i+1),...stats].join(' · '),'<pre>'+esc(op.sql)+'</pre>')
}

function reads(numbers,ops){
  const ids=numbers.filter(i=>ops[i-1])
  if(!ids.length)return ''
  const list=ids.map(i=>{
    const op=ops[i-1]
    const info=[Number.isFinite(op.returned)&&'返回 '+fmt(op.returned)+' 行',secs(op.elapsed_ms)].filter(Boolean)
    return '<div class="qt-read">'+dim(['SQL '+i,...info].join(' · '))+'<pre>'+esc(op.sql)+'</pre></div>'
  }).join('')
  return fold('查看 SQL · '+ids.length+' 次读取',list,'qt-reads')
}

function code(source){
  const numbered=String(source||'').split('\n').map((line,i)=>'<span data-line="'+(i+1)+'">'+
    esc(line)+'</span>').join('\n')
  return '<pre class="qt-code" tabindex="0" aria-label="查询函数源代码">'+numbered+'</pre>'
}

export function functionTrace(result){
  const {execution:e,trace:t}=result
  if(!e)return ''
  const steps=t?.timeline||[], ops=t?.operations||[]
  const args=(e.params||[]).map((k,i)=>esc(k)+' = '+esc(e.arguments?.[i])).join('，')
  let body=(e.method?'<p class="qt-method">'+esc(e.method)+'</p>':'')+
    (args?group('本次参数',args):'')+code(e.source)
  if(steps.length){
    body+='<ol class="qt-list qt-timeline">'+steps.map(s=>{
      const label=(s.depth?'引用步骤':('第 '+s.line+' 行'))+' · '+(s.name||methods[s.op]||s.op)
      const action=s.name?(methods[s.op]||s.op):''
      const source=[s.unique?'':action,s.link||s.table].filter(Boolean).join(' · ')
      return '<li><div class="qt-line"><b>'+esc(label)+'</b>'+dim(outcome(s,result))+'</div>'+
        (source?'<p>'+esc(source)+'</p>':'')+reads(s.queries||[],ops)+'</li>'
    }).join('')+'</ol>'
  }else if(ops.length){
    body+=ops.map(sql).join('')
  }
  if(ops.length)body+=dim('SQL 中的问号由本机绑定参数。返回行数按各次读取计算。')
  if(t?.links?.length)body+=group('关联核对',t.links.map(x=>'<div>'+esc(x.label)+' · '+
    (x.relations?.length?'已声明外键':'已核对标识')+'</div>').join(''))
  return route('function','查看函数与查询依据',
    [steps.length&&steps.length+' 步',ops.length&&ops.length+' 次本机读取'].filter(Boolean).join(' · '),body)
}
