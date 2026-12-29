import { SettingsNumber } from "./SettingsTabs";
import { useLanguage } from "../i18n/Language";
import { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Building2,
  House,
  School,
  Network,
  WandSparkles,
  Store,
  Hotel,
  FlaskConical,
  BriefcaseBusiness,
  GraduationCap,
} from "lucide-react";
import {
  MAX_WIZARD_SITES,
  defaultsFor,
  buildTemplate,
  validateWizardOptions,
  isMultiSite,
  sectorScenarios,
  type Scenario,
} from "../network/templates";
import type { Project } from "../network/projects";
import "./ProjectWizard.css";
const options = [
  {
    id: "home" as const,
    name: "Maison",
    description: "Wi-Fi, accès Internet et réseau invités.",
    icon: House,
  },
  {
    id: "office" as const,
    name: "Entreprise",
    description: "Pare-feu, serveur, utilisateurs et DMZ.",
    icon: Building2,
  },
  {
    id: "school" as const,
    name: "École",
    description: "Segmentation élèves et administration, Wi-Fi avec RADIUS.",
    icon: School,
  },
  {
    id: "soho" as const,
    name: "Petite entreprise",
    description: "Bureaux, stockage NAS séparé et Wi-Fi invités.",
    icon: BriefcaseBusiness,
  },
  {
    id: "hotel" as const,
    name: "Hôtel",
    description: "Wi-Fi clients et réseau d’exploitation séparé.",
    icon: Hotel,
  },
  {
    id: "retail" as const,
    name: "Commerce",
    description: "Terminaux de vente isolés et accès Web limité.",
    icon: Store,
  },
  {
    id: "campus" as const,
    name: "Campus",
    description: "Sites reliés par VPN et réseau de recherche séparé.",
    icon: GraduationCap,
  },
  {
    id: "lab" as const,
    name: "Laboratoire",
    description: "Réseau d’essai isolé sans accès Internet par défaut.",
    icon: FlaskConical,
  },
  {
    id: "multisite" as const,
    name: "Multisite",
    description: "Siège, agences et tunnels VPN.",
    icon: Network,
  },
];
export function ProjectWizard({
  create,
}: {
  create: (project: Project) => Promise<void>;
}) {
  const { t, language } = useLanguage();
  const englishErrors: Record<string, string> = {
    "Le modèle réserve le quatrième port au réseau spécialisé. Désactivez la DMZ dédiée.": "The template reserves the fourth port for the specialized network. Disable the dedicated DMZ.",
    [`Choisissez entre 1 et ${MAX_WIZARD_SITES} sites.`]: `Choose between 1 and ${MAX_WIZARD_SITES} sites.`,
    "Saisissez une adresse réseau privée alignée sur /16, par exemple 10.1.0.0.": "Enter a private /16 network address, for example 10.1.0.0.",
    "Les réseaux des sites doivent rester dans une plage IPv4 privée.": "Site networks must remain in a private IPv4 range.",
    "Choisissez entre 1 et 200 utilisateurs par site.": "Choose between 1 and 200 users per site.",
    "Utilisez des noms de site distincts de 60 caractères maximum.": "Use unique site names of up to 60 characters.",
  };
  function showError(error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    setError(language === "en" ? englishErrors[message] ?? t(message) : message);
  }
  const [step, setStep] = useState(0),
    [choice, setChoice] = useState(defaultsFor("office")),
    [error, setError] = useState("");
  function choose(scenario: Scenario) {
    setChoice(defaultsFor(scenario));
    setError("");
    setStep(1);
  }
  function preview() {
    try {
      if (!choice.name.trim()) throw new Error("Donnez un nom au projet.");
      validateWizardOptions(choice);
      buildTemplate(choice);
      setError("");
      setStep(2);
    } catch (e) {
      showError(e);
    }
  }
  async function finish() {
    try {
      if (!choice.name.trim()) throw new Error("Donnez un nom au projet.");
      await create({
        id: crypto.randomUUID(),
        name: choice.name.trim(),
        topology: buildTemplate(choice),
      });
    } catch (e) {
      showError(e);
    }
  }
  const previewTopology = step === 2 ? buildTemplate(choice) : null;
  return (
    <div className="wizard">
      <ol className="wizard-steps" aria-label={language === "fr" ? "Étapes de création" : "Creation steps"}>
        {["Type de réseau", "Vos besoins", "Résumé"].map((stepName, i) => (
          <li className={i <= step ? "reached" : ""} aria-current={i === step ? "step" : undefined} key={t(stepName)}>
            <span className="wizard-step-number" aria-hidden="true">{i + 1}</span>
            <span>{t(stepName)}</span>
          </li>
        ))}
      </ol>
      {step === 0 ? (
        <>
          <header className="wizard-section-heading"><h3>{t("Quel réseau souhaitez-vous créer ?")}</h3></header>
          <div className="scenario-grid">
            {options.map(({ id, name, description, icon: Icon }) => (
              <button
                className="scenario-option"
                key={id}
                onClick={() => choose(id)}
              >
                <Icon size={28} />
                <strong>{t(name)}</strong>
                <small>{t(description)}</small>
                <ArrowRight size={17} />
              </button>
            ))}
          </div>
        </>
      ) : step === 1 ? (
        <>
          <header className="wizard-section-heading"><h3>{t("Quels services voulez-vous ?")}</h3></header>
          <label>
            {t("Nom du projet")}
            <input
              value={choice.name}
              onChange={(e) => setChoice({ ...choice, name: e.target.value })}
            />
          </label>
          {isMultiSite(choice.scenario) && (
            <label>
              {t("Nombre de sites (siège compris)")}
              <select
                value={choice.siteCount}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (n >= 2 && n <= MAX_WIZARD_SITES) setChoice({ ...choice, siteCount: n });
                }}
              >
                {Array.from({ length: MAX_WIZARD_SITES - 1 }, (_, index) => index + 2).map(count => <option key={count} value={count}>{count}</option>)}
              </select>
            </label>
          )}
          <fieldset className="wizard-addressing">
            <legend>{t("Dimensionnement et adresses")}</legend>
            <label>
              {t("Utilisateurs par site")}
              <SettingsNumber min={1} max={200} value={choice.userCount ?? 200}
                onChange={(e) => setChoice({ ...choice, userCount: Number(e.target.value) })} />
              <small>{t("Nombre maximal d’adresses attribuables par DHCP dans le réseau utilisateurs.")}</small>
            </label>
            <label>
              {t("Adresse privée de départ")}
              <input value={choice.addressBase ?? "10.1.0.0"}
                onChange={(e) => setChoice({ ...choice, addressBase: e.target.value })} />
              <small>{t("Chaque site reçoit un bloc /16 distinct. Exemple 10.1.0.0 puis 10.2.0.0.")}</small>
            </label>
            {isMultiSite(choice.scenario) && Array.from({ length: choice.siteCount }, (_, index) => (
              <label key={index}>
                {t("Nom du site")} {index + 1}
                <input value={choice.siteNames?.[index] ?? (index === 0 ? "Site principal" : `Agence ${index + 1}`)}
                  onChange={(e) => {
                    const siteNames = Array.from({ length: choice.siteCount }, (_, i) =>
                      choice.siteNames?.[i] ?? (i === 0 ? "Site principal" : `Agence ${i + 1}`));
                    siteNames[index] = e.target.value;
                    setChoice({ ...choice, siteNames });
                  }} />
              </label>
            ))}
          </fieldset>
          <div className="wizard-services"><h3>{t("Services à inclure")}</h3>
          {[
            {
              key: "guest",
              title: "Wi-Fi invités isolé",
              description:
                "Les visiteurs accèdent à Internet et restent séparés des utilisateurs.",
            },
            {
              key: "dmz",
              title: "Zone DMZ",
              description:
                "Isole un serveur exposé du réseau interne. La publication Internet se définit ensuite dans les règles du pare-feu.",
            },
            {
              key: "windows",
              title: "Serveur Windows",
              description:
                "Centralise les noms DNS, les comptes Active Directory et les adresses DHCP.",
            },
            {
              key: "radius",
              title: "Authentification Wi-Fi RADIUS",
              description:
                "Les utilisateurs se connectent avec des identifiants individuels. Exige Windows Server et des certificats adaptés.",
            },
          ].map((item) => (
            <label className="wizard-check" key={item.key}>
              <input
                type="checkbox"
                checked={
                  !!choice[item.key as "guest" | "dmz" | "windows" | "radius"]
                }
                disabled={(item.key === "radius" && !choice.windows) || (item.key === "dmz" && sectorScenarios.includes(choice.scenario))}
                onChange={(e) =>
                  setChoice({
                    ...choice,
                    [item.key]: e.target.checked,
                    ...(item.key === "windows" && !e.target.checked
                      ? { radius: false }
                      : {}),
                  })
                }
              />
              <span>
                <strong>{t(item.title)}</strong>
                <small>{t(item.description)}</small>
              </span>
            </label>
          ))}
          </div>
          {sectorScenarios.includes(choice.scenario) && (
            <p className="guide-note">{t("Le quatrième port du pare-feu est réservé au réseau spécialisé. Une DMZ distincte peut être ajoutée avec un équipement adapté.")}</p>
          )}
          <div className="modal-actions">
            <button className="secondary" onClick={() => setStep(0)}>
              <ArrowLeft size={16} />
              {t("Retour")}
            </button>
            <button className="primary" onClick={preview}>
              {t("Continuer")}
              <ArrowRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <>
          <header className="wizard-section-heading"><h3>{t("Votre infrastructure est prête à être créée")}</h3></header>
          <p>
            {t("Sites prévus")} : {isMultiSite(choice.scenario) ? choice.siteCount : 1}.{" "}
            {t("FortiGate, commutateurs, postes clients et bornes Wi-Fi")}
            {choice.windows ? t(" et un serveur Windows") : ""}.{" "}
            {choice.guest ? t("Les invités seront isolés.") : ""}{" "}
            {choice.dmz ? t("Une DMZ dédiée sera créée.") : ""}
          </p>
          {previewTopology && (
            <div className="wizard-preview">
              {previewTopology.sites?.map((site) => (
                <section key={site.id}>
                  <strong>{site.name} · {site.network}/{site.prefix}</strong>
                  <ul>
                    {previewTopology.plan?.filter((subnet) => subnet.name.startsWith(site.name + " - ")).map((subnet) => (
                      <li key={subnet.name}>{subnet.name.slice(site.name.length + 3)} · {subnet.network}/{subnet.prefix} · {subnet.hosts} {t("hôtes prévus")}</li>
                    ))}
                  </ul>
                  <small>{previewTopology.nodes.filter((node) => node.data.siteId === site.id).length} {t("équipements prévus")}</small>
                </section>
              ))}
            </div>
          )}
          <div className="guide-note">
            <strong>{t("Points à compléter")}</strong>
            <p>
              {t("Les IP WAN 192.0.2.x sont réservées à la documentation. Remplacez-les par celles de votre opérateur. Les mots de passe, certificats et secrets VPN doivent être renseignés sur les équipements.")}
            </p>
          </div>
          <div className="modal-actions">
            <button className="secondary" onClick={() => setStep(1)}>
              <ArrowLeft size={16} />
              {t("Retour")}
            </button>
            <button className="primary" onClick={finish}>
              <WandSparkles size={16} />
              {t("Créer le projet")}
            </button>
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
    </div>
  );
}
