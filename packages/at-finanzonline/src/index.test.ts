import { describe, expect, it } from "vitest";
import * as fake from "./fake-client.ts";
import * as paket from "./index.ts";

describe("Einstieg des Pakets (haben-at#17)", () => {
  it("der Fake kommt nur über @haben/at-finanzonline/fake, nicht über den Einstieg für die App", () => {
    expect(Object.keys(paket)).not.toContain("fakeFinanzOnline");
    expect(Object.keys(paket)).not.toContain("fakeFinanzOnlineServer");
    expect(typeof fake.fakeFinanzOnline).toBe("function");
  });
});
