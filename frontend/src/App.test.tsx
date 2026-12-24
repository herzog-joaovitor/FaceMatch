import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import App from "./App";
import { page, person, stubApi, summary } from "./test-api";

it("shows the list and opens a person's details", async () => {
  stubApi({
    "/api/stats": () => ({ persons: 2, indexed: 2, model: "Facenet512", threshold: 0.25 }),
    "/api/persons?": () => page([summary(7, "Fulano de Tal")]),
    "/api/persons/7": () => person(7, "Fulano de Tal"),
  });
  render(<App />);

  expect(await screen.findByText(/Under 0.25 counts/)).toBeInTheDocument(); // the server's limit
  fireEvent.click(await screen.findByRole("button", { name: "Fulano de Tal" }));

  const dialog = screen.getByRole("dialog");
  expect(await within(dialog).findByText("Roubo")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("explains when the service is down, instead of offering what can't work", async () => {
  stubApi({});
  render(<App />);

  expect(await screen.findByRole("heading", { name: /isn't online|offline/i })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Upload a photo" })).not.toBeInTheDocument();
});
