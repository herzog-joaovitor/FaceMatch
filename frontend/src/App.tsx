import { useEffect, useState, type ReactNode } from "react";
import { getStats, type Stats } from "./api";
import { PersonDialog } from "./components/PersonDialog";
import { Scanner } from "./components/Scanner";
import { WantedList } from "./components/WantedList";
import { LanguageToggle } from "./components/LanguageToggle";
import { useLanguage } from "./i18n";

const REPO_URL = "https://github.com/herzog-joaovitor/facematch";
const SOURCE_URL = "https://www.disquedenuncia.org.br/novo-procurados";

const linkTo = (href: string) => (text: string) => <a href={href}>{text}</a>;

function OfflineNotice() {
  const { t } = useLanguage();
  return (
    <div className="offline">
      <h3>{t.offline.title}</h3>
      <p>{t.offline.body(linkTo(REPO_URL))}</p>
    </div>
  );
}

export default function App() {
  const { t } = useLanguage();
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);
  const [openPerson, setOpenPerson] = useState<number | null>(null);

  useEffect(() => {
    getStats()
      .then(setStats)
      .catch(() => setOffline(true));
  }, []);

  const threshold = t.number(stats?.threshold ?? 0.2);
  const author = (name: string, user: string): ReactNode => (
    <a href={`https://github.com/${user}`}>{name}</a>
  );

  return (
    <>
      <header className="site-header">
        <a className="wordmark" href="#top">
          FaceMatch
        </a>
        <div className="header-end">
          <nav aria-label={t.nav.label}>
            <a href="#list">{t.nav.list}</a>
            <a href="#how">{t.nav.how}</a>
            <a href={REPO_URL}>{t.nav.source}</a>
          </nav>
          <LanguageToggle />
        </div>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title">{t.hero.title}</h1>
          <p className="lede">{t.hero.lede(stats?.persons, linkTo(SOURCE_URL))}</p>
          {offline ? (
            <OfflineNotice />
          ) : (
            <Scanner indexed={stats?.indexed} onOpenPerson={setOpenPerson} />
          )}
        </section>

        <section id="list" className="section" aria-labelledby="list-title">
          <h2 id="list-title">{t.list.title}</h2>
          <p className="section-intro">{t.list.intro}</p>
          {offline ? (
            <p className="results-status offline-note">{t.offline.list}</p>
          ) : (
            <WantedList onOpenPerson={setOpenPerson} />
          )}
        </section>

        <section id="how" className="section" aria-labelledby="how-title">
          <h2 id="how-title">{t.how.title}</h2>
          <ol className="steps">
            <li>
              <h3>{t.how.collect.title}</h3>
              <p>{t.how.collect.body}</p>
            </li>
            <li>
              <h3>{t.how.index.title}</h3>
              <p>{t.how.index.body(stats?.model ?? "Facenet512")}</p>
            </li>
            <li>
              <h3>{t.how.compare.title}</h3>
              <p>{t.how.compare.body(threshold)}</p>
            </li>
          </ol>
          <p className="stack">{t.how.stack}</p>
        </section>
      </main>

      <footer className="site-footer">
        <p>
          {t.footer.authors(
            author("Leonan Maycon", "LeonanMaycon"),
            author("João Vitor", "herzog-joaovitor"),
          )}
        </p>
        <p>{t.footer.data(linkTo(SOURCE_URL))}</p>
      </footer>

      <PersonDialog personId={openPerson} onClose={() => setOpenPerson(null)} />
    </>
  );
}
