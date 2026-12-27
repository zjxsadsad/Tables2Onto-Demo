import {esc,icon} from './ui.js'

// The overview and the catalog share a selection only for this snapshot.
const selections=new WeakMap()
export function tableSelection(snapshot){
  if(!selections.has(snapshot))selections.set(snapshot,{index:0,search:'',sort:null,order:1})
  return selections.get(snapshot)
}

export function tableSearch(id){
  return '<label class="db-search">'+icon('search')+'<input type="search" id="'+id+
    '" aria-label="搜索表名或字段" placeholder="搜索表名或字段" autocomplete="off"></label>'
}

export function matchingTables(tables,search){
  const key=search.trim().toLowerCase()
  const rows=[]
  tables.forEach((table,index)=>{
    const byName=table.name.toLowerCase().includes(key)
    const field=byName?null:table.columns.find(c=>c.name.toLowerCase().includes(key))
    if(byName||field)rows.push({table,index,field:field?.name})
  })
  return rows
}

export function tableLabel({table,field}){
  return '<span>'+esc(table.name)+(field?'<small>字段 · '+esc(field)+'</small>':'')+'</span>'
}

const columns=[
  ['数据表',t=>t.name],['字段数',t=>t.columns.length],
  ['外键数',t=>t.foreign_keys?.length||0],['行数',t=>t.row_count]
]
const collator=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'})
const fmt=new Intl.NumberFormat('zh-CN').format

export function mountTableList(root,snapshot,editable){
  const state=tableSelection(snapshot)
  const input=root.querySelector('#material-table-filter')
  const host=root.querySelector('.material-tables')
  host.innerHTML='<table aria-label="项目数据表"><thead><tr>'+
    columns.map(([title],i)=>'<th scope="col"><button type="button" data-sort="'+i+'">'+title+
      (i===0?'<small id="material-table-count" aria-live="polite"></small>':'')+
      '<span aria-hidden="true"></span></button></th>').join('')+
    '<th scope="col" aria-label="操作"></th></tr></thead><tbody></tbody></table>'+
    '<p class="db-empty" hidden>没有匹配的表或字段</p>'
  const body=host.querySelector('tbody')
  const count=host.querySelector('#material-table-count')
  const sorters=host.querySelectorAll('[data-sort]')
  function render(){
    const rows=matchingTables(snapshot.tables,state.search)
    count.textContent=state.search.trim()?rows.length+' / '+snapshot.tables.length:fmt(snapshot.tables.length)
    if(state.sort!==null){
      const get=columns[state.sort][1]
      rows.sort((a,b)=>{
        const left=get(a.table),right=get(b.table)
        return state.order*(state.sort===0?collator.compare(left,right):left-right)
      })
    }
    sorters.forEach((b,i)=>{
      const selected=state.sort===i
      b.parentNode.setAttribute('aria-sort',selected?(state.order===1?'ascending':'descending'):'none')
      b.querySelector('span').textContent=selected?(state.order===1?'↑':'↓'):''
    })
    host.querySelector('.db-empty').hidden=rows.length>0
    body.innerHTML=rows.map(row=>{
      const {table:t,index}=row
      const edit=editable?'<button class="icon-btn edit-table" data-edit-source="'+index+
        '" title="编辑表格" aria-label="编辑表格 '+esc(t.name)+'">'+icon('edit')+'</button>':''
      const values=columns.slice(1).map(([,get])=>'<td>'+fmt(get(t))+'</td>').join('')
      return '<tr><td><button type="button" data-view="data" data-open-table="'+index+'">'+
        icon('table')+tableLabel(row)+'</button></td>'+values+'<td>'+edit+
        '<span class="db-next">'+icon('down')+'</span></td></tr>'
    }).join('')
  }
  input.value=state.search
  input.oninput=()=>{state.search=input.value;render()}
  sorters.forEach((b,i)=>b.onclick=()=>{
    state.order=state.sort===i?-state.order:i===0?1:-1
    state.sort=i
    render()
  })
  body.onclick=event=>{
    const b=event.target.closest('button')
    if(!b)return event.target.closest('tr')?.querySelector('[data-open-table]').click()
    if(b.hasAttribute('data-open-table'))state.index=Number(b.dataset.openTable)
  }
  render()
}
