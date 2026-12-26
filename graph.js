import {esc} from './ui.js'
import {mountExplorer} from './graph-explorer.js'
import {concepts} from './graph-logic.js'
import {mountPaths} from './path-workspace.js'
function nodeButton(node,instance) {
  const key=instance?'data-record-node':'data-concept'
  return '<button '+key+'="'+esc(node.id)+'" aria-pressed="false" title="'+esc(node.label+' · '+node.sub)+'">'+
    '<b>'+esc(node.label)+'</b><small>'+esc(node.sub)+'</small></button>'
}

function paths(scene,graph,selected) {
  const names=new Map(graph.nodes.map(n=>[n.id,n.label]))
  const endpoint=id=>'<button data-endpoint="'+esc(id)+'">'+esc(names.get(id))+'</button>'
  scene.querySelector('.kg-paths').innerHTML=graph.edges
    .filter(e=>!selected||e.from===selected||e.to===selected)
    .map(e=>'<div class="kg-path">'+endpoint(e.from)+'<span class="'+(e.enabled?'':'candidate')+'">'+
      esc(e.label)+(e.enabled?'':' · 候选')+'</span>'+endpoint(e.to)+'</div>').join('')
}
function renderList(scene,view,id) {
  if(!scene.querySelector('.kg-nodes')){
    scene.innerHTML='<div class="kg-nodes">'+view.nodes.map(n=>nodeButton(n,false)).join('')+
      '</div><div class="kg-paths"></div>'
  }
  for(const b of scene.querySelectorAll('[data-concept]'))b.setAttribute('aria-pressed',String(b.dataset.concept===id))
  paths(scene,view,id)
}

export function mountGraph(host,ui,v,showFields){
  function openPaths(initial){
    showFields(null,null,[])
    mountPaths(host,v,{initial,close:()=>mountGraph(host,ui,v,showFields)})
  }
  mountExplorer(host,concepts(v),showFields,renderList,v.status==='draft',null,openPaths)
}
