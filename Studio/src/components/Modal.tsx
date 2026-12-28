import { useEffect, useId, useRef, type ReactNode } from "react";
import { ArrowLeft, X } from "lucide-react";
import { DockedPage } from "./WorkspacePages";
import { usePageScope } from "./workspacePageState";
import { useLanguage } from "../i18n/Language";
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const page = usePageScope();
  if (wide && page) return <DockedPage {...page} title={title} close={close}>{children}</DockedPage>;
  return <NativeModal title={title} close={close} wide={wide}>{children}</NativeModal>;
}

function NativeModal({ title, children, close, wide }: { title: string; children: ReactNode; close: () => void; wide: boolean }) {
  const { t, language } = useLanguage();
  const ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const dialog = ref.current;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    dialog?.showModal();
    return () => {
      dialog?.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`studio-dialog ${wide ? "wide workspace-view" : ""}`}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <header className="modal-header">
          {wide && <button className="workspace-back" type="button" aria-label={language === "fr" ? "Retour au projet" : "Back to project"} onClick={close}><ArrowLeft size={18}/><span>{language === "fr" ? "Projet" : "Project"}</span></button>}
          <h2 id={id}>{title}</h2>
          {!wide && <button
            className="icon-button"
            type="button"
            aria-label={t("Fermer la fenêtre")}
            onClick={close}
          >
            <X size={21} />
          </button>}
      </header>
      <div className="dialog-content">{children}</div>
    </dialog>
  );
}
