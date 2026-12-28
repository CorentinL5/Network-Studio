import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { LanguageProvider } from "./i18n/Language";
import { Documentation } from "./Documentation";

createRoot(document.getElementById("root")!).render(<StrictMode><LanguageProvider><Documentation/></LanguageProvider></StrictMode>);
