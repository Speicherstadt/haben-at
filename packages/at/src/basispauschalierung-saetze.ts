import type { BasisPoints, Cents } from "@haben/core";

interface PauschalsatzAT {
  readonly satz: BasisPoints;
  readonly hoechstbetrag: Cents;
}

export interface BasispauschalierungRechtsstandAT {
  /** Veranlagungsjahr. */
  readonly jahr: number;
  /** Höchster zulässiger Umsatz des vorangegangenen Wirtschaftsjahres. */
  readonly umsatzgrenze: Cents;
  readonly allgemein: PauschalsatzAT;
  /** Tätigkeiten nach § 17 Abs. 1 erster Teilstrich EStG 1988, etwa Beratung, Vortrag und Unterricht. */
  readonly reduziert: PauschalsatzAT;
  /**
   * Höchster Betrag des Arbeitsplatzpauschales je Wirtschaftsjahr (§ 4 Abs. 4 Z 8 EStG 1988), null: nicht mehr abziehbar.
   * https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=4&FassungVom=2026-07-01
   */
  readonly arbeitsplatzpauschale: Cents | null;
  /**
   * Teil des Gewinnfreibetrags, der ohne Investition zusteht (§ 10 Abs. 1 Z 3 EStG 1988). Die Werte gelten für Wirtschaftsjahre,
   * die ab 2024 beginnen (§ 124b Z 438), Abs. 1 ist bis zur Fassung 2027 unverändert.
   * https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=10&FassungVom=2027-01-01
   */
  readonly grundfreibetrag: PauschalsatzAT;
  readonly quellen: readonly string[];
}

// Nur geprüfte Veranlagungsjahre. Alle Werte für 2024 bis 2026 nennt auch der EStR-Wartungserlass 2026, Rz 4102 und 4113:
// https://findok.bmf.gv.at/findok/iwg/84/84275/84275.1.pdf#page=31
export const BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT: readonly BasispauschalierungRechtsstandAT[] = [
  {
    jahr: 2024,
    umsatzgrenze: 22_000_000,
    allgemein: { satz: 1200, hoechstbetrag: 2_640_000 },
    reduziert: { satz: 600, hoechstbetrag: 1_320_000 },
    arbeitsplatzpauschale: 120_000,
    grundfreibetrag: { satz: 1500, hoechstbetrag: 495_000 },
    quellen: ["https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=17&FassungVom=2024-12-31"], // NOR40265471
  },
  {
    jahr: 2025,
    umsatzgrenze: 32_000_000,
    allgemein: { satz: 1350, hoechstbetrag: 4_320_000 },
    reduziert: { satz: 600, hoechstbetrag: 1_920_000 },
    arbeitsplatzpauschale: 120_000,
    grundfreibetrag: { satz: 1500, hoechstbetrag: 495_000 },
    quellen: [
      "https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=124b", // Z 474, BGBl. I Nr. 25/2025: geänderte Werte
      "https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=17&FassungVom=2025-12-31", // NOR40265471, Grundfassung mit 6 %
    ],
  },
  {
    jahr: 2026,
    umsatzgrenze: 42_000_000,
    allgemein: { satz: 1500, hoechstbetrag: 6_300_000 },
    reduziert: { satz: 600, hoechstbetrag: 2_520_000 },
    arbeitsplatzpauschale: 120_000,
    grundfreibetrag: { satz: 1500, hoechstbetrag: 495_000 },
    quellen: ["https://ris.bka.gv.at/eli/bgbl/1988/400/P17/NOR40269904"], // BGBl. I Nr. 25/2025, ab 1.1.2026
  },
  {
    jahr: 2027,
    umsatzgrenze: 42_000_000,
    allgemein: { satz: 1500, hoechstbetrag: 6_300_000 },
    reduziert: { satz: 600, hoechstbetrag: 2_520_000 },
    arbeitsplatzpauschale: null, // § 124b Z 495 EStG 1988: gestrichen für Wirtschaftsjahre ab 2027
    grundfreibetrag: { satz: 1500, hoechstbetrag: 495_000 },
    quellen: ["https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004570&Paragraf=17&FassungVom=2027-01-01"], // NOR40279889, BGBl. I Nr. 62/2026, Abs. 1 für Wirtschaftsjahre ab 2027 (§ 124b Z 495)
  },
];
