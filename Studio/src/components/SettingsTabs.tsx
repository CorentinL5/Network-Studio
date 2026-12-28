import { SettingsGuidance } from "./SettingsGuidance";
import { isSettingsNumberValid } from "./settingsNumber";
import { Children, createContext, isValidElement, useContext, useState, type ReactNode, type InputHTMLAttributes } from "react";

const TechnologyTarget = createContext<string | undefined>(undefined);

export function SettingsTarget({ technology, children }: { technology?: string; children: ReactNode }) {
  return <TechnologyTarget.Provider value={technology}>{children}</TechnologyTarget.Provider>;
}

type PageProps = {
  id: string;
  title: string;
  technologies?: string[];
  children: ReactNode;
  hidden?: boolean;
};

export function SettingsPage({ id, children, hidden }: PageProps) {
  return <div className="settings-page" data-settings-page={id} hidden={hidden}>{children}</div>;
}

export function SettingsTabs({ children, label }: { children: ReactNode; label: string }) {
  const pages = Children.toArray(children).filter(
    (child): child is React.ReactElement<PageProps> => isValidElement<PageProps>(child) && child.type === SettingsPage
  );
  const technology = useContext(TechnologyTarget);
  const [selection, setSelection] = useState<{ id: string; technology?: string }>();
  const targetPage = technology ? pages.find(page => page.props.id === technology || page.props.technologies?.includes(technology)) : undefined;
  const selected = selection?.technology === technology ? selection?.id : targetPage?.props.id;
  const active = pages.some(page => page.props.id === selected) ? selected : pages[0]?.props.id;
  return <div className="settings-tabs">
    {pages.length > 1 && <nav className="settings-tab-nav" aria-label={label}>
      {pages.map(page => <button key={page.props.id} type="button" aria-current={active === page.props.id ? "page" : undefined}
        onClick={() => setSelection({ id: page.props.id, technology })}>{page.props.title}</button>)}
    </nav>}
    <div className="settings-tab-content">
      {active&&(pages.length>1||active!=="domains")&&<SettingsGuidance page={active}/> }
      {pages.map(page => <SettingsPage key={page.props.id} {...page.props} hidden={active !== page.props.id}/>)}
    </div>
  </div>;
}

/** Keep incomplete edits in the field until they are valid or the field loses focus. */
export function SettingsNumber({ value, min, max, allowEmpty = false, onChange, onBlur, ...props }:
  Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value"> & {
    value: number | "";
    allowEmpty?: boolean;
  }) {
  const [edit, setEdit] = useState({ source: value, draft: String(value) });
  if (edit.source !== value) setEdit({ source: value, draft: String(value) });
  const draft = edit.source === value ? edit.draft : String(value);
  return <input {...props} type="number" min={min} max={max} step={props.step??1} inputMode={props.inputMode??"numeric"} aria-invalid={!isSettingsNumberValid(draft,min,max,allowEmpty)} value={draft}
    onChange={event => {
      const next = event.target.value;
      setEdit({ source: value, draft: next });
      if (isSettingsNumberValid(next, min, max, allowEmpty)) onChange?.(event);
    }}
    onBlur={event => {
      setEdit({ source: value, draft: String(value) });
      onBlur?.(event);
    }}/>;
}
