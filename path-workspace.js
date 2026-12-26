import {esc,icon,option} from './ui.js'
import {clusters,comparisonPair,pathIndex,pathEvidence,routes} from './graph-logic.js'
import {drawMap} from './graph-map.js'

// Only presentation state, scoped to the exact in-memory ontology version.
const previous=new WeakMap()
const title=n=>n.label===n.table?n.table:n.label+' · '+n.table
const identity=p=>JSON.stringify(p.edges.map(e=>e.relation?.id||e.item.id))
const direction=(p,i)=>p.nodes[i].id===p.edges[i].from
function description(p,i){
  const e=p.edges[i]
  if(e.relation?.from_concept){
    const from=e.relation.from_table+'.'+e.left,to=e.relation.to_table+'.'+e.right
    return direction(p,i)?from+' → '+to:to+' ← '+from
  }
  return p.nodes[i].table+'.'+(direction(p,i)?e.left+' → ':e.right+' ← ')+
    p.nodes[i+1].table+'.'+(direction(p,i)?e.right:e.left)
}

function workspace(index,compare){
  const tables=[...index.nodes].sort((a,b)=>a.table.localeCompare(b.table,'zh-CN'))
    .map(n=>option(n.table,title(n))).join('')
  return '<div class="path-picker">'+
    '<label>起点表<select id="onto-from">'+tables+'</select></label>'+
    '<button id="onto-swap" title="交换起点和终点" aria-label="交换起点和终点">⇄</button>'+
    '<label>终点表<select id="onto-to">'+tables+'</select></label>'+
    '<label>搜索深度<select id="onto-depth">'+option(0,'优先短路径')+[4,6,8].map(d=>option(d,'最多 '+d+' 步')).join('')+'</select></label></div>'+
    '<div class="path-options"><label><input type="checkbox" id="onto-both">允许反向浏览</label>'+
    '<label '+(index.edges.every(e=>e.enabled)?'hidden':'')+'><input type="checkbox" id="onto-candidates">包含候选关系</label>'+
    '<button id="onto-reset">重置</button></div>'+
    '<div class="path-bench"><div class="path-nav"><div class="path-count" role="status"></div>'+
    '<div class="onto-results"></div></div><div class="path-main">'+
    '<div class="path-tools"><div role="group" aria-label="路径视图">'+
    '<button data-path-view="map">'+icon('graph')+'路径图</button>'+
    '<button data-path-view="evidence">'+icon('file')+'关联证据</button></div>'+
    (compare?'<button id="onto-compare" class="primary">核对口径'+icon('arrow')+'</button>':
      '<button id="onto-return">返回图谱</button>')+'</div>'+
    '<div class="path-empty" hidden></div>'+
    '<div class="path-figure"><div id="diagram" class="gx-canvas gx-route"></div>'+
    '<div class="gx-foot"><button id="gx-context">在全图高亮</button>'+
    '<div class="gx-zoom"><button id="gx-minus" aria-label="缩小">−</button><span id="gx-scale"></span>'+
    '<button id="gx-plus" aria-label="放大">＋</button><button id="gx-fit">复位</button></div></div>'+
    '<div id="gx-message" aria-live="polite"></div></div>'+
    '<div class="path-evidence" hidden><p></p><div class="path-rows"></div></div>'+
    '</div></div><p class="path-note"></p>'
}

function routeLabel(p,i,draft,shared){
  const candidate=p.edges.some(e=>!e.enabled)
  const conflict=p.edges.some(e=>e.item?.status==='blocked')
  const state=conflict?'已阻断':candidate?'含候选':draft?'草案预选':'已启用'
  const reverse=p.edges.some((_,n)=>!direction(p,n))
  const labels=p.edges.map(e=>e.label&&e.label!==e.left?e.label+' ('+e.left+')':e.left)
  const via=p.nodes.slice(1,-1).map(n=>n.label).join(' · ')
  return '<button type="button" data-path="'+i+'" title="'+esc(labels.join(' / '))+'">'+
    '<span><b>路径 '+(i+1)+'</b> · '+p.edges.length+' 步'+(reverse?' · 反向':'')+
      '<em'+(candidate?' class="pending"':'')+'>'+state+'</em></span>'+
    '<strong>'+esc((shared?'… / ':'')+labels.slice(shared).join(' / '))+'</strong>'+(via?'<small>经 '+esc(via)+'</small>':'')+'</button>'
}

