import { useEffect, useRef, useState, type DragEvent } from "react";
import { apiUrl, listPersons, recognize, type RecognitionResult } from "../api";
import { errorMessage, useLanguage } from "../i18n";
import { captureFrame, mirroredCopy } from "../images";
import { Lineup } from "./Lineup";
import { LiveCamera, type LiveStatus } from "./LiveCamera";

interface Source {
  url: string;
  caption: string;
}

type State =
  | { kind: "idle" }
  | { kind: "camera" }
  | { kind: "live" }
  | { kind: "analyzing"; source: Source }
  | { kind: "done"; source: Source; result: RecognitionResult }
  | { kind: "error"; source?: Source; message: string };

const STAGE_HEIGHT = 440; // px; photos are scaled to this height, within the column width

const faceLabel = (index: number) => String.fromCharCode(65 + index); // A, B, C…

export function Scanner({
  indexed,
  onOpenPerson,
}: {
  indexed?: number;
  onOpenPerson: (id: number) => void;
}) {
  const { t } = useLanguage();
  const [state, setState] = useState<State>({ kind: "idle" });
  const [selected, setSelected] = useState(0);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);
  const newest = useRef(0); // the last analysis started: earlier ones no longer matter

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  };

  useEffect(
    () => () => {
      stopCamera();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  useEffect(() => {
    if (state.kind === "camera" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [state.kind]);

  async function analyze(image: Blob, caption: string) {
    const analysis = ++newest.current;
    stopCamera();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const source = { url: URL.createObjectURL(image), caption };
    urlRef.current = source.url;
    setImageSize(null);
    setState({ kind: "analyzing", source });
    try {
      const result = await recognize(image);
      if (analysis !== newest.current) return;
      const firstMatch = result.faces.findIndex((face) => face.match);
      setSelected(Math.max(firstMatch, 0));
      setState({ kind: "done", source, result });
    } catch (error) {
      if (analysis !== newest.current) return;
      setState({ kind: "error", source, message: errorMessage(error, t) });
    }
  }

  async function trySample() {
    try {
      const { total } = await listPersons({ limit: 1 });
      const { items } = await listPersons({ limit: 1, offset: Math.floor(Math.random() * total) });
      const person = items[0];
      const photo = await fetch(apiUrl(person.photo)).then((r) => {
        if (!r.ok) throw new Error(t.scanner.sampleFailed);
        return r.blob();
      });
      await analyze(await mirroredCopy(photo), t.scanner.sampleCaption(person.name));
    } catch (error) {
      setState({ kind: "error", message: errorMessage(error, t) });
    }
  }

  async function startCamera() {
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 } },
      });
      setState({ kind: "camera" });
    } catch (error) {
      const blocked = error instanceof DOMException && error.name === "NotAllowedError";
      setState({
        kind: "error",
        message: blocked ? t.scanner.cameraBlocked : t.scanner.noCamera,
      });
    }
  }

  async function takePhoto() {
    if (videoRef.current)
      await analyze(await captureFrame(videoRef.current), t.scanner.cameraCaption);
  }

  function startLive() {
    stopCamera();
    setLiveStatus(null);
    setState({ kind: "live" });
  }

  function openFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setState({ kind: "error", message: t.scanner.notImage(file.name) });
      return;
    }
    void analyze(file, file.name);
  }

  function onDrop(event: DragEvent) {
    event.preventDefault();
    openFile(event.dataTransfer.files[0]);
  }

  const source = "source" in state ? state.source : undefined;
  const busy = state.kind === "analyzing";
  const result = state.kind === "done" ? state.result : null;

  const actions = (
    <div className="actions">
      <button type="button" className="button primary" onClick={trySample} disabled={busy}>
        {t.scanner.trySample}
      </button>
      <button
        type="button"
        className="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
      >
        {t.scanner.upload}
      </button>
      <button type="button" className="button" onClick={startCamera} disabled={busy}>
        {t.scanner.useCamera}
      </button>
      <button type="button" className="button" onClick={startLive} disabled={busy}>
        {t.scanner.live.start}
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          openFile(event.target.files?.[0]);
          event.target.value = "";
        }}
      />
    </div>
  );

  return (
    <div className="scanner">
      <div className="stage-column" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
        {state.kind === "live" ? (
          <>
            <LiveCamera
              onStatus={setLiveStatus}
              onFatal={(message) => setState({ kind: "error", message })}
            />
            <div className="actions">
              <button
                type="button"
                className="button primary"
                onClick={() => setState({ kind: "idle" })}
              >
                {t.scanner.live.stop}
              </button>
            </div>
          </>
        ) : state.kind === "camera" ? (
          <>
            <div className="stage">
              <video ref={videoRef} className="stage-video" autoPlay playsInline muted />
            </div>
            <div className="actions">
              <button type="button" className="button primary" onClick={takePhoto}>
                {t.scanner.takePhoto}
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  stopCamera();
                  setState({ kind: "idle" });
                }}
              >
                {t.scanner.cancel}
              </button>
            </div>
          </>
        ) : source ? (
          <>
            <figure className="stage">
              <div
                className="stage-image"
                data-scanning={busy || undefined}
                style={
                  imageSize
                    ? { width: `min(100%, ${(STAGE_HEIGHT * imageSize.w) / imageSize.h}px)` }
                    : undefined
                }
              >
                <img
                  src={source.url}
                  alt={source.caption}
                  onLoad={(e) =>
                    setImageSize({
                      w: e.currentTarget.naturalWidth,
                      h: e.currentTarget.naturalHeight,
                    })
                  }
                />
                {result &&
                  imageSize &&
                  result.faces.map((face, index) => (
                    <button
                      type="button"
                      key={index}
                      className="face-box"
                      data-match={face.match ? true : undefined}
                      aria-pressed={index === selected}
                      aria-label={t.scanner.faceBox(
                        faceLabel(index),
                        face.match?.person.name ?? null,
                      )}
                      style={{
                        left: `${(face.box.x / imageSize.w) * 100}%`,
                        top: `${(face.box.y / imageSize.h) * 100}%`,
                        width: `${(face.box.w / imageSize.w) * 100}%`,
                        height: `${(face.box.h / imageSize.h) * 100}%`,
                      }}
                      onClick={() => setSelected(index)}
                    >
                      {result.faces.length > 1 && (
                        <span className="face-tag">{faceLabel(index)}</span>
                      )}
                    </button>
                  ))}
              </div>
              <figcaption>{source.caption}</figcaption>
            </figure>
            {actions}
          </>
        ) : (
          <>
            <div className="stage stage-empty">
              <p>{t.scanner.dropHere}</p>
              <p className="muted">{t.scanner.dropHint}</p>
            </div>
            {actions}
          </>
        )}
      </div>

      <div className="results" aria-live="polite">
        {state.kind === "analyzing" && (
          <p className="results-status">{t.scanner.analyzing(indexed)}</p>
        )}
        {state.kind === "error" && (
          <p className="results-status error" role="alert">
            {state.message}
          </p>
        )}
        {(state.kind === "idle" || state.kind === "camera") && (
          <div className="results-intro">
            <h3>{t.scanner.resultsTitle}</h3>
            <p>{t.scanner.resultsIntro}</p>
          </div>
        )}
        {state.kind === "live" && (
          <LiveResults status={liveStatus} indexed={indexed} onOpenPerson={onOpenPerson} />
        )}
        {result && result.faces.length === 0 && (
          <p className="results-status">{t.scanner.noFace}</p>
        )}
        {result && result.faces.length > 1 && (
          <div className="face-picker" role="group" aria-label={t.scanner.facesFound}>
            {result.faces.map((face, index) => (
              <button
                type="button"
                key={index}
                className="face-pick"
                aria-pressed={index === selected}
                onClick={() => setSelected(index)}
              >
                {t.scanner.face(faceLabel(index))}
                {face.match && <span className="tape small">{t.scanner.matchTag}</span>}
              </button>
            ))}
          </div>
        )}
        {result && result.faces[selected] && (
          <Lineup
            face={result.faces[selected]}
            threshold={result.threshold}
            onOpenPerson={onOpenPerson}
          />
        )}
        <p className="fine-print">
          {state.kind === "live" ? t.scanner.live.note : t.scanner.finePrint}
        </p>
      </div>
    </div>
  );
}

/** The results panel in live mode: what the camera sees, then the latest lineup for the main face. */
function LiveResults({
  status,
  indexed,
  onOpenPerson,
}: {
  status: LiveStatus | null;
  indexed?: number;
  onOpenPerson: (id: number) => void;
}) {
  const { t } = useLanguage();
  if (!status || status.phase === "starting") {
    return <p className="results-status">{t.scanner.live.starting}</p>;
  }
  return (
    <>
      {status.error && (
        <p className="results-status error" role="alert">
          {status.error}
        </p>
      )}
      {status.faces === 0 ? (
        <p className="results-status">{t.scanner.live.looking}</p>
      ) : status.focus === undefined ? (
        <p className="results-status">{t.scanner.analyzing(indexed)}</p>
      ) : status.focus === null ? (
        <p className="results-status">{t.scanner.noFace}</p>
      ) : (
        <Lineup face={status.focus} threshold={status.threshold} onOpenPerson={onOpenPerson} />
      )}
    </>
  );
}
