import { describe, expect, it } from "vitest";
import { type BasispauschalierungVergleichEingabeAT, type GewinnermittlungJahrAT, type VergleichsAusgabeAT, vergleicheBasispauschalierungAT } from "./index.ts";

const EAR = "einnahmen-ausgaben-rechnung";
const BASIS = "basispauschalierung";

type Angabe = [art: VergleichsAusgabeAT["art"], betrag: number, weiteres?: Partial<VergleichsAusgabeAT>];

/** Ausgaben mit den Kennungen a1, a2, … im angegebenen Jahr */
const ausgaben = (jahr: number, ...angaben: Angabe[]): VergleichsAusgabeAT[] =>
  angaben.map(([art, betrag, weiteres], i) => ({ id: `a${i + 1}`, art, betrag, abzugsjahr: jahr, ...weiteres }));

/** Die fünf Jahre vor `jahr` mit derselben Gewinnermittlung, einzelne Jahre lassen sich ersetzen. */
const vorgeschichte = (jahr: number, art: GewinnermittlungJahrAT["art"] = EAR, ...ersetzt: GewinnermittlungJahrAT[]): GewinnermittlungJahrAT[] =>
  Array.from({ length: 5 }, (_, i) => ersetzt.find((eintrag) => eintrag.jahr === jahr - 5 + i) ?? { jahr: jahr - 5 + i, art });

/** Zulässige Basispauschalierung zum allgemeinen Satz mit 60.000 € Umsatz ohne sonstige Betriebseinnahmen, soweit nichts anderes angegeben ist */
const vergleiche = (aenderung: Partial<BasispauschalierungVergleichEingabeAT> = {}) => {
  const { jahr = 2026, umsatz = 6_000_000 } = aenderung;
  return vergleicheBasispauschalierungAT({
    jahr,
    vorjahr: { art: "bestaetigt", umsatz: 10_000_000 },
    vorgeschichte: vorgeschichte(jahr),
    voraussetzungen: "bestaetigt",
    satz: "allgemein",
    betriebseinnahmen: umsatz,
    umsatz,
    ausgaben: [],
    grundfreibetragAndererBetriebe: 0,
    ...aenderung,
  });
};

const BEISPIEL = ausgaben(
  2026,
  ["abgegolten", 200_000],
  ["abgegolten", 50_000],
  ["abgegolten", 250_000],
  ["pflichtversicherung", 800_000],
  ["fremdloehne", 400_000],
);

describe("Vergleich des vorläufigen Gewinns (§ 17 Abs. 1 EStG 1988, EStR 2000 Rz 4112)", () => {
  it("rechnet das Beispiel aus haben-at#40", () => {
    expect(vergleiche({ ausgaben: BEISPIEL })).toEqual({
      status: "verglichen",
      rechtsstand: 2026,
      betriebseinnahmen: 6_000_000,
      ear: { betriebsausgaben: 1_700_000, vorlaeufigerGewinn: 4_300_000, grundfreibetrag: 495_000, gewinnNachGrundfreibetrag: 3_805_000 },
      basispauschalierung: {
        status: "berechnet",
        bemessungsgrundlage: 6_000_000,
        satz: 1500,
        hoechstbetrag: 6_300_000,
        hoechstbetragErreicht: false,
        pauschale: 900_000,
        zusaetzlicheAusgaben: 1_200_000,
        sonderausgabenSteuerberatung: 0,
        vorlaeufigerGewinn: 3_900_000,
        grundfreibetrag: 495_000,
        gewinnNachGrundfreibetrag: 3_405_000,
      },
      vergleich: { niedrigererGewinn: BASIS, differenz: 400_000 },
      folgejahrUmsatzgrenzeUeberschritten: null,
      wechselZurEar: null,
      gewaehlteMethodeUnguenstiger: false,
    });
  });

  it.each<[string, number, "allgemein" | "reduziert", number, Angabe[], number, number, string, number]>([
    ["hohe Ausgaben", 2026, "allgemein", 6_000_000, [["abgegolten", 1_500_000], ["pflichtversicherung", 800_000]], 3_700_000, 4_300_000, EAR, 600_000], // biome-ignore format: Tabelle
    ["Gleichstand", 2026, "allgemein", 6_000_000, [["abgegolten", 900_000], ["pflichtversicherung", 800_000]], 4_300_000, 4_300_000, "gleich", 0], // biome-ignore format: Tabelle
    ["reduzierter Satz", 2026, "reduziert", 10_000_000, [["abgegolten", 500_000], ["pflichtversicherung", 1_000_000]], 8_500_000, 8_400_000, BASIS, 100_000], // biome-ignore format: Tabelle
    ["Satz 2024", 2024, "allgemein", 10_000_000, [["abgegolten", 1_000_000]], 9_000_000, 8_800_000, BASIS, 200_000],
    ["Satz 2025", 2025, "allgemein", 10_000_000, [["abgegolten", 1_000_000]], 9_000_000, 8_650_000, BASIS, 350_000],
    ["Pauschalierung wie EStR 2000 Rz 4132, Nettomethode", 2026, "allgemein", 20_000_000, [["waren", 12_000_000], ["loehne", 3_000_000], ["abgegolten", 2_000_000]], 3_000_000, 2_000_000, BASIS, 1_000_000], // biome-ignore format: Tabelle
    ["Verlust", 2026, "allgemein", 1_000_000, [["abgegolten", 100_000], ["pflichtversicherung", 1_200_000]], -300_000, -350_000, BASIS, 50_000], // biome-ignore format: Tabelle
    ["ohne Einnahmen und Ausgaben", 2026, "allgemein", 0, [], 0, 0, "gleich", 0],
  ])("%s: %i, %s", (_fall, jahr, satz, umsatz, angaben, gewinnEar, gewinnBasis, niedrigererGewinn, differenz) => {
    expect(vergleiche({ jahr, satz, umsatz, ausgaben: ausgaben(jahr, ...angaben) })).toMatchObject({
      rechtsstand: jahr,
      ear: { vorlaeufigerGewinn: gewinnEar },
      basispauschalierung: { status: "berechnet", vorlaeufigerGewinn: gewinnBasis },
      vergleich: { niedrigererGewinn, differenz },
    });
  });
});

