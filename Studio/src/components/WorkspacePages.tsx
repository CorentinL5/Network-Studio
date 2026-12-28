import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PageId, type Workspace } from "./workspacePageState";

export function PageScope({ id, children }: { id: string; children: ReactNode }) {
  return <PageId.Provider value={id}>{children}</PageId.Provider>;
}

export function DockedPage({ id, workspace, title, close, children }: {
  id: string; workspace: Workspace; title: string; close: () => void; children: ReactNode;
}) {
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; }, [close]);
  const { register, rename } = workspace;
  useEffect(() => register({ id, title: "", close: () => closeRef.current() }), [id, register]);
  useEffect(() => rename(id, title), [id, title, rename]);
  if (!workspace.host) return null;
  return createPortal(
    <PageId.Provider value={null}>
      <section className="studio-dialog wide workspace-view docked-page" aria-label={title} data-editor-group={workspace.group(id)} onPointerDownCapture={()=>workspace.activate(id)} hidden={!workspace.isVisible(id)}>
        <header className="modal-header"><h2>{title}</h2></header>
        <div className="dialog-content">{children}</div>
      </section>
    </PageId.Provider>, workspace.host
  );
}
