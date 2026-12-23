import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApiError, type DetectedFace } from "../api";
import { errorMessage, messages } from "../i18n";
import { LanguageProvider } from "./LanguageProvider";
import { LanguageToggle } from "./LanguageToggle";
import { Lineup } from "./Lineup";

const fulano = {
  person: {
    id: 1,
    name: "Fulano de Tal",
    nickname: null,
    status: null,
    faction: null,
    photo: "/p",
  },
  distance: 0.12,
};
const face: DetectedFace = { box: { x: 0, y: 0, w: 1, h: 1 }, match: fulano, candidates: [fulano] };

describe("language", () => {
  it("starts in Brazilian Portuguese and switches to English", () => {
    render(
      <LanguageProvider>
        <LanguageToggle />
        <Lineup face={face} threshold={0.2} onOpenPerson={() => {}} />
      </LanguageProvider>,
    );

    expect(document.documentElement.lang).toBe("pt-BR");
    expect(screen.getByText("Possível correspondência: Fulano de Tal")).toBeInTheDocument();
    expect(screen.getByText("0,12")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "View in English" }));

    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByText("Possible match: Fulano de Tal")).toBeInTheDocument();
    expect(screen.getByText("0.12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver em português" })).toBeInTheDocument();
  });

  it("translates API errors by status, and keeps the API's English otherwise", () => {
    const tooMany = new ApiError("Too many photos in a short time.", 429);

    expect(errorMessage(tooMany, messages.pt)).toMatch(/^Muitas fotos/);
    expect(errorMessage(tooMany, messages.en)).toBe("Too many photos in a short time.");
    expect(errorMessage(new ApiError("unreachable"), messages.pt)).toMatch(/^Não foi possível/);
  });
});
