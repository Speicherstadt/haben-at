import { describe, expect, it } from "vitest";
import type { U30Betraege } from "./kennzahlen.ts";
import { pruefeU30 } from "./pruefung.ts";
import type { U30 } from "./u30.ts";

const HEUTE = "2026-12-25";
const u30: U30 = {
  zeitraum: { jahr: 2026, art: "monat", monat: 7 },
  fastnr: "123456789",
  betraege: { "000": 100_000, "022": 80_000, "124": 20_000, "060": 5_000 },
};
const regeln = (anders: Partial<U30>, heute = HEUTE) => pruefeU30({ ...u30, ...anders }, heute).map(({ regel }) => regel);
const regelnZu = (betraege: U30Betraege, anders: Partial<U30> = {}) => regeln({ betraege, ...anders });

describe("Prüfregeln des BMF", () => {
  it("findet an einer stimmigen Voranmeldung nichts", () => {
    expect(regeln({})).toEqual([]);
    expect(
      regelnZu(
        // biome-ignore format: je Zeile ein Block des Formulars
        {
          "000": 100_000, "001": 10_000, "021": 20_000,
          "011": 1_000, "012": 1_000, "015": 1_000, "016": 1_000, "017": 1_000, "018": 1_000, "019": 1_000, "020": 1_000,
          "022": 76_000, "029": 1_000, "006": 1_000, "037": 1_000, "052": 1_000, "007": 1_000, "124": 1_000,
          "057": 500, "048": 500, "044": 500, "032": 500, "066": 500, "082": 500, "087": 500, "089": 500,
          "070": 60_000, "071": 10_000, "072": 10_000, "125": 10_000, "073": 10_000, "008": 10_000, "088": 10_000, "065": 6_690,
        },
        { vst: "16" },
      ),
    ).toEqual([]);
  });

  it("verlangt KZ 000, die Null genügt", () => {
    expect(regelnZu({})).toEqual(["umsatz-fehlt"]);
    expect(regelnZu({ "000": 0 })).toEqual([]);
  });

  it("vergleicht steuerfreie mit steuerbaren Umsätzen, übergegangene Steuerschuld abgezogen", () => {
    expect(regelnZu({ "000": 100, "016": 100 })).toEqual([]);
    expect(regelnZu({ "000": 100, "016": 101 })).toContain("steuerfrei");
    expect(regelnZu({ "000": 100, "021": 50, "016": 51 })).toContain("steuerfrei");
    expect(regelnZu({ "000": 100, "001": 1, "016": 101 })).toEqual([]);
  });

  it("verlangt, dass die Umsätze auf den Cent aufgehen", () => {
    expect(regelnZu({ "000": 100, "022": 99 })).toEqual(["versteuert"]);
    expect(regelnZu({ "000": 100, "022": 101 })).toEqual(["versteuert"]);
  });

  it("verlangt zu Vorsteuer und Befreiung aus Erwerben die Erwerbe", () => {
    expect(regelnZu({ "000": 0, "065": 1 })).toEqual(["erwerb-fehlt"]);
    expect(regelnZu({ "000": 0, "071": 1 })).toContain("erwerb-fehlt");
    expect(regelnZu({ "000": 0, "070": 100, "072": 100, "065": 20 })).toEqual([]);
  });

  it("vergleicht steuerfreie, steuerbare und steuerpflichtige Erwerbe", () => {
    expect(regelnZu({ "000": 0, "070": 100, "071": 101 })).toContain("erwerb-steuerfrei");
    expect(regelnZu({ "000": 0, "070": 100, "071": 40, "072": 59 })).toEqual(["erwerb-versteuert"]);
    expect(regelnZu({ "000": 0, "070": 100, "071": 40, "072": 60 })).toEqual([]);
  });

  it.each([
    ["066", "057"],
    ["082", "048"],
    ["087", "044"],
    ["089", "032"],
  ] as const)("lässt Vorsteuer in KZ %s nur bis zur Steuerschuld in KZ %s zu", (vorsteuer, schuld) => {
    expect(regelnZu({ "000": 0, [vorsteuer]: 1 })).toEqual([`vorsteuer-${vorsteuer}`]);
    expect(regelnZu({ "000": 0, [vorsteuer]: 101, [schuld]: 100 })).toEqual([`vorsteuer-${vorsteuer}`]);
    expect(regelnZu({ "000": 0, [vorsteuer]: 100, [schuld]: 100 })).toEqual([]);
  });

  it("verlangt KZ 020 und VST zusammen", () => {
    expect(regelnZu({ "000": 100, "020": 100 })).toEqual(["vst-fehlt"]);
    expect(regelnZu({ "000": 0 }, { vst: "8" })).toEqual(["vst-ohne-betrag"]);
    expect(regelnZu({ "000": 0, "020": 0 }, { vst: "8" })).toEqual(["vst-ohne-betrag"]);
  });

  it("lässt den Antrag auf Verwendung des Überschusses bei einer Berichtigung nicht zu", () => {
    expect(regeln({ are: true, berichtigung: true })).toEqual(["are-berichtigung"]);
    expect(regeln({ are: true })).toEqual([]);
    expect(regeln({ berichtigung: true })).toEqual([]);
  });

  it("nennt Meldung und Kennzahlen", () => {
    expect(pruefeU30({ ...u30, betraege: {} }, HEUTE)).toEqual([
      { regel: "umsatz-fehlt", text: "Es muss ein steuerbarer Umsatz (KZ 000) eingegeben werden. Der Wert Null ist zulässig.", kennzahlen: ["000"] },
    ]);
  });
});

