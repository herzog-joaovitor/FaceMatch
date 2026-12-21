import { useEffect, useRef, useState } from "react";
import { apiUrl, getPerson, type Person } from "../api";

const REPORT_URL = "https://www.disquedenuncia.org.br/denuncie";

const FIELDS: [keyof Person, string][] = [
  ["nickname", "Nickname"],
  ["status", "Status"],
  ["faction", "Faction"],
  ["role", "Role"],
  ["area", "Area of activity"],
  ["birth_date", "Born"],
  ["birthplace", "Birthplace"],
  ["crimes", "Charges"],
];

export function PersonDialog({ personId, onClose }: {
  personId: number | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [loaded, setLoaded] = useState<{ id: number; person?: Person; error?: string } | null>(
    null,
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (personId === null) {
      dialog?.close();
      return;
    }
    if (!dialog?.open) dialog?.showModal();
    const controller = new AbortController();
    getPerson(personId, controller.signal)
      .then((person) => setLoaded({ id: personId, person }))
      .catch((e: Error) => e.name !== "AbortError" && setLoaded({ id: personId, error: e.message }));
    return () => controller.abort();
  }, [personId]);

  // Only show what was loaded for the person currently open.
  const current = loaded?.id === personId ? loaded : null;
  const person = current?.person;
  const error = current?.error;

  return (
    <dialog
      ref={dialogRef}
      className="person-dialog"
      onClose={onClose}
      onClick={(event) => event.target === dialogRef.current && onClose()}
      aria-labelledby="person-name"
    >
      <button type="button" className="dialog-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      {error && (
        <p className="results-status error" role="alert">
          {error}
        </p>
      )}
      {!person && !error && <p className="results-status">Loading…</p>}
      {person && (
        <article className="person">
          <img className="person-photo" src={apiUrl(person.photo)} alt={person.name} />
          <div className="person-body">
            <h2 id="person-name">{person.name}</h2>
            <dl className="person-fields">
              {FIELDS.map(([key, label]) =>
                person[key] ? (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{String(person[key])}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {person.history && (
              <details className="person-history">
                <summary>Background</summary>
                <p>{person.history}</p>
              </details>
            )}
            <p className="person-note">
              Details as published, in Portuguese, by Disque Denúncia.
            </p>
            <div className="actions">
              <a className="button" href={person.source_url} target="_blank" rel="noreferrer">
                View official listing
              </a>
              <a className="button primary" href={REPORT_URL} target="_blank" rel="noreferrer">
                Report information anonymously
              </a>
            </div>
          </div>
        </article>
      )}
    </dialog>
  );
}
