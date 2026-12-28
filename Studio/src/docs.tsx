import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowLeft, BookOpen, Search } from "lucide-react";
import { LanguageProvider, useLanguage } from "./i18n/Language";
import { guideEnglish } from "./i18n/guideEnglish";
import { glossary, guideTopicId } from "./network/guideTopics";
import { guideProcedures } from "./network/guideProcedures";
import { TopicDiagram, TopicIcon } from "./components/DocumentationDiagrams";
import "./docs.css";

export function Documentation() {
  const { language, t, setLanguage } = useLanguage();
  const fr = language === "fr";
  const label = (f: string, e: string) => fr ? f : e;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(location.hash.slice(1) || "getting-started");
  const navRef = useRef<HTMLElement>(null);
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const matches = glossary.filter(topic => normalize(`${topic.name} ${topic.meaning} ${guideEnglish[topic.name]?.join(" ")}`).includes(normalize(query.trim())));
  useEffect(() => {
    const jump = () => {
      const id = location.hash.slice(1) || "getting-started";
      setActive(id);
      document.getElementById(id)?.scrollIntoView({block:"start"});
    };
    jump();
    window.addEventListener("hashchange", jump);
    return () => window.removeEventListener("hashchange", jump);
  }, []);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const sections = Array.from(document.querySelectorAll<HTMLElement>(".docs-content section[id]"));
        const header = window.matchMedia("(max-width:680px)").matches ? navRef.current?.getBoundingClientRect().bottom ?? 160 : document.querySelector<HTMLElement>(".docs-header")?.getBoundingClientRect().bottom ?? 60;
        let current: HTMLElement | undefined = sections[0];
        for (const section of sections) {
          if (section.getBoundingClientRect().top > header + 60) break;
          current = section;
        }
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = sections.at(-1);
        if (current) setActive(current.id);
      });
    };
    update();
    window.addEventListener("scroll", update, {passive:true});
    window.addEventListener("resize", update);
    return () => {cancelAnimationFrame(frame);window.removeEventListener("scroll",update);window.removeEventListener("resize",update);};
  }, [query]);
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>('a[aria-current="location"]');
    if (!nav || !item || !item.getClientRects().length) return;
    const bounds = nav.getBoundingClientRect(), selected = item.getBoundingClientRect();
    if (selected.bottom > bounds.bottom) nav.scrollTop += selected.bottom - bounds.bottom + 12;
    else if (selected.top < bounds.top) nav.scrollTop -= bounds.top - selected.top + 12;
  }, [active]);
  useEffect(() => {
    try { document.documentElement.dataset.theme = localStorage.getItem("network-studio-theme") === "light" ? "light" : "dark"; } catch { document.documentElement.dataset.theme = "dark"; }
  }, []);
  return <div className="docs-shell">
    <header className="docs-header"><a className="docs-brand" href="../"><BookOpen size={19}/>Network Studio <span>Documentation</span></a><a href="../" className="docs-back"><ArrowLeft size={16}/>{label("Retour au studio","Back to Studio")}</a><select aria-label={label("Langue","Language")} value={language} onChange={event=>setLanguage(event.target.value as "fr"|"en")}><option value="fr">FR</option><option value="en">EN</option></select></header>
    <aside ref={navRef} className="docs-nav"><label className="docs-search"><Search size={16}/><input aria-label={label("Rechercher dans la documentation","Search documentation")} placeholder={label("Rechercher…","Search…")} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <nav aria-label={label("Sommaire","Contents")}><a href="#getting-started" aria-current={active==="getting-started"?"location":undefined}>{label("Bien démarrer","Getting started")}</a><a href="#configuration-workflow" aria-current={active==="configuration-workflow"?"location":undefined}>{label("Préparer une configuration","Configuration workflow")}</a><h2>{label("Technologies réseau","Networking technologies")}</h2>{matches.map(topic=><a key={topic.name} href={`#${guideTopicId(topic.name)}`} aria-current={active===guideTopicId(topic.name)?"location":undefined}><TopicIcon id={guideTopicId(topic.name)}/>{t(topic.name)}</a>)}</nav>
      <select className="docs-mobile-jump" aria-label={label("Aller à une section","Jump to section")} value={active} onChange={event=>{const id=event.target.value; if (location.hash===`#${id}`) { document.getElementById(id)?.scrollIntoView({block:"start"}); setActive(id); } else location.hash=id; }}><option value="getting-started">{label("Bien démarrer","Getting started")}</option><option value="configuration-workflow">{label("Préparer une configuration","Configuration workflow")}</option>{matches.map(topic=><option key={topic.name} value={guideTopicId(topic.name)}>{t(topic.name)}</option>)}</select>
    </aside>
    <main className="docs-content">
      <section id="getting-started"><p className="docs-kicker">Network Studio / Documentation</p><h1>{label("Guide de conception réseau","Network design guide")}</h1><p>{label("Concevez votre réseau, configurez les équipements et préparez les scripts et vérifications à partir du même projet. Les fiches ci-dessous expliquent les technologies et leur utilisation.","Design your network, configure devices and prepare scripts and verification from the same project. The references below explain the technologies and their use.")}</p></section>
      <section id="configuration-workflow"><h2>{label("Préparer une configuration","Prepare a configuration")}</h2><ol>
        <li><strong>{label("Concevoir","Design")}</strong> — {label("Créez les sites, ajoutez le matériel et reliez les ports. Définissez les sous-réseaux et les VLAN selon les besoins.","Create sites, add hardware and connect ports. Define subnets and VLANs based on requirements.")}</li>
        <li><strong>{label("Configurer","Configure")}</strong> — {label("Sélectionnez un équipement puis Configurer pour ouvrir ses réglages dans un onglet. Le mode Guidé explique les étapes. Le mode Compact privilégie les formulaires. Vous pouvez aussi cliquer directement sur un port.","Select a device and then Configure to open its settings in a tab. Guided mode explains the steps. Compact mode focuses on the forms. You can also click a port directly.")}</li>
        <li><strong>{label("Vérifier","Verify")}</strong> — {label("Consultez les diagnostics, les commandes de contrôle et les résultats de simulation. Corrigez les incohérences et testez le réseau en laboratoire.","Review diagnostics, verification commands and simulation results. Fix inconsistencies and test the network in a lab.")}</li>
        <li><strong>{label("Préparer","Prepare")}</strong> — {label("Dans Production, vérifiez les scripts par équipement, le modèle et la version du firmware. Documentez les essais, la sauvegarde et le retour arrière avant intervention.","In Production, review each device script, model and firmware version. Document tests, backup and rollback before deployment.")}</li>
      </ol></section>
      {matches.map(topic=>{const translated=guideEnglish[topic.name];const procedure=guideProcedures[guideTopicId(topic.name)];return <section id={guideTopicId(topic.name)} key={topic.name}><h2 className="docs-topic-title"><TopicIcon id={guideTopicId(topic.name)} size={22}/>{t(topic.name)}</h2><h3>{label("À quoi ça sert ?","What is it for?")}</h3><p>{fr?topic.meaning:translated?.[0]??topic.meaning}</p><h3>{label("Exemple","Example")}</h3><p>{fr?topic.example:translated?.[1]??topic.example}</p><TopicDiagram id={guideTopicId(topic.name)} language={language}/><h3>{label("Comment configurer","How to configure")}</h3><p>{fr?topic.steps:translated?.[2]??topic.steps}</p>{procedure&&<><h3>{label("Étapes dans le studio","Steps in the studio")}</h3><ol>{procedure[language].map(step=><li key={step}>{step}</li>)}</ol>{procedure.checks.length>0&&<><h3>{label("Commandes de vérification selon le profil","Verification commands by profile")}</h3><pre className="docs-commands">{procedure.checks.join("\n")}</pre></>}</>}<a className="docs-section-link" href={`#${guideTopicId(topic.name)}`}>{label("Lien vers cette fiche","Link to this section")} #</a></section>;})}
      {!matches.length&&<p>{label("Aucune technologie ne correspond.","No matching technology.")}</p>}
    </main>
  </div>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><LanguageProvider><Documentation/></LanguageProvider></StrictMode>);
