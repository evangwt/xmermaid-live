import type {PreviewRenderer} from './preview-runtime';
import type {createWorkspaceDocument} from './document-model';
import type {CodeEditor} from './code-editor';
type WorkspaceDocument = ReturnType<typeof createWorkspaceDocument>;
export function localOnly(render:PreviewRenderer):PreviewRenderer;
export function retainEndings(previous:string,edited:string):string;
export function createImportHost(root:HTMLElement,buildMarkdown:typeof import('@codemirror/lang-markdown').markdown,identify:typeof import('@evangwt/xmermaid').detectDiagramType):{
  accept(state:WorkspaceDocument,preferred:string|null|undefined,get:()=>WorkspaceDocument,commit:(next:WorkspaceDocument)=>void,view:CodeEditor['view'],edited?:{start:number;end:number;value:string}):WorkspaceDocument;
  suspend():void;
};
