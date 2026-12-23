import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { DetectedFace, PersonSummary } from "../api";
import { Lineup } from "./Lineup";

const person = (id: number, name: string): PersonSummary => ({
  id,
  name,
  nickname: null,
  status: "Procurado",
  faction: null,
  photo: `/api/persons/${id}/photo`,
});

const fulano = { person: person(1, "Fulano de Tal"), distance: 0.12 };
const beltrano = { person: person(2, "Beltrano da Silva"), distance: 0.41 };

describe("Lineup", () => {
  it("labels the match and shows every candidate's distance", () => {
    const face: DetectedFace = {
      box: { x: 0, y: 0, w: 10, h: 10 },
      match: fulano,
      candidates: [fulano, beltrano],
    };
    render(<Lineup face={face} threshold={0.2} onOpenPerson={() => {}} />);

    expect(screen.getByText("Possible match: Fulano de Tal")).toBeInTheDocument();
    expect(screen.getAllByText("Possible match")).toHaveLength(1);
    expect(screen.getByRole("img", { name: /Distance 0.12, under the 0.20/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Distance 0.41, over the 0.20/ })).toBeInTheDocument();
  });

  it("says so when no one is close enough", () => {
    const face: DetectedFace = {
      box: { x: 0, y: 0, w: 1, h: 1 },
      match: null,
      candidates: [beltrano],
    };
    render(<Lineup face={face} threshold={0.2} onOpenPerson={() => {}} />);

    expect(screen.getByText(/No one on the list is close enough/)).toBeInTheDocument();
    expect(screen.queryByText("Possible match")).not.toBeInTheDocument();
  });

  it("opens a candidate's details", () => {
    const onOpenPerson = vi.fn();
    const face: DetectedFace = {
      box: { x: 0, y: 0, w: 1, h: 1 },
      match: null,
      candidates: [beltrano],
    };
    render(<Lineup face={face} threshold={0.2} onOpenPerson={onOpenPerson} />);

    fireEvent.click(screen.getByRole("button", { name: "View details for Beltrano da Silva" }));
    expect(onOpenPerson).toHaveBeenCalledWith(2);
  });
});
