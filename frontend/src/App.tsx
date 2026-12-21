import { useEffect, useState } from "react";
import { getStats, type Stats } from "./api";
import { PersonDialog } from "./components/PersonDialog";
import { Scanner } from "./components/Scanner";
import { WantedList } from "./components/WantedList";

const REPO_URL = "https://github.com/herzog-joaovitor/facematch";
const SOURCE_URL = "https://www.disquedenuncia.org.br/novo-procurados";

function OfflineNotice() {
  return (
    <div className="offline">
      <h3>The recognition service is offline</h3>
      <p>
        This demo runs on a Python backend with a TensorFlow face model, and it isn’t running right
        now. The <a href={REPO_URL}>source code</a> explains how to run the whole thing locally in a
        few commands.
      </p>
    </div>
  );
}

export default function App() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);
  const [openPerson, setOpenPerson] = useState<number | null>(null);

  useEffect(() => {
    getStats()
      .then(setStats)
      .catch(() => setOffline(true));
  }, []);

  return (
    <>
      <header className="site-header">
        <a className="wordmark" href="#top">
          FaceMatch
        </a>
        <nav aria-label="Sections">
          <a href="#list">Wanted list</a>
          <a href="#how">How it works</a>
          <a href={REPO_URL}>Source code</a>
        </nav>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <h1 id="hero-title">Match a face against Rio’s wanted list</h1>
          <p className="lede">
            Upload a photo or use your camera. FaceMatch finds every face in it and compares each
            one with the {stats ? `${stats.persons} people` : "people"} that{" "}
            <a href={SOURCE_URL}>Disque Denúncia</a> currently lists as wanted in Rio de Janeiro.
          </p>
          {offline ? (
            <OfflineNotice />
          ) : (
            <Scanner indexed={stats?.indexed} onOpenPerson={setOpenPerson} />
          )}
        </section>

        <section id="list" className="section" aria-labelledby="list-title">
          <h2 id="list-title">The wanted list</h2>
          <p className="section-intro">
            Everyone FaceMatch compares against, refreshed from Disque Denúncia’s public listing.
          </p>
          {offline ? (
            <p className="results-status offline-note">
              The list loads from the same service, so it’s unavailable too.
            </p>
          ) : (
            <WantedList onOpenPerson={setOpenPerson} />
          )}
        </section>

        <section id="how" className="section" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <ol className="steps">
            <li>
              <h3>Collect</h3>
              <p>
                A scraper reads Disque Denúncia’s public wanted list and stores each person’s
                details and photo in SQLite. People who are no longer listed are removed.
              </p>
            </li>
            <li>
              <h3>Index</h3>
              <p>
                The {stats?.model ?? "Facenet512"} model turns each listed photo into 512 numbers
                that describe the face. This runs once per photo, ahead of time.
              </p>
            </li>
            <li>
              <h3>Compare</h3>
              <p>
                Faces in your photo get the same treatment and are compared with every stored face
                at once by cosine distance. Under{" "}
                {(stats?.threshold ?? 0.2).toFixed(2)} counts as a possible match.
              </p>
            </li>
          </ol>
          <p className="stack">
            Built with Python, FastAPI, DeepFace and SQLite on the backend, and React with
            TypeScript on the frontend.
          </p>
        </section>
      </main>

      <footer className="site-footer">
        <p>
          An undergraduate thesis (TCC) project by{" "}
          <a href="https://github.com/LeonanMaycon">Leonan Maycon</a> and{" "}
          <a href="https://github.com/herzog-joaovitor">João Vitor</a>.
        </p>
        <p>
          Data from <a href={SOURCE_URL}>Disque Denúncia’s public wanted list</a>. Face recognition
          makes mistakes: if you recognise someone, report it to Disque Denúncia rather than acting
          on a match.
        </p>
      </footer>

      <PersonDialog personId={openPerson} onClose={() => setOpenPerson(null)} />
    </>
  );
}
