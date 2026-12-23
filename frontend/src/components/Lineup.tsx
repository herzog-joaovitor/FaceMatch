import { apiUrl, type DetectedFace } from "../api";
import { useLanguage } from "../i18n";

function DistanceMeter({ distance, threshold }: { distance: number; threshold: number }) {
  const { t } = useLanguage();
  // The scale runs from 0 to twice the threshold, so the threshold sits in the middle.
  const position = Math.min(distance / (threshold * 2), 1) * 100;
  const under = distance <= threshold;
  return (
    <div className="meter">
      <div
        className="meter-track"
        role="img"
        aria-label={t.lineup.meter(t.number(distance), t.number(threshold), under)}
      >
        <span className="meter-threshold" />
        <span
          className="meter-mark"
          data-under={under || undefined}
          style={{ left: `${position}%` }}
        />
      </div>
      <span className="meter-value">{t.number(distance)}</span>
    </div>
  );
}

export function Lineup({
  face,
  threshold,
  onOpenPerson,
}: {
  face: DetectedFace;
  threshold: number;
  onOpenPerson: (id: number) => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="lineup" aria-label={t.lineup.label}>
      <p className="verdict">
        {face.match ? t.lineup.match(face.match.person.name) : t.lineup.noMatch}
      </p>
      <ol className="lineup-wall">
        {face.candidates.map(({ person, distance }) => {
          const isMatch = face.match?.person.id === person.id;
          return (
            <li key={person.id} className="suspect">
              <button
                type="button"
                className="suspect-photo"
                onClick={() => onOpenPerson(person.id)}
                aria-label={t.lineup.viewDetails(person.name)}
              >
                <img src={apiUrl(person.photo)} alt="" loading="lazy" />
                {isMatch && <span className="tape">{t.lineup.tape}</span>}
              </button>
              <div className="suspect-caption">
                <p className="suspect-name">{person.name}</p>
                <DistanceMeter distance={distance} threshold={threshold} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="legend">{t.lineup.legend(t.number(threshold))}</p>
    </section>
  );
}
