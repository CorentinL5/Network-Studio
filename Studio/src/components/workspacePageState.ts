import { createContext, useContext, useState, useCallback } from "react";

type Page = { id: string; title: string; close: () => void };
export type Workspace = {
  host: HTMLElement | null;
  active: string | null;
  register: (page: Page) => () => void;
  rename: (id: string, title: string) => void;
};
export const WorkspacePages = createContext<Workspace | null>(null);
export const PageId = createContext<string | null>(null);

export function useWorkspacePages() {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [pages, setPages] = useState<Page[]>([]);
  const [active, activate] = useState<string | null>(null);
  const register = useCallback((page: Page) => {
    setPages(items => [...items.filter(item => item.id !== page.id), page]);
    activate(page.id);
    return () => {
      setPages(items => items.filter(item => item.id !== page.id));
      activate(current => current === page.id ? null : current);
    };
  }, []);
  const rename = useCallback((id: string, title: string) => {
    setPages(items => items.map(item => item.id === id && item.title !== title ? { ...item, title } : item));
  }, []);
  return { host, setHost, active, activate, pages, register, rename };
}

export function usePageScope() {
  const workspace = useContext(WorkspacePages);
  const id = useContext(PageId);
  return workspace && id ? { workspace, id } : null;
}
