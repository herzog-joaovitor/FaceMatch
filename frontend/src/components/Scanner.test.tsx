import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { RecognitionResult } from "../api";
import { face, found, later, page, stubApi, summary } from "../test-api";
import { Scanner } from "./Scanner";

vi.mock("../images", () => ({
  captureFrame: async () => new Blob(["frame"], { type: "image/jpeg" }),
  mirroredCopy: async () => new Blob(["mirrored"], { type: "image/jpeg" }),
}));

const photo = (name = "me.jpg", type = "image/jpeg") => new File(["x"], name, { type });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

function setUp(onOpenPerson = vi.fn()) {
  const { container, unmount } = render(<Scanner indexed={100} onOpenPerson={onOpenPerson} />);
  const upload = (file: File) =>
    fireEvent.change(container.querySelector("input[type=file]")!, { target: { files: [file] } });
  const drop = (file: File) =>
    fireEvent.drop(container.querySelector(".stage-column")!, { dataTransfer: { files: [file] } });
  return { container, unmount, upload, drop };
}

function stubCamera(getUserMedia: () => Promise<unknown>) {
  vi.stubGlobal("navigator", { ...navigator, mediaDevices: { getUserMedia } });
}

it("starts on the face that matches when a photo has several", async () => {
  const fetch = stubApi({ recognize: () => found(face(null), face("Fulano", 50)) });
  const { container, upload } = setUp();

  upload(photo());
  expect(await screen.findByText("Possible match: Fulano")).toBeInTheDocument();
  expect((fetch.mock.calls[0][1]!.body as FormData).get("image")).toBeInstanceOf(Blob);

  // Boxes are drawn over the photo once its size is known.
  const image = container.querySelector(".stage-image img")!;
  Object.defineProperties(image, { naturalWidth: { value: 100 }, naturalHeight: { value: 50 } });
  fireEvent.load(image);
  const boxes = container.querySelectorAll<HTMLElement>(".face-box");
  expect([boxes[1].style.left, boxes[1].style.height]).toEqual(["50%", "20%"]);

  fireEvent.click(boxes[0]);
  expect(screen.queryByText("Possible match: Fulano")).not.toBeInTheDocument();
});

it("says when a photo has no face, and when the server refuses it", async () => {
  let answer: unknown = found();
  stubApi({ recognize: () => answer });
  const { upload } = setUp();

  upload(photo());
  expect(await screen.findByText(/No face found/)).toBeInTheDocument();
  answer = Response.json({ detail: "Too many photos" }, { status: 429 });
  upload(photo());
  expect(await screen.findByRole("alert")).toHaveTextContent("Too many photos");
});

it("doesn't send files that aren't images", async () => {
  const fetch = stubApi({});
  setUp().drop(photo("notes.txt", "text/plain"));
  expect(await screen.findByRole("alert")).toHaveTextContent("notes.txt");
  expect(fetch).not.toHaveBeenCalled();
});

it("shows the result of the newest photo when an earlier one is slower", async () => {
  const slow = later<RecognitionResult>();
  let first = true;
  stubApi({
    recognize: () => {
      if (!first) return found(face("Newest"));
      first = false;
      return slow.promise;
    },
  });
  const { drop } = setUp();
  drop(photo("old.jpg"));
  drop(photo("new.jpg"));
  await screen.findByText("Possible match: Newest");

  await act(async () => slow.resolve(found(face("Old"))));

  expect(screen.getByText("Possible match: Newest")).toBeInTheDocument();
  expect(screen.getByText("new.jpg")).toBeInTheDocument();
});

it("tries a random person from the list", async () => {
  const fetch = stubApi({
    recognize: () => found(face("Fulano")),
    "/photo": () => new Response("photo"),
    "/api/persons": () => page([summary(3, "Fulano")], 10),
  });
  vi.spyOn(Math, "random").mockReturnValue(0.99);
  setUp();
  click("Try a photo from the list");

  expect(await screen.findByText("Possible match: Fulano")).toBeInTheDocument();
  expect(fetch.mock.calls[1][0]).toContain("offset=9"); // the last of 10, never past the end
});

it("takes a photo, then turns the camera off", async () => {
  const stop = vi.fn();
  stubCamera(async () => ({ getTracks: () => [{ stop }] }));
  stubApi({ recognize: () => found(face("Fulano")) });
  setUp();

  click("Use camera");
  fireEvent.click(await screen.findByRole("button", { name: "Take photo" }));

  expect(await screen.findByText("Possible match: Fulano")).toBeInTheDocument();
  expect(stop).toHaveBeenCalled();
});

it("turns the camera off when it is cancelled or the page closes", async () => {
  const stop = vi.fn();
  stubCamera(async () => ({ getTracks: () => [{ stop }] }));
  const { unmount } = setUp();

  click("Use camera");
  fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(stop).toHaveBeenCalledTimes(1);

  click("Use camera");
  await screen.findByRole("button", { name: "Take photo" });
  unmount();
  expect(stop).toHaveBeenCalledTimes(2);
});

it.each([
  [new DOMException("", "NotAllowedError"), /blocked/],
  [new DOMException("", "NotFoundError"), /No camera/],
])("explains why the camera can't be used", async (error, message) => {
  stubCamera(() => Promise.reject(error));
  setUp();
  click("Use camera");
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(message));
});
