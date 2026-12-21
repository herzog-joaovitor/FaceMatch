import { useEffect, useRef, useState, type DragEvent } from "react";
import { apiUrl, listPersons, recognize, type RecognitionResult } from "../api";
import { captureFrame, mirroredCopy } from "../images";
import { Lineup } from "./Lineup";

interface Source {
  url: string;
  caption: string;
}

type State =
  | { kind: "idle" }
  | { kind: "camera" }
  | { kind: "analyzing"; source: Source }
  | { kind: "done"; source: Source; result: RecognitionResult }
  | { kind: "error"; source?: Source; message: string };

const STAGE_HEIGHT = 440; // px; photos are scaled to this height, within the column width

const faceLabel = (index: number) => String.fromCharCode(65 + index); // A, B, C…

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

export function Scanner({ indexed, onOpenPerson }: {
  indexed?: number;
  onOpenPerson: (id: number) => void;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [selected, setSelected] = useState(0);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<string | null>(null);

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
    stopCamera();
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    const source = { url: URL.createObjectURL(image), caption };
    urlRef.current = source.url;
    setImageSize(null);
    setState({ kind: "analyzing", source });
    try {
      const result = await recognize(image);
      const firstMatch = result.faces.findIndex((face) => face.match);
      setSelected(Math.max(firstMatch, 0));
      setState({ kind: "done", source, result });
    } catch (error) {
      setState({ kind: "error", source, message: errorMessage(error) });
    }
  }

  async function trySample() {
    try {
      const { total } = await listPersons({ limit: 1 });
      const { items } = await listPersons({ limit: 1, offset: Math.floor(Math.random() * total) });
      const person = items[0];
      const photo = await fetch(apiUrl(person.photo)).then((r) => {
        if (!r.ok) throw new Error("Couldn't load a photo from the list. Try again.");
        return r.blob();
      });
      await analyze(await mirroredCopy(photo), `Mirrored copy of ${person.name}'s listed photo`);
    } catch (error) {
      setState({ kind: "error", message: errorMessage(error) });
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
        message: blocked
          ? "Camera access is blocked. Allow it in your browser's site settings, or upload a photo."
          : "No camera is available. Upload a photo instead.",
      });
    }
  }

  async function takePhoto() {
    if (videoRef.current) await analyze(await captureFrame(videoRef.current), "Camera photo");
  }

  function openFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setState({ kind: "error", message: `${file.name} isn't an image. Choose a JPEG or PNG.` });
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
        Try a photo from the list
      </button>
      <button
        type="button"
        className="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
      >
        Upload a photo
      </button>
      <button type="button" className="button" onClick={startCamera} disabled={busy}>
        Use camera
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
        {state.kind === "camera" ? (
          <>
            <div className="stage">
              <video ref={videoRef} className="stage-video" autoPlay playsInline muted />
            </div>
            <div className="actions">
              <button type="button" className="button primary" onClick={takePhoto}>
                Take photo
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  stopCamera();
                  setState({ kind: "idle" });
                }}
              >
                Cancel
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
                    setImageSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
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
                      aria-label={`Face ${faceLabel(index)}: ${
                        face.match ? `possible match, ${face.match.person.name}` : "no match"
                      }`}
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
              <p>Drop a photo here, or pick one of the options below.</p>
              <p className="muted">JPEG or PNG, up to 10 MB. Front-facing, well-lit faces work best.</p>
            </div>
            {actions}
          </>
        )}
      </div>

      <div className="results" aria-live="polite">
        {state.kind === "analyzing" && (
          <p className="results-status">
            Looking for faces and comparing them with{" "}
            {indexed ? `${indexed} people` : "everyone"} on the list…
          </p>
        )}
        {state.kind === "error" && (
          <p className="results-status error" role="alert">
            {state.message}
          </p>
        )}
        {(state.kind === "idle" || state.kind === "camera") && (
          <div className="results-intro">
            <h3>Results show up here</h3>
            <p>
              For each face in your photo, you'll see the three people on the list who look most
              alike, with how close each one is.
            </p>
          </div>
        )}
        {result && result.faces.length === 0 && (
          <p className="results-status">
            No face found in this photo. Try one where the face is front-on and well lit.
          </p>
        )}
        {result && result.faces.length > 1 && (
          <div className="face-picker" role="group" aria-label="Faces found">
            {result.faces.map((face, index) => (
              <button
                type="button"
                key={index}
                className="face-pick"
                aria-pressed={index === selected}
                onClick={() => setSelected(index)}
              >
                Face {faceLabel(index)}
                {face.match && <span className="tape small">Match</span>}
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
          Photos are analysed in memory and never stored. A match means two faces look alike to the
          model, not that they belong to the same person.
        </p>
      </div>
    </div>
  );
}