describe("Betriebseinnahmen und Umsatz", () => {
  it("rechnet die Pauschale nicht von sonstigen Betriebseinnahmen (EStR 2000 Rz 4109, 4115)", () => {
    expect(vergleiche({ betriebseinnahmen: 6_500_000, ausgaben: ausgaben(2026, ["abgegolten", 400_000]) })).toMatchObject({
      betriebseinnahmen: 6_500_000,
      ear: { vorlaeufigerGewinn: 6_100_000 },
      basispauschalierung: { pauschale: 900_000, vorlaeufigerGewinn: 5_600_000 },
      vergleich: { niedrigererGewinn: BASIS, differenz: 500_000 },
    });
  });

  it("lässt Betriebseinnahmen unter dem Umsatz zu, etwa bei Zahlung im Folgejahr", () => {
    expect(vergleiche({ betriebseinnahmen: 5_000_000 })).toMatchObject({
      ear: { vorlaeufigerGewinn: 5_000_000 },
      basispauschalierung: { pauschale: 900_000, vorlaeufigerGewinn: 4_100_000 },
    });
  });
});

describe("Umsatzsteuer (EStR 2000 Rz 4131)", () => {
  // Rz 4132: Anlagen 30.000 € netto auf 10 Jahre, sonstige Ausgaben 20.000 € netto
  const abgegolten: Angabe[] = [["abgegolten", 2_000_000], ["abgegolten", 300_000]]; // biome-ignore format: Tabelle

  it.each<[string, number, Angabe[]]>([
    ["Nettosystem", 20_000_000, [["waren", 12_000_000]]],
    // Zahllast, Vorsteuer aus Anlagen und Vorsteuer auf abgegoltene Ausgaben
    ["Bruttosystem", 24_000_000, [["waren", 14_400_000], ["umsatzsteuer", 600_000], ["umsatzsteuer", 600_000], ["umsatzsteuer", 400_000]]], // biome-ignore format: Tabelle
  ])("ergibt im Beispiel aus Rz 4132 denselben Gewinn: %s", (_fall, betriebseinnahmen, angaben) => {
    const alle = ausgaben(2026, ["loehne", 3_000_000], ...abgegolten, ...angaben);
    expect(vergleiche({ umsatz: 20_000_000, betriebseinnahmen, ausgaben: alle })).toMatchObject({
      ear: { vorlaeufigerGewinn: 2_700_000 },
      basispauschalierung: { pauschale: 3_000_000, vorlaeufigerGewinn: 2_000_000 },
    });
  });

  it("ergibt auch mit ersetzten Reisekosten und Steuerberatung im Brutto- und Nettosystem denselben Gewinn", () => {
    const netto: Angabe[] = [["ersetzte-reisekosten", 100_000], ["steuerberatung", 200_000]]; // biome-ignore format: Tabelle
    // Umsatzsteuer auf beide (10 % und 20 %) und die Zahllast: 12.000 € − 100 € − 400 €
    const umsatzsteuer: Angabe[] = [["umsatzsteuer", 10_000], ["umsatzsteuer", 40_000], ["umsatzsteuer", 1_150_000]]; // biome-ignore format: Tabelle
    const gleich = {
      ear: { vorlaeufigerGewinn: 5_700_000 },
      basispauschalierung: { bemessungsgrundlage: 5_900_000, pauschale: 885_000, sonderausgabenSteuerberatung: 200_000, vorlaeufigerGewinn: 5_015_000 },
    };
    expect(vergleiche({ ausgaben: ausgaben(2026, ...netto) })).toMatchObject(gleich);
    expect(vergleiche({ betriebseinnahmen: 7_200_000, ausgaben: ausgaben(2026, ...netto, ...umsatzsteuer) })).toMatchObject(gleich);
  });

  it("zieht bei Kleinunternehmern die Umsatzsteuer auf abgegoltene Ausgaben neben der Pauschale ab", () => {
    expect(vergleiche({ umsatz: 4_000_000, ausgaben: ausgaben(2026, ["abgegolten", 550_000], ["umsatzsteuer", 110_000]) })).toMatchObject({
      ear: { vorlaeufigerGewinn: 3_340_000 },
      basispauschalierung: { vorlaeufigerGewinn: 3_290_000 },
      vergleich: { niedrigererGewinn: BASIS, differenz: 50_000 },
    });
  });
});

