import {esc,fmt,icon,option} from './ui.js'
import {buildIndex,clusters,neighborhood} from './graph-logic.js'
import {drawMap} from './graph-map.js'

const modes=[
  ['global','graph','全局图'],['local','search','局部图'],
  ['cluster','layers','业务聚类']
]
const text=n=>n.label===n.table?n.label:n.label+' · '+n.table
const count=g=>fmt(g.nodes.length)+' 个概念 · '+fmt(g.edges.length)+' 条关系'

function controls(schema,draft,back){
  const opts=[...schema.nodes].sort((a,b)=>a.table.localeCompare(b.table,'zh-CN'))
    .map(n=>option(n.id,text(n))).join('')
  const pending=schema.edges.filter(e=>!e.enabled).length
  const label=draft?'草案预选':'已启用'
  const tabs=modes.map(([id,img,name])=>'<button data-map-mode="'+id+'">'+icon(img)+name+'</button>').join('')
  return '<div class="gx-head"><div role="group" aria-label="图谱视图">'+tabs+'</div>'+
    '<span id="kg-count">'+count(schema)+'</span>'+(back?'<button id="gx-back">返回简图</button>':'')+'</div>'+
    '<div class="gx-bar">'+
      '<div class="gx-find" data-tools="global">'+icon('search')+
        '<input type="search" id="gx-search" autocomplete="off" placeholder="搜索表名或业务名" aria-label="搜索表名或业务名" aria-controls="gx-matches" aria-expanded="false">'+
        '<div id="gx-matches" hidden></div></div>'+
      '<div data-tools="local"><label>中心概念<select id="gx-center">'+opts+'</select></label>'+
        '<label>范围<select id="gx-hops">'+[1,2,3].map(i=>option(i,i+' 跳')).join('')+'</select></label></div>'+
      '<div data-tools="cluster"><label>分组<select id="gx-cluster"></select></label></div>'+
      '<div class="gx-actions"><label '+(pending?'':'hidden')+'><input id="gx-candidates" type="checkbox" checked>显示候选</label>'+
      '<button id="view-paths">关系列表</button></div></div>'+
    '<div id="diagram"></div>'+
    '<div class="gx-foot"><div class="gx-key"><span>'+label+'</span><span class="gx-dashed">候选</span></div>'+
    '<span id="gx-scope"></span><div class="gx-zoom">'+
    '<button id="gx-minus" aria-label="缩小">−</button><span id="gx-scale">100%</span><button id="gx-plus" aria-label="放大">＋</button>'+
    '<button id="gx-fit" title="恢复初始缩放和位置">重置</button></div></div>'+
    '<div id="gx-inspect" hidden></div>'
}