describe("Zeitraum", () => {
  const betraege = { "000": 0 };

  it("lässt nur abgeschlossene Zeiträume zu", () => {
    expect(regeln({}, "2026-07-31")).toEqual(["zeitraum-laufend"]);
    expect(regeln({}, "2026-08-01")).toEqual([]);
    expect(regeln({ zeitraum: { jahr: 2026, art: "quartal", quartal: 3 } }, "2026-09-30")).toEqual(["zeitraum-laufend"]);
    expect(regeln({ zeitraum: { jahr: 2026, art: "quartal", quartal: 3 } }, "2026-10-01")).toEqual([]);
  });

  it("reicht fünf Jahre zurück, aber nicht vor die älteste XSD", () => {
    const januar = (jahr: number) => ({ zeitraum: { jahr, art: "monat", monat: 1 } as const, betraege });
    expect(regeln(januar(2022), "2027-02-01")).toEqual([]);
    expect(regeln(januar(2022), "2028-02-01")).toEqual(["zeitraum"]);
    expect(regeln(januar(2021), "2026-02-01")).toEqual(["zeitraum-nicht-unterstuetzt"]);
    expect(regeln(januar(2027), "2026-12-25")).toEqual(["zeitraum", "zeitraum-laufend"]);
    expect(regeln({ zeitraum: { jahr: 2026, art: "monat", monat: 13 }, betraege })).toEqual(["zeitraum"]);
  });

  it("kennt KZ 124 und 125 erst ab 07/2026", () => {
    const neu = { "000": 100, "124": 100, "070": 100, "125": 100 };
    expect(pruefeU30({ ...u30, betraege: neu, zeitraum: { jahr: 2026, art: "monat", monat: 6 } }, HEUTE)).toMatchObject([
      { regel: "kennzahl-zeitraum", kennzahlen: ["124", "125"] },
    ]);
    expect(regelnZu(neu, { zeitraum: { jahr: 2026, art: "quartal", quartal: 2 } })).toEqual(["kennzahl-zeitraum"]);
    expect(regelnZu(neu, { zeitraum: { jahr: 2026, art: "quartal", quartal: 3 } })).toEqual([]);
    expect(regelnZu({ "000": 0, "124": 0 }, { zeitraum: { jahr: 2026, art: "monat", monat: 6 } })).toEqual([]);
  });
});

