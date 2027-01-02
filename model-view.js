import {$,bind,esc,icon,option} from './ui.js'
export const services={"deepseek": {"name": "DeepSeek", "models": ["deepseek-flash", "deepseek-v4-pro"]}, "qwen": {"name": "千问 · 北京", "models": ["qwen3.8-flash", "qwen3.7-plus", "qwen4-max", "qwen-plus"]}, "qwen-intl": {"name": "千问 · 新加坡", "models": ["qwen3.8-flash", "qwen3.7-plus", "qwen4-max", "qwen-plus"]}, "openai": {"name": "OpenAI", "models": ["gpt-5.4-mini", "gpt-5.6-luna", "gpt-5.6-sol", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.3-astra"]}, "gemini": {"name": "Google Gemini", "models": ["gemini-4-neon", "gemini-4-carbon"]}}
let menuId=0
export function rowMenu(label,action){
  const id='row-menu-'+(++menuId)
  return '<button type="button" class="icon-btn more" popovertarget="'+id+'" aria-haspopup="menu" '+
    'aria-label="'+esc(label)+'" aria-expanded="false">'+icon('more')+'</button>'+
    '<div popover id="'+id+'" role="menu" aria-label="'+esc(label)+'" class="row-menu">'+action+'</div>'
}

export function setupRowMenus(){
  const opened=()=>$('.row-menu:popover-open')
  document.addEventListener('beforetoggle',event=>{
    const menu=event.target
    if(!menu.matches('.row-menu'))return
    const trigger=menu.previousElementSibling
    trigger.setAttribute('aria-expanded',String(event.newState==='open'))
    if(event.newState!=='open')return
    const rect=trigger.getBoundingClientRect()
    menu.style.setProperty('--anchor-x',Math.round(rect.left)+'px')
    const above=innerHeight-rect.bottom<Math.min(rect.top,menu.childElementCount*44+16)
    menu.style.top=above?'auto':Math.round(rect.bottom+3)+'px'
    menu.style.bottom=above?Math.round(innerHeight-rect.top+3)+'px':'auto'
  },true)
  document.addEventListener('click',event=>event.target.closest('.row-menu')?.hidePopover(),true)
  document.addEventListener('scroll',event=>{
    const menu=opened()
    if(menu&&event.target.contains(menu))menu.hidePopover()
  },true)
  window.addEventListener('resize',()=>opened()?.hidePopover())
  bind('body','keydown',event=>{
    if(event.key==='ArrowDown'&&event.target.matches('.more')){
      event.preventDefault()
      event.target.nextElementSibling.showPopover()
    }
    if(event.key==='Tab'&&event.target.closest('.row-menu'))opened()?.hidePopover()
  })
}
const line=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>'
const connected=local=>Boolean(local?.configured&&local.online===true&&installed(local))

function installed(service) {
  const names=service.available||[]
  return [service.model,service.model+':latest'].find(name=>names.includes(name))||''
}

function providerMap(models){
  const providers={local:{...models.local,name:'Ollama',location:'本地',icon:'terminal'}}
  for(const [id,service] of Object.entries(models.services||{})){
    providers[id]={...service,location:'云端',icon:'cloud'}
  }
  providers.cloud={...models.cloud,name:'OpenAI 兼容接口',location:'云端',icon:'cloud'}
  return providers
}
function describe(id){
  const name=id.split('/').pop()
  const qwen=name.match(/^qwen([\d.]*)(?:[-:]([\d.]+b|plus|max|turbo)(?:-|:|$)|$)/i)
  const deepseek=name.match(/^deepseek(?:[-:]([a-z0-9.]+))?(?::([\d.]+b))?(?:-|:|$)/i)
  const pretty=part=>!part?'':/^\d|^[rv]\d/i.test(part)?part.toUpperCase():
    part[0].toUpperCase()+part.slice(1)
  if(qwen)return ['Qwen'+qwen[1],pretty(qwen[2])].filter(Boolean).join(' ')
  if(deepseek)return ['DeepSeek',pretty(deepseek[1]),pretty(deepseek[2])].filter(Boolean).join(' ')
  return name
}
function modelIcon(id){
  const name=id.split('/').pop()
  if(/^qwen/i.test(name))return '<svg aria-hidden="true" viewBox="-18 -18 36 36" fill="currentColor">'+
    [0,120,240].map(n=>'<path transform="rotate('+n+')" d="M0-16 14-8 14-2 0-10-9-5-9 0-14-3-14-8ZM0-5l4 2.3-4 2.4-4-2.4Z"/>').join('')+'</svg>'
  if(/^deepseek/i.test(name))return '<svg aria-hidden="true" viewBox="0 0 40 36" fill="currentColor">'+
    '<path d="M2 16q2-1 6 0 5-10 16-2l5 4q2-5 0-9 4-1 6 3l4-1q0 6-6 7Q28 33 12 27 4 24 2 16Z"/>'+
    '<path d="M7 21q6 5 14 1l-5-5" fill="none" stroke="var(--paper)" stroke-width="1.6"/>'+
    '<circle cx="11" cy="18" r="1.2" fill="var(--paper)"/></svg>'
  return icon('cube')
}
function modelList(models,hidden){
  const selected=installed(models.local)
  const preferred=models.default
  const entries=[]
  for(const [target,service] of Object.entries(providerMap(models))){
    const ids=target==='local'?service.available:service.configured?service.models||[service.model]:[]
    for(const id of ids){
      const current=target==='local'&&id===selected
      const isDefault=preferred&&preferred.provider!=='local'?
        target===preferred.provider&&id===preferred.model:current
      const key=target+'/'+id
      const name=target==='local'?describe(id):id
      entries.push({target,service,id,key,current,isDefault,name,visible:current||isDefault||!hidden.has(key)})
    }
  }
  return entries
}
function identity(m,compact=false){
  const badge=m.isDefault?'<span class="default-badge">'+icon('tick')+'默认</span>':
    m.target!=='local'?'<span class="test-badge">云端</span>':''
  return '<div class="model-identity" title="'+esc(m.id)+'">'+(compact?icon('cube'):modelIcon(m.id))+
    '<div><strong><span class="truncate">'+esc(m.name)+'</span>'+badge+'</strong>'+
    (m.name!==m.id?'<code class="truncate">'+esc(m.id)+'</code>':'')+'</div></div>'
}
function modelRow(m){
  const {target,current,id}=m
  const p=m.service
  const item=(attr,glyph,label)=>'<button role="menuitem" '+attr+'>'+icon(glyph)+label+'</button>'
  const actions=(!m.isDefault?item('data-select="'+esc(id)+'"','tick','设为默认模型'):
    target!=='local'?item('data-reset-default','refresh','恢复本机默认'):'')+
    item('data-use="assistant"','chat','查看问数示例')+
    (current||target!=='local'?item('disabled title="仅本地工作台可用" data-test="'+target+'"','refresh','测试连接'):'')+
    item('data-details','info','模型详情')+item('data-manage="'+target+'"','adjust','管理服务商')
  return '<div class="model-grid model-row" data-target="'+target+'" data-model="'+esc(id)+'">'+
    identity(m)+'<span class="model-provider-name">'+p.name+'</span><span class="model-location">'+
    icon(target==='local'?'screen':'cloud')+p.location+'</span>'+
    '<div class="model-row-actions">'+rowMenu('模型操作 · '+id,actions)+'</div></div>'
}

function providerPane(target,service,entries){
  const local=target==='local'
  const preferred=entries.find(m=>m.isDefault)||entries.find(m=>m.current)||entries.find(m=>m.visible)
  const ready=local?connected(service):service.configured
  const state=!service.configured?'未配置':!local?'示例配置':service.online===false?'未连接':
    service.online==null?'待检查':ready?'示例配置':'未找到默认模型'
  const note=local?!ready&&service.message:target==='cloud'?'服务端配置':
    service.configured?(service.storage==='keychain'?'macOS 钥匙串':'仅本次运行'):'使用 API Key 接入'
  const rows=!ready&&service.models?service.models.map(id=>
    '<div class="provider-model">'+identity({id,name:id,target},true)+'</div>').join(''):entries.map(m=>{
    const help=m.isDefault?'默认模型始终显示':m.current?'本机备用模型始终显示':'在可用模型中显示 '+m.id
    return '<div class="provider-model">'+identity(m,true)+
      '<button role="switch" class="model-toggle" data-toggle="'+esc(m.id)+'" aria-checked="'+m.visible+'" '+
      'aria-label="'+esc(help)+'" title="'+esc(help)+'" '+(m.current||m.isDefault?'disabled':'')+'></button></div>'
  }).join('')
  return '<section class="provider-pane" id="provider-'+target+'"><div class="model-pair provider-head">'+
    '<div><h2>'+esc(service.name)+'</h2><div class="provider-status">'+
    (ready?icon('tick'):'')+'<span class="state-label">'+state+'</span>'+
    (note?'<span>'+esc(note)+'</span>':'')+'</div></div>'+
    '<button class="connection-guide" data-config="'+target+'">'+icon('adjust')+'连接设置</button></div>'+
    '<div class="model-pair provider-title"><h3>模型列表<small>'+(service.models&&!ready?'配置后可选择':
      '已显示 '+entries.filter(m=>m.visible).length+' 个')+'</small></h3>'+
    '<button disabled title="仅本地工作台可用" id="check-models" class="model-link">'+icon('refresh')+(local?'同步模型':'刷新配置')+'</button></div>'+
    (rows||'<div class="model-empty">'+(local?'暂无可列出的本地模型':'尚未配置云端模型')+
      '<button class="model-link" data-config="'+target+'">设置连接 '+icon('arrow')+'</button></div>')+
    (ready?'<div class="provider-actions"><button disabled title="仅本地工作台可用" data-test="'+target+'">测试连接</button>'+
      (preferred?'<button data-use="assistant" class="primary">查看问数示例 '+icon('arrow')+'</button>':'')+
      '</div>':'')+'<div id="probe-'+target+'" class="probe" role="status"></div></section>'
}

export function modelView(catalogState){
  const heading=document.createElement('div')
  heading.className='models-heading'
  heading.innerHTML='<div class="module-tabs model-tabs" role="tablist" aria-label="模型管理">'+
    ['models','providers'].map((id,i)=>'<button role="tab" data-tab="'+id+'" id="tab-'+id+
      '" aria-controls="model-panel">'+['可用模型','服务商'][i]+'<span></span></button>').join('')+'</div>'+
    '<button id="add-provider" class="primary" aria-haspopup="dialog">'+icon('plus')+'接入服务商</button>'
  $('#version').before(heading)
  const root=document.createElement('div')
  root.id='models'
  root.innerHTML='<div id="models-notice" role="status"></div><div id="model-panel" role="tabpanel"></div>'+
    '<p class="models-note"></p><dialog class="compact-dialog" aria-labelledby="model-dialog-title"></dialog>'
  $('#content').append(root)
  const find=selector=>root.querySelector(selector)
  const status=find('#models-notice'),panel=find('#model-panel'),dialog=find('dialog')
  let tab='models',provider='local',query='',filter='',busy=false
  let entries=[],visible=[],providers={}
  const hidden=new Set()
  function modal(title,content){
    dialog.innerHTML='<div class="model-pair"><h2 id="model-dialog-title">'+esc(title)+'</h2>'+
      '<button class="icon-btn" data-close aria-label="关闭">'+icon('close')+'</button></div>'+content
    if(!dialog.open)dialog.showModal()
    else find('[data-close]').focus()
  }
  function showDetails(m){
    const p=m.service,s=p
    let info=line('模型 ID',m.id)+line('服务商',p.name)+line('运行位置',p.location)
    if(m.current){
      if(s.parameter_size)info+=line('参数量',s.parameter_size)
      if(s.quantization_level)info+=line('量化',s.quantization_level)
      if(s.size_bytes)info+=line('大小',(s.size_bytes/1e9).toFixed(1)+' GB')
    }
    const note=m.isDefault?'这是演示列表中的默认模型，在线版不调用模型。':'可在列表中预览切换默认模型的效果。'
    modal(m.name,'<dl>'+info+'</dl><p>'+note+
      (m.target==='local'?'':'仅本地工作台可调用此模型。在线版不发送问题。')+'</p>')
  }
  function updateRows(){
    const q=query.trim().toLowerCase()
    const match=visible.filter(m=>(!filter||m.target===filter)&&
      [m.name,m.id,providers[m.target].name].some(v=>v.toLowerCase().includes(q)))
    find('#visible-model-count').textContent='共 '+match.length+' 个模型'
    let empty='未找到匹配的模型'
    if(!q&&!filter)empty=entries.length?'模型列表已隐藏':'暂无可用模型'
    const action=q||filter?'<button class="model-link" data-clear>清除筛选</button>':
      '<button class="model-link" data-manage="local">管理服务商 '+icon('arrow')+'</button>'
    find('#model-rows').innerHTML=match.map(modelRow).join('')||
      '<div class="model-empty">'+empty+action+'</div>'
  }
  function drawModels(){
    panel.innerHTML='<div class="model-tools"><label class="model-search">'+icon('search')+
      '<input type="search" id="model-search" placeholder="搜索模型或 ID" aria-label="搜索模型名称或 ID"></label>'+
      '<label class="provider-filter">'+icon('filter')+'<select id="provider-filter" aria-label="筛选服务商">'+
      option('','全部服务商')+Object.entries(providers).map(([key,p])=>option(key,p.name)).join('')+
      '</select>'+icon('down')+'</label><span id="visible-model-count"></span>'+
      '<button class="icon-btn" disabled title="仅本地工作台可用" id="check-models" aria-label="刷新状态">'+icon('refresh')+'</button></div>'+
      '<div class="model-grid model-columns"><span>模型</span><span>服务商</span><span>运行位置</span><span>操作</span></div>'+
      '<div id="model-rows"></div>'
    const search=find('#model-search'),select=find('#provider-filter')
    search.value=query
    select.value=filter
    search.oninput=()=>{query=search.value;updateRows()}
    select.onchange=()=>{filter=select.value;updateRows()}
    updateRows()
  }
  function drawProviders(){
    const services=['本地','云端'].map(group=>'<div><h3>'+group+'</h3>'+
      Object.entries(providers).filter(([,p])=>p.location===group).map(([target,p])=>{
        const count=visible.filter(m=>m.target===target).length
        return '<button data-provider="'+target+'" aria-pressed="'+(target===provider)+
          '">'+icon(p.icon)+'<span>'+esc(p.name)+'</span><small>'+count+'</small></button>'
      }).join('')+'</div>').join('')
    panel.innerHTML='<div id="providers"><div class="provider-list">'+services+'</div>'+
      providerPane(provider,providers[provider],entries.filter(m=>m.target===provider))+'</div>'
  }
  function draw(){
    providers=providerMap(catalogState)
    entries=modelList(catalogState,hidden)
    visible=entries.filter(m=>m.visible)
    for(const b of heading.querySelectorAll('[data-tab]')){
      const selected=b.dataset.tab===tab
      b.setAttribute('aria-selected',String(selected))
      b.tabIndex=selected?0:-1
      b.querySelector('span').textContent=b.dataset.tab==='models'?visible.length:Object.keys(providers).length
    }
    panel.setAttribute('aria-labelledby','tab-'+tab)
    if(tab==='models')drawModels()
    else drawProviders()
  }
  function showTab(next,target=provider){
    tab=next
    provider=target
    status.textContent=''
    draw()
  }
  function toggle(id){
    const m=entries.find(m=>m.target===provider&&m.id===id)
    if(!m||m.current||m.isDefault)return
    if(m.visible)hidden.add(m.key)
    else hidden.delete(m.key)
    draw()
    Array.from(root.querySelectorAll('[data-toggle]')).find(b=>b.dataset.toggle===id)?.focus()
  }
  function configure(target){
    const services=catalogState.services
    if(!services)return modal('接入服务商','<p>请重启问数工作台以启用新版服务商接口。</p>')
    modal('接入服务商',
      '<fieldset class="cloud-fields"><label>服务商<select id="cloud-provider">'+
      Object.entries(services).map(([id,s])=>option(id,s.name+(s.configured?' · 示例配置':''))).join('')+
      '</select></label><label>API Key<input id="cloud-key" type="text" disabled maxlength="1024" '+
      'autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="cloud-tip"></label>'+
      '<small id="cloud-tip"></small><label>模型<select id="cloud-model"></select></label>'+
      '<label hidden>模型 ID<input id="cloud-model-id" maxlength="192" autocomplete="off" '+
      'autocapitalize="off" spellcheck="false" placeholder="填写服务商提供的完整模型 ID"></label>'+
      '<label>密钥保存方式<select id="cloud-storage">'+option('memory','仅本次运行，退出工作台服务后清除')+
      (catalogState.keychain_available?option('keychain','存入本机 macOS 钥匙串'):'')+'</select></label>'+
      '<small>仅预览接入流程。演示版不连接服务商，也不保存任何配置。</small>'+
      '<div role="status" id="cloud-result"></div><div class="cloud-actions">'+
      '<button disabled title="仅本地工作台可用" id="cloud-remove" class="model-link">移除配置</button><div class="spacer"></div>'+
      '<button disabled title="仅本地工作台可用" id="cloud-test">测试连接</button><button disabled title="仅本地工作台可用" id="cloud-save">保存</button>'+
      '<button class="primary" disabled title="仅本地工作台可用" id="cloud-use">保存并使用</button>'+
      '</div></fieldset>')
    const select=find('#cloud-provider'),key=find('#cloud-key')
    const models=find('#cloud-model'),custom=find('#cloud-model-id')
    models.onchange=()=>{
      custom.parentElement.hidden=!!models.value
      custom.disabled=!!models.value
      if(!models.value)custom.focus()
    }
    function update(){
      const s=services[select.value]
      key.value=''
      key.placeholder='演示版不接收密钥'
      find('#cloud-tip').textContent=select.value.startsWith('qwen')?
        '请使用与所选地域匹配的阿里云百炼密钥。':'同一密钥可用于该服务商下已获权限的模型。'
      models.innerHTML=s.models.map(id=>option(id,id)).join('')+
        (s.custom_model_ids?option('','手动输入模型 ID…'):'')
      custom.value=''
      models.onchange()
      find('#cloud-storage').value=s.storage||'memory'
      find('#cloud-remove').hidden=!s.configured
      find('#cloud-result').textContent=''
    }
    if(target)select.value=target
    select.onchange=update
    update()
    select.focus()
  }
  dialog.addEventListener('close',()=>{if(!dialog.open)dialog.replaceChildren()})
  heading.querySelector('.model-tabs').addEventListener('keydown',event=>{
    if(busy||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
    event.preventDefault()
    showTab(({Home:'models',End:'providers'})[event.key]||(tab==='models'?'providers':'models'))
    heading.querySelector('[aria-selected=true]').focus()
  })
  heading.addEventListener('click',event=>{
    const b=event.target.closest('button')
    if(!b||busy)return
    if(b.id==='add-provider')configure()
    else if(b.dataset.tab!==tab)showTab(b.dataset.tab)
  })
  draw()
  return {root,dialog,draw,showTab,toggle,showDetails,modal,configure,
    entry:(target,id)=>entries.find(m=>m.target===target&&m.id===id),
    clear(){query=filter='';drawModels();find('#model-search').focus()}}
}