export function mountExplorer(host,schema,showFields,renderList,draft,back,openPaths) {
  host.innerHTML=controls(schema,draft,back)
  const el=id=>host.querySelector('#gx-'+id)
  const diagram=host.querySelector('#diagram'),pending=el('candidates')
  const listBtn=host.querySelector('#view-paths'),inspect=el('inspect')
  const index=buildIndex(schema),groups=clusters(index)
  const ranked=[...schema.nodes].sort((a,b)=>index.adjacent.get(b.id).length-index.adjacent.get(a.id).length)
  const first=ranked[0].id
  let mode='global',list=false,focus=null,view,map,include=true
  el('cluster').innerHTML=option('', '全部 '+groups.length+' 组')+
    groups.map((g,i)=>option(i,g.label+' · '+g.nodes.length+' 个概念')).join('')
  el('center').value=first
  const activeEdges=()=>include?index.edges:index.edges.filter(e=>e.enabled)
  function select(id,locate=false){
    focus=id
    const node=index.byId.get(id)
    if(mode==='global'&&!locate&&(!node||search.value!==text(node)))search.value=''
    const visible=view.edges.filter(e=>!id||e.from===id||e.to===id)
    if(list)renderList(diagram,view,id)
    else map?.select(id,locate)
    showFields(id,()=>select(null),visible)
    inspect.hidden=!id
    if(!node){inspect.replaceChildren();return}
    const name=esc(text(node))
    inspect.innerHTML='<span><b>'+name+'</b>　'+esc(node.sub)+' · 当前范围内 '+visible.length+' 条关联</span>'+
      '<div><button data-goto="local">查看局部</button><button data-goto="from">设为起点</button>'+
      '<button data-goto="to">设为终点</button><button data-goto="clear" aria-label="清除选择">'+icon('close')+'</button></div>'
  }
  function choose(id){
    select(id&&id!==focus?id:null)
  }
  function getView(){
    if(mode==='local')return neighborhood(index,el('center').value,Number(el('hops').value),include)
    if(mode==='cluster'&&el('cluster').value!==''){
      const nodes=groups[Number(el('cluster').value)].nodes
      const members=new Set(nodes.map(n=>n.id))
      return {nodes,edges:activeEdges().filter(e=>members.has(e.from)&&members.has(e.to))}
    }
    return {nodes:schema.nodes,edges:activeEdges()}
  }
  function render(preserveFocus=false){
    map?.destroy()
    map=null
    view=getView()
    focus=preserveFocus&&view.nodes.some(n=>n.id===focus)?focus:null
    const single=mode==='cluster'&&el('cluster').value!==''
    view={...view,mode,focus,groups:single?[groups[Number(el('cluster').value)]]:groups}
    pending.checked=include
    for(const b of host.querySelectorAll('[data-map-mode]'))b.setAttribute('aria-pressed',String(mode===b.dataset.mapMode))
    for(const row of host.querySelectorAll('[data-tools]'))row.hidden=row.dataset.tools!==mode
    host.querySelector('.gx-zoom').hidden=list||!view.nodes.length
    listBtn.textContent=list?'显示连线图':'关系列表'
    listBtn.disabled=!view.nodes.length
    host.querySelector('.gx-dashed').hidden=!view.edges.some(e=>!e.enabled)
    el('scope').textContent=mode==='global'&&include?'拖动画布，点击节点或名称查看详情':
      mode==='cluster'&&!single?(schema.nodes.some(n=>n.subject)?'同一目录可归入同组，连线仅表示外键':'点击组名查看组内关系，点击节点或名称查看详情'):count(view)
    if(list)el('scope').textContent=count(view)
    diagram.className=list?'kg-index':'gx-canvas'
    diagram.innerHTML=''
    if(!view.nodes.length){
      diagram.className='gx-empty'
      inspect.hidden=true
      showFields(null,null,[])
      return
    }
    if(!list){
      diagram.innerHTML='<svg class="gx-map" tabindex="0" aria-label="表关系图，方向键平移，加减键缩放，数字 0 重置"></svg>'+
        '<div class="gx-tip" hidden></div>'
      map=drawMap(diagram,view,choose,i=>{el('cluster').value=String(i);render()},
        scale=>el('scale').textContent=Math.round(scale*100)+'%')
    }
    select(focus)
  }
  function switchMode(next){
    if(next==='local'&&focus)el('center').value=focus
    if(next==='cluster')el('cluster').value=''
    mode=next
    list=false
    render()
  }
  for(const b of host.querySelectorAll('[data-map-mode]'))b.onclick=()=>switchMode(b.dataset.mapMode)
  if(back)el('back').onclick=back
  for(const key of ['center','hops','cluster'])el(key).onchange=()=>render()
  pending.onchange=()=>{include=pending.checked;render(!list)}
  listBtn.onclick=()=>{list=!list;render(true)}
  diagram.onclick=e=>{
    if(!list)return
    const b=e.target.closest('button')
    if(b)choose(b.dataset.endpoint||b.dataset.concept)
  }
  el('plus').onclick=()=>map?.zoom(1.25)
  el('minus').onclick=()=>map?.zoom(.8)
  el('fit').onclick=()=>{map?.zoom(0);select(null)}
  inspect.onclick=e=>{
    const action=e.target.closest('button')?.dataset.goto
    if(!action)return
    if(action==='clear'){select(null);return}
    if(action==='local'){switchMode('local');return}
    map?.destroy()
    openPaths({[action]:index.byId.get(focus).table})
  }
  const search=el('search'),matches=el('matches')
  function close(){matches.hidden=true;search.setAttribute('aria-expanded','false')}
  function match(){
    const term=search.value.trim().toLowerCase()
    if(!term){close();return}
    const exact=n=>n.table.toLowerCase()===term||n.label.toLowerCase()===term
    const results=ranked.filter(n=>text(n).toLowerCase().includes(term)).sort((a,b)=>Number(exact(b))-Number(exact(a)))
    matches.innerHTML=results.slice(0,12).map(n=>'<button data-result="'+esc(n.id)+'">'+esc(text(n))+'</button>').join('')||
      '<span>没有匹配的表</span>'
    matches.hidden=false
    search.setAttribute('aria-expanded','true')
  }
  function locate(b){
    if(!b)return
    const id=b.dataset.result
    search.value=text(index.byId.get(id))
    close()
    select(id,true)
    search.focus({preventScroll:true})
    close()
  }
  search.oninput=match
  search.onfocus=match
  matches.onclick=e=>locate(e.target.closest('button'))
  search.parentElement.onkeydown=e=>{
    if(e.key==='Escape'){close();return}
    if(e.key==='Enter'&&e.target===search){
      e.preventDefault();match();locate(matches.querySelector('button'))
    }
    if(['ArrowDown','ArrowUp'].includes(e.key)){
      e.preventDefault()
      const b=e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling
      if(e.target===search)matches.querySelector('button')?.focus()
      else (b||search).focus()
    }
  }
  search.parentElement.onfocusout=e=>{if(!search.parentElement.contains(e.relatedTarget))close()}
  render()
}
