import { createContext, useContext, useState, useCallback } from "react";
import { activateEditor, createEditorLayout, groupOf, mergeEditors, moveEditor, removeEditor, type CanvasTab, type EditorGroup, type SplitDirection } from "./editorLayout";

type Page = { id: string; title: string; close: () => void };
export type Workspace = {
  host: HTMLElement | null;
  openDocumentation?: (topic?: string) => void;
  isVisible: (id: string) => boolean;
  group: (id: string) => EditorGroup;
  activate: (id: string | null) => void;
  register: (page: Page) => () => void;
  rename: (id: string, title: string) => void;
};
export const WorkspacePages = createContext<Workspace | null>(null);
export const PageId = createContext<string | null>(null);

export function useWorkspacePages(initial: CanvasTab, mobile: boolean) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [layout, setLayout] = useState(()=>createEditorLayout(initial));
  const activate = useCallback((id: string | null) => setLayout(current=>activateEditor(current,id??current.lastCanvas)),[]);
  const register = useCallback((page: Page) => {
    setPages(items => [...items.filter(item => item.id !== page.id), page]);
    setLayout(current=>groupOf(current,page.id)?current:activateEditor(current,page.id));
    return () => {
      setPages(items => items.filter(item => item.id !== page.id));
      setLayout(current=>removeEditor(current,page.id));
    };
  }, []);
  const rename = useCallback((id: string, title: string) => {
    setPages(items => items.map(item => item.id === id && item.title !== title ? { ...item, title } : item));
  }, []);
  const move = useCallback((id:string, group:EditorGroup, before?:string, direction?:SplitDirection)=>setLayout(current=>moveEditor(current,id,group,before,direction)),[]);
  const merge = useCallback(()=>setLayout(mergeEditors),[]);
  const orient = useCallback((direction:SplitDirection)=>setLayout(current=>({...current,direction})),[]);
  const active = layout.selected[layout.focused];
  const split = !mobile && layout.groups.secondary.length>0;
  const isVisible = (id:string) => mobile ? active===id : layout.selected.primary===id || layout.selected.secondary===id;
  const group = (id:string):EditorGroup => mobile?"primary":groupOf(layout,id)??"primary";
  return { host, setHost, active, activate, pages, register, rename, layout, split, isVisible, group, move, merge, orient };
}

export function usePageScope() {
  const workspace = useContext(WorkspacePages);
  const id = useContext(PageId);
  return workspace && id ? { workspace, id } : null;
}
