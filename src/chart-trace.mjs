// Live's truthful provenance is (document snapshot, selected source span,
// renderer request), never chart type, heading, mutable text, or id alone.
const owners = new WeakMap()
const normalized = value => value.replace(/\r\n?/g, '\n')
const languages = {
  'zh-CN': ['图','第 {n} 行','从第 {n} 行起','定位到源码','语法错误','不支持的图表','不支持的语法','渲染失败','提示','文档','查看详情'],
  'zh-TW': ['圖','第 {n} 行','從第 {n} 行起','定位到原始碼','語法錯誤','不支援的圖表','不支援的語法','繪製失敗','提示','文件','檢視詳細資料'],
  en: ['Diagram','Line {n}','Starts at line {n}','Show source','Syntax error','Unsupported diagram','Unsupported syntax','Render failed','Notice','Document','Details'],
  fr: ['Diagramme','Ligne {n}','Dès la ligne {n}','Source','Erreur de syntaxe','Diagramme non pris en charge','Syntaxe non prise en charge','Échec du rendu','Avertissement','Document','Détails'],
  es: ['Diagrama','Línea {n}','Desde línea {n}','Ver origen','Error de sintaxis','Diagrama no compatible','Sintaxis no compatible','Error de renderizado','Aviso','Documento','Detalles'],
  de: ['Diagramm','Zeile {n}','Ab Zeile {n}','Quelltext zeigen','Syntaxfehler','Typ nicht unterstützt','Syntax nicht unterstützt','Renderfehler','Hinweis','Dokument','Details'],
  it: ['Diagramma','Riga {n}','Da riga {n}','Mostra sorgente','Errore di sintassi','Diagramma non supportato','Sintassi non supportata','Rendering non riuscito','Avviso','Documento','Dettagli'],
  'pt-BR': ['Diagrama','Linha {n}','Da linha {n}','Ver código','Erro de sintaxe','Diagrama não compatível','Sintaxe não compatível','Erro de renderização','Aviso','Documento','Detalhes'],
  ru: ['Схема','Строка {n}','Со строки {n}','Перейти к коду','Ошибка синтаксиса','Неизвестный тип','Синтаксис не поддержан','Ошибка просмотра','Подсказка','Документ','Подробнее'],
  ja: ['図','{n} 行目','{n} 行目から','ソースを表示','構文エラー','図は未対応','構文は未対応','描画エラー','注意','文書','詳細'],
  ko: ['도표','{n}행','{n}행부터','소스 표시','구문 오류','지원되지 않는 도표','지원되지 않는 구문','렌더링 오류','안내','문서','자세히'],
  ar: ['مخطط','السطر {n}','من السطر {n}','إظهار المصدر','خطأ في بناء الجملة','مخطط غير مدعوم','تركيب غير مدعوم','فشل العرض','تنبيه','المستند','التفاصيل'],
}

// LastSuccessfulSvg belongs to one immutable document and selection only.
// Keep it during same-chart style changes, never carry A into B's failed view.
export function ownedFrame(next, state) {
  if (!next.svg) return next
  const record = state.document.diagrams[state.selectedIndex]
  if (next.status === 'ready' && record && next.source === record.source) {
    owners.set(next.svg, {document:state.document, record})
    return next
  }
  const saved = owners.get(next.svg)
  return saved && saved.document === state.document && saved.record === record
    ? next : {...next, svg:null}
}

// Transfer a visual fallback only after a verified in-place fence edit.
// No rendering result or export provenance is transferred.
export function adoptEditedSurface(svg, previous, state) {
  const owner = svg && owners.get(svg)
  const current = state.document.diagrams[state.selectedIndex]
  if (!owner || !current || owner.document !== previous.document ||
      owner.record !== previous.document.diagrams[previous.selectedIndex]) return
  owners.set(svg, { document:state.document, record:current })
}

const privateAddress = /(?:[a-z][a-z0-9+.-]*:\/\/|data:|blob:|file:|\/\/[a-z0-9.-]+\.[a-z])/i

// Resolve only an explicit renderer range. Without it select the full source,
// NOT an inferred error line from a lexer message, a block name or a heading.
function resolve(state, record, range, view) {
  if (!record) return null
  const {startOffset:a, endOffset:b, startLine} = record.range
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 0 || b <= a || b > state.text.length) return null
  // SDK ranges may end *between* CR and LF at a closing fence. Do not
  // insert a synthetic newline into CodeMirror's normalized document.
  const end = state.text[b-1] === '\r' && state.text[b] === '\n' ? b-1 : b
  const source = normalized(record.source), raw = normalized(state.text.slice(a,end))
  const doc = view.state.doc
  if (!Number.isSafeInteger(startLine) || startLine < 1 || startLine > doc.lines) return null
  const cr = state.text.includes('\r')
  const from = cr ? normalized(state.text.slice(0,a)).length : a
  const to = from + raw.length
  if (to > doc.length || doc.lineAt(from).number !== startLine || doc.sliceString(from,to) !== raw) return null
  // Markdown > prefixes may be removed during extraction; that does not make
  // indices in normalized source reliable. Jump to the captured span instead.
  if (source !== raw && source !== raw.trim()) return {from,to,line:startLine,exact:false}
  const sourceStart = source === raw ? from : from+raw.length-raw.trimStart().length
  const sourceEnd = sourceStart + source.length, row=doc.lineAt(sourceStart).number
  if (doc.sliceString(sourceStart,sourceEnd)!==source) return null
  const fallback = {from:sourceStart,to:sourceEnd,line:row,exact:false}
  if (!range) return fallback
  const {startLine:lo,endLine:hi} = range
  const last = source.endsWith('\n') ? source.split('\n').length - 1 : source.split('\n').length
  if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || lo < 1 || hi < lo || hi > last || row+hi-1 > doc.lines) return fallback
  const line = row + lo - 1
  const anchor = Math.max(sourceStart,doc.line(line).from), head = Math.min(sourceEnd,doc.line(row+hi-1).to)
  if (anchor > head) return fallback
  return {from:anchor,to:head,line,exact:true}
}

