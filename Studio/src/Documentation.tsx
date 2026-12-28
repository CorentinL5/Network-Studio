import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronRight, Search } from "lucide-react";
import { useLanguage } from "./i18n/Language";
import { guideEnglish } from "./i18n/guideEnglish";
import { glossary, guideTopicId } from "./network/guideTopics";
import { guideProcedures } from "./network/guideProcedures";
import { documentationChapters, chapterForTopic, validDocumentationTopic } from "./network/documentationChapters";
import { TopicDiagram, TopicIcon } from "./components/DocumentationDiagrams";
import "./docs.css";

export type DocumentationRequest = { topic?: string };
export function Documentation({ request }: { request?: DocumentationRequest }) {
  const embedded = request !== undefined;
  const { language, t, setLanguage } = useLanguage();
  const fr = language === "fr";
  const label = (f: string, e: string) => fr ? f : e;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(() => validDocumentationTopic(embedded ? request.topic : location.hash.slice(1)));
  const [requestedTopic, setRequestedTopic] = useState(() => ({ id: active }));
  const [expandedChapter, setExpandedChapter] = useState<string | null>(() => chapterForTopic(active).id === "start" ? null : chapterForTopic(active).id);
  const [previousRequest, setPreviousRequest] = useState(request);
  if (previousRequest !== request) {
    setPreviousRequest(request);
    const id = validDocumentationTopic(request?.topic);
    setActive(id);
    setRequestedTopic({ id });
    setExpandedChapter(chapterForTopic(id).id === "start" ? null : chapterForTopic(id).id);
    setQuery("");
  }
  const activeRef = useRef(active);
  useEffect(() => { activeRef.current = active; }, [active]);
  const navRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const chapter = chapterForTopic(active);
  const chapterIndex = documentationChapters.findIndex(group => group.id === chapter.id);
  const previousChapter = documentationChapters[chapterIndex - 1];
  const nextChapter = documentationChapters[chapterIndex + 1];
  const normalize = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const search = normalize(query.trim());
  const introduction = [
    { id: "getting-started", title: label("Bien démarrer", "Getting started"), searchText: "" },
    { id: "configuration-workflow", title: label("Préparer une configuration", "Configuration workflow"), searchText: "" },
  ];
  const topicLinks = [...introduction, ...glossary.map(topic => ({
    id: guideTopicId(topic.name), title: t(topic.name), searchText: `${topic.name} ${topic.meaning} ${guideEnglish[topic.name]?.join(" ")}`,
  }))];
  const groups = documentationChapters.map(group => ({
    ...group, entries: group.topics.flatMap(id => topicLinks.filter(topic => topic.id === id &&
      normalize(`${group.fr} ${group.en} ${topic.title} ${topic.searchText}`).includes(search))),
  })).filter(group => group.entries.length);
  const chapterTopics = chapter.topics.flatMap(id => glossary.filter(topic => guideTopicId(topic.name) === id));
  const mobileTopic = chapter.id === "start" ? groups.find(group => group.id === "start")?.entries[0].id : active;
  const activateTopic = useCallback((topic: string) => {
    const id = validDocumentationTopic(topic);
    setActive(id);
    setRequestedTopic({ id });
    setExpandedChapter(chapterForTopic(id).id === "start" ? null : chapterForTopic(id).id);
    setQuery("");
  }, []);
  const jump = useCallback((id: string) => {
    const section = contentRef.current?.querySelector<HTMLElement>(`section[id="${CSS.escape(id)}"]`);
    if (!section) return;
    if (embedded && contentRef.current) {
      const container = contentRef.current;
      if (section === container.querySelector("section[id]")) container.scrollTop = 0;
      else container.scrollTop += section.getBoundingClientRect().top - container.getBoundingClientRect().top - 16;
    } else if (section === contentRef.current?.querySelector("section[id]")) window.scrollTo({ top: 0 });
    else section.scrollIntoView({ block: "start" });
    setActive(id);
  }, [embedded]);
  function navigate(id: string, event?: MouseEvent<HTMLAnchorElement>) {
    if (event && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0)) return;
    event?.preventDefault();
    if (!embedded && location.hash !== `#${id}`) location.hash = id;
    else activateTopic(id);
  }
  useEffect(() => {
    if (embedded) return;
    const onHash = () => activateTopic(location.hash.slice(1));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [embedded, activateTopic]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => jump(requestedTopic.id));
    return () => cancelAnimationFrame(frame);
  }, [requestedTopic, jump]);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const sections = Array.from(contentRef.current?.querySelectorAll<HTMLElement>("section[id]") ?? []);
        if (!contentRef.current?.getClientRects().length) return;
        const header = embedded ? contentRef.current.getBoundingClientRect().top : window.matchMedia("(max-width:680px)").matches ? navRef.current?.getBoundingClientRect().bottom ?? 160 : shellRef.current?.querySelector<HTMLElement>(".docs-header")?.getBoundingClientRect().bottom ?? 60;
        let current: HTMLElement | undefined = sections[0];
        for (const section of sections) {
          if (section.getBoundingClientRect().top > header + 60) break;
          current = section;
        }
        const content = contentRef.current;
        if (embedded ? content.scrollHeight > content.clientHeight + 4 && content.scrollTop + content.clientHeight >= content.scrollHeight - 4 : document.documentElement.scrollHeight > window.innerHeight + 4 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) current = sections.at(-1);
        if (current) setActive(current.id);
      });
    };
    const scrollTarget = embedded ? contentRef.current : window;
    scrollTarget?.addEventListener("scroll", update, {passive:true});
    window.addEventListener("resize", update);
    return () => {cancelAnimationFrame(frame);scrollTarget?.removeEventListener("scroll",update);window.removeEventListener("resize",update);};
  }, [chapter.id, embedded]);
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>('a[aria-current="location"]');
    if (!nav || !item || !item.getClientRects().length) return;
    const bounds = nav.getBoundingClientRect(), selected = item.getBoundingClientRect();
    if (selected.bottom > bounds.bottom) nav.scrollTop += selected.bottom - bounds.bottom + 12;
    else if (selected.top < bounds.top) nav.scrollTop -= bounds.top - selected.top + 12;
  }, [active]);
  useEffect(() => {
    if (!embedded || !contentRef.current) return;
    const content = contentRef.current;
    let width = content.clientWidth;
    const observer = new ResizeObserver(() => {
      const next = content.clientWidth;
      if (!next || next === width) return;
      width = next; jump(activeRef.current);
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [embedded, jump]);
  useEffect(() => {
    if (embedded) return;
    try { document.documentElement.dataset.theme = localStorage.getItem("network-studio-theme") === "light" ? "light" : "dark"; } catch { document.documentElement.dataset.theme = "dark"; }
  }, [embedded]);
  return <div ref={shellRef} className={`docs-shell${embedded ? " docs-embedded" : ""}`}>
    {!embedded&&<header className="docs-header"><a className="docs-brand" href="../"><BookOpen size={19}/>Network Studio <span>Documentation</span></a><a href="../" className="docs-back"><ArrowLeft size={16}/>{label("Retour au studio","Back to Studio")}</a><select aria-label={label("Langue","Language")} value={language} onChange={event=>setLanguage(event.target.value as "fr"|"en")}><option value="fr">FR</option><option value="en">EN</option></select></header>}
    <aside ref={navRef} className="docs-nav"><label className="docs-search"><Search size={16}/><input aria-label={label("Rechercher dans la documentation","Search documentation")} placeholder={label("Rechercher…","Search…")} value={query} onChange={event=>setQuery(event.target.value)}/></label>
      <nav aria-label={label("Sommaire", "Contents")}>
        {groups.map(group => {
          if (group.id === "start") return <div key={group.id} className="docs-chapter-group">
            <a className="docs-chapter-direct" href={`${embedded ? "./docs/" : ""}#${group.entries[0].id}`}
              onClick={event => navigate(group.entries[0].id, event)} aria-current={chapter.id === "start" ? "location" : undefined}><BookOpen size={14} aria-hidden="true"/>{group[language]}</a>
          </div>;
          const expanded = Boolean(search) || expandedChapter === group.id;
          return <div key={group.id} className="docs-chapter-group">
            <button type="button" className="docs-chapter-button" aria-expanded={expanded} onClick={() => {
              if (search || chapter.id !== group.id) navigate(group.entries[0].id);
              else setExpandedChapter(current => current === group.id ? null : group.id);
            }}>
              <ChevronRight size={14} aria-hidden="true"/><span>{group[language]}</span>
            </button>
            {expanded && <div className="docs-chapter-links">{group.entries.map(topic => <a key={topic.id}
              href={`${embedded ? "./docs/" : ""}#${topic.id}`} onClick={event => navigate(topic.id,event)}
              aria-current={active === topic.id ? "location" : undefined}><TopicIcon id={topic.id}/>{topic.title}</a>)}</div>}
          </div>;
        })}
        {!groups.length && <p className="docs-empty">{label("Aucun résultat", "No results")}</p>}
      </nav>
      <select className="docs-mobile-jump" aria-label={label("Aller à une section", "Jump to section")} value={groups.some(group => group.entries.some(topic => topic.id === mobileTopic)) ? mobileTopic : ""} onChange={event => { if (event.target.value) navigate(event.target.value); }}>
        <option value="" disabled>{label("Choisir une fiche", "Choose a topic")}</option>
        {groups.map(group => group.id === "start" ? <option key={group.id} value={group.entries[0].id}>{group[language]}</option> : <optgroup key={group.id} label={group[language]}>{group.entries.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}</optgroup>)}
      </select>
    </aside>
    <main ref={contentRef} className="docs-content">
      {chapter.id === "start" ? <>
      <section id="getting-started"><p className="docs-kicker">Network Studio / Documentation</p><h1>{label("Guide de conception réseau","Network design guide")}</h1><p>{label("Concevez votre réseau, configurez les équipements et préparez les scripts et vérifications à partir du même projet. Les fiches ci-dessous expliquent les technologies et leur utilisation.","Design your network, configure devices and prepare scripts and verification from the same project. The references below explain the technologies and their use.")}</p></section>
      <section id="configuration-workflow"><h2>{label("Préparer une configuration","Prepare a configuration")}</h2><ol>
        <li><strong>{label("Concevoir","Design")}</strong> — {label("Créez les sites, ajoutez le matériel et reliez les ports. Définissez les sous-réseaux et les VLAN selon les besoins.","Create sites, add hardware and connect ports. Define subnets and VLANs based on requirements.")}</li>
        <li><strong>{label("Configurer","Configure")}</strong> — {label("Sélectionnez un équipement puis Configurer pour ouvrir ses réglages dans un onglet. Le mode Guidé explique les étapes. Le mode Compact privilégie les formulaires. Vous pouvez aussi cliquer directement sur un port.","Select a device and then Configure to open its settings in a tab. Guided mode explains the steps. Compact mode focuses on the forms. You can also click a port directly.")}</li>
        <li><strong>{label("Vérifier","Verify")}</strong> — {label("Consultez les diagnostics, les commandes de contrôle et les résultats de simulation. Corrigez les incohérences et testez le réseau en laboratoire.","Review diagnostics, verification commands and simulation results. Fix inconsistencies and test the network in a lab.")}</li>
        <li><strong>{label("Préparer","Prepare")}</strong> — {label("Dans Production, vérifiez les scripts par équipement, le modèle et la version du firmware. Documentez les essais, la sauvegarde et le retour arrière avant intervention.","In Production, review each device script, model and firmware version. Document tests, backup and rollback before deployment.")}</li>
      </ol></section>
      </> : <h1 className="docs-chapter-title">{chapter[language]}</h1>}
      {chapterTopics.map(topic=>{const translated=guideEnglish[topic.name];const procedure=guideProcedures[guideTopicId(topic.name)];return <section id={guideTopicId(topic.name)} key={topic.name}><h2 className="docs-topic-title"><TopicIcon id={guideTopicId(topic.name)} size={22}/>{t(topic.name)}</h2><h3>{label("À quoi ça sert ?","What is it for?")}</h3><p>{fr?topic.meaning:translated?.[0]??topic.meaning}</p><h3>{label("Exemple","Example")}</h3><p>{fr?topic.example:translated?.[1]??topic.example}</p><TopicDiagram id={guideTopicId(topic.name)} language={language}/><h3>{label("Comment configurer","How to configure")}</h3><p>{fr?topic.steps:translated?.[2]??topic.steps}</p>{procedure&&<><h3>{label("Étapes dans le studio","Steps in the studio")}</h3><ol>{procedure[language].map(step=><li key={step}>{step}</li>)}</ol>{procedure.checks.length>0&&<><h3>{label("Commandes de vérification selon le profil","Verification commands by profile")}</h3><pre className="docs-commands">{procedure.checks.join("\n")}</pre></>}</>}<a className="docs-section-link" href={`${embedded?"./docs/":""}#${guideTopicId(topic.name)}`} onClick={event=>navigate(guideTopicId(topic.name),event)}>{label("Lien vers cette fiche","Link to this section")} #</a></section>;})}
      <nav className="docs-chapter-pagination" aria-label={label("Navigation entre les chapitres", "Chapter navigation")}>
        {previousChapter && <a className="docs-previous-chapter" href={`${embedded ? "./docs/" : ""}#${previousChapter.topics[0]}`} onClick={event => navigate(previousChapter.topics[0], event)}>
          <ArrowLeft size={17} aria-hidden="true"/><span><small>{label("Chapitre précédent", "Previous chapter")}</small><strong>{previousChapter[language]}</strong></span>
        </a>}
        {nextChapter && <a className="docs-next-chapter" href={`${embedded ? "./docs/" : ""}#${nextChapter.topics[0]}`} onClick={event => navigate(nextChapter.topics[0], event)}>
          <span><small>{label("Chapitre suivant", "Next chapter")}</small><strong>{nextChapter[language]}</strong></span><ArrowRight size={17} aria-hidden="true"/>
        </a>}
      </nav>
    </main>
  </div>;
}
