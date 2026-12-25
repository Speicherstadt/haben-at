import { describe, expect, it } from "vitest";
import { LANDESVORGABEN_AT } from "./index.ts";

describe("Österreichische Ländervorgaben", () => {
  it("verwendet AT als Inland", () => {
    expect(LANDESVORGABEN_AT.inland).toBe("AT");
  });

  describe("PLZ der Firmen- und abweichenden Postanschrift", () => {
    it.each(["1010", "8241", "0000"])("akzeptiert das Format von %s", (plz) => {
      expect(LANDESVORGABEN_AT.firmenPlz.muster.test(plz)).toBe(true);
    });

    it("erlaubt eine leere PLZ", () => {
      expect(LANDESVORGABEN_AT.firmenPlz.muster.test("")).toBe(true);
    });

    it.each(["101", "10100", "10A0", "10 10", "１０１０"])("weist %s ab", (plz) => {
      expect(LANDESVORGABEN_AT.firmenPlz.muster.test(plz)).toBe(false);
    });
  });

  describe("Eigene UID", () => {
    it.each(["ATU10223006", "ATU05000005", "ATU60000000"])("akzeptiert %s mit korrekter Prüfziffer", (uid) => {
      expect(LANDESVORGABEN_AT.eigeneUstId.muster.test(uid)).toBe(true);
      expect(LANDESVORGABEN_AT.eigeneUstId.fehler(uid)).toBeNull();
    });

    it.each(["ATU10223007", "ATU60000001"])("erkennt die falsche Prüfziffer bei %s", (uid) => {
      expect(LANDESVORGABEN_AT.eigeneUstId.muster.test(uid)).toBe(true);
      expect(LANDESVORGABEN_AT.eigeneUstId.fehler(uid)).toContain("Prüfziffer");
    });

    it.each(["atu10223006", " ATU 1022\t3006 ", "at.u-1022/3006"])("normalisiert %j", (uid) => {
      expect(LANDESVORGABEN_AT.eigeneUstId.formatieren(uid)).toBe("ATU10223006");
      expect(LANDESVORGABEN_AT.eigeneUstId.fehler(uid)).toBeNull();
    });

    it.each(["DE123456789", "10223006", "U10223006", "ATU1022300", "ATU102230060", "ATU1022300X"])("weist %s als eigene UID ab", (uid) => {
      expect(LANDESVORGABEN_AT.eigeneUstId.muster.test(uid)).toBe(false);
      expect(LANDESVORGABEN_AT.eigeneUstId.fehler(uid)).toBe(LANDESVORGABEN_AT.eigeneUstId.meldung);
    });

    it.each(["", " \t "])("erlaubt die leere optionale UID %j", (uid) => {
      expect(LANDESVORGABEN_AT.eigeneUstId.formatieren(uid)).toBe("");
      expect(LANDESVORGABEN_AT.eigeneUstId.fehler(uid)).toBeNull();
    });

    it("liefert das prüfzifferngültige BMF-Beispiel", () => {
      const { beispiel, fehler, muster } = LANDESVORGABEN_AT.eigeneUstId;
      expect(beispiel).toBe("ATU10223006");
      expect(muster.test(beispiel)).toBe(true);
      expect(fehler(beispiel)).toBeNull();
    });
  });
});
