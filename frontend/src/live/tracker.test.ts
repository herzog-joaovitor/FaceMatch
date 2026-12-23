import { describe, expect, it } from "vitest";
import {
  cropRect,
  focusTrack,
  iou,
  nextToCheck,
  TRACK_TTL_MS,
  updateTracks,
  type Track,
} from "./tracker";

const box = (x: number, y: number, w = 100, h = 100) => ({ x, y, w, h });

function counter() {
  let n = 0;
  return () => ++n;
}

describe("tracker", () => {
  it("measures overlap", () => {
    expect(iou(box(0, 0), box(0, 0))).toBe(1);
    expect(iou(box(0, 0), box(200, 0))).toBe(0);
    expect(iou(box(0, 0), box(50, 0))).toBeCloseTo(1 / 3);
  });

  it("follows a moving face with the same track, smoothing the box", () => {
    const id = counter();
    let tracks = updateTracks([], [box(100, 100)], 0, id);
    tracks = updateTracks(tracks, [box(110, 100)], 33, id);

    expect(tracks).toHaveLength(1);
    expect(tracks[0].id).toBe(1);
    expect(tracks[0].box.x).toBeCloseTo(106); // 60% of the way to the new position
  });

  it("starts a track for a new face and drops faces gone for too long", () => {
    const id = counter();
    let tracks = updateTracks([], [box(0, 0)], 0, id);
    tracks = updateTracks(tracks, [box(500, 0)], 100, id);
    expect(tracks.map((t) => t.id)).toEqual([1, 2]);

    tracks = updateTracks(tracks, [box(500, 0)], 100 + TRACK_TTL_MS, id);
    expect(tracks.map((t) => t.id)).toEqual([2]);
  });

  it("checks new faces first, largest first, then rechecks the oldest", () => {
    const track = (id: number, size: number, checkedAt: number | null): Track => ({
      id,
      box: box(id * 1000, 0, size, size),
      lastSeen: 10_000,
      checkedAt,
      checking: false,
      result: undefined,
    });
    const tracks = [track(1, 80, 1000), track(2, 50, null), track(3, 120, null)];
    expect(nextToCheck(tracks, 10_000, 6000)?.id).toBe(3);

    tracks[1].checkedAt = tracks[2].checkedAt = 9000;
    expect(nextToCheck(tracks, 10_000, 6000)?.id).toBe(1);
    expect(nextToCheck(tracks, 10_000, 9500)).toBeUndefined();
    expect(focusTrack(tracks, 10_000)?.id).toBe(3);
  });

  it("adds a margin around the face, within the frame", () => {
    expect(cropRect(box(100, 100), 640, 480)).toEqual(box(65, 65, 170, 170));
    expect(cropRect(box(0, 400, 100, 80), 640, 480)).toEqual(box(0, 372, 135, 108));
  });
});
