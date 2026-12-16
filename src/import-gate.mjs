// xmermaid Live · import gate. Keep the app's scanner for understood DSL,
// use its own Markdown syntax tree for context, reconcile by source spans.
// No parsing of frontmatter as JS, no HTML insertion or runtime imports.
const EXPLICIT = new Set(['mermaid','xmermaid','mmd'])
const NEUTRAL = new Set(['','text','txt','md','markdown'])
const PROTECTED = new Set(['CodeBlock','HTMLBlock','InlineCode','CommentBlock','ProcessingInstructionBlock','Autolink','HTMLTag','Comment','URL'])
// A CSS URL has an opening parenthesis; a label like URL hash encoder does not.
const nonLocal = /(?:\b(?:https?|ftp|file|blob|javascript|vbscript)\s*:(?:[\/\\]|[^\s])|(?:^|[\s"'\[=(])\/\/[a-z0-9.-]+\.[a-z]|data:\s*(?:image|application|text)\/|(?:^|[;\r\n])\s*(?:click|links?)\s+|@\s*\{[^{}]*\b(?:img|href|url|link|image)\s*:|<(?:img|a|video|audio|iframe|script|svg|style|object|embed|foreignObject|link|source|use|image)\b|(?:xlink:)?(?:src|href)\s*=|(?:@import(?:\s|\()|url\s*\()|!\[[^\]\n]*\]\s*\()/imu
const unsafeName = /(?:^[^\S\n]*%%\{[^\n]*(?:securityLevel|htmlLabels|themeCSS|fontFamily|callbacks?|loadExternal)|^[^\S\n]*(?:securityLevel|themeCSS|fontFamily|callbacks?|loadExternal)\s*:)/imu
// Guard active content, not "clicks" in ordinary prose. The same predicate
// also wraps the SDK, independent of UI state / mixed reading mode.
export function mayRender(text) {
  const decoded=text.replace(/&#(?:x([a-f\d]+)|([0-9]+));?/gi,(s,h,d)=>{
    const code=parseInt(h||d,h?16:10)
    return code>=0 && code<128 ? String.fromCharCode(code) : s
  })
  return !nonLocal.test(decoded) && !unsafeName.test(decoded)
}
export function localOnly(render) {
  return (source,theme)=>mayRender(source) ? render(source,theme) :
    Promise.reject(new Error('Embedded resource or action withheld'))
}
const strongAlias=/^(?:treeView(?:-beta)?|agentflow(?:-beta)?|railroad(?:-(?:ebnf|bnf|abnf|peg))?(?:-beta)?|usecase(?:-beta)?|grid-layout(?:-beta)?)(?:\s+(?:LR|TD|TB|RL|BT))?\s*;?$/i
const foreignSignature=/^(?:[\p{L}_][\p{L}\p{N}_-]{1,48}(?:Diagram|-beta)|bpmn|dfd|network|nwdiag(?:\s*\{)?|waveform|wavedrom|componentDiagram|activity|sequence|flow|processMap)(?:\s+(?:LR|TD|TB|RL|BT))?\s*;?$/iu
const flowHead=/^(?:flowchart|graph)(?:\s+(?:TD|LR|RL|BT|TB))?$/
const sequenceHead=/^sequenceDiagram(?:\s+autonumber)?$/
const typedHead=/^(?:stateDiagram(?:-v2)?|classDiagram(?:-v2)?|erDiagram|journey|gantt|quadrantChart|requirementDiagram|gitGraph(?:\s+(?:LR|TB|BT|RL))?:?|C4(?:Context|Component|Container|Dynamic|Deployment)|mindmap|timeline(?: (?:LR|TD|RL|TB|BT))?|zenuml|sankey(?:-beta)?|xychart(?:-beta)?(?: (?:horizontal|vertical))?|block(?:-beta)?|packet(?:-beta)?|kanban|architecture(?:-beta)?|radar(?:-beta)?|treemap(?:-beta)?|venn(?:-beta)?|ishikawa(?:-beta)?|wardley(?:-beta)?|cynefin(?:-beta)?|tree|eventmodeling(?:-beta)?|swimlane(?:-beta)?(?: (?:LR|TD|TB|RL|BT))?)$/i
const pieHead=/^pie(?:\s+showData)?(?:\s+title\s+.+)?$/
const edge=/(?:--+>|--+[-oOxX]|==+>|-\.+->|(?:--?|\.\.)>>?|[^\s]\s+---\s+[^\s])\s*(?:\|[^|\n]*\|\s*)?[\p{L}\p{N}_\[(*"]/u
const nodes=/^[\p{L}\d_-]+(?:\s*(?:\[[^\n]*\]|\([^\n]*\)|\{[^\n]*\}|>.*\]|@\{[^\n]*\}))\s*;?$/mu
const detail=/^(?:class\s+[\w$]|commit\b|branch\s+|actor\s+|participant\s+|title\s+\S|section\s+|dateFormat\s+|root[({\[]|(?:service|axis|set|anchor|component|requirement|curve)\s+|x-axis\b|y-axis\b|line\s*\[|bar\s*\[|(?:(?:tf|timeframe)\s+\d+)|(?:\+?\d+(?:-\d+)?)\s*:|[\p{L}\d_]+\s*(?:\|\||[|o}])[^\n]*--|[^\n]{1,200},[^\n]{1,200},\s*\d+|[^\n]{1,120}\s:\s|[^\n]{1,90}\s*[{(]|["'][^'"\n]+["']\s*:?)/mu
const mark=String.fromCharCode(96).repeat(3)
function header(text) {
 const lines=text.split(/\r?\n/), skip=j=>{while(j<lines.length && (!lines[j].trim()||lines[j].trim().startsWith('%%')))j++;return j}
 let i=skip(0)
 if(lines[i]?.trim()==='---') {
   const stop=lines.findIndex((s,j)=>j>i&&s.trim()==='---')
   if(stop>i)i=skip(stop+1)
 }
 const line=(lines[i]||'').trim(), point=line.indexOf(';')
 const name=point>=0 ? line.slice(0,point).trim() : line
 const body=(point<0?'':line.slice(point+1)+'\n')+lines.slice(i+1).join('\n')
 return {name, body:body.replace(/^\s*%%.*$/gm,'').trim(), line, inline:point>=0}
}
// These are requests / foreign formats, not synonyms for flowchart.
function unsupportedFamily(text) {
 const first=header(text).name
 if(/^bpmn(?:-beta)?$/i.test(first))return 'BPMN'
 if(/^(?:waveform(?:-beta)?|wavedrom)$/i.test(first))return 'WaveDrom / Waveform'
 if(/^(?:nwdiag(?:\s*\{)?|network(?:-beta)?)$/i.test(first))return 'Network topology'
 if(text.length<=100000&&/^\s*\{\s*"signal"\s*:/.test(text)){
    try{
     const obj=JSON.parse(text)
     if(Array.isArray(obj.signal)&&obj.signal.some(s=>typeof s?.wave==='string'))return 'WaveDrom'
    }catch{/* ordinary unrecognised text remains reviewable */}
 }
 return ''
}
function classify(text,explicit,identify) {
 if(!mayRender(text))return 'policy'
 if(unsupportedFamily(text))return 'extension'
 const {name,body}=header(text), kind=identify(text)
 if(explicit && (kind!=='unknown'||strongAlias.test(name)))return 'accept'
 if(flowHead.test(name)) return /[\p{L}\p{N}\])}]\s*(?:--+>|-\.+->|==+>)/u.test(body)||edge.test(body)||nodes.test(body)||/^subgraph\s+\S/m.test(body) ? 'accept':'review'
 if(sequenceHead.test(name))return /(?:-+>>?|-+x|-+\)|<<->>)\s*[\p{L}\p{N}_".-]+\s*:/u.test(body)||/^(?:actor|participant)\s+\S/m.test(body)?'accept':'review'
 if(pieHead.test(name))return /^\s*["'][^"'\n]+["']\s*:\s*\d/m.test(body)?'accept':'review'
 if(typedHead.test(name)||strongAlias.test(name)) {
   if(!body)return 'review'
   if(edge.test(body)||detail.test(body)||nodes.test(body)||/\n[ \t]+[^\s]/.test(body))return 'accept'
   return 'review'
 }
 // Unknown declared code does not masquerade as a supported diagram.
 if(explicit||foreignSignature.test(name)||edge.test(body))return 'review'
 return 'ignore'
}
function intervals(tree,text) {
 const areas=[]
 tree.iterate({enter(node) {
   if(node.name==='FencedCode'){
     const info=node.node.getChild('CodeInfo')
     const name=info ? text.slice(info.from,info.to).trim().split(/\s+/)[0].toLowerCase() : ''
     const kind=EXPLICIT.has(name)?'explicit':NEUTRAL.has(name)?'neutral':'exclude'
     const closed=node.node.getChildren('CodeMark').length>=2
     areas.push({from:node.from,to:node.to,kind:kind!=='exclude'&&!closed?'unfinished':kind})
     return false
   }
   if(PROTECTED.has(node.name)){
     areas.push({from:node.from,to:node.to,node:node.name,kind:['InlineCode','HTMLTag','URL','Autolink'].includes(node.name)?'inline':'exclude'})
     return false
   }
 }})
 return areas
}
function firstEnd(items,offset) {
 let lo=0,hi=items.length
 while(lo<hi){const m=(lo+hi)>>>1;if(items[m].to<=offset)lo=m+1;else hi=m}
 return lo
}
function place(areas,from,to) {
 // Inline Markdown inside a diagram label is valid. A candidate *starting*
 // inside a code span or crossing another structural block never is.
 for(let k=firstEnd(areas,from);k<areas.length&&areas[k].from<to;k++) {
   const v=areas[k]
   if(v.kind==='inline'&&v.from>from&&v.to<=to)continue
   if(v.kind==='inline'||v.kind==='exclude'||from<v.from||to>v.to)return 'exclude'
   return v.kind
 }
 return 'open'
}
function linesOf(text) {
 const offsets=[0];for(let i=0;i<text.length;i++)if(text.charCodeAt(i)===10)offsets.push(i+1)
 const at=(pos)=>{let a=0,b=offsets.length;while(a<b){let mid=(a+b)>>>1;if(offsets[mid]<=pos)a=mid+1;else b=mid}return {line:a,col:pos-offsets[a-1]+1}}
 const range=(startOffset,endOffset)=>{const x=at(startOffset),y=at(endOffset);return {startOffset,endOffset,startLine:x.line,startColumn:x.col,endLine:y.line,endColumn:y.col}}
 const end=i=>i+1===offsets.length?text.length:offsets[i+1]-1
 return {offsets,range,end,line:i=>text.slice(offsets[i],end(i))}
}
const renumber=(list)=>list.map((r,index)=>({...r,id:'diagram-'+(index+1),index}))
// A complete standalone DSL can use blank lines and indentation that are
// code blocks in Markdown. Only trust a root declaration with positive body
// evidence and check every non-empty line, never a keyword inside prose.
function standaloneCandidate(text,areas,index,identify) {
 const first=text.match(/^(?:\ufeff)?(?:[ \t]*\r?\n)*([ \t]*)\S/u)
 if(!first||/^(?: {4}|\t)/.test(first[1]))return null
 if(areas.some(v=>v.kind!=='inline'&&v.node!=='CodeBlock'))return null
 const from=text.length-text.trimStart().length,to=text.trimEnd().length
 const source=text.slice(from,to),sig=header(source),{name,body}=sig
 const known=flowHead.test(name)||sequenceHead.test(name)||typedHead.test(name)||pieHead.test(name)||strongAlias.test(name)
 if(!known||!body||source.length>100000)return null
 const cleanBody=/^(?:mindmap|usecase)/.test(name)?body.replace(/"\x60[^\x60]*\x60"/g,'"text"'):body
 const parts=cleanBody.split(/\r?\n/).filter(v=>v.trim())
 if(parts.some(v=>/^\s*(?:#+\s|> |~~~|<pre\b|<!--)/.test(v)||v.trim().startsWith(mark)))return null
 const start=i=>flowHead.test(i)||sequenceHead.test(i)||typedHead.test(i)||strongAlias.test(i)||pieHead.test(i)
 if(parts.some((s,j)=>(start(s.trim())||foreignSignature.test(s.trim()))&&!(/^block/.test(name)&&s.trim()==='block'&&(/^\s/.test(s)||(j===0&&/\n\s+block\s*\n/.test(source))))))return null
 if(!mayRender(source)&&/^(?:---|%%\s*\{)/.test(source))return {accepted:[],pending:[{origin:'raw-mermaid-block',reason:'policy',source,range:index.range(from,to)}]}
 const is=(pattern)=>pattern.test(name)
 const tree=is(/^treeView/i), rail=is(/^railroad/), csv=is(/^sankey/), req=is(/^requirementDiagram/)
 const family=is(/^(?:mindmap|stateDiagram|classDiagram|flowchart|graph|block|treeView|timeline|packet|agentflow|architecture|treemap|erDiagram|eventmodeling|C4|gitGraph|sankey|gantt|sequenceDiagram|usecase|wardley|railroad|requirementDiagram|pie|xychart|quadrantChart|radar|zenuml)/i)
 if(!family)return null
 const strong=(tree&&/^[├└│]|[/\\]$|\w+\.\w{1,7}\b/m.test(body))
   ||(rail&&/^[\w-]+\s*(?:=|::=|<-)/m.test(body))
   ||(csv&&/^[^,\n]+,.+,\s*[\d.]+$/m.test(body))
   ||(req&&/^(?:\w*[rR]equirement|element)\s+[\w.-]+\s*\{/m.test(body))
   ||(is(/^classDiagram/)&&/<\|--|--\|>|<\.\./.test(body))
   ||(is(/^timeline/)&&/^\s*(?:title\s+|[^:\n]+:\s*\S)/m.test(body))
   ||(is(/^mindmap$/)&&/^[^\n]+\n\s+\S/.test(body))
   ||(is(/^stateDiagram/)&&/^(?:state\s|classDef\s|direction\s)/.test(body))
   ||(is(/^eventmodeling/)&&/^(?:tf|rf)\s+\d+\s/.test(body))
   ||(is(/^block/)&&(/^(?:[a-z]\d*|id\w+|space:\d+)(?:\s+(?:[a-z]\d*|id\w+|space:\d+)){1,}$/.test(body)||/^block\s*\n[\s\S]*\n\s+end\s*$/m.test(body)))
   ||(is(/^mindmap/)&&parts.length===1&&/^mindmap\s*\n(?: {2,}|\t)/.test(source))
   ||(is(/^zenuml/)&&/\w+\.\w+\(/.test(body))
   ||(is(/^(?:graph|flowchart)/)&&/(?: ~~~ )/.test(body))
   ||(is(/^(?:flowchart|graph|stateDiagram|mindmap)/)&&parts.length===1&&/^[\p{L}\d_-]+$/u.test(body)&&/(?:\n\s{2,}\S|^---)/.test(source))
 if(!strong&&classify(source,false,identify)!=='accept')return null
 let groups=0,structure=0
 for(const [j,line]of parts.entries()){
   const q=line.trim()
   if(q==='end'&&is(/^(?:flowchart|graph)/)&&--groups<0)return null
   if(/^subgraph\s+/.test(q))groups++
   if(req&&q.endsWith('{'))structure++
   if(req&&q==='}')structure--
   if(structure<0)return null
   if(csv){if(!q.includes(','))return null;continue}
   if(rail){if(!/^(?:title |\w[\w-]*\s*(?:=|::=|<-)|[|;()]|(?:choice|zeroOrMore|oneOrMore|optional|sequence|terminal|nonterminal|skip|comment|group)\()/.test(q)&&!/^\s+/.test(line))return null;continue}
   if(/^block/.test(name)&&strong&&j===0)continue
   if(is(/^zenuml/)&&q.startsWith('//'))continue
   if(req&&/^[\w.-]+\s+<-\s+\w+\s+-\s+[\w.-]+$/.test(q))continue
   if(is(/^wardley/)&&/^[\w.-]+\s+\+['"][^'"]{1,80}['"]>\s+[\w.-]+$/.test(q))continue
   if(tree){if(!/^"[^"]+"$|^[├└│]|[/\\]$|\.\w{1,7}\b|^[\w.-]+(?:\/|$|\s+:::)|^(?:title|classDef)\s+/.test(q)&&!/^\s+/.test(line))return null;continue}
   if(/^mindmap$/i.test(name)&&j===0&&strong)continue
   if(/^\s+/.test(line)&&!/^(?:flowchart|graph|sequenceDiagram)/.test(name))continue
   if(/^(?:systemBoundary|size|global|timeframe|resetframe|deaccelerator|accelerator|annotation|annotations|evolution|functionalRequirement|performanceRequirement|interfaceRequirement|physicalRequirement|designConstraint|classDef|class|click|linkStyle|style|subgraph|direction|title|dateFormat|section|requirement|element|state|actor|actorId|participant|rect|note|opt|alt|else|loop|par|and|critical|break|note|activate|deactivate|accTitle|accDescr|service|group|commit|checkout|merge|branch|x-axis|y-axis|bar|line|component|evolve|anchor|pipeline|data|tf|rf|event|flow|axis|curve|columns|block|space|root|object|autonumber|verifymethod)\b/i.test(q))continue
   if(/^(?:end|[{}]|[\p{L}\d_.-]+:.*)$/u.test(q))continue
   if(/(?:--|==>|->|<\.\.|<\|\.| \.\. |\+<>? |\+>|\.\.>|~{3}|[-.]+[>o)x]|\]\s*(?:<|--|==)|@\{|:\s+|^\d+(?:-\d+)?:|^["']|^[-\w]+[({[]|^[-\w]+\s*\{)/.test(q))continue
   if(j===0&&strong&&/^[\p{L}\d_-]+$/u.test(q))continue
   return null
 }
 if(structure!==0||groups>0&&is(/^(?:graph|flowchart)/))return null
 const reason=mayRender(source)?'accept':'policy'
 const record={origin:'raw-mermaid-block',source,language:null,title:null,diagramType:identify(source),range:index.range(from,to)}
 return reason==='accept'?{accepted:renumber([record]),pending:[]}:{accepted:[],pending:[{...record,reason}]}
}
export function inspectDocument(text,legacy,parser,identify,edited) {
 const index=linesOf(text)
 let areas
 try { areas=intervals(parser.parse(text),text) }
 catch {return {accepted:[],pending:text.trim()?[{reason:'context',source:'',range:index.range(0,text.length)}]:[]}}
 const single=standaloneCandidate(text,areas,index,identify)
 if(single)return single
 const covered=[], accepted=[],pending=[]
 function collect(raw,from,to,kind) {
   if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to>text.length||from>=to||kind==='exclude')return
   const source=raw.source
   let reason=classify(source,kind==='explicit',identify)
   // Incomplete text in the focused editor belongs to this explicit fence.
   // Do not opt in raw imports, other records, foreign families or restricted content.
   if(reason==='review' && kind==='explicit' && edited &&
      edited.start===from && edited.end===to && edited.value===source)reason='accept'
   if(reason!=='policy'&&(kind==='unfinished'||kind==='headerless'))reason='review'
   if(reason==='accept'&&kind==='open'&&flowHead.test(header(source).name)){
     // Lone "end" outside a subgraph is ambiguous in surrounding Markdown.
     let depth=0
     for(const s of source.split(/\r?\n/)){
       if(/^\s*subgraph\s+/.test(s))depth++
       if(/^\s*end\s*;?\s*$/.test(s)&&--depth<0){reason='review';break}
     }
   }
   if(reason==='ignore')return
   const r={...raw,range:index.range(from,to)}
   if(reason==='accept')accepted.push(r)
   else pending.push({...r,reason})
   covered.push({from,to})
 }
 for(const raw of legacy.diagrams){
   let {startOffset:from,endOffset:to}=raw.range
   // The SDK occasionally leaves a CR before the closing fence. Exclude
   // only that CR from the replacement span. Keep original byte context.
   if(text[to-1]==='\r'&&text[to]==='\n')--to
   const area=place(areas,from,to)
   collect(raw,from,to,area)
 }
 const trusted=[...covered].sort((x,y)=>x.from-y.from)
 const bareEdge=/^[\p{L}\d_][\p{L}\d_.-]{0,80}\s*(?:--+>|-\.+->|==+>|-+>>?)\s*[\p{L}\d_][\p{L}\d_.-]{0,80}(?:\s*:\s*[^\n]{1,100})?\s*;?$/u
 // Existing Live requires a second physical line. Add compact statements,
 // missed declarations and uncertain signatures; never scan inside code.
 const {offsets,line,end,range}=index
 for(let i=0;i<offsets.length;i++) {
   const raw=line(i),q=raw.trim()
   if(!q || q.startsWith('%%')||q.startsWith(mark))continue
   const from=offsets[i]+raw.length-raw.trimStart().length
   const next=trusted[firstEnd(trusted,from)]
   if(next && next.from<=from)continue
   if(place(areas,from,from+1)!=='open')continue
   const semi=q.indexOf(';'),n=semi<0?q:q.slice(0,semi).trim()
   const inline=semi>=0&&flowHead.test(n)&&q.slice(semi+1).trim()
   const unknown=foreignSignature.test(n)
   if(bareEdge.test(q)) {
     let j=i
     while(j+1<offsets.length&&offsets[j+1]<(next?.from??Infinity)&&bareEdge.test(line(j+1).trim())&&place(areas,offsets[j+1],end(j+1))==='open')j++
     const to=offsets[j]+line(j).trimEnd().length
     if((!next||to<=next.from)&&place(areas,from,to)==='open'&&(j>i||text.trim()===q)){
       const source=text.slice(from,to)
       collect({origin:'raw-mermaid-block',source,language:null,title:null,diagramType:identify(source),range:range(from,to)},from,to,'headerless')
       i=j
     }
     continue
   }
   if(!inline&&!unknown&&!strongAlias.test(n)&&!flowHead.test(n)&&!sequenceHead.test(n)&&!typedHead.test(n)&&!pieHead.test(n))continue
   let j=i
   if(!inline)while(j+1<offsets.length) {
     const off=offsets[j+1],v=line(j+1).trim()
     if(!v||off>=(next?.from??Infinity)||/^(?:#\s|>|---$|~~~)/.test(v)||v.startsWith(mark)||place(areas,off,end(j+1))!=='open')break
     if(flowHead.test(v)||sequenceHead.test(v)||typedHead.test(v)||foreignSignature.test(v)||pieHead.test(v))break
     ++j
   }
   let to=offsets[j]+line(j).trimEnd().length
   if(next&&to>next.from)continue
   const source=text.slice(from,to),sig=header(source)
   if(!inline && ((!sig.body&&!(text.trim()===n&&/Diagram|^flowchart|^graph\s/.test(n)))||unknown&&!edge.test(sig.body)&&!detail.test(sig.body)))continue
   // Generic single words ("pie", "tree") do not turn nearby prose into a diagram.
   if(!inline&&!unknown&&!strongAlias.test(n)&&!/(?:Diagram|^flowchart|^graph\s)/.test(n)&&!detail.test(sig.body)&&!edge.test(sig.body)&&!nodes.test(sig.body))continue
   const kind=place(areas,from,to)
   collect({origin:'raw-mermaid-block',source,language:null,title:null,diagramType:identify(source),range:range(from,to)},from,to,kind)
   i=j
 }
 const sort=(x,y)=>x.range.startOffset-y.range.startOffset
 return {accepted:renumber(accepted.sort(sort)),pending:pending.sort(sort)}
}
// CodeMirror normalizes CRLF during editing. Preserve all unchanged line
// terminators and apply the document convention only to inserted line breaks.
export function retainEndings(previous,edited) {
 if(!previous.includes('\r')||edited.includes('\r'))return edited
 const original=previous.replace(/\r\n?/g,'\n')
 if(original===edited)return previous
 let a=0,b=0
 while(a<original.length&&original[a]===edited[a])a++
 while(b<original.length-a&&b<edited.length-a&&original[original.length-b-1]===edited[edited.length-b-1])b++
 const cr=pos=>{let i=0;for(let j=0;j<pos;j++,i++)if(previous[i]==='\r'&&previous[i+1]==='\n')i++;return i}
 const middle=edited.slice(a,edited.length-b).replace(/\n/g,previous.match(/\r\n?|\n/)?.[0]||'\n')
 return previous.slice(0,cr(a))+middle+previous.slice(cr(original.length-b))
}

export function createImportHost(root,buildMarkdown,identify) {
 const byDocument=new WeakMap(),parser=buildMarkdown().language.parser
 const shell=root.querySelector('.app-shell')
 const brand=shell.querySelector('.brand')
 const el=(tag,attr,text)=>{
   const n=document.createElement(tag)
   if(attr)n.setAttribute('data-import-'+attr,'')
   if(text)n.textContent=text
   if(tag==='button')n.type='button'
   return n
 }
 const open=el('button','review')
 open.setAttribute('aria-haspopup','dialog')
 open.hidden=true
 brand.append(open)
 const save=el('button','source')
 shell.querySelector('.mobile-more-options').append(save)
 const panel=el('dialog','modal')
 const heading=el('h2','heading'),copy=el('p','why'),preview=el('pre','sample')
 heading.id='live-review-heading'
 panel.setAttribute('aria-labelledby',heading.id)
 const actions=el('div','actions'),show=el('button','locate'),dismiss=el('button','skip'),add=el('button','accept'),close=el('button','close','×')
 actions.append(show,dismiss,add)
 panel.append(close,heading,copy,preview,actions)
 shell.append(panel)
 let active=null,initial=true
 const cn=()=>document.documentElement.lang?.startsWith('zh')
 const word=(a,b)=>cn()?a:b
 const label=()=>{
   const count=active?.pending.length||0
   open.hidden=!count
   open.dataset.reason=count?active.pending[0].reason:''
   open.textContent=word('待确认 ','Review ')+(count>999?'999+':count)
   open.title=open.ariaLabel=word('检查未识别或含外部操作的片段','Review uncertain or restricted snippets')+' · '+count
   save.textContent=word('下载原文','Download source')
 }
 shell.querySelector('[data-locale-select]')?.addEventListener('change',()=>queueMicrotask(label))
 const current=()=>active && active.get()===active.state && !!active.pending.length
 save.addEventListener('click',()=>{
    if(!active||active.get()!==active.state)return
    const blob=new Blob([active.state.text],{type:'text/plain;charset=utf-8'})
    const href=URL.createObjectURL(blob),a=el('a')
    a.download='source.md';a.href=href;a.click()
    setTimeout(()=>URL.revokeObjectURL(href),1500)
 })
 const stop=()=>{if(panel.open)panel.close()}
 close.addEventListener('click',stop)
 open.addEventListener('click',()=>{
   if(!current())return
   const item=active.pending[0],limited=item.reason!=='review'
   const start=item.range.startLine, end=item.range.endLine
   const lines=start===end?String(start):start+'–'+end
   heading.textContent=word('第 '+lines+' 行', 'Lines '+lines)+' · '+word(limited?'已保留原文':'识别为图表？',limited?'Source kept':'Treat as diagram?')
   copy.textContent=item.reason==='policy' ?
     word('含链接、外部资源或操作，不执行。','Links, external resources or actions are not run.') :
     item.reason==='extension'?unsupportedFamily(item.source)+word(' 暂不支持。保留原文，可查看或跳过。',' not supported yet. View the source or skip.') :
     item.reason==='context'?word('无法核对文档结构。','Could not verify document structure.') :
     word('仅在本次预览中使用，原文不变。','Preview only. The original text is unchanged.')
   preview.hidden=limited
   preview.textContent=limited?'':item.source.slice(0,480)+(item.source.length>480?'…':'')
   show.textContent=word('查看源码','Source')
   add.hidden=limited
   add.textContent=word('试着预览','Preview')
   dismiss.textContent=word('跳过','Skip')
   close.title=close.ariaLabel=word('关闭','Close')
   if(!panel.open)panel.showModal()
   ;(limited?show:dismiss).focus()
 })
 show.addEventListener('click',()=>{
   if(!current()||!panel.open)return
   const {state,view,pending}=active,r=pending[0].range
   stop()
   if(shell.dataset.previewMaximized==='true')shell.querySelector('[data-preview-maximize]')?.click()
   shell.querySelector('[data-mobile-target=edit]')?.click()
   shell.querySelector('[data-editor-tab=document]')?.click()
   const normalized=state.text.replace(/\r\n?/g,'\n')
   if(view.state.doc.toString()!==normalized)return
   const anchor=state.text.slice(0,r.startOffset).replace(/\r\n?/g,'\n').length
   const head=anchor+state.text.slice(r.startOffset,r.endOffset).replace(/\r\n?/g,'\n').length
   view.dispatch({selection:{anchor,head},scrollIntoView:true})
   view.focus()
 })
 dismiss.addEventListener('click',()=>{
   if(!current()||!panel.open)return
   active.pending.shift();stop();label()
   if(!open.hidden)open.focus()
   else active.view.focus()
 })
 add.addEventListener('click',()=>{
   if(!current()||!panel.open)return
   const {pending,state,commit}=active, item=pending[0]
   if(item.reason!=='review'||!mayRender(item.source))return
   const {reason,...record}=item
   const list=[...state.document.diagrams,record].sort((a,b)=>a.range.startOffset-b.range.startOffset)
   const selectedIndex=list.indexOf(record)
   const doc={...state.document,diagrams:renumber(list)}
   byDocument.set(doc,pending.slice(1))
   stop()
   commit({...state,document:doc,selectedIndex})
   if(window.matchMedia?.('(max-width:1024px)').matches)shell.querySelector('[data-mobile-target=preview]')?.click()
   else shell.querySelector('[data-preview-canvas]')?.focus({preventScroll:true})
 })
 label()
 return {
   suspend() {
     stop();active=null;label();save.disabled=true
     shell.querySelector('[data-diagram-list]').inert=true
     for(const b of shell.querySelectorAll('[data-preview-next],[data-preview-previous]'))b.disabled=true
   },
   accept(state,preferred,get,commit,view,edited) {
     if(!byDocument.has(state.document)) {
       const {accepted,pending}=inspectDocument(state.text,state.document,parser,identify,edited)
       const candidate=state.document.diagrams[state.selectedIndex]
       const preferredPos=initial&&preferred?accepted.findIndex(r=>r.id===preferred):-1
       const matched=candidate?accepted.findIndex(r=>r.range.startOffset===candidate.range.startOffset):-1
       const selectedIndex=!accepted.length?null:preferredPos>=0?preferredPos:
         matched<0?Math.min(state.selectedIndex??0,accepted.length-1):matched
       state={...state,selectedIndex,document:{...state.document, diagrams:accepted}}
       byDocument.set(state.document,pending)
     }
     initial=false
     if(active && active.state!==state)stop()
     active={state,get,commit,view,pending:byDocument.get(state.document)}
     shell.querySelector('[data-diagram-list]').inert=false
     save.disabled=false
     label()
     return state
   }
 }
}
