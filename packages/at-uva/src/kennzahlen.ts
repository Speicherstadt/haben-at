import type { BasisPoints, Cents } from "@haben/core";

/** Wie eine Kennzahl in die Zahllast eingeht */
type Wirkung =
  /** Bemessungsgrundlage, die Steuer ergibt sich mit dem Satz */
  | { readonly art: "bemessung"; readonly satz: BasisPoints }
  /** Steuerbetrag, erhöht die Zahllast; eine Berichtigung mit Minus senkt sie */
  | { readonly art: "steuer" }
  /** Abziehbare Vorsteuer, senkt die Zahllast */
  | { readonly art: "vorsteuer" }
  /** Nur Angabe, ohne eigene Steuer */
  | { readonly art: "angabe" };

interface Merkmale {
  readonly wirkung: Wirkung;
  /** Darf mit 0 übermittelt werden (XSD `kznull`); alle anderen entfallen dann */
  readonly nullErlaubt?: true;
  /** Darf negativ sein (XSD `kzvorz`) */
  readonly negativErlaubt?: true;
  /** Erster Monat, für den es die Kennzahl gibt */
  readonly ab?: string;
}

const angabe: Merkmale = { wirkung: { art: "angabe" } };
const steuer: Merkmale = { wirkung: { art: "steuer" } };
const vorsteuer: Merkmale = { wirkung: { art: "vorsteuer" } };
const zu = (satz: BasisPoints): Merkmale => ({ wirkung: { art: "bemessung", satz } });

/**
 * Die Kennzahlen der U30 mit ihrer Wirkung auf die Zahllast. Die Bedeutung steht in der Ausfüllhilfe U 1a 2026 (052, 007,
 * 062, 063, 067, 076, 077, 090), Wertebereich und Bestand in der XSD des BMF; Links im README.
 *
 * 063, 067 und 090 tragen das Vorzeichen der Zahllast: Plus erhöht sie, auch bei der Vorsteuer. So rechnet das BMF in
 * „Entgeltsänderungen in der Umsatzsteuervoranmeldung“, 2.2 Beispiel 2: 067 = 1.000 und 090 = -1.000 heben sich auf.
 */
export const U30_KENNZAHLEN = {
  "000": { ...angabe, nullErlaubt: true },
  "001": angabe,
  "021": angabe,
  "011": angabe,
  "012": angabe,
  "015": angabe,
  "017": angabe,
  "018": angabe,
  "019": angabe,
  "016": angabe,
  "020": angabe,
  "022": zu(2000),
  "124": { ...zu(490), ab: "2026-07" },
  "029": zu(1000),
  "006": zu(1300),
  "037": zu(1900),
  "052": zu(1000),
  "007": zu(700),
  "056": steuer,
  "057": steuer,
  "048": steuer,
  "044": steuer,
  "032": steuer,
  "070": { ...angabe, nullErlaubt: true },
  "071": angabe,
  "072": zu(2000),
  "125": { ...zu(490), ab: "2026-07" },
  "073": zu(1000),
  "008": zu(1300),
  "088": zu(1900),
  "076": angabe,
  "077": angabe,
  "060": vorsteuer,
  "061": vorsteuer,
  "083": vorsteuer,
  "065": vorsteuer,
  "066": vorsteuer,
  "082": vorsteuer,
  "087": vorsteuer,
  "089": vorsteuer,
  "064": vorsteuer,
  // „davon nicht abzugsfähig“: nimmt einen Teil der Vorsteuer wieder zurück
  "062": steuer,
  "063": { ...steuer, negativErlaubt: true },
  "067": { ...steuer, negativErlaubt: true },
  "090": { ...steuer, negativErlaubt: true },
} as const satisfies Record<string, Merkmale>;

export type U30Kennzahl = keyof typeof U30_KENNZAHLEN;

/** Beträge je Kennzahl in Cent. Fehlende Kennzahlen sind 0; ob 000 fehlt oder 0 ist, macht einen Unterschied. */
export type U30Betraege = { readonly [K in U30Kennzahl]?: Cents };

export const merkmale = (kennzahl: U30Kennzahl): Merkmale => U30_KENNZAHLEN[kennzahl];

export const istU30Kennzahl = (text: string): text is U30Kennzahl => Object.hasOwn(U30_KENNZAHLEN, text);

/** Die gesetzten Kennzahlen mit Betrag */
export function gesetzte(betraege: U30Betraege): [U30Kennzahl, Cents][] {
  return Object.entries(betraege).filter((eintrag): eintrag is [U30Kennzahl, Cents] => eintrag[1] !== undefined);
}

export const summe = (betraege: U30Betraege, kennzahlen: readonly U30Kennzahl[]): Cents =>
  kennzahlen.reduce((bisher, kennzahl) => bisher + (betraege[kennzahl] ?? 0), 0);