describe("Ausgaben, die in beiden Methoden verschieden zählen", () => {
  it("zieht ersetzte Reisekosten zweimal: von der Bemessungsgrundlage und als Ausgabe (EStR 2000 Rz 4127a)", () => {
    const angaben = ausgaben(2026, ["ersetzte-reisekosten", 60_000], ["ersetzte-reisekosten", 40_000], ["abgegolten", 500_000]);
    expect(vergleiche({ ausgaben: [...angaben, { id: "alt", art: "ersetzte-reisekosten", betrag: 70_000, abzugsjahr: 2025 }] })).toMatchObject({
      ear: { betriebsausgaben: 600_000, vorlaeufigerGewinn: 5_400_000 },
      basispauschalierung: { bemessungsgrundlage: 5_900_000, pauschale: 885_000, zusaetzlicheAusgaben: 100_000, vorlaeufigerGewinn: 5_015_000 },
      vergleich: { niedrigererGewinn: BASIS, differenz: 385_000 },
    });
  });

  it("zählt Steuerberatung in der EAR als Betriebsausgabe, sonst als Sonderausgabe (EStR 2000 Rz 4116a)", () => {
    const angaben = ausgaben(
      2026,
      ["steuerberatung", 60_000],
      ["steuerberatung", 40_000],
      ["steuerberatung", 90_000, { abzugsjahr: 2025 }],
      ["abgegolten", 800_000],
    );
    expect(vergleiche({ ausgaben: angaben })).toMatchObject({
      ear: { vorlaeufigerGewinn: 5_100_000 },
      basispauschalierung: { zusaetzlicheAusgaben: 0, sonderausgabenSteuerberatung: 100_000, vorlaeufigerGewinn: 5_100_000 },
      vergleich: { niedrigererGewinn: "gleich", differenz: 0 },
    });
  });

  it.each([
    ["ohne Nachweis zur Hälfte", undefined, 70_000],
    ["mit nachgewiesenem Anteil", 112_000, 112_000],
    ["mit nachgewiesenem Anteil 0", 0, 0],
    ["ganz betrieblich", 140_000, 140_000],
  ])("Öffi-Zeitkarte in der EAR %s, neben der Pauschale immer zur Hälfte (§ 4 Abs. 4 Z 5 EStG 1988)", (_fall, earAbziehbar, betriebsausgaben) => {
    expect(vergleiche({ ausgaben: ausgaben(2026, ["oeffi-zeitkarte", 140_000, { earAbziehbar }]) })).toMatchObject({
      ear: { betriebsausgaben },
      basispauschalierung: { zusaetzlicheAusgaben: 70_000 },
    });
  });

  it.each([
    [2026, 30_000],
    [2027, 0],
  ])("Arbeitsplatzpauschale %i: in beiden Methoden %i Cent (§ 4 Abs. 4 Z 8, § 124b Z 495 EStG 1988)", (jahr, abziehbar) => {
    expect(vergleiche({ jahr, ausgaben: ausgaben(jahr, ["arbeitsplatzpauschale", 30_000]) })).toMatchObject({
      ear: { betriebsausgaben: abziehbar },
      basispauschalierung: { zusaetzlicheAusgaben: abziehbar },
    });
  });

  it("übergeht Ausgaben eines anderen Jahres in beiden Methoden (§ 19 EStG 1988)", () => {
    const angaben = ausgaben(2027, ["waren", 200_000], ["abgegolten", 100_000], ["oeffi-zeitkarte", 140_000, { earAbziehbar: 112_000 }], ["unbekannt", 5_000]);
    expect(vergleiche({ ausgaben: angaben })).toMatchObject({
      ear: { betriebsausgaben: 0 },
      basispauschalierung: { status: "berechnet", zusaetzlicheAusgaben: 0 },
    });
  });
});

