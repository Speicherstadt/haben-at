import { describe, expect, it } from "vitest";
import { berechneZusaetzlicheBetriebsausgabenAT, type ZusaetzlicheAusgabeAT } from "./index.ts";

type Angabe = [art: ZusaetzlicheAusgabeAT["art"], betrag: number, abzugsjahr?: number];

/** Ausgaben mit den Kennungen a1, a2, … im Jahr der Berechnung, wenn kein anderes angegeben ist */
const berechne = (angaben: readonly Angabe[], jahr = 2026) =>
  berechneZusaetzlicheBetriebsausgabenAT({
    jahr,
    ausgaben: angaben.map(([art, betrag, abzugsjahr = jahr], i) => ({ id: `a${i + 1}`, art, betrag, abzugsjahr })),
  });

const einzeln = (id: string, status: string, abziehbar: number) => ({ id, status, abziehbar });

describe("Voll abziehbare Ausgaben (§ 17 Abs. 1 EStG 1988, EStR 2000 Rz 4117 bis 4127a)", () => {
  it.each([
    ["waren", 12_000_000],
    ["loehne", 3_000_000],
    ["fremdloehne", 400_000],
    ["pflichtversicherung", 800_000],
    ["ersetzte-reisekosten", 100_000],
    ["umsatzsteuer", 1_600_000], // Rz 4131
  ] as const)("%s: %i Cent", (art, betrag) => {
    expect(berechne([[art, betrag]])).toEqual({ status: "berechnet", rechtsstand: 2026, summe: betrag, ausgaben: [einzeln("a1", "abziehbar", betrag)] });
  });

  it("zählt Waren und Löhne zusammen wie das Beispiel in EStR 2000 Rz 4132, Nettomethode", () => {
    expect(
      berechne([
        ["waren", 12_000_000],
        ["loehne", 3_000_000],
      ]),
    ).toMatchObject({ summe: 15_000_000 });
  });

  it("ergibt ohne Ausgaben 0 €", () => {
    expect(berechne([])).toEqual({ status: "berechnet", rechtsstand: 2026, summe: 0, ausgaben: [] });
  });
});

describe("Nicht neben der Pauschale abziehbar", () => {
  it("lässt abgegoltene Ausgaben weg (EStR 2000 Rz 4127b) und weist Steuerberatung als Sonderausgabe aus (Rz 4116a)", () => {
    expect(
      berechne([
        ["pflichtversicherung", 800_000],
        ["fremdloehne", 400_000],
        ["abgegolten", 200_000],
        ["abgegolten", 50_000],
        ["steuerberatung", 90_000],
      ]),
    ).toEqual({
      status: "berechnet",
      rechtsstand: 2026,
      summe: 1_200_000,
      ausgaben: [
        einzeln("a1", "abziehbar", 800_000),
        einzeln("a2", "abziehbar", 400_000),
        einzeln("a3", "abgegolten", 0),
        einzeln("a4", "abgegolten", 0),
        einzeln("a5", "sonderausgabe", 0),
      ],
    });
  });
});

describe("Öffi-Zeitkarte: 50 % (§ 4 Abs. 4 Z 5 zweiter Satz EStG 1988)", () => {
  it.each([
    [140_000, 70_000],
    [36_501, 18_251], // 182,505 €
  ])("%i Cent ergeben %i Cent", (betrag, abziehbar) => {
    expect(berechne([["oeffi-zeitkarte", betrag]])).toMatchObject({ summe: abziehbar, ausgaben: [einzeln("a1", "abziehbar", abziehbar)] });
  });
});

describe("Arbeitsplatzpauschale (§ 4 Abs. 4 Z 8 und § 124b Z 495 EStG 1988)", () => {
  it.each([2024, 2025, 2026])("%i: 300 € und 1.200 € sind abziehbar, ein Cent mehr ist ungültig", (jahr) => {
    expect(berechne([["arbeitsplatzpauschale", 30_000]], jahr)).toMatchObject({ rechtsstand: jahr, summe: 30_000 });
    expect(berechne([["arbeitsplatzpauschale", 120_000]], jahr)).toMatchObject({ rechtsstand: jahr, summe: 120_000 });
    expect(berechne([["arbeitsplatzpauschale", 120_001]], jahr)).toEqual({ status: "ungueltige-eingabe", feld: "betrag", ausgabeId: "a1" });
  });

  it("ist für Wirtschaftsjahre ab 2027 nicht mehr abziehbar", () => {
    expect(berechne([["arbeitsplatzpauschale", 30_000]], 2027)).toMatchObject({ summe: 0, ausgaben: [einzeln("a1", "nicht-mehr-abziehbar", 0)] });
  });

  it("weist ein zweites Pauschale im selben Jahr zurück", () => {
    expect(
      berechne([
        ["arbeitsplatzpauschale", 30_000],
        ["arbeitsplatzpauschale", 30_000],
      ]),
    ).toEqual({ status: "ungueltige-eingabe", feld: "art", ausgabeId: "a2" });
  });

  it("stört sich nicht am Pauschale eines anderen Jahres", () => {
    expect(
      berechne([
        ["arbeitsplatzpauschale", 30_000, 2025],
        ["arbeitsplatzpauschale", 120_000],
      ]),
    ).toMatchObject({ summe: 120_000 });
  });
});

