import { useContext, type ReactNode } from "react";
import { BookOpen } from "lucide-react";
import { WorkspacePages } from "./workspacePageState";
import { documentationUrl } from "../network/documentationUrl";

/** A normal link also works outside a workspace, e.g. in a standalone guide. */
export function DocumentationLink({ topic, children, label }: { topic?: string; children: ReactNode; label?: string }) {
  const open = useContext(WorkspacePages)?.openDocumentation;
  return <a className="documentation-link" aria-label={label} href={documentationUrl(topic)} target="_blank" rel="noopener noreferrer" onClick={event => {
    if (!open || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open(topic);
  }}><BookOpen size={15}/>{children}</a>;
}