describe("Wertebereiche der XSD", () => {
  it("lässt nur bei KZ 063, 067 und 090 negative Beträge zu", () => {
    expect(regelnZu({ "000": 0, "063": -1, "067": -1, "090": -1 })).toEqual([]);
    expect(regelnZu({ "000": 0, "060": -1 })).toEqual(["betrag-negativ"]);
    expect(regelnZu({ "000": 0, "022": -100, "029": 100 })).toEqual(["betrag-negativ"]);
  });

  it.each([
    ["022", "in Kennzahl 000 um denselben Betrag zu erhöhen; die Steuer darauf gehört als Berichtigung in Kennzahl 090"],
    ["073", "in Kennzahl 070 um denselben Betrag zu erhöhen; die Steuer darauf gehört als Berichtigung in Kennzahl 090"],
    ["057", "Kennzahl 090"],
    ["060", "Kennzahl 067"],
    ["062", "etwa in Kennzahl 060"],
    ["021", "in Kennzahl 000 um denselben Betrag zu erhöhen."],
    ["071", "in Kennzahl 070 um denselben Betrag zu erhöhen."],
    ["000", "Zuerst sind die negativen Kennzahlen zu berichtigen, aus denen sich diese Summe ergibt; sie ändert sich dabei mit."],
    ["070", "Zuerst sind die negativen Kennzahlen zu berichtigen, aus denen sich diese Summe ergibt; sie ändert sich dabei mit."],
    ["001", "Hier ist 0 einzutragen und Kennzahl 000 um den Betrag ohne Minuszeichen zu verringern."],
    ["076", "darf nicht negativ sein. Hier ist 0 einzutragen."],
    ["011", "in Kennzahl 000 um denselben Betrag zu erhöhen."],
    ["016", "in Kennzahl 000 um denselben Betrag zu erhöhen."],
  ] as const)("nennt bei negativer KZ %s den richtigen Weg: %s", (kennzahl, weg) => {
    // BMF, Entgeltsänderungen in der UVA, 1 und 2.1 Beispiel 2: 021 und steuerfreie Umsätze ändern die Zahllast nicht
    const [fehler] = pruefeU30({ ...u30, betraege: { "000": 0, [kennzahl]: -1 } }, HEUTE).filter(({ regel }) => regel === "betrag-negativ");
    expect(fehler!.text).toContain(weg);
    expect(["090", "067"].filter((berichtigung) => fehler!.text.includes(berichtigung))).toEqual(
      ["090", "067"].filter((berichtigung) => weg.includes(berichtigung)),
    );
  });

  it("geht auf, wenn man dem Rat folgt: Beispiel des BMF zu Entgeltsänderungen", () => {
    // 190.000 zu 20 % und 10.000 zu 10 %, Minderungen 8.000 und 15.000
    expect(regelnZu({ "000": 17_700_000, "022": 18_200_000, "029": -500_000 })).toEqual(["betrag-negativ"]);
    expect(regelnZu({ "000": 18_200_000, "022": 18_200_000, "029": 0, "090": -50_000 })).toEqual([]);
    // 80.000 Umsatz, davon 1.000 Bauleistungen, Minderung der Bauleistungen 3.000
    expect(regelnZu({ "000": 7_700_000, "021": -200_000, "022": 7_900_000 })).toEqual(["betrag-negativ"]);
    expect(regelnZu({ "000": 7_900_000, "021": 0, "022": 7_900_000 })).toEqual([]);
  });

  it("geht auf, wenn auch die Summe negativ ist", () => {
    // 100 € zu 20 % und eine Gutschrift von 150 € zu 10 %
    expect(regelnZu({ "000": -5_000, "022": 10_000, "029": -15_000 })).toEqual(["betrag-negativ", "betrag-negativ", "steuerfrei"]);
    expect(regelnZu({ "000": -5_000 + 15_000, "022": 10_000, "029": 0, "090": -1_500 })).toEqual([]);
    expect(regelnZu({ "000": 0, "070": -5_000, "072": 10_000, "073": -15_000 })).toEqual(["betrag-negativ", "betrag-negativ", "erwerb-steuerfrei"]);
    expect(regelnZu({ "000": 0, "070": -5_000 + 15_000, "072": 10_000, "073": 0, "090": -1_500 })).toEqual([]);
    // Eigenverbrauch
    expect(regelnZu({ "000": 10_000, "001": -1_000, "022": 9_000 })).toEqual(["betrag-negativ"]);
    expect(regelnZu({ "000": 10_000 - 1_000, "001": 0, "022": 9_000 })).toEqual([]);
    expect(regelnZu({ "000": 5_000, "001": -10_000, "022": -5_000 })).toEqual(["betrag-negativ", "betrag-negativ", "steuerfrei"]);
    expect(regelnZu({ "000": 5_000 - 10_000 + 5_000, "001": 0, "022": 0, "090": -1_000 })).toEqual([]);
  });

  it("lehnt Bruchteile von Cent, unendliche und zu große Beträge ab", () => {
    for (const betrag of [1.5, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000_000_000_000]) {
      expect(regelnZu({ "000": 0, "060": betrag })).toEqual(["betrag"]);
    }
    expect(regelnZu({ "000": 0, "060": 999_999_999_999_999 })).toEqual([]);
  });

  it("lässt eine unbekannte Kennzahl nicht still entfallen", () => {
    expect(regelnZu({ "000": 0, "009": 100 } as U30Betraege)).toEqual(["kennzahl-unbekannt"]);
  });

  it("prüft Steuernummer, Ziffer und Kundeninfo", () => {
    for (const fastnr of ["12345678", "1234567890", "12-3456789", "010000009", "990000000"]) expect(regeln({ fastnr })).toEqual(["fastnr"]);
    for (const fastnr of ["010000010", "989999999"]) expect(regeln({ fastnr })).toEqual([]);
    for (const vst of ["", "a", "12345", "1<"]) expect(regelnZu({ "000": 1, "020": 1 }, { vst })).toEqual(["vst"]);
    expect(regeln({ kundeninfo: "ä".repeat(50) })).toEqual([]);
    for (const kundeninfo of ["x".repeat(51), "a\u0000b", "a\nb", "\uD800", "a\uFFFEb"]) expect(regeln({ kundeninfo })).toEqual(["kundeninfo"]);
  });
});
