import type { FaceDetector } from "@mediapipe/tasks-vision";
import { useEffect, useRef, useState } from "react";
import { ApiError, recognize, type DetectedFace } from "../api";
import { errorMessage, useLanguage } from "../i18n";
import { captureRegion } from "../images";
import {
  cropRect,
  focusTrack,
  nextToCheck,
  updateTracks,
  type Rect,
  type Track,
} from "../live/tracker";

const MODEL_PATH = "/models/blaze_face_short_range.tflite";
// MediaPipe's WebAssembly runtime (14 MB) comes from jsDelivr, which serves it Brotli-compressed
// (3.5 MB) and cacheable. Keep the version in step with @mediapipe/tasks-vision in package.json.
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm";
/** Frames are scaled down to this longer side before detection: plenty for faces near the camera. */
const DETECT_SIZE = 480;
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
  return FaceDetector.createFromOptions(
    {
      wasmLoaderPath: `${WASM_BASE}/vision_wasm_internal.js`,
      wasmBinaryPath: `${WASM_BASE}/vision_wasm_internal.wasm`,
    },
    {
      // The CPU delegate: BlazeFace is small enough to run in real time without a GPU, and the
      // GPU delegate silently finds nothing on phone GPUs that lack float render targets.
      baseOptions: { modelAssetPath: MODEL_PATH, delegate: "CPU" },
      runningMode: "VIDEO",
      minDetectionConfidence: 0.5,
    },
  );
}

/**
 * Copies the current video frame into a small 2D canvas and returns its pixels. Plain pixel data
 * keeps WebGL, and its driver-specific video upload, out of detection entirely.
 */
class FrameSampler {
  private canvas = document.createElement("canvas");
  private context = this.canvas.getContext("2d", { willReadFrequently: true })!;
  /** Video pixels per sampled pixel. */
  scale = 1;

  sample(video: HTMLVideoElement): ImageData {
    this.scale = Math.max(1, Math.max(video.videoWidth, video.videoHeight) / DETECT_SIZE);
    const w = Math.round(video.videoWidth / this.scale);
    const h = Math.round(video.videoHeight / this.scale);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.context.drawImage(video, 0, 0, w, h);
    return this.context.getImageData(0, 0, w, h);
  }
}

/** With ?debug in the URL, live mode shows what the detector sees, for troubleshooting on phones. */
const DEBUG = new URLSearchParams(location.search).has("debug");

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
export function LiveCamera({
  onStatus,
  onFatal,
}: {
  onStatus: (status: LiveStatus) => void;
  onFatal: (message: string) => void;
}) {
  const { t } = useLanguage();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [debug, setDebug] = useState("");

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

    const sampler = new FrameSampler();
    let frames = 0;
    let shown = { w: 0, h: 0 };

    function loop() {
      const video = videoRef.current;
      if (cancelled || !video || !detector) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        // Phones can rotate, or switch resolution, mid-stream.
        if (video.videoWidth !== shown.w || video.videoHeight !== shown.h) {
          shown = { w: video.videoWidth, h: video.videoHeight };
          setSize(shown);
        }
        const now = performance.now();
        const pixels = sampler.sample(video);
        const k = sampler.scale;
        const found = detector.detectForVideo(pixels, now).detections;
        const detections: Rect[] = found.flatMap(({ boundingBox: b }) =>
          b ? [{ x: b.originX * k, y: b.originY * k, w: b.width * k, h: b.height * k }] : [],
        );
        if (DEBUG && ++frames % 15 === 0) {
          const ms = (performance.now() - now).toFixed(0);
          const score = found[0]?.categories[0]?.score.toFixed(2) ?? "-";
          setDebug(
            `video ${shown.w}×${shown.h} · input ${pixels.width}×${pixels.height} · ` +
              `${ms} ms/frame · faces ${found.length} · score ${score}`,
          );
        }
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
      // Load the detector while the camera starts, instead of after.
      const loading = createDetector();
      loading.catch(() => {}); // handled below, once the camera is up
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 } },
        });
      } catch (e) {
        const blocked = e instanceof DOMException && e.name === "NotAllowedError";
        if (!cancelled)
          latest.current.onFatal(blocked ? t.scanner.cameraBlocked : t.scanner.noCamera);
        return;
      }
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop());
        void loading.then(
          (d) => d.close(),
          () => {},
        );
        return;
      }
      const video = videoRef.current!;
      video.srcObject = stream;
      try {
        await video.play();
        detector = await loading;
      } catch {
        if (!cancelled) latest.current.onFatal(t.scanner.live.detectorFailed);
        return;
      }
      if (cancelled) return detector.close();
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
            ? {
                aspectRatio: `${size.w} / ${size.h}`,
                width: `min(100%, ${(VIEW_HEIGHT * size.w) / size.h}px)`,
              }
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
      {DEBUG && <p className="live-debug">{debug || "…"}</p>}
    </div>
  );
}
