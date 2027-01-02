const icons = {
  sidebar:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16',
  compose:'M12 4H6a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6m-11 3 4-1 8-8a2.1 2.1 0 0 0-3-3l-8 8Z',
  down:'m6 9 6 6 6-6',
  theme:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 0v18m3-17v16m3-14v12',
  trash:'M3 6h18M9 6V3h6v3M6 6l1 13a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-13M10 10v7m4-7v7',
  diagonal:'M6 18 18 6M7 6h11v11',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  folderOpen:'M3 17V6a2 2 0 0 1 2-2h5l2 3h6a2 2 0 0 1 2 2M3 18l2-6a2 2 0 0 1 2-1.5h13a1.5 1.5 0 0 1 1.4 2L19 19a2 2 0 0 1-2 1H5a2 2 0 0 1-2-2Z',
  more:'M5 12h.4M12 12h.4M19 12h.4',
  file:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h4',
  store:'M4 11v10h16V11M3 8l2-5h14l2 5v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM9 21v-6h6v6',
  flight:'m2 11 8-2 1-6q1-2 2 0l1 6 8 2v2l-8-1-.5 6 2.5 2v1l-4-1-4 1v-1l2.5-2-.5-6-8 1Z',
  book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14',
  receipt:'M5 3h14v18l-3-2-4 2-4-2-3 2zM9 8h6m-6 5h4',
  layers:'m3 7 9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
  plus:'M12 5v14M5 12h14',
  paperclip:'m20 11-8.8 8.8a5.4 5.4 0 0 1-7.6-7.6l9.6-9.6a3.6 3.6 0 1 1 5.1 5.1l-9.6 9.6a1.8 1.8 0 0 1-2.6-2.6l8.4-8.4',
  image:'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 17l6-6 5 5 3-3 4 4M16 7a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  chart:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
  edit:'M16 5l3 3M4 20l5-1L21 7a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15Z',
  close:'M6 6l12 12M18 6 6 18',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-3a2 2 0 0 1-1-2V6a2 2 0 0 1 2-2zM8 9h8M8 13h5',
  data:'M4 6c0-5 16-5 16 0s-16 5-16 0m0 0v12c0 5 16 5 16 0V6M4 12c0 5 16 5 16 0',
  graph:'M12 3a3 3 0 1 1 0 6 3 3 0 1 1 0-6M5 15a3 3 0 1 1 0 6 3 3 0 1 1 0-6m14 0a3 3 0 1 1 0 6 3 3 0 1 1 0-6M10 9l-4 6m8-6 4 6M8 18h8',
  branch:'M7 3v12m0 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm10-6a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm0 0c0 6-10 2-10 7',
  up:'M12 19V5m-6 6 6-6 6 6',
  upload:'M12 16V3m-5 5 5-5 5 5M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  menu:'M4 6h16M4 12h16M4 18h16',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  tick:'M4 12l5 5L20 6',
  table:'M3 4h18v16H3zM3 10h18M10 10v10',
  chip:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  refresh:'M20 10a8 8 0 0 0-13-4L4 9M4 4v5h5M4 14a8 8 0 0 0 13 4l3-3m0 5v-5h-5',
  cloud:'M6 18a4.5 4.5 0 0 1-.6-9A6.5 6.5 0 0 1 18 10a4 4 0 0 1 0 8Z',
  screen:'M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm7 13v3m-4 0h8',
  terminal:'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm2 5 3 3-3 3m6 0h4',
  filter:'M3 5h18M7 12h10m-7 7h4',
  adjust:'M3 7h3m4 0h11M3 17h11m4 0h3M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm8 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 16v-4h-1m1-4h.01',
  cube:'M12 2 3.5 7v10l8.5 5 8.5-5V7ZM3.5 7l8.5 5 8.5-5M12 12v10M8 4.5l8.5 5',
}
export function icon(name) {
  return '<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[name]+'"/></svg>'
}
export const $ = selector=>document.querySelector(selector)
export const all = selector=>Array.from(document.querySelectorAll(selector))
export const esc = text=>String(text??'').replace(/[&<>"']/g, ch=>({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch])
export const fmt = value=>new Intl.NumberFormat('zh-CN').format(value)
export const option = (value,name)=>'<option value="'+esc(value)+'">'+esc(name)+'</option>'
export const button = (id,title,cls='')=>'<button type="button" class="'+cls+'" id="'+id+'">'+esc(title)+'</button>'
export const pretty = obj=>'<pre>'+esc(JSON.stringify(obj,null,2))+'</pre>'
export const details = (title,body,open=false)=>'<details'+(open?' open':'')+'><summary>'+esc(title)+'</summary>'+body+'</details>'
export const pill = t=>'<span class="pill">'+esc(t)+'</span>'
export function grid(rows,columns) {
  if (!rows?.length) return '<p class="muted">没有可展示的记录</p>'
  const keys = columns || Object.keys(rows[0]).map(k=>[k,k])
  return '<div class="tablewrap"><table><thead><tr>'+
    keys.map(([,label])=>'<th>'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+keys.map(([key])=>{
      const value = row[key]
      const shown = value==null?'—':typeof value==='object'?JSON.stringify(value):String(value)
      return '<td>'+esc(shown)+'</td>'
    }).join('')+'</tr>').join('')+'</tbody></table></div>'
}
export {request} from './data.js'
let toast
export function notice(text) {
  clearTimeout(toast)
  $('#notice').textContent=text
  $('#notice').hidden=false
  toast=setTimeout(()=>$('#notice').hidden=true,5200)
}
export function bind(selector,event,handler) {
  for (const el of all(selector)) el.addEventListener(event,async e=>{
    try { await handler(e,el) } catch(error) {notice(error.message)}
  })
}
export const click = (selector,handler)=>bind(selector,'click',handler)