const UEBER_DER_GRENZE = { art: "bestaetigt", umsatz: 42_000_001 } as const;
const GRENZE = { grund: "umsatzgrenze", umsatzgrenze: 42_000_000 };
/** Pauschaliert bis 2025, 2026 freiwillig zur EAR */
const GESPERRT = vorgeschichte(2027, BASIS, { jahr: 2026, art: EAR, wechselgrund: "freiwillig" });
const SPERRFRIST = { grund: "sperrfrist", wechseljahr: 2026, fruehesteRueckkehr: 2031 };
const UNGEKLAERT = ausgaben(2026, ["pflichtversicherung", 800_000], ["unbekannt", 150_000]);

describe("Unzulässig oder ungeklärt: nur die EAR, kein Vergleich", () => {
  it.each<[string, Partial<BasispauschalierungVergleichEingabeAT>, object[]]>([
    ["Umsatzgrenze", { vorjahr: UEBER_DER_GRENZE }, [GRENZE]],
    ["Sperrfrist", { jahr: 2027, vorgeschichte: GESPERRT }, [SPERRFRIST]],
    ["Buchführung", { voraussetzungen: "buchfuehrung" }, [{ grund: "buchfuehrung" }]],
    ["Einkunftsart", { voraussetzungen: "einkunftsart" }, [{ grund: "einkunftsart" }]],
    ["alle Gründe zugleich", { jahr: 2027, vorjahr: UEBER_DER_GRENZE, voraussetzungen: "buchfuehrung", vorgeschichte: GESPERRT }, [GRENZE, { grund: "buchfuehrung" }, SPERRFRIST]], // biome-ignore format: Tabelle
    ["Ausschluss vor offenen Angaben", { vorjahr: UEBER_DER_GRENZE, voraussetzungen: "unbekannt", satz: "unbekannt", vorgeschichte: [], ausgaben: UNGEKLAERT }, [GRENZE]], // biome-ignore format: Tabelle
  ])("nicht zulässig: %s", (_fall, aenderung, gruende) => {
    expect(vergleiche(aenderung)).toMatchObject({ status: "verglichen", basispauschalierung: { status: "nicht-zulaessig", gruende }, vergleich: null });
  });

  it.each<[string, Partial<BasispauschalierungVergleichEingabeAT>, object[]]>([
    ["Vorjahr", { vorjahr: { art: "unbekannt" } }, [{ grund: "vorjahr" }]],
    ["Voraussetzungen", { voraussetzungen: "unbekannt" }, [{ grund: "voraussetzungen" }]],
    ["Vorgeschichte", { vorgeschichte: vorgeschichte(2026).filter(({ jahr }) => jahr !== 2023) }, [{ grund: "vorgeschichte", offen: [{ jahr: 2023, grund: "vorgeschichte" }] }]], // biome-ignore format: Tabelle
    ["Satz", { satz: "unbekannt" }, [{ grund: "satz" }]],
    ["Ausgabe", { ausgaben: UNGEKLAERT }, [{ grund: "ausgaben", ausgabeIds: ["a2"] }]],
    ["mehreres zugleich", { vorjahr: { art: "unbekannt" }, voraussetzungen: "unbekannt", satz: "unbekannt", ausgaben: UNGEKLAERT }, [{ grund: "vorjahr" }, { grund: "voraussetzungen" }, { grund: "satz" }, { grund: "ausgaben", ausgabeIds: ["a2"] }]], // biome-ignore format: Tabelle
  ])("Klärungsbedarf: %s", (_fall, aenderung, offen) => {
    expect(vergleiche(aenderung)).toMatchObject({ status: "verglichen", basispauschalierung: { status: "klaerungsbedarf", offen }, vergleich: null });
  });

  it("nennt bei unzulässiger oder ungeklärter Pauschalierung keinen pauschalen Betrag", () => {
    expect(vergleiche({ vorjahr: UEBER_DER_GRENZE })).toHaveProperty("basispauschalierung", { status: "nicht-zulaessig", gruende: [GRENZE] });
    expect(vergleiche({ satz: "unbekannt" })).toHaveProperty("basispauschalierung", { status: "klaerungsbedarf", offen: [{ grund: "satz" }] });
  });

  it.each([{ vorjahr: UEBER_DER_GRENZE }, {}])("rechnet die EAR trotzdem und zieht dort auch Ausgaben ohne Zuordnung ab: %o", (aenderung) => {
    expect(vergleiche({ ...aenderung, ausgaben: UNGEKLAERT })).toMatchObject({ ear: { betriebsausgaben: 950_000, vorlaeufigerGewinn: 5_050_000 } });
  });
});

