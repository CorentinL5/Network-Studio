import { createContext, useContext, type ReactNode } from "react";
import { BookOpen, ExternalLink } from "lucide-react";
import { useLanguage } from "../i18n/Language";
import { guideEnglish } from "../i18n/guideEnglish";
import { guideTopicId, topicsForSettingsPage } from "../network/guideTopics";

import { documentationUrl } from "../network/documentationUrl";

const GuidedSettings = createContext(false);
export function SettingsGuidanceProvider({ guided, children }: { guided: boolean; children: ReactNode }) {
  return <GuidedSettings.Provider value={guided}>{children}</GuidedSettings.Provider>;
}

export function SettingsGuidance({ page }: { page: string }) {
  const guided = useContext(GuidedSettings);
  const { language, t } = useLanguage();
  const topics = topicsForSettingsPage(page);
  if (!guided || !topics.length) return null;
  const fr = language === "fr";
  return <section className="settings-guidance" aria-label={fr ? "Aide contextuelle" : "Contextual help"}>
    <header><BookOpen size={16}/><strong>{fr ? "Comprendre ce réglage" : "Understand this setting"}</strong></header>
    {topics.map((topic, index) => {
      const translated = guideEnglish[topic.name];
      return <details key={topic.name} open={index===0}>
        <summary>{t(topic.name)}</summary>
        <p>{fr ? topic.meaning : translated?.[0] ?? topic.meaning}</p>
        <p><strong>{fr ? "Exemple" : "Example"}</strong> · {fr ? topic.example : translated?.[1] ?? topic.example}</p>
        <p><strong>{fr ? "Comment faire" : "How to configure"}</strong> · {fr ? topic.steps : translated?.[2] ?? topic.steps}</p>
        <a className="documentation-link" href={documentationUrl(guideTopicId(topic.name))} target="_blank" rel="noopener noreferrer">{fr ? "Lire la documentation" : "Read documentation"}<ExternalLink size={13}/></a>
      </details>;
    })}
  </section>;
}
