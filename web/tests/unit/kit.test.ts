import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { kit } from "../../scripts/kit.mjs";

it("links every rule of the design kit that the code can reach", () => {
  const linked = readFileSync(new URL("../../public/kit.css", import.meta.url), "utf8");
  expect(linked === kit(), "public/kit.css is out of date: run `node scripts/kit.mjs`").toBe(true);
});
