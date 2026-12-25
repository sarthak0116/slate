import { expect, test } from "vitest";
import { daysIn, firstName, isoDay, oldEnough, sayDay, welcomeBody } from "@/lib/welcome";

test("18 counts from the birthday itself", () => {
  const today = new Date(2026, 11, 23);
  expect(oldEnough({ y: 2008, m: 12, d: 23 }, today)).toBe(true);
  expect(oldEnough({ y: 2008, m: 12, d: 24 }, today)).toBe(false);
  expect(oldEnough({ y: 2008, m: 2, d: 29 }, new Date(2026, 1, 28))).toBe(false);
  expect(oldEnough({ y: 2008, m: 2, d: 29 }, new Date(2026, 2, 1))).toBe(true);
});

test("days, said and sent", () => {
  expect([daysIn(2004, 2), daysIn(2005, 2), daysIn(2005, 12)]).toEqual([29, 28, 31]);
  expect(sayDay({ y: 2005, m: 2, d: 3 })).toBe("3 Feb 2005");
  expect(isoDay({ y: 2005, m: 2, d: 3 })).toBe("2005-02-03");
});

test("the name to call somebody by", () => {
  expect(firstName("  Meera  Nair ")).toBe("Meera");
  expect(firstName("Venkatanarasimharajuvaripeta")).toBe("");
  expect(firstName("  ")).toBe("");
});

test("what the API is sent", () => {
  expect(JSON.parse(welcomeBody({ name: " Meera Nair ", born: { y: 2005, m: 2, d: 3 }, gender: "woman", goal: null }, null))).toEqual({
    name: "Meera Nair",
    bornOn: "2005-02-03",
    gender: "woman",
    goal: null,
    smile: null,
  });
});
