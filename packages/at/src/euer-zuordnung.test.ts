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

describe("Zuordnung der EÜR-Zeilen (EStR 2000 Rz 4109, 4110 und 4116a bis 4127b)", () => {
  /** Zeilen einer Art ohne die Vorsilbe „ausgabe:“, mit * die mit Hinweis */
  const zeilenMit = (gesucht: string) =>
    Object.entries(EUER_ZUORDNUNG_AT)
      .filter(([, { art }]) => art === gesucht)
      .map(([zeile, { hinweis }]) => `${zeile.replace("ausgabe:", "")}${hinweis ? "*" : ""}`)
      .join(" ");

  it.each([
    ["betriebseinnahme", "einnahmenSteuerpflichtig einnahmenSteuerfrei anlagenabgang sachentnahmen kursgewinne*"],
    ["entfaellt", "vereinnahmteUst ustEntnahmen erstatteteUst vorsteuer gezahlteUst"],
    ["waren", "wareneinkauf* bezugsnebenkosten"], // Rz 4117
    ["loehne", "personal"], // Rz 4119 bis 4123
    ["steuerberatung", "buchfuehrung*"], // Rz 4116a
    [
      "unbekannt",
      "zoelle* betriebsbedarf* verpackung* versorgungskassen* berufsgenossenschaft* fremdleistung* beitraege* sonstiges* fahrtkosten* uebernachtung* " +
        "pauschale:fahrt* pauschale:verpflegung* kursverluste*",
    ],
    [
      "abgegolten", // Rz 4127b
      "software* edv* reparatur miete arbeitszimmer* geraeteMiete geraeteLeasing hardware* telefon internet buero entsorgung literatur fortbildung porto " +
        "ausgangsfrachten werbung bewirtung* geschenke* beratung geldverkehr kfzBetrieb kfzVersicherung kfzSteuer kfzReparatur kfzLeasing kfzSonstige " +
        "versicherung* afa* gwg* sammelposten* restbuchwert* steuerNebenleistungen schuldzinsenAnlage schuldzinsen",
    ],
    [
      "nicht-unterstuetzt",
      "einnahmenKleinunternehmer* privateKfz* sonstigeEinnahmen* pauschale:homeoffice* pauschale:entfernung* pauschale:arbeitszimmer* sonderAfa* " +
        "sonstigeAusgaben* geschenkeNichtAbziehbar* anlage* einfuhrumsatzsteuer* privatentnahme*",
    ],
  ])("%s", (art, erwartet) => {
    expect(zeilenMit(art)).toBe(erwartet);
  });
});

describe("Angaben für den Vergleich aus der EÜR", () => {
  it("übernimmt Einnahmen und Ausgaben ohne die Zeilen der Umsatzsteuer (Nettosystem, EStR 2000 Rz 4130)", () => {
    expect(
      uebernimm({
        einnahmenSteuerpflichtig: 5_000_000,
        einnahmenSteuerfrei: 800_000,
        anlagenabgang: 160_000,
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

  it.each<[EuerLineKey, string]>([
    ["ausgabe:software", "Fremdlohn"], // EStR 2000 Rz 4124
    ["ausgabe:edv", "Fremdlohn"],
    ["ausgabe:versicherung", "SVS"], // Rz 4126
  ])("lässt %s abgegolten und weist auf %s hin", (zeile, stichwort) => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, [zeile]: 5_000 })).toMatchObject({
      ausgaben: [ausgabe(zeile, "abgegolten", 5_000)],
      hinweise: [{ zeile, hinweis: expect.stringContaining(stichwort) }],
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

  it("verrechnet Rückzahlungen in den Einnahmen und lässt negative Zeilen der Umsatzsteuer weg", () => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, einnahmenSteuerfrei: -5_000, vereinnahmteUst: -200, vorsteuer: -300 })).toEqual({
      status: "uebernommen",
      betriebseinnahmen: 95_000,
      ausgaben: [],
      hinweise: [],
    });
  });

  it("übernimmt nichts, wenn die Rückzahlungen die Einnahmen übersteigen", () => {
    expect(uebernimm({ einnahmenSteuerpflichtig: -100_000, "ausgabe:miete": 50_000 })).toEqual({ status: "nicht-unterstuetzt", grund: "betriebseinnahmen" });
  });

  it("prüft die Betriebseinnahmen ohne Umsatzsteuer", () => {
    expect(uebernimm({ einnahmenSteuerpflichtig: -10_000, erstatteteUst: 20_000 })).toEqual({ status: "nicht-unterstuetzt", grund: "betriebseinnahmen" });
  });

  it("übernimmt ein Jahr ohne Betriebseinnahmen", () => {
    expect(uebernimm({ "ausgabe:miete": 50_000 })).toMatchObject({ status: "uebernommen", betriebseinnahmen: 0 });
  });

  it("lässt eine Kleinunternehmerzeile mit 0 € nicht entgegenstehen", () => {
    expect(uebernimm({ einnahmenKleinunternehmer: 0, einnahmenSteuerpflichtig: 100_000 })).toMatchObject({ status: "uebernommen", betriebseinnahmen: 100_000 });
  });

  it("weist auch auf Geschenke hin, die Haben nach deutschem Recht nicht abzieht (EStR 2000 Rz 4813)", () => {
    const mitGeschenken = { ...euer({ einnahmenSteuerpflichtig: 100_000 }), geschenkeNichtAbziehbar: 12_000 };
    expect(vergleichsangabenAusEuerAT({ euer: mitGeschenken, vollerVorsteuerabzug: true })).toMatchObject({
      ausgaben: [],
      hinweise: [{ zeile: "ausgabe:geschenkeNichtAbziehbar", hinweis: expect.stringContaining("50 €") }],
    });
  });

  it("nennt die Hinweise aller Zeilen und die Geschenke dazu", () => {
    const zeilen: Zeilen = { einnahmenSteuerpflichtig: 100_000, kursgewinne: 100, "ausgabe:buchfuehrung": 20, "ausgabe:wareneinkauf": 10 };
    expect(vergleichsangabenAusEuerAT({ euer: { ...euer(zeilen), geschenkeNichtAbziehbar: 12_000 }, vollerVorsteuerabzug: true })).toMatchObject({
      hinweise: [{ zeile: "kursgewinne" }, { zeile: "ausgabe:buchfuehrung" }, { zeile: "ausgabe:wareneinkauf" }, { zeile: "ausgabe:geschenkeNichtAbziehbar" }],
    });
  });

  it("prüft eine Gutschrift bei der Bewirtung am ganzen Betrag", () => {
    expect(uebernimm({ einnahmenSteuerpflichtig: 100_000, "ausgabe:bewirtung": 2 }, -4)).toMatchObject({
      status: "nicht-unterstuetzt",
      zeilen: [{ zeile: "ausgabe:bewirtung" }],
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
      grundfreibetragAndererBetriebe: 0,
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
