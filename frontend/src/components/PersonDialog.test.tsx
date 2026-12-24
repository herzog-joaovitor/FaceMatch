import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import type { Person } from "../api";
import { later, person, stubApi } from "../test-api";
import { PersonDialog } from "./PersonDialog";

it("shows only what is known, and links to the official page", async () => {
  stubApi({ "/api/persons/1": () => ({ ...person(1, "Fulano"), history: "Fugiu em 2020." }) });
  render(<PersonDialog personId={1} onClose={() => {}} />);

  expect(await screen.findByRole("heading", { name: "Fulano" })).toBeInTheDocument();
  expect(screen.getAllByRole("term").map((term) => term.textContent)).toEqual(["Charges"]);
  expect(screen.getByText("Fugiu em 2020.")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /official/i })).toHaveAttribute(
    "href",
    "https://list.example/1",
  );
});

it("never shows one person's details under another", async () => {
  const slow = later<Person>();
  stubApi({ "/api/persons/1": () => slow.promise, "/api/persons/2": () => person(2, "Beltrano") });
  const { rerender } = render(<PersonDialog personId={1} onClose={() => {}} />);
  rerender(<PersonDialog personId={2} onClose={() => {}} />);
  await screen.findByRole("heading", { name: "Beltrano" });

  await act(async () => slow.resolve(person(1, "Fulano")));

  expect(screen.getByRole("heading", { name: "Beltrano" })).toBeInTheDocument();
});

it("says when the details can't be loaded", async () => {
  stubApi({ "": () => Response.json({ detail: "Person not found" }, { status: 404 }) });
  render(<PersonDialog personId={1} onClose={() => {}} />);
  expect(await screen.findByRole("alert")).toHaveTextContent("Person not found");
});
