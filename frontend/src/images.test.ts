import { beforeEach, expect, it, vi } from "vitest";
import { captureFrame, captureRegion, mirroredCopy } from "./images";

const context = { translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() };
const jpeg = new Blob(["jpeg"]);
const size = () => {
  const canvas = vi
    .mocked(HTMLCanvasElement.prototype.toBlob)
    .mock.contexts.at(-1) as HTMLCanvasElement;
  return [canvas.width, canvas.height];
};

beforeEach(() => {
  vi.clearAllMocks();
  const { prototype } = HTMLCanvasElement;
  vi.spyOn(prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
  vi.spyOn(prototype, "toBlob").mockImplementation((done) => done(jpeg));
});

const video = { videoWidth: 640, videoHeight: 480 } as HTMLVideoElement;

it("captures a frame mirrored, as the preview shows it", async () => {
  expect(await captureFrame(video)).toBe(jpeg);
  expect(size()).toEqual([640, 480]);
  expect(context.scale).toHaveBeenCalledWith(-1, 1);
});

it("shrinks a large region but never enlarges a small one", async () => {
  await captureRegion(video, { x: 10, y: 20, w: 960, h: 480 });
  expect(size()).toEqual([480, 240]);
  await captureRegion(video, { x: 10, y: 20, w: 100, h: 50 });
  expect(size()).toEqual([100, 50]);
  expect(context.scale).not.toHaveBeenCalled(); // the server needs it unmirrored
});

it("makes a sample that differs from the original", async () => {
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", async () => ({ width: 200, height: 100, close }));
  await mirroredCopy(jpeg);
  expect(size()).toEqual([170, 85]);
  expect(close).toHaveBeenCalled();
});

it("fails clearly when the browser can't encode the image", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(null));
  await expect(captureFrame(video)).rejects.toThrow("Couldn't encode the image");
});
