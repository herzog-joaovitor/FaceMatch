import { useEffect, useRef, useState } from "react";
import { apiUrl, getPerson, type Person } from "../api";
import { errorMessage, useLanguage } from "../i18n";

const REPORT_URL = "https://www.disquedenuncia.org.br/denuncie";

const FIELDS = [
  "nickname",
  "status",
  "faction",
  "role",
  "area",
  "birth_date",
  "birthplace",
  "crimes",
] as const satisfies readonly (keyof Person)[];

export function PersonDialog({
  personId,
  onClose,
}: {
  personId: number | null;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [loaded, setLoaded] = useState<{ id: number; person?: Person; error?: unknown } | null>(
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
      .catch((e: Error) => e.name !== "AbortError" && setLoaded({ id: personId, error: e }));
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
      <button type="button" className="dialog-close" onClick={onClose} aria-label={t.person.close}>
        ×
      </button>
      {error !== undefined && (
        <p className="results-status error" role="alert">
          {errorMessage(error, t)}
        </p>
      )}
      {!person && error === undefined && <p className="results-status">{t.person.loading}</p>}
      {person && (
        <article className="person">
          <img className="person-photo" src={apiUrl(person.photo)} alt={person.name} />
          <div className="person-body">
            <h2 id="person-name">{person.name}</h2>
            <dl className="person-fields">
              {FIELDS.map((key) =>
                person[key] ? (
                  <div key={key}>
                    <dt>{t.person.fields[key]}</dt>
                    <dd>{person[key]}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {person.history && (
              <details className="person-history">
                <summary>{t.person.history}</summary>
                <p>{person.history}</p>
              </details>
            )}
            <p className="person-note">{t.person.note}</p>
            <div className="actions">
              <a className="button" href={person.source_url} target="_blank" rel="noreferrer">
                {t.person.official}
              </a>
              <a className="button primary" href={REPORT_URL} target="_blank" rel="noreferrer">
                {t.person.report}
              </a>
            </div>
          </div>
        </article>
      )}
    </dialog>
  );
}