describe("Umsatzgrenze im Folgejahr (§ 17 Abs. 2 Z 2 EStG 1988)", () => {
  it.each([
    [2024, 32_000_000, null],
    [2024, 32_000_001, { umsatzgrenze: 32_000_000, rechtsstand: 2025 }],
    [2025, 35_000_000, null], // über der Grenze von 2025, unter der von 2026
    [2025, 42_000_001, { umsatzgrenze: 42_000_000, rechtsstand: 2026 }],
    [2026, 42_000_001, { umsatzgrenze: 42_000_000, rechtsstand: 2027 }],
    [2027, 42_000_000, null],
    [2027, 42_000_001, { umsatzgrenze: 42_000_000, rechtsstand: 2027 }], // 2028 ist noch nicht hinterlegt
  ])("%i mit %i Cent Umsatz", (jahr, umsatz, folgejahrUmsatzgrenzeUeberschritten) => {
    expect(vergleiche({ jahr, umsatz })).toMatchObject({ basispauschalierung: { status: "berechnet" }, folgejahrUmsatzgrenzeUeberschritten });
  });

  it("richtet sich nach dem Umsatz, nicht nach den Betriebseinnahmen", () => {
    expect(vergleiche({ umsatz: 42_000_000, betriebseinnahmen: 43_000_000 })).toMatchObject({ folgejahrUmsatzgrenzeUeberschritten: null });
    expect(vergleiche({ umsatz: 42_000_001, betriebseinnahmen: 41_000_000 })).toMatchObject({
      folgejahrUmsatzgrenzeUeberschritten: { umsatzgrenze: 42_000_000 },
    });
  });

  it.each<Partial<BasispauschalierungVergleichEingabeAT>>([{ vorjahr: UEBER_DER_GRENZE }, { satz: "unbekannt" }])(
    "warnt auch ohne zulässige oder geklärte Pauschalierung: %o",
    (aenderung) => {
      expect(vergleiche({ ...aenderung, umsatz: 42_000_001 })).toMatchObject({ vergleich: null, folgejahrUmsatzgrenzeUeberschritten: { rechtsstand: 2027 } });
    },
  );

  it("zählt die ersetzten Reisekosten mit, nur die Bemessungsgrundlage der Pauschale mindern sie", () => {
    expect(vergleiche({ umsatz: 42_000_001, ausgaben: ausgaben(2026, ["ersetzte-reisekosten", 100_000]) })).toMatchObject({
      folgejahrUmsatzgrenzeUeberschritten: { umsatzgrenze: 42_000_000 },
    });
  });

  it("lässt die Pauschale bei Neugründung trotz 500.000 € Umsatz zu und begrenzt sie auf den Höchstbetrag", () => {
    expect(vergleiche({ vorjahr: { art: "neugruendung" }, vorgeschichte: vorgeschichte(2026, "noch-kein-betrieb"), umsatz: 50_000_000 })).toMatchObject({
      basispauschalierung: { status: "berechnet", pauschale: 6_300_000, hoechstbetragErreicht: true, vorlaeufigerGewinn: 43_700_000 },
      folgejahrUmsatzgrenzeUeberschritten: { umsatzgrenze: 42_000_000, rechtsstand: 2027 },
    });
  });
});