export function traceDiagnostics(root, bar, state, snap, view, t, fresh) {
  const shell = root.querySelector('.app-shell') || root
  const record = state.document.diagrams[state.selectedIndex]
  const words = languages[document.documentElement.lang] || languages.en
  const original = [...bar.children]
  const terminal = snap.status === 'ready' || snap.status === 'error'
  const valid = terminal && record && snap.source === record.source
  const documentIssues = state.document.diagnostics || []
  bar.dataset.renderPath=!valid?'idle':snap.status==='ready'?'native':'error'
  if (!valid) {
    // Support is a property of the current source, not of an older render.
    // Retain its copy action while rendering, but no stale engine messages.
    if (snap.status === 'rendering' && record && snap.source === record.source) {
      const recovery = original.find(n => n.hasAttribute('data-capability-recovery'))
      if (recovery) { bar.replaceChildren(recovery); return }
    }
    bar.replaceChildren()
    if (snap.status === 'idle' && documentIssues.length) showDocumentIssue()
    return
  }
  const hint = original.find(node=>node.hasAttribute('data-capability-recovery'))
  const issues = original.filter(node=>node.classList.contains('diagnostic-issue'))
  const failed = snap.status === 'error'
  if(failed && !snap.svg){
    const empty=shell.querySelector('[data-preview] .empty-preview')
    if(empty) empty.textContent=t('preview.stale')
  }
  const partial = hint?.dataset.diagramStatus === 'partial'
  if (!issues.length && !hint && !failed) {
    if (documentIssues.length) showDocumentIssue()
    return
  }
  const diagnostics = snap.diagnostics
  const main = diagnostics.find(d=>d.severity === 'error') || diagnostics[0]
  const message = failed
    ? words[({parse_error:4,unsupported_diagram_type:5,unsupported_syntax:6})[main?.code] ?? 7]
    : issues.length ? words[8] : partial ? t('support.partial') : words[8]
  const range = resolve(state, record, main?.range, view)
  const prefix = words[0]+' '+(record.index+1)+'/'+state.document.diagrams.length
  const label = prefix+(range?' · '+words[range.exact?1:2].replace('{n}',String(range.line)):'')
  const focus = document.createElement(range?'button':'span')
  focus.className='trace-source'
  focus.textContent=label
  if (range) {
    focus.type='button'
    focus.dataset.chartJump=range.exact?'line':'span'
    focus.dataset.documentLine=String(range.line)
    focus.title=words[3]+' · '+label
    focus.setAttribute('aria-label',focus.title)
    focus.addEventListener('click',()=>{
      if(!focus.isConnected || !fresh())return
      const doc=view.state.doc
      if (doc.toString() !== normalized(state.text)) return
      if (shell.dataset.previewMaximized==='true') shell.querySelector('[data-preview-maximize]')?.click()
      shell.querySelector('[data-mobile-target=edit]')?.click()
      shell.querySelector('[data-editor-tab=document]')?.click()
      if(!fresh() || view.state.doc!==doc)return
      view.dispatch({selection:{anchor:range.from,head:range.to},scrollIntoView:true})
      view.focus()
      view.requestMeasure()
    })
  }
  // Keep native recovery/copy and exact diagnostics in expandable details. Do
  // not display transport URLs or raw query strings that might be in errors.
  for (const [i,issue] of issues.entries()) {
    const d = diagnostics[i]
    if (privateAddress.test(issue.textContent)) issue.textContent=message
    else if (d?.range) {
      const here=resolve(state,record,d.range,view)
      // The old formatter used the fence offset, even when the SDK trimmed
      // leading blank lines. Never leave a contradictory position in details.
      if (!here?.exact || here.line!==record.range.startLine+d.range.startLine-1)
        issue.textContent=d.code+': '+d.message+' · '+prefix+(here?.exact?' · '+words[1].replace('{n}',String(here.line)):'')
    }
  }
  for (const node of hint?.querySelectorAll('span') || []) if (privateAddress.test(node.textContent)) node.textContent=message
  const wrap=document.createElement('div')
  wrap.className='trace-row'
  wrap.dataset.kind=failed?'error':issues.length?'warning':'partial'
  const details=document.createElement('details'),summary=document.createElement('summary')
  details.className='focus-support'
  summary.textContent=message+(issues.length>1?' ('+issues.length+')':'')
  summary.title=words[10]+' · '+message
  details.append(summary)
  if (hint) details.append(hint)
  details.append(...issues)
  wrap.append(focus,details)
  bar.replaceChildren(wrap)
  if (documentIssues.length) showDocumentIssue()

  function showDocumentIssue(){
    // Not related to which chart is selected; expose as separate document notice.
    const node=document.createElement('p')
    node.className='diagnostic diagnostic-document'
    node.textContent=words[9]+' · '+words[8]+' ('+documentIssues.length+')'
    bar.append(node)
  }
}
