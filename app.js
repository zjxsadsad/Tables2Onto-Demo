import {$,all,esc,fmt,icon,grid,request} from './ui.js'
import {mountTables,tableGraph,tableReview} from './tables2onto.js'
import {materials,catalog,chat} from './views.js'

const groups=[['modeling','graph','review'],['materials','data'],['models'],['chat']]
const narrow=matchMedia('(max-width:880px)')
let index, current, serial=0
const dialog=$('#scene-library'), uploader=$('#import-window')
const content=$('#content'), shell=$('#shell')
for(const node of all('[data-icon]'))node.innerHTML=icon(node.dataset.icon)

function sidebar(open){
  shell.classList.toggle('expanded',open&&narrow.matches)
  shell.classList.toggle('collapsed',!open&&!narrow.matches)
  $('#menu').setAttribute('aria-expanded',String(open))
  $('#workspace').inert=open&&narrow.matches
  if(open&&narrow.matches)$('#collapse').focus()
}
function closeMobile(){
  if(narrow.matches)sidebar(false)
}
narrow.addEventListener('change',()=>sidebar(!narrow.matches))
$('#collapse').onclick=()=>{sidebar(false);$('#menu').focus()}
$('#menu').onclick=()=>sidebar(true)
$('#backdrop').onclick=closeMobile
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!document.querySelector('dialog[open]'))closeMobile()
})
$('#projects-toggle').onclick=e=>{
  const list=$('#project-list')
  list.hidden=!list.hidden
  e.currentTarget.setAttribute('aria-expanded',String(!list.hidden))
}
$('#open-import').onclick=()=>uploader.showModal()
$('#import-close').onclick=()=>uploader.close()
$('#import-browse').onclick=()=>{uploader.close();go('materials')}
for(const event of ['drop','dragover'])document.addEventListener(event,e=>e.preventDefault())
for(const button of all('.import-modes button'))button.onclick=()=>{
  for(const b of all('.import-modes button'))b.setAttribute('aria-pressed',String(b===button))
  const add=button!==$('.import-modes button')
  $('#import-name').value=add?current?.name||'':''
  $('#import-label').firstChild.nodeValue=add?'当前项目':'项目名称'
}
$('#scene-close').onclick=()=>dialog.close()
$('#all-projects').onclick=$('#current-project').onclick=()=>{if(index)dialog.showModal()}
for(const item of [dialog,uploader])item.onclick=e=>{
  if(e.target!==item)return
  const r=item.getBoundingClientRect()
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)item.close()
}
function showMenu(){
  $('#project-list').innerHTML=index.demos.map(d=>{
    const active=d.key===current.key
    return '<div class="project-line '+(active?'is-current':'')+'"><button data-project="'+esc(d.key)+'"'+
      (active?' aria-current="true"':'')+'>'+icon(active?'folderOpen':'folder')+esc(d.name)+
      '<small>'+d.snapshot.table_count+' 张表</small></button></div>'
  }).join('')
  $('#scene-list').innerHTML=index.demos.map(d=>{
    const active=d.key===current.key
    return '<button class="scene-row" data-project="'+esc(d.key)+'"'+(active?' aria-current="true"':'')+'>'+
      '<span class="scene-icon">'+icon(d.icon)+'</span><span class="scene-label"><strong>'+esc(d.name)+
      '</strong><small>'+esc(d.description)+'</small></span><span class="scene-meta"><small>'+
      d.snapshot.table_count+' 张表</small><small>'+fmt(d.snapshot.row_count)+' 行</small></span>'+
      '<span class="scene-mark">'+(active?icon('tick'):'')+'</span></button>'
  }).join('')
  $('#current-project b').textContent=current.name
  $('#current-project').title=current.snapshot.table_count+' 张表 · '+fmt(current.snapshot.row_count)+' 行合成数据，点击切换项目'
}
function go(view,key=current?.key){
  if(!key)return
  const url=new URL(location.href)
  url.search='?project='+encodeURIComponent(key)
  url.hash=view
  if(url.href!==location.href)history.pushState(null,'',url)
  render()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-project],button[data-view]')
  if(!b)return
  if(b.dataset.project){
    dialog.close()
    go(current?.view==='models'?'modeling':current?.view||'modeling',b.dataset.project)
  }else go(b.dataset.view)
})
function models(){
  content.innerHTML='<section id="models"><div class="demo-title"><h1>模型管理</h1><span class="demo-badge">界面预览</span></div>'+
    '<div class="model-tabs module-tabs"><button aria-selected="true">本地模型</button><button aria-selected="false">云端模型</button></div>'+
    '<p id="models-notice">此页面展示模型配置方式。在线版不会连接模型，也不需要填写密钥。</p><div id="model-demo"></div></section>'
  for(const b of all('.model-tabs button'))b.onclick=()=>{
    for(const tab of all('.model-tabs button'))tab.setAttribute('aria-selected',String(tab===b))
    const local=b===$('.model-tabs button')
    const choices=local?[['Qwen3 4B','本地推理 · Ollama']]:[['DeepSeek','云端推理 · API'],['OpenAI','云端推理 · API']]
    $('#model-demo').innerHTML=choices.map(([label,line])=>'<div class="demo-row">'+icon('chip')+
      '<div><h3>'+label+'</h3><small>'+line+'</small></div><button disabled>'+(local?'检查连接':'配置模型')+'</button></div>').join('')
  }
  $('.model-tabs button').click()
}
async function review(ui,v){
  const record=await ui.api('review',{version_id:v.id})
  if(ui!==current)return
  content.innerHTML='<section id="demo-review"><div class="demo-title"><h1>版本审核</h1><button id="inspect">查看本体结构</button></div>'+
    '<p class="demo-info">'+esc(ui.name)+' · 草案 v'+v.number+' · 仅展示预置草案的核验结果</p>'+
    grid(record.checks.map(x=>({...x,result:x.passed?'通过':'待核对'})),
      [['name','核验项目'],['before','物理结构'],['after','逻辑本体'],['result','结果']])+
    '<div id="mappings"></div></section>'
  tableReview($('#mappings'),ui.info,v)
  $('#inspect').onclick=()=>go('modeling')
}
function failure(e){
  content.innerHTML='<h2>演示项目加载失败</h2><p class="lead">'+esc(e.message)+'</p><button id="again">重新加载</button>'
  $('#again').onclick=()=>location.reload()
}
async function render(){
  if(!index)return
  const token=++serial
  closeMobile()
  const key=new URLSearchParams(location.search).get('project')
  const d=index.demos.find(d=>d.key===key)||index.demos[0]
  const wanted=location.hash.slice(1), view=groups.flat().includes(wanted)?wanted:'modeling'
  const sid=d.snapshot_id
  const api=(action,data={})=>request(action,{...data,snapshot_id:sid})
  const ui=current={...d,sid,api,view,show:go,openImport:()=>uploader.showModal()}
  document.title=d.name+' · 问数工作台 · Tables2Onto 演示'
  showMenu()
  const group=groups.find(g=>g.includes(view))
  for(const b of all('#nav > button[data-view]'))b.classList.toggle('selected',group.includes(b.dataset.view))
  $('#module-nav').hidden=group.length===1
  for(const b of all('#module-nav button')){
    b.hidden=!group.includes(b.dataset.view)
    if(view===b.dataset.view)b.setAttribute('aria-current','page')
    else b.removeAttribute('aria-current')
  }
  $('#version').textContent='只读演示'
  $('#draft-tag').textContent=''
  content.innerHTML='<p class="lead">正在加载 '+esc(d.name)+'…</p>'
  $('#scroll').scrollTop=0
  try{
    // Keep the same snapshot object for the catalog and table-list selection.
    ui.info=d.info??=await api('overview')
    if(token!==serial)return
    const v=ui.info.draft=ui.info.latest
    $('#version').textContent='只读演示'
    $('#draft-tag').textContent='草案 v'+v.number
    content.replaceChildren()
    if(view==='modeling'){
      const panel=document.createElement('section')
      panel.id='modeling'
      content.append(panel)
      mountTables(panel,ui,v)
    }else if(view==='graph')await tableGraph(ui,v)
    else if(view==='review')await review(ui,v)
    else await ({materials,data:catalog,models,chat})[view](ui)
  }catch(e){if(token===serial)failure(e)}
}
window.addEventListener('popstate',render)
request('index').then(data=>{
  index=data
  for(const d of index.demos)d.snapshot=index.snapshots.find(s=>s.id===d.snapshot_id)
  return render()
}).catch(failure)
