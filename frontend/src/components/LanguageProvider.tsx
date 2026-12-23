import { useEffect, useState, type ReactNode } from "react";
import { LanguageContext, messages, type Lang } from "../i18n";

/** Provides the interface language: Brazilian Portuguese unless ``initial`` says otherwise. */
export function LanguageProvider({
  initial = "pt",
  children,
}: {
  initial?: Lang;
  children: ReactNode;
}) {
  const [lang, setLang] = useState<Lang>(initial);
  const t = messages[lang];

  useEffect(() => {
    document.documentElement.lang = t.htmlLang;
    document.title = t.pageTitle;
    document.querySelector('meta[name="description"]')?.setAttribute("content", t.pageDescription);
  }, [t]);

  return (
    <LanguageContext.Provider
      value={{ lang, t, toggle: () => setLang((current) => (current === "pt" ? "en" : "pt")) }}
    >
      {children}
    </LanguageContext.Provider>
  );
}
