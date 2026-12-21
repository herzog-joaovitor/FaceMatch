// Follows faces across video frames and decides which one to send for recognition next.
// Pure functions over plain objects, so they can be tested without a camera.

import type { DetectedFace } from "../api";

/** A rectangle in video pixels. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Track {
  id: number;
  box: Rect;
  lastSeen: number;
  /** When the last recognition finished, or null if it never ran. */
  checkedAt: number | null;
  checking: boolean;
  /** The last recognition: undefined before the first, null when the server found no face in the crop. */
  result: DetectedFace | null | undefined;
}

/** Detections overlapping a track by at least this much are the same face. */
const MIN_IOU = 0.3;
/** How far a box moves toward each new detection: smooths out jitter. */
const SMOOTHING = 0.6;
/** Keep a track this long after its face was last detected, so brief misses don't reset it. */
export const TRACK_TTL_MS = 600;

export function iou(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) return 0;
  const overlap = w * h;
  return overlap / (a.w * a.h + b.w * b.h - overlap);
}

const area = (r: Rect) => r.w * r.h;
const lerp = (from: number, to: number) => from + (to - from) * SMOOTHING;

/**
 * Match this frame's detections to the existing tracks. Matched tracks move toward their
 * detection, unmatched detections start new tracks, and tracks unseen for too long are dropped.
 * Tracks are updated in place; returns the tracks still alive.
 */
export function updateTracks(
  tracks: Track[],
  detections: Rect[],
  now: number,
  newId: () => number,
): Track[] {
  const unmatched = new Set(tracks);
  const created: Track[] = [];
  for (const detection of [...detections].sort((a, b) => area(b) - area(a))) {
    let best: Track | undefined;
    let bestIou = MIN_IOU;
    for (const track of unmatched) {
      const overlap = iou(track.box, detection);
      if (overlap >= bestIou) [best, bestIou] = [track, overlap];
    }
    if (best) {
      unmatched.delete(best);
      const { box } = best;
      best.box = {
        x: lerp(box.x, detection.x),
        y: lerp(box.y, detection.y),
        w: lerp(box.w, detection.w),
        h: lerp(box.h, detection.h),
      };
      best.lastSeen = now;
    } else {
      created.push({
        id: newId(),
        box: detection,
        lastSeen: now,
        checkedAt: null,
        checking: false,
        result: undefined,
      });
    }
  }
  return [...tracks.filter((t) => now - t.lastSeen <= TRACK_TTL_MS), ...created];
}

/**
 * The track to recognise next: faces never checked come first (largest first), then the
 * one checked longest ago, once ``recheckMs`` has passed. Only faces in the current frame count.
 */
export function nextToCheck(tracks: Track[], now: number, recheckMs: number): Track | undefined {
  const visible = tracks.filter((t) => t.lastSeen === now && !t.checking);
  const unchecked = visible.filter((t) => t.checkedAt === null);
  if (unchecked.length) return unchecked.sort((a, b) => area(b.box) - area(a.box))[0];
  return visible
    .filter((t) => now - t.checkedAt! >= recheckMs)
    .sort((a, b) => a.checkedAt! - b.checkedAt!)[0];
}

/** The face to show in the results panel: the largest one in view. */
export function focusTrack(tracks: Track[], now: number): Track | undefined {
  return tracks
    .filter((t) => now - t.lastSeen <= TRACK_TTL_MS)
    .sort((a, b) => area(b.box) - area(a.box))[0];
}

/** ``box`` grown by ``margin`` on each side (the server's detector needs some context), within the frame. */
export function cropRect(box: Rect, frameW: number, frameH: number, margin = 0.35): Rect {
  const x = Math.max(0, box.x - box.w * margin);
  const y = Math.max(0, box.y - box.h * margin);
  return {
    x,
    y,
    w: Math.min(frameW, box.x + box.w * (1 + margin)) - x,
    h: Math.min(frameH, box.y + box.h * (1 + margin)) - y,
  };
}
