import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PersonPage } from "../api";
import { later, page, stubApi, summary } from "../test-api";
import { WantedList } from "./WantedList";

const search = (text: string) =>
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });
const names = () => screen.queryAllByRole("listitem").map((item) => item.textContent);

it("searches once the typing stops", async () => {
  const fetch = stubApi({ "q=silva": () => page([summary(2, "Silva")]), "": () => page([]) });
  render(<WantedList onOpenPerson={() => {}} />);

  for (const text of ["s", "si", "silva"]) search(text);

  await waitFor(() => expect(names()).toEqual(["Silva"]));
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("loads more people and opens one", async () => {
  const fetch = stubApi({
    "offset=1": () => page([summary(2)], 2),
    "": () => page([summary(1)], 2),
  });
  const onOpenPerson = vi.fn();
  render(<WantedList onOpenPerson={onOpenPerson} />);

  fireEvent.click(await screen.findByRole("button", { name: /1 (more|left)/ }));
  await waitFor(() => expect(names()).toEqual(["Person 1", "Person 2"]));
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("button", { name: /more/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Person 2" }));
  expect(onOpenPerson).toHaveBeenCalledWith(2);
});

it("doesn't add people from an earlier search to a newer one", async () => {
  const slow = later<PersonPage>();
  stubApi({
    "offset=1": () => slow.promise,
    "q=silva": () => page([summary(9, "Silva")]),
    "": () => page([summary(1)], 2),
  });
  render(<WantedList onOpenPerson={() => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: /1 (more|left)/ }));

  search("silva");
  await waitFor(() => expect(names()).toEqual(["Silva"]));
  await act(async () => slow.resolve(page([summary(2)], 2)));

  expect(names()).toEqual(["Silva"]);
});

it("says when nobody matches, and tries again after an error", async () => {
  let down = true;
  stubApi({ "": () => (down ? Response.json({ detail: "Broken" }, { status: 500 }) : page([])) });
  render(<WantedList onOpenPerson={() => {}} />);

  expect(await screen.findByRole("alert")).toHaveTextContent("Broken");
  down = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  expect(await screen.findByText(/No one on the list matches/)).toBeInTheDocument();
});
