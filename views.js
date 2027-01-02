import {$, esc, fmt, grid, icon} from './ui.js'
import {methods, readModel} from './tables2onto-data.js'
import {matchingTables, mountTableList, tableLabel, tableSearch, tableSelection} from './data-tables.js'
import {foreignKeys, schema} from './catalog-fields.js'
import {catalogMapping} from './catalog-mapping.js'
import {selectionTrace} from './query-trace.js'

export function materials(ui) {
  const snapshot = ui.info.snapshot
  $('#content').innerHTML = `<div id="materials">
    <div class="material-heading">${tableSearch('material-table-filter')}
      <div><button id="preview-import">${icon('plus')} 导入预览</button></div>
    </div>
    <p class="demo-info">${esc(ui.name)} · ${snapshot.tables.length} 张表 · ${fmt(snapshot.row_count)} 行合成数据</p>
    <div class="material-tables"></div></div>`
  $('#preview-import').onclick = () => ui.openImport()
  mountTableList($('#materials'),snapshot,false)
}

export function catalog(ui) {
  const {snapshot} = ui.info
  const {tables} = snapshot
  const state = tableSelection(snapshot)
  const indices = new Map(tables.map((t,i)=>[t.name,i]))
  $('#content').innerHTML = `<div id="data-catalog">
    <aside aria-label="选择数据表">${tableSearch('table-filter')}<div class="db-list"></div></aside>
    <div class="db-main"><div id="profile"></div></div></div>`
  const search = $('#table-filter'), list = $('#data-catalog .db-list'), profile = $('#profile')
  function filter() {
    const rows = matchingTables(tables,search.value)
    list.innerHTML = rows.map(row =>
      `<button data-table="${row.index}" aria-pressed="${state.index===row.index}">${tableLabel(row)}</button>`
    ).join('') || '<p class="db-empty" role="status">没有匹配的表或字段</p>'
  }
  async function pick(index) {
    const t = tables[index]
    state.index = index
    filter()
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
    $('#scroll').scrollTop = 0
    profile.innerHTML = `<div class="db-head">
      <h2>${esc(t.name)}<small>${fmt(t.columns.length)} 个字段</small></h2>
      <span class="db-readonly">${fmt(t.row_count)} 行合成数据</span></div>
      <div class="db-tabs" role="group" aria-label="表详情">
        <button data-pane="fields">字段结构</button>
        <button data-pane="keys">外键关系 <small>${t.foreign_keys.length}</small></button>
        <button data-pane="mapping">本体映射</button>
      </div><div class="db-pane"></div>
      <p class="demo-info">数据样例 · 最多展示 20 行，字段统计来自完整合成库。</p>
      <div id="sample-rows" aria-live="polite">正在读取…</div>`
    const panes = {fields:()=>schema(t,indices),keys:()=>foreignKeys(t,indices),mapping:()=>catalogMapping(ui.info,t)}
    function showPane(key) {
      for(const b of profile.querySelectorAll('[data-pane]')) b.setAttribute('aria-pressed',String(b.dataset.pane===key))
      profile.querySelector('.db-pane').innerHTML = panes[key]()
    }
    showPane('fields')
    profile.onclick = event => {
      const b = event.target.closest('button')
      if (b?.dataset.pane) showPane(b.dataset.pane)
      if (b?.hasAttribute('data-reference')) {
        search.value = ''
        pick(Number(b.dataset.reference))
        profile.querySelector('[data-pane=fields]').focus({preventScroll:true})
      }
    }
    const output = profile.querySelector('#sample-rows')
    const fields = t.columns.filter(c=>!c.samples_suppressed)
    try {
      const rows = await ui.api('preview', {table:t.name, limit:20, offset:0})
      if (output.isConnected) output.innerHTML = grid(rows, fields.map(c=>[c.name,c.name]))
    } catch (error) {
      if (output.isConnected) output.textContent = error.message
    }
  }
  search.value = state.search
  if (!matchingTables(tables,search.value).some(r=>r.index===state.index)) search.value=''
  search.oninput = filter
  list.onclick = event => {
    const b = event.target.closest('[data-table]')
    if (b) pick(Number(b.dataset.table))
  }
  pick(state.index)
}