export function mountPaths(host,version,{items,initial={},review,compare,close}){
  const index=pathIndex(version,items)
  const table=new Map(index.nodes.map(n=>[n.table,n]))
  if(!table.size){host.textContent='当前版本没有数据表。';return}
  const draft=version.status==='draft'
  host.innerHTML='<section class="path-workspace">'+workspace(index,compare)+'</section>'
  const find=s=>host.querySelector(s),pick=id=>find('#onto-'+id)
  const start=pick('from'),end=pick('to'),depth=pick('depth'),both=pick('both'),pending=pick('candidates')
  const list=find('.onto-results'),main=find('.path-main'),diagram=find('#diagram'),detail=find('.path-evidence')
  const groups=clusters(index)
  const first=index.edges.find(e=>e.enabled&&e.from!==e.to)||index.edges[0]
  let active,found,map,context=false,mode='map'
  const getPair=()=>active?comparisonPair(active,Number(depth.value)):
    {source:start.value,target:end.value,depth:depth.value==='4'?4:6,reason:'当前筛选下没有可查看的路径。'}
  function remember(){
    previous.set(version,{from:start.value,to:end.value,both:both.checked,pending:pending.checked,
      depth:depth.value,selected:active&&identity(active),mode})
  }
  function draw(){
    const view=context?{nodes:index.nodes,edges:index.edges.filter(e=>e.enabled||pending.checked),
      mode:'global',highlight:new Set(active.edges),stops:new Set(active.nodes.map(n=>n.id))}:
      {nodes:[...new Set(active.nodes)],edges:active.edges,mode:'route'}
    diagram.innerHTML='<svg class="gx-map" tabindex="0" aria-label="关联路径图，方向键平移，加减键缩放，数字 0 复位"></svg><div class="gx-tip" hidden></div>'
    let selected
    map=drawMap(diagram,{...view,groups},id=>{selected=id===selected?null:id;map.select(selected)},()=>{},
      scale=>find('#gx-scale').textContent=Math.round(scale*100)+'%')
    find('#gx-context').textContent=context?'只看路径':'在全图高亮'
    find('#gx-message').innerHTML=active.edges.map((e,i)=>'<div><span>'+String(i+1).padStart(2,'0')+'</span><code>'+
      esc(description(active,i))+'</code>'+(!e.enabled?'<strong>候选</strong>':'')+'</div>').join('')
  }
  function render(){
    map?.destroy()
    map=null
    const evidence=mode==='evidence'
    for(const b of list.children)b.setAttribute('aria-pressed',String(found.paths[b.dataset.path]===active))
    find('.path-count').textContent=(found.truncated?'仅展示 ':'找到 ')+found.paths.length+' 条路径'+
      (found.paths.length>1?' · 当前第 '+(found.paths.indexOf(active)+1)+' 条':'')
    for(const b of main.querySelectorAll('[data-path-view]')){
      b.setAttribute('aria-pressed',String(b.dataset.pathView===mode))
      b.disabled=!active
    }
    if(compare)pick('compare').disabled=start.value===end.value
    const empty=find('.path-empty')
    empty.hidden=!!active
    find('.path-figure').hidden=!active||evidence
    detail.hidden=!active||!evidence
    remember()
    if(!active){
      diagram.replaceChildren()
      find('#gx-message').replaceChildren()
      empty.textContent=found.truncated?'本次搜索达到计算上限，请缩小搜索范围。':
        start.value===end.value?'这张表没有符合条件的自关联。':
        '当前范围未找到路径。'+(!both.checked?'可交换起终点或允许反向浏览。':'')+
        (!pending.checked&&index.edges.some(e=>!e.enabled)?'也可查看候选关系。':'')
      return
    }
    if(!evidence){draw();return}
    const slot=find('.path-rows')
    detail.querySelector('p').textContent=review?'逐步检查字段和依据。只有手动勾选并生成草案，才会提交审核。':
      '当前为只读视图，显示所选版本的关联。'
    if(review)review(active.edges,slot)
    else slot.innerHTML=active.edges.map((e,i)=>'<p><b>'+esc(e.label)+'</b> · '+(e.enabled?'已启用':'候选')+
      '<br><code>'+esc(description(active,i))+'</code><br>'+esc(pathEvidence(e).evidence.join(' · '))+'</p>').join('')
  }
  function search(selected){
    const d=Number(depth.value)
    found=routes(index,table.get(start.value).id,table.get(end.value).id,pending.checked,
      {directed:!both.checked,depth:d,limit:30})
    active=found.paths.find(p=>identity(p)===selected)||found.paths[0]
    // Put the differing role first, especially when only one line fits.
    let shared=0
    while(found.paths.length>1&&found.paths.every(p=>p.edges.length>shared+1&&
      p.edges[shared]===found.paths[0].edges[shared]))shared++
    list.innerHTML=found.paths.map((p,i)=>routeLabel(p,i,draft,shared)).join('')
    list.scrollTop=0
    context=false
    find('.path-note').textContent=(d?'':'优先短路径会查找最短路线及多一至两步的备选路线。')+
      '最多展示 30 条。箭头按字段指向绘制，反向、候选或超过 6 步的路线只供浏览。'
    render()
    const current=list.querySelector('[aria-pressed=true]')
    if(current){list.scrollTop=current.offsetTop;list.scrollLeft=current.offsetLeft}
  }
  function setPair(pair){
    const a=table.get(pair.from),b=table.get(pair.to)
    const link=index.edges.find(e=>e.enabled&&(!a||a.id===e.from)&&(!b||b.id===e.to)&&e.from!==e.to)
    start.value=(a||index.byId.get((link||first)?.from)||index.nodes[0]).table
    end.value=(b||index.byId.get(link?.to)||index.nodes.find(n=>n.table!==start.value)||index.nodes[0]).table
    both.checked=Boolean(pair.both)
    pending.checked=pair.pending??(!index.edges.some(e=>e.enabled))
    depth.value=['4','6','8'].includes(String(pair.depth))?String(pair.depth):'0'
    mode=pair.mode||'map'
    search(pair.selected)
  }
  if(compare)pick('compare').onclick=()=>compare(getPair())
  if(close)pick('return').onclick=()=>{map?.destroy();close()}
  for(const input of [start,end,both,pending,depth])input.onchange=()=>search(
    input===start||input===end?null:active&&identity(active))
  pick('swap').onclick=()=>{
    const original=start.value
    start.value=end.value
    end.value=original
    search()
  }
  pick('reset').onclick=()=>setPair({})
  list.onclick=e=>{
    const b=e.target.closest('button')
    if(b){active=found.paths[b.dataset.path];render()}
  }
  for(const b of main.querySelectorAll('[data-path-view]'))b.onclick=()=>{mode=b.dataset.pathView;render()}
  find('#gx-context').onclick=()=>{context=!context;render()}
  for(const [id,factor] of [['minus',.8],['plus',1.25],['fit',0]])find('#gx-'+id).onclick=()=>map?.zoom(factor)
  setPair(initial.from||initial.to?initial:previous.get(version)||{})
  return {getPair,setPair,restore:()=>{if(mode==='evidence')render()},destroy:()=>map?.destroy()}
}
