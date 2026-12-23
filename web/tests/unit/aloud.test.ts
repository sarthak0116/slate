import { expect, it } from "vitest";
import { readers } from "@/lib/aloud";

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService, voiceURI: name, default: false });

it("offers only English voices that speak on this device", () => {
  const all = [voice("Samantha", "en-US"), voice("Google US English", "en-US", false), voice("Lekha", "hi-IN")];
  expect(readers(all, "en-US").map((v) => v.name)).toEqual(["Samantha"]);
});

it("leaves out the joke voices a Mac comes with", () => {
  const all = [voice("Bad News", "en-US"), voice("Zarvox", "en-US"), voice("Grandma (English (US))", "en-US"), voice("Daniel", "en-GB")];
  expect(readers(all, "en-GB").map((v) => v.name)).toEqual(["Daniel"]);
});

it("puts the person's own English first, then Indian English, and the better recordings before the plain ones", () => {
  const all = [voice("Samantha", "en-US"), voice("Rishi", "en_IN"), voice("Daniel", "en-GB"), voice("Serena (Premium)", "en-GB")];
  expect(readers(all, "en-GB").map((v) => v.name)).toEqual(["Serena (Premium)", "Daniel", "Rishi", "Samantha"]);
});

it("lists a voice once when the device reports it twice", () => {
  expect(readers([voice("Samantha", "en-US"), voice("Samantha", "en-US")], "en-US")).toHaveLength(1);
});