function exampleResult(example, tables, concepts) {
  const selected = example.tables
  const sources = selected.map(name=>{
    const table = tables.find(t=>t.name===name)
    const concept = concepts.find(c=>c.names.includes(name))?.label || name
    const fields = table.columns.filter(c=>!c.samples_suppressed).map(c=>c.name)
    return {table:name,concept,fields,full:true}
  })
  const trace = selectionTrace({selected, visible:tables.length,
    calls:[{phase:'source_cards',opened:selected,sources}]},selected)
  return '<p class="demo-info">'+esc(example.note)+'</p>'+grid(example.rows)+trace+
    '<details class="example-sql"><summary>查看查询语句</summary><pre><code>'+esc(example.sql)+
    '</code></pre></details>'
}

export function chat(ui) {
  const v = ui.info.draft || ui.info.latest || ui.info.active
  const {tables} = ui.info.snapshot
  const concepts = readModel(ui.info,v).concepts
  const multi = concepts.filter(c => c.names.length>1)
  const largest = Math.max(...tables.map(t=>t.row_count))
  const winners = tables.filter(t=>t.row_count===largest)
  const questions = [
    ['哪些概念映射了多张表？',
      `当前本体中有 ${multi.length} 个概念映射了多张物理表。`,
      grid(multi.map(c=>({name:c.label, source:c.names.join('、'), method:methods[c.kind]||c.kind})),
        [['name','概念'],['source','物理表'],['method','整合方式']]), 'modeling','查看本体'],
    ['哪张表的记录最多？',
      `${winners.map(t=>t.name).join('、')}${winners.length>1?'并列第一，每张表有':'的记录最多，共'} ${fmt(largest)} 行。`+
      '这里按物理表逐张比较，尚未跨表去重。',
      grid(winners.map(t=>({name:t.name, rows:fmt(t.row_count), cols:t.columns.length})),
        [['name','表名'],['rows','记录数'],['cols','字段数']]), 'materials','查看全部表']
  ]
  const concept = multi.find(c=>c.fields.some(f=>f.origins.filter(Boolean).length>1))
  if (concept) {
    const field = concept.fields.find(f=>f.origins.filter(Boolean).length>1)
    const sources = field.origins.filter(Boolean)
    questions.splice(1,0,[`「${concept.label}」的「${field.label}」来自哪些字段？`,
      `这项属性对应 ${sources.length} 个来源字段。下表列出它们在各张物理表中的名称。`,
      grid(sources,[['table','物理表'],['column','来源字段'],['type','类型']]), 'graph','查看知识图谱'])
  }
  const example = ui.info.example
  if(example)questions.unshift([example.question,example.answer,exampleResult(example,tables,concepts),'modeling','查看本体映射'])
  $('#content').innerHTML = `<h1>问数示例</h1><p class="lead">${esc(ui.name)} · 选表步骤为预设示例，结果由完整合成库预先计算。在线演示不调用模型。</p>
    <div class="toolbar" id="demo-questions">${questions.map(([q],i) =>
      `<button data-example="${i}">${esc(q)}</button>`).join('')}</div>
    <div id="demo-answer" aria-live="polite"></div>`
  function answer(index) {
    const [q,a,body,view,label] = questions[index]
    $('#demo-answer').innerHTML = `<article><div class="user">${esc(q)}</div>
      <div class="assistant"><div class="byline">${icon('layers')} Tables2Onto <span>演示快照 · 本体 v${esc(v.number)}</span></div>
      <p class="answer">${esc(a)}</p>${body}
      <div class="toolbar"><button id="answer-target">${label} ${icon('arrow')}</button></div></div></article>`
    $('#answer-target').onclick = () => ui.show(view)
    for (const b of $('#demo-questions').children) {
      const active = Number(b.dataset.example)===index
      b.classList.toggle('active',active)
      b.setAttribute('aria-pressed',String(active))
    }
  }
  $('#demo-questions').onclick = e => {
    const b = e.target.closest('[data-example]')
    if (b) answer(Number(b.dataset.example))
  }
  answer(0)
}
