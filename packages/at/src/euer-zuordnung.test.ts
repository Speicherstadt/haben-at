import { type EuerLineKey, euerErgebnis } from "@haben/core";
import { describe, expect, it } from "vitest";
import { EUER_ZUORDNUNG_AT } from "./euer-zuordnung.ts";
import { vergleicheBasispauschalierungAT, vergleichsangabenAusEuerAT } from "./index.ts";

type Zeilen = Partial<Record<EuerLineKey, number>>;

/** Eine EÜR, wie Haben sie aus den Summen je Zeile bildet */
const euer = (zeilen: Zeilen, bewirtungNichtAbziehbar = 0, jahr = 2026) =>
  euerErgebnis(
    jahr,
    new Map(Object.entries(zeilen) as [EuerLineKey, number][]),
    { einnahmen: [], ausgaben: [] },
    { bewirtungNichtAbziehbar, geschenkeNichtAbziehbar: 0, gewerbesteuerNichtAbziehbar: 0 },
  );
const uebernimm = (zeilen: Zeilen, bewirtungNichtAbziehbar = 0) =>
  vergleichsangabenAusEuerAT({ euer: euer(zeilen, bewirtungNichtAbziehbar), vollerVorsteuerabzug: true });
const ausgabe = (id: EuerLineKey, art: string, betrag: number, abzugsjahr = 2026) => ({ id, art, betrag, abzugsjahr });

/** Zeilen mit dieser Ausgabenart, ohne die Vorsilbe „ausgabe:“ */
const mitArt = (gesucht: string) =>
  Object.entries(EUER_ZUORDNUNG_AT)
    .filter(([, { art }]) => art === gesucht)
    .map(([zeile]) => zeile.replace("ausgabe:", ""))
    .sort();

describe("Zuordnung der EÜR-Zeilen (EStR 2000 Rz 4116a bis 4127b)", () => {
  it("zieht neben der Pauschale nur Waren und Löhne ohne Rückfrage ab", () => {
    expect(mitArt("waren")).toEqual(["bezugsnebenkosten", "wareneinkauf"]); // Rz 4117
    expect(mitArt("loehne")).toEqual(["personal"]); // Rz 4119 bis 4123
    expect(mitArt("steuerberatung")).toEqual(["buchfuehrung"]); // Rz 4116a
    for (const art of ["fremdloehne", "pflichtversicherung", "ersetzte-reisekosten", "oeffi-zeitkarte", "arbeitsplatzpauschale", "umsatzsteuer"]) {
      expect(mitArt(art)).toEqual([]);
    }
  });

  it("lässt offen, was die Kategorie allein nicht entscheidet, und nennt den Grund", () => {
    expect(mitArt("unbekannt")).toEqual([
      "beitraege",
      "berufsgenossenschaft",
      "betriebsbedarf",
      "fahrtkosten",
      "fremdleistung",
      "kursverluste",
      "pauschale:fahrt",
      "pauschale:verpflegung",
      "sonstiges",
      "uebernachtung",
      "verpackung",
      "versorgungskassen",
      "zoelle",
    ]);
    for (const { art, hinweis } of Object.values(EUER_ZUORDNUNG_AT)) if (art === "unbekannt") expect(hinweis).toBeTruthy();
  });

  it.each([
    "miete",
    "telefon",
    "werbung",
    "beratung",
    "versicherung",
    "reparatur",
    "kfzBetrieb",
    "porto",
    "buero",
    "schuldzinsen",
    "afa",
    "gwg",
    "restbuchwert",
  ])("%s ist abgegolten (Rz 4127b)", (zeile) => {
    expect(mitArt("abgegolten")).toContain(zeile);
  });

  it.each(["afa", "gwg", "sammelposten", "restbuchwert", "ausgabe:hardware", "ausgabe:arbeitszimmer"] as const)(
    "%s: weist auf den Betrag nach deutschem Recht hin",
    (zeile) => {
      expect(EUER_ZUORDNUNG_AT[zeile]).toMatchObject({ hinweis: expect.stringContaining("deutsch") });
    },
  );
});

