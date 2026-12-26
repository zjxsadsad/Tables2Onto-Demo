// Set the palette before painting, including when launched from Finder.
;(() => {
  const root=document.documentElement
  const key='wenqa.appearance'
  function preference(){
    try{return localStorage.getItem(key)}catch{return null}
  }
  let choice=preference()
  function apply(){
    const hour=new Date().getHours()
    const auto=choice!=='dark'&&choice!=='light'
    root.dataset.appearance=auto?'auto':choice
    root.dataset.theme=auto?(hour>=7&&hour<19?'light':'dark'):choice
    const picker=document.getElementById('appearance')
    if(picker)picker.value=root.dataset.appearance
  }
  apply()
  document.addEventListener('DOMContentLoaded',()=>{
    apply()
    document.getElementById('appearance').addEventListener('change',event=>{
      choice=event.target.value
      try{localStorage.setItem(key,choice)}catch{}
      apply()
    })
  })
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null){choice=preference();apply()}
  })
  window.addEventListener('pageshow',apply)
  document.addEventListener('visibilitychange',apply)
  setInterval(apply,30000)
})()
