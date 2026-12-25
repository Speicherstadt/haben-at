import type { U30Betraege } from "./kennzahlen.ts";
import type { UvaZeitraum } from "./zeitraum.ts";

/** Eine Umsatzsteuervoranmeldung mit fertigen Kennzahlen */
export interface U30 {
  readonly zeitraum: UvaZeitraum;
  /** Finanzamts- und Steuernummer des Unternehmens, 9 Ziffern */
  readonly fastnr: string;
  readonly betraege: U30Betraege;
  /** Ziffer des § 6 Abs. 1 UStG 1994 zu Kennzahl 020 */
  readonly vst?: string;
  /** Antrag, den Überschuss zur Abdeckung von Abgaben zu verwenden */
  readonly are?: boolean;
  /** Rechnungskopien gehen per Post ans Finanzamt */
  readonly repo?: boolean;
  /** Eigene Kennung bis 50 Zeichen, kommt im Protokoll zurück */
  readonly kundeninfo?: string;
  /** Berichtigung einer schon eingereichten Voranmeldung; nur für die Prüfung, das XML kennt kein Feld dafür */
  readonly berichtigung?: boolean;
}
