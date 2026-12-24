import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import packageJson from "../../package.json";
import { face, found, stubApi } from "../test-api";
import { LiveCamera } from "./LiveCamera";

const detector = vi.hoisted(() => ({
  create: vi.fn(),
  detections: [] as unknown[],
  close: vi.fn(),
}));
vi.mock("@mediapipe/tasks-vision", () => ({
  FaceDetector: { createFromOptions: detector.create },
}));
vi.mock("../images", () => ({ captureRegion: async () => new Blob(["crop"]) }));

const stop = vi.fn();
let now: number;
let nextFrame: (() => void) | undefined;

/** Shows the camera's next frame, `ms` after the last one. */
const frame = (ms = 100) =>
  act(async () => {
    now += ms;
    nextFrame?.();
  });

const seen = (originX: number) => ({
  boundingBox: { originX, originY: 60, width: 80, height: 80 },
  categories: [{ score: 0.9 }],
});

beforeEach(() => {
  now = 10_000;
  nextFrame = undefined;
  stop.mockClear();
  detector.close.mockClear();
  detector.detections = [];
  detector.create.mockReset().mockResolvedValue({
    detectForVideo: () => ({ detections: detector.detections }),
    close: detector.close,
  });
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    nextFrame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => (nextFrame = undefined));
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) },
  });
  const video = HTMLVideoElement.prototype;
  vi.spyOn(video, "play").mockResolvedValue();
  vi.spyOn(video, "readyState", "get").mockReturnValue(4);
  vi.spyOn(video, "videoWidth", "get").mockReturnValue(960); // sampled at half size
  vi.spyOn(video, "videoHeight", "get").mockReturnValue(720);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: () => {},
    getImageData: () => ({ width: 480, height: 360 }),
  } as unknown as CanvasRenderingContext2D);
});

async function start() {
  const onStatus = vi.fn();
  const onFatal = vi.fn();
  const view = render(<LiveCamera onStatus={onStatus} onFatal={onFatal} />);
  await waitFor(() => expect(nextFrame).toBeDefined());
  return { ...view, onStatus, onFatal, status: () => onStatus.mock.lastCall![0] };
}

it("follows a face, names it and checks it again only every few seconds", async () => {
  const fetch = stubApi({ recognize: () => found(face("Fulano")) });
  const { container, status } = await start();
  expect(status()).toMatchObject({ phase: "running", faces: 0 });

  detector.detections = [seen(40)];
  await frame(); // sends it
  await frame(); // shows the answer
  expect(screen.getByText("Fulano · 0.12")).toBeInTheDocument();
  // Found at 40 to 120 of 480, and shown mirrored: 360 to 440 from the left.
  expect(container.querySelector<HTMLElement>(".live-box")!.style.left).toBe("75%");
  expect(status()).toMatchObject({ faces: 1, focus: { match: { distance: 0.12 } } });

  for (let i = 0; i < 40; i++) await frame(); // 4 seconds
  expect(fetch).toHaveBeenCalledTimes(1);
  for (let i = 0; i < 25; i++) await frame();
  expect(fetch).toHaveBeenCalledTimes(2);

  detector.detections = [];
  await frame(1000);
  expect(container.querySelector(".live-box")).toBeNull();
});

it("waits a minute after the server says it was asked too often", async () => {
  const fetch = stubApi({
    recognize: () => Response.json({ detail: "Too many photos" }, { status: 429 }),
  });
  const { status } = await start();
  detector.detections = [seen(40)];
  await frame();
  await frame();
  expect(status().error).toBe("Too many photos");

  await frame(30_000);
  await frame(29_000);
  expect(fetch).toHaveBeenCalledTimes(1);
  await frame(2000);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("turns the camera and the detector off when it closes", async () => {
  const { unmount } = await start();
  unmount();
  expect(stop).toHaveBeenCalled();
  expect(detector.close).toHaveBeenCalled();
  expect(nextFrame).toBeUndefined();
});

it("turns the camera off even if it closes while the camera is starting", async () => {
  let allow!: (stream: unknown) => void;
  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: () => new Promise((resolve) => (allow = resolve)) },
  });
  const { unmount } = render(<LiveCamera onStatus={() => {}} onFatal={() => {}} />);
  unmount();
  await act(async () => allow({ getTracks: () => [{ stop }] }));
  expect(stop).toHaveBeenCalled();
});

it("explains what stopped it from starting", async () => {
  const onFatal = vi.fn();
  detector.create.mockRejectedValue(new Error("no WebAssembly"));
  render(<LiveCamera onStatus={() => {}} onFatal={onFatal} />);
  await waitFor(() => expect(onFatal).toHaveBeenCalledWith(expect.stringMatching(/detector/)));

  vi.stubGlobal("navigator", {
    mediaDevices: { getUserMedia: () => Promise.reject(new DOMException("", "NotAllowedError")) },
  });
  render(<LiveCamera onStatus={() => {}} onFatal={onFatal} />);
  await waitFor(() => expect(onFatal).toHaveBeenCalledWith(expect.stringMatching(/blocked/)));
});

it("loads the detector's runtime in the same version as its library", async () => {
  await start();
  const version = packageJson.dependencies["@mediapipe/tasks-vision"].replace("^", "");
  expect(detector.create.mock.calls[0][0].wasmBinaryPath).toContain(`tasks-vision@${version}/`);
});
