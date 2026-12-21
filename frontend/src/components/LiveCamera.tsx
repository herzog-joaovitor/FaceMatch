import type { FaceDetector } from "@mediapipe/tasks-vision";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import { useEffect, useRef, useState } from "react";
import { ApiError, recognize, type DetectedFace } from "../api";
import { errorMessage, useLanguage } from "../i18n";
import { captureRegion } from "../images";
import { cropRect, focusTrack, nextToCheck, updateTracks, type Rect, type Track } from "../live/tracker";

const MODEL_PATH = "/models/blaze_face_short_range.tflite";
const VIEW_HEIGHT = 520; // px; the live view is scaled to this height, within the column width
/** At most one recognition every 3.5 s: within the API's limit of 20 a minute per visitor. */
const MIN_INTERVAL_MS = 3500;
/** How often a face that stays in view is compared again. */
const RECHECK_MS = 6000;
/** After the API's rate limit is hit, wait this long before trying again. */
const RATE_LIMITED_PAUSE_MS = 60_000;

export interface LiveStatus {
  phase: "starting" | "running";
  faces: number;
  /** The latest recognition of the largest face in view (see Track.result). */
  focus: DetectedFace | null | undefined;
  threshold: number;
  error: string | null;
}

async function createDetector(): Promise<FaceDetector> {
  // Loaded on demand, so the page itself stays light.
  const { FaceDetector } = await import("@mediapipe/tasks-vision");
  const create = (delegate: "GPU" | "CPU") =>
    FaceDetector.createFromOptions(
      { wasmLoaderPath, wasmBinaryPath },
      {
        baseOptions: { modelAssetPath: MODEL_PATH, delegate },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.6,
      },
    );
  try {
    return await create("GPU");
  } catch {
    return create("CPU"); // no WebGL: slower, but works
  }
}

/** The largest face the server found in a crop: normally the only one. */
function largest(faces: DetectedFace[]): DetectedFace | null {
  return faces.reduce<DetectedFace | null>(
    (best, face) => (!best || face.box.w * face.box.h > best.box.w * best.box.h ? face : best),
    null,
  );
}

/**
 * Live camera view: faces are detected in the browser on every frame and followed with a box,
 * and each one is sent (as a crop) for recognition every few seconds.
 */
export function LiveCamera({ onStatus, onFatal }: {
  onStatus: (status: LiveStatus) => void;
  onFatal: (message: string) => void;
}) {
  const { t } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);

  // Callbacks and text change between renders; the loop below reads the latest through refs.
  const latest = useRef({ onStatus, onFatal, t });
  useEffect(() => {
    latest.current = { onStatus, onFatal, t };
  });

  useEffect(() => {
    let cancelled = false;
    let frame = 0;
    let stream: MediaStream | null = null;
    let detector: FaceDetector | null = null;

    let live: Track[] = [];
    let nextId = 1;
    let inFlight = false;
    let nextCheckAt = 0;
    let threshold = 0.2;
    let error: string | null = null;
    let lastStatus = "";

    const report = (phase: LiveStatus["phase"], now: number) => {
      const focus = focusTrack(live, now);
      const status: LiveStatus = {
        phase,
        faces: live.filter((track) => track.lastSeen === now).length,
        focus: focus?.result,
        threshold,
        error,
      };
      // Only tell the parent when something it shows has changed, not on every frame.
      const key = JSON.stringify([phase, status.faces, focus?.id, focus?.checkedAt, error]);
      if (key !== lastStatus) {
        lastStatus = key;
        latest.current.onStatus(status);
      }
    };

    async function check(track: Track, video: HTMLVideoElement) {
      inFlight = true;
      track.checking = true;
      nextCheckAt = performance.now() + MIN_INTERVAL_MS;
      try {
        const crop = cropRect(track.box, video.videoWidth, video.videoHeight);
        const result = await recognize(await captureRegion(video, crop));
        threshold = result.threshold;
        // If the server can't find the face in this crop, keep the previous answer, if any.
        track.result = largest(result.faces) ?? (track.result || null);
        error = null;
      } catch (e) {
        if (e instanceof ApiError && e.status === 429) {
          nextCheckAt = performance.now() + RATE_LIMITED_PAUSE_MS;
        }
        error = errorMessage(e, latest.current.t);
      } finally {
        track.checking = false;
        track.checkedAt = performance.now();
        inFlight = false;
      }
    }

    function loop() {
      const video = videoRef.current;
      if (cancelled || !video || !detector) return;
      if (video.readyState >= 2) {
        const now = performance.now();
        const detections: Rect[] = detector
          .detectForVideo(video, now)
          .detections.flatMap(({ boundingBox: b }) =>
            b ? [{ x: b.originX, y: b.originY, w: b.width, h: b.height }] : [],
          );
        live = updateTracks(live, detections, now, () => nextId++);
        if (!inFlight && now >= nextCheckAt) {
          const track = nextToCheck(live, now, RECHECK_MS);
          if (track) void check(track, video);
        }
        setTracks(live.map((track) => ({ ...track })));
        report("running", now);
      }
      frame = requestAnimationFrame(loop);
    }

    (async () => {
      const { t } = latest.current;
      report("starting", 0);
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 } },
        });
      } catch (e) {
        const blocked = e instanceof DOMException && e.name === "NotAllowedError";
        if (!cancelled) latest.current.onFatal(blocked ? t.scanner.cameraBlocked : t.scanner.noCamera);
        return;
      }
      if (cancelled) return stream.getTracks().forEach((track) => track.stop());
      const video = videoRef.current!;
      video.srcObject = stream;
      try {
        await video.play();
        detector = await createDetector();
      } catch {
        if (!cancelled) latest.current.onFatal(t.scanner.live.detectorFailed);
        return;
      }
      if (cancelled) return detector.close();
      setSize({ w: video.videoWidth, h: video.videoHeight });
      loop();
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      detector?.close();
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const label = (track: Track) => {
    if (track.result === undefined) return t.scanner.live.checking;
    if (track.result === null) return t.scanner.live.unclear;
    const match = track.result.match;
    return match ? `${match.person.name} · ${t.number(match.distance)}` : t.scanner.live.noMatch;
  };

  return (
    <div className="stage">
      <div
        className="live-view"
        style={
          size
            ? { aspectRatio: `${size.w} / ${size.h}`, width: `min(100%, ${(VIEW_HEIGHT * size.w) / size.h}px)` }
            : undefined
        }
      >
        <video ref={videoRef} className="stage-video" autoPlay playsInline muted />
        {size &&
          tracks.map((track) => (
            <div
              key={track.id}
              className="live-box"
              data-match={track.result?.match ? true : undefined}
              style={{
                // The video is shown mirrored, like a selfie camera, so the boxes are too.
                left: `${((size.w - track.box.x - track.box.w) / size.w) * 100}%`,
                top: `${(track.box.y / size.h) * 100}%`,
                width: `${(track.box.w / size.w) * 100}%`,
                height: `${(track.box.h / size.h) * 100}%`,
              }}
            >
              <span className="live-label" data-checking={track.checking || undefined}>
                {label(track)}
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}
