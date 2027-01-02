import {modelView,services,setupRowMenus} from './model-view.js'

setupRowMenus()

// Fictional display state, kept only while this tab is open.
function sampleModels(){
  const localId='qwen3:4b-instruct-2507-q4_K_M'
  const examples=structuredClone(services)
  for(const target of ['deepseek','qwen','openai'])examples[target].configured=true
  return {
    local:{configured:true,online:true,model:localId,available:[localId,'deepseek-r1:8b'],
      quantization_level:'Q4_K_M'},
    default:{provider:'deepseek',model:examples.deepseek.models[0]},
    cloud:{configured:false},services:examples,keychain_available:true
  }
}

const examples=sampleModels()

export function models(ui){
  const view=modelView(examples)
  const {root,dialog}=view
  root.querySelector('.models-note').textContent='可以预览切换默认模型，刷新后恢复初始设置。所有配置均为示例，不连接模型，也不接收密钥。'
  root.addEventListener('click',event=>{
    const b=event.target.closest('button')
    if(!b||b.disabled)return
    const d=b.dataset
    if(d.provider)view.showTab('providers',d.provider)
    else if(d.manage){
      view.showTab('providers',d.manage)
      root.querySelector('[aria-pressed=true]').focus()
    }else if('clear' in d)view.clear()
    else if('toggle' in d)view.toggle(d.toggle)
    else if('select' in d || 'resetDefault' in d){
      const {target,model}=b.closest('.model-row').dataset
      if(!view.entry(target,model))return
      if(target==='local')examples.local.model=model
      examples.default='resetDefault' in d?null:{provider:target,model}
      view.draw()
      const row=root.querySelector('.model-row:has(.default-badge)')
      root.querySelector('#models-notice').textContent='演示默认模型已切换为 '+(examples.default?.model||examples.local.model)+'。刷新后恢复。'
      row?.querySelector('.more')?.focus({preventScroll:true})
    }else if('details' in d){
      const {target,model}=b.closest('.model-row').dataset
      view.showDetails(view.entry(target,model))
    }else if(services[d.config])view.configure(d.config)
    else if(d.config==='local')view.modal('Ollama · 连接设置',
      '<p>本地工作台通过 Ollama 读取已安装的模型。在线演示仅显示示例列表，不会检查你的设备。</p>')
    else if(d.config==='cloud')view.modal('OpenAI 兼容接口 · 连接设置',
      '<p>兼容接口的模型 ID、服务地址与密钥由工作台后端配置。在线演示未连接后端。</p>')
    else if('close' in d)dialog.close()
    else if(d.use==='assistant')ui.show('chat')
  })
}