describe("Grundfreibetrag (§ 10 Abs. 1 Z 2, 3 und 6 EStG 1988)", () => {
  /** Ohne Ausgaben ist der Gewinn der EAR gleich den Betriebseinnahmen. */
  const nurEar = (gewinn: number, aenderung: Partial<BasispauschalierungVergleichEingabeAT> = {}) =>
    vergleiche({ umsatz: 0, betriebseinnahmen: gewinn, ...aenderung });

  it.each([2024, 2025, 2026, 2027])("%i: 15 Prozent des Gewinns, höchstens 4.950 €", (jahr) => {
    const freibetrag = (gewinn: number) => {
      const ergebnis = nurEar(gewinn, { jahr });
      return ergebnis.status === "verglichen" ? ergebnis.ear.grundfreibetrag : ergebnis;
    };
    // 15 % von 10 Cent sind 1,5 Cent
    expect([0, 10, 3_299_996, 3_300_000, 3_300_001, 50_000_000].map(freibetrag)).toEqual([0, 2, 494_999, 495_000, 495_000, 495_000]);
  });

  it.each<[string, number, number, Angabe[], [number, number, number], [number, number, number]]>([
    // Gewinn, Grundfreibetrag und Rest: mit tatsächlichen Ausgaben, mit der Pauschale
    [
      "verschieden hoch unter 33.000 € (EStR 2000 Rz 3705, Beispiel 2)",
      3_000_000,
      6_666_667,
      [],
      [3_000_000, 450_000, 2_550_000],
      [2_000_000, 300_000, 1_700_000],
    ],
    ["keiner bei Verlust (Rz 3705, Beispiel 1)", 1_000_000, 1_000_000, [["abgegolten", 100_000], ["pflichtversicherung", 1_200_000]], [-300_000, 0, -300_000], [-350_000, 0, -350_000]], // biome-ignore format: Tabelle
    ["Verlust nur in der EAR", 1_000_000, 1_000_000, [["abgegolten", 1_200_000]], [-200_000, 0, -200_000], [850_000, 127_500, 722_500]],
  ])("%s", (_fall, betriebseinnahmen, umsatz, angaben, ear, basis) => {
    const werte = ([vorlaeufigerGewinn, grundfreibetrag, gewinnNachGrundfreibetrag]: number[]) => ({
      vorlaeufigerGewinn,
      grundfreibetrag,
      gewinnNachGrundfreibetrag,
    });
    expect(vergleiche({ betriebseinnahmen, umsatz, ausgaben: ausgaben(2026, ...angaben) })).toMatchObject({
      ear: werte(ear),
      basispauschalierung: werte(basis),
      vergleich: { differenz: Math.abs(ear[0] - basis[0]) }, // vor dem Freibetrag
    });
  });

  // EStR 2000 Rz 3715: Betrieb A mit 40.000 €, Betrieb B mit 10.000 € Gewinn
  it.each([
    ["A", 4_000_000, 0, 495_000, 3_505_000],
    ["A", 4_000_000, 150_000, 345_000, 3_655_000],
    ["A", 4_000_000, 99_000, 396_000, 3_604_000],
    ["B", 1_000_000, 345_000, 150_000, 850_000],
    ["B", 1_000_000, 396_000, 99_000, 901_000],
    ["B", 1_000_000, 495_000, 0, 1_000_000],
  ])("Betrieb %s mit %i Cent Gewinn, %i Cent in anderen Betrieben verbraucht", (_betrieb, gewinn, anderswo, grundfreibetrag, gewinnNachGrundfreibetrag) => {
    const erwartet = { vorlaeufigerGewinn: gewinn, grundfreibetrag, gewinnNachGrundfreibetrag };
    expect(nurEar(gewinn, { grundfreibetragAndererBetriebe: anderswo })).toMatchObject({ ear: erwartet, basispauschalierung: erwartet });
  });

  it("bleibt offen, wenn der Verbrauch anderer Betriebe unbekannt ist, der Vergleich läuft weiter", () => {
    const offen = { grundfreibetrag: null, gewinnNachGrundfreibetrag: null };
    expect(vergleiche({ ausgaben: BEISPIEL, grundfreibetragAndererBetriebe: "unbekannt" })).toMatchObject({
      ear: { vorlaeufigerGewinn: 4_300_000, ...offen },
      basispauschalierung: { vorlaeufigerGewinn: 3_900_000, ...offen },
      vergleich: { niedrigererGewinn: BASIS, differenz: 400_000 },
    });
  });

  it("steht in der EAR auch zu, wenn die Pauschalierung nicht zulässig ist", () => {
    expect(vergleiche({ vorjahr: UEBER_DER_GRENZE })).toMatchObject({
      ear: { grundfreibetrag: 495_000, gewinnNachGrundfreibetrag: 5_505_000 },
      basispauschalierung: { status: "nicht-zulaessig" },
    });
  });
});

