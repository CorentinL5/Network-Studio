import { guideEnglish } from "../i18n/guideEnglish";
import { glossary, guideTopicId } from "../network/guideTopics";
import { documentationUrl } from "../network/documentationUrl";
import { ExternalLink } from "lucide-react";
import { useLanguage } from "../i18n/Language";
import { useState } from "react";
import type { Device } from "../network/model";
export function TechnologyGuide({ device }: { device?: Device }) {
  const { t, language } = useLanguage();
  const [query, setQuery] = useState("");
  return (
    <div className="technology-guide">
      <div className="guide-note">
        <strong>
          {device
            ? language === "en" ? `Configure ${device.hostname} in a few steps` : `Configurer ${device.hostname} en quelques étapes`
            : t("Comprendre le réseau")}
        </strong>
        <p>
          {device
            ? t("Commencez par le rôle de l’équipement, son adresse et ses ports. Ajoutez uniquement les services nécessaires. Les paramètres détaillés se trouvent dans les onglets de configuration.")
            : t("Chaque fiche explique le rôle, une situation d’utilisation et les premières étapes de configuration.")}
        </p>
      </div>
      <a className="documentation-link" href={documentationUrl()} target="_blank" rel="noopener noreferrer"><ExternalLink size={14}/>{language==="fr"?"Ouvrir la documentation complète":"Open full documentation"}</a>
      <label>{t("Rechercher une technologie")}<input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="NAT, OSPF, DHCP…"
        />
      </label>
      {glossary
        .filter((topic) =>
          `${topic.name} ${topic.meaning} ${guideEnglish[topic.name]?.[0] ?? ""}`.toLowerCase().includes(query.toLowerCase()),
        )
        .map((topic) => (
          <details className="guide-topic" key={topic.name}>
            <summary>{language === "en" ? t(topic.name) : topic.name}</summary>
            <p>{language === "en" ? guideEnglish[topic.name]?.[0] ?? topic.meaning : topic.meaning}</p>
            <p>
              <strong>{t("Exemple.")}</strong> {language === "en" ? guideEnglish[topic.name]?.[1] ?? topic.example : topic.example}
            </p>
            <p>
              <strong>{t("Comment faire.")}</strong> {language === "en" ? guideEnglish[topic.name]?.[2] ?? topic.steps : topic.steps}
            </p>
            <a className="documentation-link" href={documentationUrl(guideTopicId(topic.name))} target="_blank" rel="noopener noreferrer">{language==="fr"?"Lire la fiche dans la documentation":"Read the documentation"}<ExternalLink size={14}/></a>
          </details>
        ))}
    </div>
  );
}
