import { apiUrl, type DetectedFace } from "../api";

function DistanceMeter({ distance, threshold }: { distance: number; threshold: number }) {
  // The scale runs from 0 to twice the threshold, so the threshold sits in the middle.
  const position = Math.min(distance / (threshold * 2), 1) * 100;
  const under = distance <= threshold;
  return (
    <div className="meter">
      <div
        className="meter-track"
        role="img"
        aria-label={`Distance ${distance.toFixed(2)}, ${under ? "under" : "over"} the ${threshold.toFixed(2)} match threshold`}
      >
        <span className="meter-threshold" />
        <span className="meter-mark" data-under={under || undefined} style={{ left: `${position}%` }} />
      </div>
      <span className="meter-value">{distance.toFixed(2)}</span>
    </div>
  );
}

export function Lineup({ face, threshold, onOpenPerson }: {
  face: DetectedFace;
  threshold: number;
  onOpenPerson: (id: number) => void;
}) {
  return (
    <section className="lineup" aria-label="Closest people on the list">
      <p className="verdict">
        {face.match
          ? `Possible match: ${face.match.person.name}`
          : "No one on the list is close enough to count as a match."}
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
                aria-label={`View details for ${person.name}`}
              >
                <img src={apiUrl(person.photo)} alt="" loading="lazy" />
                {isMatch && <span className="tape">Possible match</span>}
              </button>
              <div className="suspect-caption">
                <p className="suspect-name">{person.name}</p>
                <DistanceMeter distance={distance} threshold={threshold} />
              </div>
            </li>
          );
        })}
      </ol>
      <p className="legend">
        Distance compares two faces: lower means more alike. Under {threshold.toFixed(2)} counts as
        a possible match.
      </p>
    </section>
  );
}