describe("Eröffnung oder Übernahme im verglichenen Jahr", () => {
  it.each([{ art: "neugruendung" }, { art: "einzelrechtsnachfolge" }, { art: "gesamtrechtsnachfolge", umsatz: 10_000_000 }] as const)(
    "$art: zulässig ohne Betrieb im Vorjahr, offen bei unbekanntem Vorjahr",
    (vorjahr) => {
      expect(vergleiche({ vorjahr, vorgeschichte: vorgeschichte(2026, "noch-kein-betrieb") })).toMatchObject({
        basispauschalierung: { status: "berechnet" },
      });
      expect(vergleiche({ vorjahr, vorgeschichte: vorgeschichte(2026).filter(({ jahr }) => jahr !== 2025) })).toMatchObject({
        basispauschalierung: { status: "klaerungsbedarf", offen: [{ grund: "vorgeschichte" }] },
      });
    },
  );
});

describe("Folge eines Wechsels zur EAR im verglichenen Jahr (§ 17 Abs. 3 EStG 1988, EStR 2000 Rz 4134)", () => {
  const bisherPauschaliert = { jahr: 2027, vorgeschichte: vorgeschichte(2027, BASIS) };
  const freiwillig = { status: "gesperrt", wechseljahr: 2027, fruehesteRueckkehr: 2032 };
  const ungeklaert = { status: "klaerungsbedarf", offen: [{ jahr: 2027, grund: "wechselgrund" }] };

  it.each<[string, Partial<BasispauschalierungVergleichEingabeAT>, object]>([
    ["freiwillig, solange die Pauschalierung zulässig ist", {}, freiwillig],
    ["freiwillig auch bei offenem Satz und offenen Ausgaben", { satz: "unbekannt", ausgaben: ausgaben(2027, ["unbekannt", 1]) }, freiwillig],
    ["erzwungen durch die Umsatzgrenze", { vorjahr: UEBER_DER_GRENZE }, { status: "keine-sperrfrist" }],
    ["erzwungen, auch wenn anderes offen ist", { vorjahr: UEBER_DER_GRENZE, voraussetzungen: "unbekannt" }, { status: "keine-sperrfrist" }],
    ["erzwungen, auch neben einem anderen Ausschluss", { vorjahr: UEBER_DER_GRENZE, voraussetzungen: "buchfuehrung" }, { status: "keine-sperrfrist" }],
    ["ungeklärt bei offenem Vorjahr", { vorjahr: { art: "unbekannt" } }, ungeklaert],
    ["ungeklärt bei offenen Voraussetzungen", { voraussetzungen: "unbekannt" }, ungeklaert],
    ["ungeklärt bei offener Vorgeschichte", { vorgeschichte: [{ jahr: 2026, art: BASIS }] }, ungeklaert],
    ["ungeklärt bei anderem Zwang, etwa Buchführungspflicht", { voraussetzungen: "buchfuehrung" }, ungeklaert],
  ])("%s", (_fall, aenderung, wechselZurEar) => {
    expect(vergleiche({ ...bisherPauschaliert, ...aenderung })).toMatchObject({ wechselZurEar });
  });

  it("entfällt, wenn das Vorjahr nicht pauschaliert war", () => {
    const vorjahrEar = vorgeschichte(2027, BASIS, { jahr: 2026, art: EAR, wechselgrund: "umsatzgrenze" });
    expect(vergleiche({ jahr: 2027, vorgeschichte: vorjahrEar })).toMatchObject({ basispauschalierung: { status: "berechnet" }, wechselZurEar: null });
  });
});

describe("Gewählte Methode mit höherem vorläufigen Gewinn", () => {
  const teuer = ausgaben(2026, ["abgegolten", 1_500_000]);
  const gleich = ausgaben(2026, ["abgegolten", 900_000]);

  it.each<[string, Partial<BasispauschalierungVergleichEingabeAT>, boolean]>([
    ["EAR gewählt, Pauschalierung niedriger", { gewaehlteMethode: EAR, ausgaben: BEISPIEL }, true],
    ["Pauschalierung gewählt, EAR niedriger", { gewaehlteMethode: BASIS, ausgaben: teuer }, true],
    ["Pauschalierung gewählt und niedriger", { gewaehlteMethode: BASIS, ausgaben: BEISPIEL }, false],
    ["EAR gewählt und niedriger", { gewaehlteMethode: EAR, ausgaben: teuer }, false],
    ["Gleichstand", { gewaehlteMethode: EAR, ausgaben: gleich }, false],
    ["nichts gewählt", { ausgaben: BEISPIEL }, false],
    ["unzulässige Pauschalierung wird nie empfohlen", { gewaehlteMethode: EAR, vorjahr: UEBER_DER_GRENZE }, false],
    ["ungeklärte Pauschalierung wird nie empfohlen", { gewaehlteMethode: EAR, satz: "unbekannt" }, false],
  ])("%s", (_fall, aenderung, gewaehlteMethodeUnguenstiger) => {
    expect(vergleiche(aenderung)).toMatchObject({ gewaehlteMethodeUnguenstiger });
  });
});

