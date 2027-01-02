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

describe("Kleinunternehmer", () => {
  type Umsatzsteuer = Partial<Record<EuerLineKey, number>>;
  const uebernimmKu = (zeilen: Zeilen, umsatzsteuer: Umsatzsteuer = {}, bewirtungNichtAbziehbar = 0) =>
    vergleichsangabenAusEuerAT({ euer: euer(zeilen, bewirtungNichtAbziehbar), kleinunternehmer: { umsatzsteuer } });
  const umsatzsteuerAuf = (zeile: EuerLineKey, betrag: number) => ({ id: `umsatzsteuer:${zeile}`, art: "umsatzsteuer", betrag, abzugsjahr: 2026 });

  it("zieht die Umsatzsteuer auf abgegoltene Ausgaben neben der Pauschale ab (EStR 2000 Rz 4131)", () => {
    const angaben = uebernimmKu(
      { einnahmenKleinunternehmer: 4_000_000, "ausgabe:miete": 600_000, "ausgabe:telefon": 60_000 },
      { "ausgabe:miete": 100_000, "ausgabe:telefon": 10_000 },
    );
    if (angaben.status !== "uebernommen") throw new Error(angaben.status);
    const { betriebseinnahmen, ausgaben } = angaben;
    const vergleich = vergleicheBasispauschalierungAT({
      jahr: 2026,
      vorjahr: { art: "bestaetigt", umsatz: 4_000_000 },
      vorgeschichte: [2021, 2022, 2023, 2024, 2025].map((jahr) => ({ jahr, art: "basispauschalierung" })),
      voraussetzungen: "bestaetigt",
      satz: "allgemein",
      betriebseinnahmen,
      umsatz: 4_000_000,
      ausgaben,
      grundfreibetragAndererBetriebe: 0,
    });
    expect(vergleich).toMatchObject({
      ear: { betriebsausgaben: 660_000, vorlaeufigerGewinn: 3_340_000, grundfreibetrag: 495_000, gewinnNachGrundfreibetrag: 2_845_000 },
      basispauschalierung: {
        pauschale: 600_000,
        zusaetzlicheAusgaben: 110_000,
        vorlaeufigerGewinn: 3_290_000,
        grundfreibetrag: 493_500,
        gewinnNachGrundfreibetrag: 2_796_500,
      },
      vergleich: { niedrigererGewinn: "basispauschalierung", differenz: 50_000 },
    });
  });

  it("teilt eine abgegoltene Zeile in den Betrag ohne Umsatzsteuer und die Umsatzsteuer", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, "ausgabe:telefon": 60_000 }, { "ausgabe:telefon": 10_000 })).toEqual({
      status: "uebernommen",
      betriebseinnahmen: 100_000,
      ausgaben: [ausgabe("ausgabe:telefon", "abgegolten", 50_000), umsatzsteuerAuf("ausgabe:telefon", 10_000)],
      hinweise: [],
    });
  });

  it("übernimmt mit ausdrücklich 0 € Umsatzsteuer die Zeile ungeteilt", () => {
    expect(uebernimmKu({ "ausgabe:porto": 30_000 }, { "ausgabe:porto": 0 })).toMatchObject({
      ausgaben: [ausgabe("ausgabe:porto", "abgegolten", 30_000)],
      hinweise: [],
    });
  });

  it("lässt eine abgegoltene Zeile ohne Angabe offen, statt mit 0 € zu rechnen", () => {
    expect(uebernimmKu({ "ausgabe:telefon": 60_000, "ausgabe:porto": 500 }, { "ausgabe:porto": 0 })).toMatchObject({
      ausgaben: [ausgabe("ausgabe:telefon", "unbekannt", 60_000), ausgabe("ausgabe:porto", "abgegolten", 500)],
      hinweise: [{ zeile: "ausgabe:telefon", hinweis: expect.stringContaining("Umsatzsteuer fehlt") }],
    });
  });

  it.each([
    [16_800, 7_200, 4_000, 10_000, 2_000],
    [7_001, 3_000, 1_667, 4_167, 834], // 50,005 € und 8,335 €
    [1, 0, 1, 0, 1],
  ])("halbiert bei der Bewirtung auch die Umsatzsteuer: %i und %i Cent mit %i", (abziehbar, nichtAbziehbar, steuer, ohne, haelfte) => {
    expect(uebernimmKu({ "ausgabe:bewirtung": abziehbar }, { "ausgabe:bewirtung": steuer }, nichtAbziehbar)).toMatchObject({
      ausgaben: [ausgabe("ausgabe:bewirtung", "abgegolten", ohne), umsatzsteuerAuf("ausgabe:bewirtung", haelfte)],
    });
  });

  it.each<[EuerLineKey, string]>([
    ["ausgabe:wareneinkauf", "waren"],
    ["ausgabe:buchfuehrung", "steuerberatung"],
    ["ausgabe:fremdleistung", "unbekannt"],
  ])("lässt %s samt Umsatzsteuer ungeteilt", (zeile, art) => {
    const erwartet = { ausgaben: [ausgabe(zeile, art, 120_000)], hinweise: [{ zeile, hinweis: EUER_ZUORDNUNG_AT[zeile].hinweis }] };
    expect(uebernimmKu({ [zeile]: 120_000 }, { [zeile]: 20_000 })).toMatchObject(erwartet);
    expect(uebernimmKu({ [zeile]: 120_000 })).toMatchObject(erwartet);
  });

  it.each<EuerLineKey>(["afa", "gwg", "sammelposten", "restbuchwert", "ausgabe:hardware"])(
    "setzt die Umsatzsteuer in %s nicht zusätzlich an und nennt sie ungeklärt",
    (zeile) => {
      const erwartet = {
        ausgaben: [ausgabe(zeile, "abgegolten", 100_000)],
        hinweise: [
          { zeile, hinweis: EUER_ZUORDNUNG_AT[zeile].hinweis },
          { zeile, hinweis: expect.stringContaining("ungeklärt") },
        ],
      };
      expect(uebernimmKu({ [zeile]: 100_000 })).toMatchObject(erwartet);
      expect(uebernimmKu({ [zeile]: 100_000 }, { [zeile]: 15_000 })).toMatchObject(erwartet);
    },
  );

  it.each<EuerLineKey>(["schuldzinsen", "schuldzinsenAnlage", "ausgabe:kfzSteuer", "steuerNebenleistungen"])("braucht zu %s keine Angabe", (zeile) => {
    expect(uebernimmKu({ [zeile]: 10_000 })).toMatchObject({ ausgaben: [ausgabe(zeile, "abgegolten", 10_000)], hinweise: [] });
  });

  it("lässt an das Finanzamt gezahlte Umsatzsteuer offen, etwa aus Reverse Charge (EStR 2000 Rz 757)", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, gezahlteUst: 20_000 })).toMatchObject({
      ausgaben: [ausgabe("gezahlteUst", "unbekannt", 20_000)],
      hinweise: [{ zeile: "gezahlteUst", hinweis: expect.stringContaining("Reverse Charge") }],
    });
  });

  it.each<EuerLineKey>(["einnahmenSteuerpflichtig", "einnahmenSteuerfrei", "vereinnahmteUst", "ustEntnahmen", "erstatteteUst", "vorsteuer"])(
    "übernimmt nichts, wenn %s nicht aus der Befreiung stammt",
    (zeile) => {
      expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, [zeile]: 100 })).toEqual({
        status: "nicht-unterstuetzt",
        grund: "zeilen",
        zeilen: [{ zeile, hinweis: expect.stringMatching(/früheren Jahr.*Privatanteil bei Reverse Charge/) }],
      });
    },
  );

  it("nennt auch bei Kleinunternehmern Zeilen, mit denen der Gewinn nicht stimmt", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, privateKfz: 100, "ausgabe:telefon": -1 })).toMatchObject({
      status: "nicht-unterstuetzt",
      zeilen: [{ zeile: "privateKfz" }, { zeile: "ausgabe:telefon" }],
    });
  });

  it.each([-1, 0.5, 60_001, Number.NaN])("weist %d Cent Umsatzsteuer in 600 € Telefonkosten zurück", (steuer) => {
    expect(uebernimmKu({ "ausgabe:telefon": 60_000 }, { "ausgabe:telefon": steuer })).toEqual({
      status: "ungueltige-eingabe",
      feld: "umsatzsteuer",
      zeile: "ausgabe:telefon",
    });
  });

  it("weist Umsatzsteuer zu einer Zeile zurück, die in der EÜR fehlt", () => {
    expect(uebernimmKu({ "ausgabe:porto": 500 }, { "ausgabe:porto": 0, "ausgabe:telefon": 100 })).toMatchObject({ zeile: "ausgabe:telefon" });
    expect(uebernimmKu({ "ausgabe:porto": 500 }, { "ausgabe:porto": 0, "ausgabe:telefon": 0 })).toMatchObject({ status: "uebernommen" });
  });

  it("behandelt Umsatzsteuer undefined wie keine Angabe", () => {
    const zeilen = euer({ einnahmenKleinunternehmer: 100_000, "ausgabe:telefon": 1_000 });
    expect(vergleichsangabenAusEuerAT({ euer: zeilen, kleinunternehmer: { umsatzsteuer: { "ausgabe:telefon": undefined } } })).toMatchObject({
      status: "uebernommen",
      ausgaben: [ausgabe("ausgabe:telefon", "unbekannt", 1_000)],
    });
  });

  it("weist eine Eingabe ganz ohne Umsatzsteuer zurück, statt ohne sie zu rechnen", () => {
    const kleinunternehmer = {} as { umsatzsteuer: Zeilen };
    expect(vergleichsangabenAusEuerAT({ euer: euer({ einnahmenKleinunternehmer: 100_000, "ausgabe:telefon": 1_000 }), kleinunternehmer })).toEqual({
      status: "ungueltige-eingabe",
      feld: "umsatzsteuer",
    });
  });

  it("weist Umsatzsteuer zu einer Einnahme zurück", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000 }, { einnahmenKleinunternehmer: 500 })).toEqual({
      status: "ungueltige-eingabe",
      feld: "umsatzsteuer",
      zeile: "einnahmenKleinunternehmer",
    });
  });

  it("prüft die Umsatzsteuer der Bewirtung am ganzen Betrag", () => {
    expect(uebernimmKu({ "ausgabe:bewirtung": 700 }, { "ausgabe:bewirtung": 1_000 }, 300)).toMatchObject({ status: "uebernommen" });
    expect(uebernimmKu({ "ausgabe:bewirtung": 700 }, { "ausgabe:bewirtung": 1_001 }, 300)).toMatchObject({ status: "ungueltige-eingabe" });
  });

  it("nimmt bei einer geteilten Zeile das Jahr der EÜR und behält ihren eigenen Hinweis", () => {
    const software = euer({ einnahmenKleinunternehmer: 100_000, "ausgabe:software": 12_000 }, 0, 2027);
    expect(vergleichsangabenAusEuerAT({ euer: software, kleinunternehmer: { umsatzsteuer: { "ausgabe:software": 2_000 } } })).toMatchObject({
      ausgaben: [ausgabe("ausgabe:software", "abgegolten", 10_000, 2027), { ...umsatzsteuerAuf("ausgabe:software", 2_000), abzugsjahr: 2027 }],
      hinweise: [{ zeile: "ausgabe:software", hinweis: EUER_ZUORDNUNG_AT["ausgabe:software"].hinweis }],
    });
  });

  it("lässt Bewirtung ohne Angabe zur Hälfte offen und nennt beide Hinweise", () => {
    expect(uebernimmKu({ "ausgabe:bewirtung": 16_800 }, {}, 7_200)).toMatchObject({
      ausgaben: [ausgabe("ausgabe:bewirtung", "unbekannt", 12_000)],
      hinweise: [
        { zeile: "ausgabe:bewirtung", hinweis: EUER_ZUORDNUNG_AT["ausgabe:bewirtung"].hinweis },
        { zeile: "ausgabe:bewirtung", hinweis: expect.stringContaining("Umsatzsteuer fehlt") },
      ],
    });
  });

  it("übernimmt nichts, wenn Rückzahlungen die an das Finanzamt gezahlte Umsatzsteuer übersteigen", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, gezahlteUst: -500 })).toMatchObject({
      status: "nicht-unterstuetzt",
      zeilen: [{ zeile: "gezahlteUst", hinweis: expect.stringContaining("Gutschriften") }],
    });
  });

  it("zählt Anlagenverkäufe, Entnahmen und Kursgewinne auch bei Kleinunternehmern als Betriebseinnahmen", () => {
    expect(uebernimmKu({ einnahmenKleinunternehmer: 100_000, anlagenabgang: 20_000, sachentnahmen: 3_000, kursgewinne: 400 })).toMatchObject({
      status: "uebernommen",
      betriebseinnahmen: 123_400,
    });
  });

  it.each<EuerLineKey>(["ausgabe:wareneinkauf", "afa"])("prüft die Umsatzsteuer auch zu %s, obwohl sie dort nicht geteilt wird", (zeile) => {
    expect(uebernimmKu({ [zeile]: 1_000 }, { [zeile]: 1_001 })).toEqual({ status: "ungueltige-eingabe", feld: "umsatzsteuer", zeile });
  });
});