describe("Abzugsjahr (§ 19 Abs. 2 EStG 1988, EStR 2000 Rz 4116)", () => {
  it("zählt eine erst 2027 bezahlte Warenrechnung 2027 und nicht 2026", () => {
    expect(berechne([["waren", 200_000, 2027]], 2026)).toMatchObject({ summe: 0, ausgaben: [einzeln("a1", "anderes-jahr", 0)] });
    expect(berechne([["waren", 200_000, 2027]], 2027)).toMatchObject({ summe: 200_000, ausgaben: [einzeln("a1", "abziehbar", 200_000)] });
  });
});

describe("Klärungsbedarf", () => {
  it("nennt alle nicht zugeordneten Ausgaben und bildet keine Summe", () => {
    expect(
      berechne([
        ["unbekannt", 10_000],
        ["pflichtversicherung", 800_000],
        ["unbekannt", 20_000],
      ]),
    ).toEqual({ status: "klaerungsbedarf", grund: "art", ausgabeIds: ["a1", "a3"] });
  });

  it("übergeht nicht zugeordnete Ausgaben eines anderen Jahres", () => {
    expect(
      berechne([
        ["unbekannt", 10_000, 2025],
        ["pflichtversicherung", 800_000],
      ]),
    ).toMatchObject({ status: "berechnet", summe: 800_000, ausgaben: [einzeln("a1", "anderes-jahr", 0), einzeln("a2", "abziehbar", 800_000)] });
  });
});

describe("Nicht unterstützte Jahre und ungültige Eingaben", () => {
  const ausgabe = { id: "a1", art: "waren", betrag: 100, abzugsjahr: 2026 } as const;
  const mit = (aenderung: object) => berechneZusaetzlicheBetriebsausgabenAT({ jahr: 2026, ausgaben: [{ ...ausgabe, ...aenderung }] });

  it.each([2023, 2028])("unterstützt %i nicht", (jahr) => {
    expect(berechne([["waren", 100]], jahr)).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
  });

  it("weist ein ungültiges Jahr zurück", () => {
    expect(berechne([], 2026.5)).toEqual({ status: "ungueltige-eingabe", feld: "jahr" });
  });

  it.each([-1, 0.5, Number.NaN, "100"])("weist den Betrag %s zurück, auch bei abgegoltenen Ausgaben", (betrag) => {
    expect(mit({ betrag })).toEqual({ status: "ungueltige-eingabe", feld: "betrag", ausgabeId: "a1" });
    expect(mit({ betrag, art: "abgegolten" })).toEqual({ status: "ungueltige-eingabe", feld: "betrag", ausgabeId: "a1" });
  });

  it("nennt das Feld und die Ausgabe", () => {
    expect(mit({ art: "miete" })).toEqual({ status: "ungueltige-eingabe", feld: "art", ausgabeId: "a1" });
    expect(mit({ art: "toString" })).toEqual({ status: "ungueltige-eingabe", feld: "art", ausgabeId: "a1" });
    expect(mit({ abzugsjahr: 2026.5 })).toEqual({ status: "ungueltige-eingabe", feld: "abzugsjahr", ausgabeId: "a1" });
    expect(mit({ id: " " })).toEqual({ status: "ungueltige-eingabe", feld: "id", ausgabeId: " " });
    expect(mit({ id: 1 })).toEqual({ status: "ungueltige-eingabe", feld: "id" });
  });

  it("weist doppelte Kennungen, fehlende Listen und eine zu große Summe zurück", () => {
    const rechne = (ausgaben: unknown) => berechneZusaetzlicheBetriebsausgabenAT({ jahr: 2026, ausgaben: ausgaben as ZusaetzlicheAusgabeAT[] });
    expect(rechne([ausgabe, ausgabe])).toEqual({ status: "ungueltige-eingabe", feld: "id", ausgabeId: "a1" });
    expect(rechne(undefined)).toEqual({ status: "ungueltige-eingabe", feld: "ausgaben" });
    expect(rechne([null])).toEqual({ status: "ungueltige-eingabe", feld: "ausgaben" });
    expect(
      rechne([
        { ...ausgabe, betrag: Number.MAX_SAFE_INTEGER },
        { ...ausgabe, id: "a2" },
      ]),
    ).toEqual({ status: "ungueltige-eingabe", feld: "summe" });
  });
});
