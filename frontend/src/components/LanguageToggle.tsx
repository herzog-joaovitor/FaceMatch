import { useLanguage } from "../i18n";

/** The PT | EN switch in the page header. */
export function LanguageToggle() {
  const { lang, t, toggle } = useLanguage();
  return (
    <button
      type="button"
      className="lang-toggle"
      onClick={toggle}
      aria-label={t.language.switchTo}
      title={t.language.switchTo}
    >
      <span lang="pt-BR" data-active={lang === "pt" || undefined}>
        PT
      </span>
      <span lang="en" data-active={lang === "en" || undefined}>
        EN
      </span>
    </button>
  );
}
