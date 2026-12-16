import type {PreviewSnapshot} from './preview-runtime';
import type {CodeEditor} from './code-editor';
import type {createWorkspaceDocument} from './document-model';
import type {MessageKey} from './i18n';

type Workspace = ReturnType<typeof createWorkspaceDocument>;
export function adoptEditedSurface(svg: SVGSVGElement | null, previous: Workspace, state: Workspace): void;
export function ownedFrame(next:PreviewSnapshot,state:Workspace):PreviewSnapshot;
export function traceDiagnostics(root:HTMLElement,bar:HTMLElement,state:Workspace,frame:PreviewSnapshot,
  view:CodeEditor['view'],t:(key:MessageKey)=>string,fresh:()=>boolean):void;
