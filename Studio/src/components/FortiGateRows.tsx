import { useLanguage } from "../i18n/Language";

type Field<T> = {
  key: keyof T;
  label: string;
  options?: readonly string[];
  number?: boolean;
  list?: boolean;
  check?: boolean;
};
export function Section<T extends object>({
  title,
  items,
  fields,
  create,
  change,
}: {
  title: string;
  items: T[];
  fields: Field<T>[];
  create: () => T;
  change: (items: T[]) => void;
}) {
  const { t } = useLanguage();
  function update(index: number, key: keyof T, value: unknown) {
    change(
      items.map((item, i) => (i === index ? { ...item, [key]: value } : item)),
    );
  }
  return (
    <details className="settings-section">
      <summary>
        {t(title)} ({items.length})
      </summary>
      {items.map((item, i) => (
        <div className="settings-card" key={i}>
          <div className="settings-grid">
            {fields.map((field) => {
              const value = item[field.key];
              if (field.check)
                return (
                  <label className="check" key={String(field.key)}>
                    <input
                      type="checkbox"
                      checked={Boolean(value)}
                      onChange={(e) => update(i, field.key, e.target.checked)}
                    />
                    {t(field.label)}
                  </label>
                );
              if (field.options)
                return (
                  <label key={String(field.key)}>
                    {t(field.label)}
                    <select
                      value={String(value)}
                      onChange={(e) => update(i, field.key, e.target.value)}
                    >
                      {field.options.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </label>
                );
              return (
                <label key={String(field.key)}>
                  {t(field.label)}
                  <input
                    type={field.number ? "number" : "text"}
                    value={
                      field.list ? (value as string[]).join(",") : String(value)
                    }
                    onChange={(e) =>
                      update(
                        i,
                        field.key,
                        field.number
                          ? Number(e.target.value)
                          : field.list
                            ? e.target.value.split(",").map((v) => v.trim())
                            : e.target.value,
                      )
                    }
                  />
                </label>
              );
            })}
          </div>
          <button
            type="button"
            className="secondary"
            onClick={() => change(items.filter((_, n) => n !== i))}
          >{t("Supprimer")}</button>
        </div>
      ))}
      <button
        type="button"
        className="secondary full"
        onClick={() => change([...items, create()])}
      >{t("Ajouter")}</button>
    </details>
  );
}