describe("Angaben für den Vergleich aus der EÜR", () => {
  it("übernimmt Einnahmen und Ausgaben ohne die Zeilen der Umsatzsteuer (Nettosystem, EStR 2000 Rz 4130)", () => {
    expect(
      uebernimm({
        einnahmenSteuerpflichtig: 5_000_000,
        einnahmenSteuerfrei: 800_000,
        kursgewinne: 10_000,
        anlagenabgang: 150_000,
        sachentnahmen: 40_000,
        vereinnahmteUst: 1_000_000,
        ustEntnahmen: 8_000,
        erstatteteUst: 30_000,
        "ausgabe:telefon": 50_000,
        personal: 300_000,
        vorsteuer: 10_000,
        gezahlteUst: 990_000,
      }),
    ).toEqual({
      status: "uebernommen",
      betriebseinnahmen: 6_000_000,
      ausgaben: [ausgabe("personal", "loehne", 300_000), ausgabe("ausgabe:telefon", "abgegolten", 50_000)],
      hinweise: [],
    });
  });

  it("lässt Zeilen ohne Betrag weg und nimmt das Jahr der EÜR", () => {
    expect(
      vergleichsangabenAusEuerAT({ euer: euer({ einnahmenSteuerpflichtig: 100, afa: 0, "ausgabe:porto": 5 }, 0, 2027), vollerVorsteuerabzug: true }),
    ).toEqual({
      status: "uebernommen",
      betriebseinnahmen: 100,
      ausgaben: [ausgabe("ausgabe:porto", "abgegolten", 5, 2027)],
      hinweise: [],
    });
  });

  it("nennt je Zeile, was offen ist oder deutschem Recht folgt", () => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, "ausgabe:fremdleistung": 5_000, "ausgabe:telefon": 1_000, afa: 2_000 })).toMatchObject({
      hinweise: [
        { zeile: "ausgabe:fremdleistung", hinweis: EUER_ZUORDNUNG_AT["ausgabe:fremdleistung"].hinweis },
        { zeile: "afa", hinweis: EUER_ZUORDNUNG_AT.afa.hinweis },
      ],
    });
  });

  it("übernimmt nichts ohne vollen Vorsteuerabzug: Die EÜR nennt die nicht abziehbare Umsatzsteuer nicht (EStR 2000 Rz 754)", () => {
    const heilbehandlung = euer({ einnahmenSteuerfrei: 6_000_000, "ausgabe:miete": 1_020_000 });
    expect(vergleichsangabenAusEuerAT({ euer: heilbehandlung, vollerVorsteuerabzug: false })).toEqual({
      status: "nicht-unterstuetzt",
      grund: "vorsteuerabzug",
    });
  });

  it.each([
    [7_000, 3_000, 5_000],
    [7_001, 3_000, 5_001], // 50,005 €
  ])("setzt die Bewirtung zur Hälfte an (§ 20 Abs. 1 Z 3 EStG 1988): %i und %i Cent ergeben %i", (abziehbar, nichtAbziehbar, betrag) => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, "ausgabe:bewirtung": abziehbar }, nichtAbziehbar)).toMatchObject({
      ausgaben: [ausgabe("ausgabe:bewirtung", "abgegolten", betrag)],
    });
  });

  it.each<[EuerLineKey, number]>([
    ["einnahmenKleinunternehmer", 100],
    ["privateKfz", 100],
    ["pauschale:homeoffice", 100],
    ["pauschale:arbeitszimmer", 100],
    ["pauschale:entfernung", 100],
    ["sonderAfa", 100],
    ["sonstigeEinnahmen", 100],
    ["sonstigeAusgaben", 100],
    ["ausgabe:telefon", -1], // Gutschrift über den Ausgaben des Jahres
    ["ausgabe:bewirtung", -1],
  ])("übernimmt nichts und nennt den Grund: %s mit %i Cent", (zeile, betrag) => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, [zeile]: betrag })).toEqual({
      status: "nicht-unterstuetzt",
      grund: "zeilen",
      zeilen: [{ zeile, hinweis: expect.stringMatching(/.{20,}/) }],
    });
  });

  it("nennt alle Zeilen, die der Übernahme entgegenstehen", () => {
    expect(uebernimm({ einnahmenKleinunternehmer: 100, privateKfz: 100, "ausgabe:porto": -5 })).toMatchObject({
      zeilen: [{ zeile: "einnahmenKleinunternehmer" }, { zeile: "privateKfz" }, { zeile: "ausgabe:porto" }],
    });
  });
});

describe("Zusammen mit dem Vergleich", () => {
  const vergleiche = (zeilen: Zeilen) => {
    const angaben = uebernimm(zeilen);
    if (angaben.status !== "uebernommen") throw new Error(angaben.status);
    return vergleicheBasispauschalierungAT({
      jahr: 2026,
      vorjahr: { art: "bestaetigt", umsatz: 10_000_000 },
      vorgeschichte: [2021, 2022, 2023, 2024, 2025].map((jahr) => ({ jahr, art: "einnahmen-ausgaben-rechnung" })),
      voraussetzungen: "bestaetigt",
      satz: "allgemein",
      umsatz: 20_000_000,
      betriebseinnahmen: angaben.betriebseinnahmen,
      ausgaben: angaben.ausgaben,
    });
  };
  // EStR 2000 Rz 4132: dieselben Beträge, die Haben als Bruttomethode mit Zeilen der Umsatzsteuer führt
  const beispiel: Zeilen = {
    einnahmenSteuerpflichtig: 20_000_000,
    vereinnahmteUst: 4_000_000,
    "ausgabe:wareneinkauf": 12_000_000,
    personal: 3_000_000,
    "ausgabe:miete": 2_000_000,
    afa: 300_000,
    vorsteuer: 3_400_000,
    gezahlteUst: 600_000,
  };

  it("ergibt den Gewinn aus dem Beispiel des BMF, in der EAR den Gewinn der EÜR", () => {
    expect(vergleiche(beispiel)).toMatchObject({
      ear: { vorlaeufigerGewinn: euer(beispiel).gewinn },
      basispauschalierung: { status: "berechnet", vorlaeufigerGewinn: 2_000_000 },
    });
  });

  it("nennt eine offene Zeile mit ihrem Schlüssel, zu dem der Hinweis gehört", () => {
    expect(vergleiche({ ...beispiel, "ausgabe:fremdleistung": 100_000 })).toMatchObject({
      basispauschalierung: { status: "klaerungsbedarf", offen: [{ grund: "ausgaben", ausgabeIds: ["ausgabe:fremdleistung"] }] },
    });
  });
});
