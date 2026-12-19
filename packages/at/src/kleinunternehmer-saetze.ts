import type { Cents } from "@haben/core";

export interface KleinunternehmerRechtsstandAT {
  readonly jahr: number;
  /** Dieselbe Grenze für Vorjahr und laufendes Kalenderjahr. */
  readonly grenze: Cents;
  /** Grenze einschließlich der 10 % Toleranz im laufenden Kalenderjahr. */
  readonly toleranzgrenze: Cents;
  readonly quellen: readonly string[];
}

// Nur geprüfte Kalenderjahre. Die Fassungen von § 6 Abs. 1 Z 27 UStG stimmen für diese Grenzwerte überein.
export const KLEINUNTERNEHMER_RECHTSSTAENDE_AT: readonly KleinunternehmerRechtsstandAT[] = [
  {
    jahr: 2025,
    grenze: 5_500_000,
    toleranzgrenze: 6_050_000,
    quellen: [
      "https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40265466", // BGBl. I Nr. 144/2024, ab 1.1.2025
      "https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40269912", // BGBl. I Nr. 25/2025, ab 1.7.2025
      "https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=28&FassungVom=2025-01-01", // Abs. 64 und 65
    ],
  },
  {
    jahr: 2026,
    grenze: 5_500_000,
    toleranzgrenze: 6_050_000,
    quellen: ["https://ris.bka.gv.at/eli/bgbl/1994/663/P6/NOR40273856"], // BGBl. I Nr. 98/2025, ab 1.1.2026
  },
  {
    jahr: 2027,
    grenze: 5_500_000,
    toleranzgrenze: 6_050_000,
    quellen: ["https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=6&FassungVom=2027-01-01"], // RIS-Stichtag 1.1.2027, NOR40273856
  },
];
