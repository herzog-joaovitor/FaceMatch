import { useEffect, useRef, useState } from "react";
import { apiUrl, listPersons, type PersonSummary } from "../api";
import { errorMessage, useLanguage } from "../i18n";

const PAGE_SIZE = 24;

export function WantedList({ onOpenPerson }: { onOpenPerson: (id: number) => void }) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const search = useRef(new AbortController()); // aborted once the search changes

  // Reload from the start whenever the search changes (debounced while typing).
  useEffect(() => {
    const controller = new AbortController();
    search.current = controller;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      listPersons({ q: query.trim(), limit: PAGE_SIZE }, controller.signal)
        .then((page) => {
          setPeople(page.items);
          setTotal(page.total);
        })
        .catch((e: Error) => e.name !== "AbortError" && setError(e))
        .finally(() => !controller.signal.aborted && setLoading(false));
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, attempt]);

  async function showMore() {
    const { signal } = search.current;
    setLoading(true);
    try {
      const page = await listPersons(
        { q: query.trim(), limit: PAGE_SIZE, offset: people.length },
        signal,
      );
      setPeople((current) => [...current, ...page.items]);
      setTotal(page.total);
    } catch (e) {
      if (!signal.aborted) setError(e);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }

  const remaining = total - people.length;

  return (
    <div className="wanted">
      <label className="search">
        <span>{t.list.search}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t.list.placeholder}
        />
      </label>

      {error ? (
        <p className="results-status error" role="alert">
          {errorMessage(error, t)}{" "}
          <button type="button" className="link-button" onClick={() => setAttempt((n) => n + 1)}>
            {t.list.tryAgain}
          </button>
        </p>
      ) : !loading && people.length === 0 ? (
        <p className="results-status">{t.list.noResults(query.trim())}</p>
      ) : (
        <ul className="portraits" aria-busy={loading}>
          {people.map((person) => (
            <li key={person.id}>
              <button type="button" className="portrait" onClick={() => onOpenPerson(person.id)}>
                <img src={apiUrl(person.photo)} alt="" loading="lazy" />
                <span className="portrait-name">{person.name}</span>
                {person.nickname && <span className="portrait-alias">“{person.nickname}”</span>}
                {person.status && <span className="portrait-status">{person.status}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {remaining > 0 && !error && (
        <button type="button" className="button" onClick={showMore} disabled={loading}>
          {loading ? t.list.loading : t.list.showMore(remaining)}
        </button>
      )}
    </div>
  );
}