describe("Nicht unterstützte Jahre und ungültige Eingaben", () => {
  it.each([2023, 2028])("unterstützt %i nicht", (jahr) => {
    expect(vergleiche({ jahr })).toEqual({ status: "rechtsstand-nicht-unterstuetzt" });
  });

  const zeitkarte = (earAbziehbar: number) => ausgaben(2026, ["oeffi-zeitkarte", 140_000, { earAbziehbar }]);

  it.each<[feld: string, aenderung: object, ausgabeId?: string]>([
    ["jahr", { jahr: 2026.5, vorgeschichte: [] }],
    ["vorjahr.art", { vorjahr: { art: "geschaetzt" } }],
    ["vorjahr.art", { vorjahr: { art: "neugruendung" } }], // die Vorgeschichte nennt einen Betrieb im Vorjahr
    ["vorjahr.art", { vorjahr: { art: "einzelrechtsnachfolge" } }],
    ["vorjahr.art", { vorjahr: { art: "gesamtrechtsnachfolge", umsatz: 10_000_000 } }],
    ["vorjahr.art", { vorjahr: { art: "gesamtrechtsnachfolge", umsatz: 10_000_000 }, vorgeschichte: vorgeschichte(2026, BASIS) }],
    ["vorjahr.umsatz", { vorjahr: { art: "bestaetigt", umsatz: -1 } }],
    ["vorgeschichte", { vorgeschichte: null }],
    ["vorgeschichte.art", { vorgeschichte: [{ jahr: 2025, art: "geschaetzt" }] }],
    ["voraussetzungen", { voraussetzungen: "geschaetzt" }],
    ["voraussetzungen", { voraussetzungen: "sperrfrist" }], // ergibt sich aus der Vorgeschichte
    ["satz", { satz: "15" }],
    ["betriebseinnahmen", { betriebseinnahmen: -1 }],
    ["betriebseinnahmen", { betriebseinnahmen: 0.5 }],
    ["betriebseinnahmen", { betriebseinnahmen: Number.NaN }],
    ["umsatz", { umsatz: -1, betriebseinnahmen: 0 }],
    ["ersetzteReisekosten", { ausgaben: ausgaben(2026, ["ersetzte-reisekosten", 6_000_001]) }],
    ["ausgaben", { ausgaben: null }],
    ["ausgaben", { ausgaben: [null] }],
    ["art", { ausgaben: [{ id: "a1", art: "miete", betrag: 1, abzugsjahr: 2026 }] }, "a1"],
    ["betrag", { ausgaben: ausgaben(2026, ["abgegolten", -1]) }, "a1"],
    ["earAbziehbar", { ausgaben: zeitkarte(-1) }, "a1"],
    ["earAbziehbar", { ausgaben: zeitkarte(0.5) }, "a1"],
    ["earAbziehbar", { ausgaben: zeitkarte(140_001) }, "a1"],
    ["earAbziehbar", { ausgaben: ausgaben(2026, ["waren", 100], ["abgegolten", 100, { earAbziehbar: 50 }]) }, "a2"], // nur bei der Zeitkarte
    ["summe", { ausgaben: ausgaben(2026, ["abgegolten", Number.MAX_SAFE_INTEGER], ["abgegolten", 1]) }],
    ["gewaehlteMethode", { gewaehlteMethode: "buchfuehrung" }],
    ...[-1, 495_001, 0.5, Number.NaN, "0", undefined].map((falsch): [string, object] => [
      "grundfreibetragAndererBetriebe",
      { grundfreibetragAndererBetriebe: falsch },
    ]),
  ])("weist zurück: %s, %o", (feld, aenderung, ausgabeId) => {
    expect(vergleiche(aenderung as Partial<BasispauschalierungVergleichEingabeAT>)).toEqual({
      status: "ungueltige-eingabe",
      feld,
      ...(ausgabeId === undefined ? {} : { ausgabeId }),
    });
  });

  it("prüft die Eingaben, auch wenn die Pauschalierung ohnehin ausgeschlossen ist", () => {
    const ungueltig = { vorjahr: UEBER_DER_GRENZE, satz: "15" } as unknown as Partial<BasispauschalierungVergleichEingabeAT>;
    expect(vergleiche(ungueltig)).toEqual({ status: "ungueltige-eingabe", feld: "satz" });
  });
});
