// Xmermaid Live — retain the application's original CodeMirror model, render
// pipeline, exporter, menu items, zoom, navigation, and error controls.
const q=(root,s)=>root.querySelector(s)
const zh=()=>/^zh/i.test(document.documentElement.lang)
const icon=(d)=>{const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path')
  for(const [k,v]of Object.entries({viewBox:'0 0 24 24',width:18,height:18,fill:'none',stroke:'currentColor','stroke-width':'1.7','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))svg.setAttribute(k,v)
  path.setAttribute('d',d);svg.append(path);return svg}
// Use the app's real navigation buttons. No duplicate selection state, no
// global shortcut and no simulated list click (that would exit phone preview).
function previewControls(root) {
 const get=s=>q(root,s),panel=get('[data-panel="preview"]'),canvas=get('[data-preview-canvas]'),
  pager=get('.preview-navigation'),position=get('[data-preview-position]'),
  prev=get('[data-preview-previous]'),next=get('[data-preview-next]'),
  fit=get('[data-preview-fit]'),full=get('[data-preview-fullscreen]'),max=get('[data-preview-maximize]'),
  status=get('[data-preview-status]'),tools=get('[data-preview-controls]')
 if(![panel,canvas,pager,position,prev,next,fit,full,max,status,tools].every(Boolean))return
 // Distinct at 1x: a document inside a frame, two free arrows, and an
 // arrow *inside* the workspace. Both expanded modes also get exit glyphs.
 fit.replaceChildren(icon('M7 3H3v4m14-4h4v4M3 17v4h4m14-4v4h-4M8 7h8v10H8zM10.5 10.5h3M10.5 13.5h2'))
 full.replaceChildren(icon('M14 10l7-7m-7 0h7v7M10 14l-7 7m0-7v7h7'),
  icon('M21 3l-7 7m0-7v7h7M3 21l7-7m0 7v-7H3'))
 max.replaceChildren(icon('M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2zM8.5 15.5l7-7m-6 0h6v6'),
  icon('M8 8V4h13v12h-4M3 8h14v12H3z'))
 // Keep native localized aria-label/title pairs, including Exit and fallback.
 canvas.tabIndex=0
 canvas.setAttribute('role','group')
 canvas.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight')
 position.setAttribute('role','status')
 position.setAttribute('aria-atomic','true')
 pager.dir='ltr'
 tools.dir='ltr'
 for(const [control,key]of [[prev,'ArrowLeft'],[next,'ArrowRight']]){
   control.setAttribute('aria-keyshortcuts',key)
   control.addEventListener('click',e=>{
     // A button that becomes disabled must not drop keyboard focus to body.
     // Pointer navigation deliberately prevents focus transfer out of CodeMirror.
     if(root.querySelector('.cm-content:focus'))return
     if(e.detail>0||control.disabled)canvas.focus({preventScroll:true})
   })
 }
 const sync=()=>{
   if(status.title!==status.textContent)status.title=status.textContent
   const total=position.textContent.split('/')[1]?.trim()||'0'
   const digits=String(total.length)
   if(position.style.getPropertyValue('--digits')!==digits)position.style.setProperty('--digits',digits)
   const title=prev.getAttribute('aria-label')+' / '+next.getAttribute('aria-label')
   if(pager.getAttribute('aria-label')!==title)pager.setAttribute('aria-label',title)
 }
 const syncLabels=new MutationObserver(sync)
 for(const node of [status,position])syncLabels.observe(node,{childList:true})
 syncLabels.observe(prev,{attributes:true,attributeFilter:['aria-label']})
 sync()
 panel.addEventListener('keydown',event=>{
   if(event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||
      event.isComposing||event.keyCode===229||canvas.dataset.panning==='true')return
   const target=event.target
   if(document.activeElement!==target||target.isContentEditable||
     !(target===canvas||target===prev||target===next||
       (target instanceof HTMLButtonElement&&tools.contains(target))))return
   const control=event.key==='ArrowLeft'?prev:event.key==='ArrowRight'?next:null
   if(!control)return
   event.preventDefault()
   if(!control.disabled)control.click()
 })
}
function refine(root){
 if(!root||root.hasAttribute('data-focused'))return false
 const get=s=>q(root,s),toolbar=get('[data-toolbar]'),deck=get('[data-mobile-more]'),
  split=get('.diagram-panel'),source=get('[data-document-input]'),heading=get('.preview-panel > .panel-heading'),
  tools=get('[data-preview-controls]'),picker=get('[data-locale-select]'),
  topTheme=get('[data-mobile-theme]'),more=get('.mobile-more-options'),out=get('.export-menu'),
  style=get('[data-style-open]'),overview=get('[data-panel="list"] .panel-heading h2')
 if(![toolbar,deck,split,source,heading,tools,picker,topTheme,more,out,style,overview].every(Boolean))return false
 const mobile=matchMedia('(max-width: 1024px)')
 // Existing controls move; listeners and disabled states stay with the nodes.
 const button=(key,d)=>{
   const el=document.createElement('button')
   el.type='button';el.className='focus-'+key;el.append(icon(d));return el
 }
 const library=button('library','M3 5h18v14H3z M9 5v14 M6 9h.1 M6 12h.1')
 library.setAttribute('aria-expanded','false');split.id='live-diagrams';library.setAttribute('aria-controls',split.id)
 get('.brand').after(library)
 const open=button('open','M3 17V6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h7a2 2 0 0 1 2 2 M3 19l2-8h17l-2 8Z')
 const label=document.createElement('span')
 open.append(label);style.before(open);heading.append(tools)
 previewControls(root)
 const themeLabel=document.createElement('span');topTheme.append(themeLabel);more.prepend(topTheme,picker)
 const file=document.createElement('input')
 file.hidden=true;file.type='file';file.accept='.mmd,.mermaid,.md,.markdown,.txt'
 file.setAttribute('data-focus-file','')
 open.after(file)
 let serial=0
 const localized=()=>{
   const table={'zh-CN':'打开','zh-TW':'開啟',ja:'開く',ko:'열기',fr:'Ouvrir',de:'Öffnen',es:'Abrir',it:'Apri','pt-BR':'Abrir',ru:'Открыть',ar:'فتح'}
   label.textContent=table[document.documentElement.lang]||'Open'
   open.title=label.textContent+' · UTF-8'; open.setAttribute('aria-label',open.title)
   style.title=get('.toolbar-label').textContent;style.setAttribute('aria-label',style.title)
   library.title=overview.textContent; library.setAttribute('aria-label',library.title)
   themeLabel.textContent=topTheme.getAttribute('aria-label')
 }
 localized()
 picker.addEventListener('change',()=>queueMicrotask(localized))
 function setList(value,focus=false){
   library.setAttribute('aria-expanded',String(value))
   root.toggleAttribute('data-show-list',value)
   if(focus)(value?split.querySelector('[aria-current="true"],[data-diagram-item]')||split:library).focus()
 }
 library.addEventListener('click',()=>setList(!root.hasAttribute('data-show-list'),true))
 split.tabIndex=-1
 split.addEventListener('click',e=>{if(!mobile.matches&&e.target.closest('[data-diagram-item],[data-list-collapse]'))setList(false,true)})
 mobile.addEventListener('change',()=>{setList(false);deck.open=out.open=false})
 const closeOutside=e=>{
   if(!root.isConnected)return
   if(!split.contains(e.target)&&!library.contains(e.target))setList(false)
   for(const d of [out,deck])if(!d.contains(e.target))d.open=false
 }
 root.addEventListener('pointerdown',closeOutside)
 root.addEventListener('focusin',closeOutside)
 for(const d of [out,deck])d.addEventListener('toggle',()=>{
   if(d.open){(d===deck?out:deck).open=false;setList(false)}
 })
 out.addEventListener('click',e=>{if(e.target.closest('button:enabled')){out.open=false;q(out,'summary').focus()}})
 root.addEventListener('keydown',e=>{
   if(e.key!=='Escape')return
   if(root.hasAttribute('data-show-list'))setList(false,true)
   else for(const d of [out,deck])if(d.open){d.open=false;q(d,'summary').focus()}
 },true)
 // UTF-8 import writes through the existing document input, never the drawing.
 // Confirm replacement, and drop stale reads after a new request or edit.
 open.addEventListener('click',()=>{serial++;file.value='';file.click()})
 file.addEventListener('change',async()=>{
   const selected=file.files?.[0];if(!selected)return
   const token=++serial,before=source.value
   try{
    if(selected.size>2*1024*1024)throw Error('size')
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await selected.arrayBuffer())
    if(text.includes('\0')||!text.trim())throw Error('text')
    if(token!==serial||!root.isConnected)return
    if(before!==source.value){
      alert(zh()?'文档已修改，未覆盖。请重新打开。':'Document changed; nothing replaced. Open again.');return
    }
    if(before&&before!==text&&!confirm(zh()?'打开文件将替换当前文档。请先保留尚未保存的内容。':'Replace the current document? Save any unsaved changes first.'))return
    source.dispatchEvent(new CustomEvent('input',{bubbles:true,detail:{workspaceText:text}}))
    if(mobile.matches)get('[data-mobile-target="edit"]').click()
    get('[data-editor-tab="document"]').click()
    get('[data-document-editor] .cm-content')?.focus()
   }catch{
    if(token===serial)alert(zh()?'无法打开。请使用非空 UTF-8 文本，且不超过 2 MiB。':'Use non-empty UTF-8 text, up to 2 MiB.')
   }finally{if(serial===token)file.value=''}
 })
 root.setAttribute('data-focused','')
 // The app observes the real preview canvas for resize; no SVG mutation here.
 return true
}
if(!refine(document.querySelector('.app-shell'))){
 const mo=new MutationObserver(()=>{if(refine(document.querySelector('.app-shell')))mo.disconnect()})
 mo.observe(document.documentElement,{childList:true,subtree:true})
}
