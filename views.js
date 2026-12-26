import {$, esc, fmt, grid, icon, option, pill} from './ui.js'
import {methods, readModel} from './tables2onto-data.js'

const picked = new Map()

export function materials(ui) {
  const {id, tables, row_count} = ui.info.snapshot
  $('#content').innerHTML = `<div id="materials">
    <div class="material-heading"><h1>项目资料</h1>
      <div><button id="preview-import">${icon('plus')} 导入预览</button></div>
    </div>
    <p class="lead">${esc(ui.name)} · ${tables.length} 张表 · ${fmt(row_count)} 行合成数据</p>
    <div class="material-section"><h2>数据表</h2>
      <button id="open-catalog">查看目录 ${icon('arrow')}</button>
    </div>
    <div class="material-tables">${tables.map((t,i) =>
      `<button data-table-index="${i}">${icon('table')}${esc(t.name)}<small>${fmt(t.row_count)} 行</small></button>`
    ).join('')}</div></div>`
  $('#preview-import').onclick = () => ui.openImport()
  $('#open-catalog').onclick = () => ui.show('data')
  $('.material-tables').onclick = e => {
    const b = e.target.closest('[data-table-index]')
    if (!b) return
    picked.set(id, Number(b.dataset.tableIndex))
    ui.show('data')
  }
}

export function catalog(ui) {
  const {id, tables} = ui.info.snapshot
  $('#content').innerHTML = `<h1>数据目录</h1>
    <p class="lead">${esc(ui.name)} · ${tables.length} 张表 · 字段统计来自完整合成库，每张表最多展示 20 行样例。</p>
    <div class="toolbar catalog-toolbar"><div class="catalog-picker">
      <label>筛选<input id="table-filter" type="search" placeholder="表名或字段名" autocomplete="off"></label>
      <label><span id="table-matches"></span><select id="table-picker"></select></label>
    </div></div><div id="profile"></div>`
  const select = $('#table-picker'), search = $('#table-filter'), profile = $('#profile')
  async function pick() {
    if (!select.value) {
      profile.innerHTML = '<p class="muted">没有找到匹配的表。请换个关键词。</p>'
      return
    }
    const i = Number(select.value), t = tables[i]
    picked.set(id, i)
    const fields = t.columns.filter(c => !c.samples_suppressed)
    profile.innerHTML = `<div class="title"><h2>${esc(t.name)}</h2>${pill(fmt(t.row_count)+' 行')}</div>` +
      grid(fields.map(c => ({
        name:c.name+(c.primary_key?' · 主键':''), type:c.type||c.affinity,
        missing:fmt(c.null_count), distinct:fmt(c.distinct_count)
      })), [['name','字段'], ['type','类型'], ['missing','空值'], ['distinct','不同值']]) +
      '<h2>数据样例</h2><div id="sample-rows" aria-live="polite">正在读取…</div>'
    const output = profile.querySelector('#sample-rows')
    try {
      const rows = await ui.api('preview', {table:t.name, limit:20, offset:0})
      if (output.isConnected) output.innerHTML = grid(rows, fields.map(c => [c.name,c.name]))
    } catch (error) {
      if (output.isConnected) output.textContent = error.message
    }
  }
  function filter() {
    const term = search.value.trim().toLowerCase()
    const matches = tables.map((_,i) => i).filter(i =>
      [tables[i].name,...tables[i].columns.map(c=>c.name)].some(n=>n.toLowerCase().includes(term)))
    $('#table-matches').textContent = '选择数据表 · '+matches.length+' 张'
    select.disabled = !matches.length
    select.innerHTML = matches.map(i=>option(i,tables[i].name)).join('')
    if (matches.includes(picked.get(id))) select.value = String(picked.get(id))
    pick()
  }
  search.oninput = filter
  select.onchange = pick
  filter()
}

export function chat(ui) {
  const v = ui.info.draft || ui.info.latest || ui.info.active
  const {tables} = ui.info.snapshot
  const multi = readModel(ui.info,v).concepts.filter(c => c.names.length>1)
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
  $('#content').innerHTML = `<h1>问数示例</h1><p class="lead">${esc(ui.name)} · 点击问题查看合成数据和本体映射。演示版不调用模型。</p>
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
