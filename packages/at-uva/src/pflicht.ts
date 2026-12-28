import type { Cents } from "@haben/core";
import { uvaMonate, type UvaZeitraum } from "./zeitraum.ts";

export interface UvaGrenzen {
  /** Erster Monat, für den die Grenzen geprüft sind */
  readonly ab: string;
  /** Vorjahresumsatz, bis zu dem eine interne Voranmeldung genügt */
  readonly einreichung: Cents;
  /** Vorjahresumsatz, bis zu dem das Kalendervierteljahr gilt */
  readonly quartal: Cents;
  readonly quellen: readonly string[];
}

/** Grenzen je Rechtsstand, der neueste zuerst. Vor 2025 rechnet Haben AT nicht. */
export const UVA_GRENZEN: readonly UvaGrenzen[] = [
  {
    ab: "2025-01",
    einreichung: 5_500_000,
    quartal: 10_000_000,
    quellen: [
      // § 1 der Verordnung über die Abstandnahme von Voranmeldungen idF BGBl. II Nr. 401/2024, Zeiträume ab 1.1.2025
      "https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10005119",
      // § 21 Abs. 2 UStG 1994, auch in der Fassung ab 1.1.2027 (BGBl. I Nr. 97/2025) unverändert
      "https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=21&FassungVom=2027-01-01",
    ],
  },
];

const grenzenFuer = (zeitraum: UvaZeitraum): UvaGrenzen | undefined => UVA_GRENZEN.find(({ ab }) => ab <= uvaMonate(zeitraum).von);

export type UvaRhythmus = { art: "monat" } | { art: "quartal"; monatWaehlbar: true } | { art: "nicht-unterstuetzt" };

/**
 * Monat oder Vierteljahr nach § 21 Abs. 2 UStG 1994. Bis 100.000 € gilt das Vierteljahr; den Monat wählt, wer die
 * Voranmeldung für den ersten Monat des Jahres fristgerecht abgibt oder, ohne Pflicht zur Einreichung, die Vorauszahlung
 * dafür rechtzeitig zahlt (UStR 2000 Rz 2776). Gilt nur, wenn der Veranlagungszeitraum das Kalenderjahr ist; bei einem
 * abweichenden bleibt es immer beim Monat (Rz 2778), das weiß der Aufrufer.
 *
 * @param vorjahresumsatz alle Umsätze nach § 1 Abs. 1 Z 1 und 2 UStG 1994, anders als bei `uvaEinreichung`. Im Jahr der
 * Gründung der voraussichtliche Umsatz, bei einem kürzeren Zeitraum auf das Jahr hochgerechnet (UStR 2000 Rz 2777)
 */
export function uvaRhythmus(jahr: number, vorjahresumsatz: Cents): UvaRhythmus {
  const grenzen = grenzenFuer({ jahr, art: "monat", monat: 1 });
  if (!grenzen) return { art: "nicht-unterstuetzt" };
  return vorjahresumsatz > grenzen.quartal ? { art: "monat" } : { art: "quartal", monatWaehlbar: true };
}

export interface UvaEinreichungAngaben {
  readonly zeitraum: UvaZeitraum;
  /** Umsätze des Vorjahres nach § 1 Abs. 1 Z 1 und 2 UStG 1994 ohne die nach § 6 Abs. 1 Z 7 bis 28 befreiten */
  readonly vorjahresumsatzOhneBefreite: Cents;
  /** Im Zeitraum nur Umsätze, die nach § 6 Abs. 1 Z 7 bis 28 UStG 1994 befreit sind, etwa als Kleinunternehmer */
  readonly nurUnechtBefreiteUmsaetze: boolean;
  /** Positiv: Zahllast, negativ: Überschuss */
  readonly zahllast: Cents;
  /** Das Finanzamt hat zur Einreichung aufgefordert (§ 2 der Verordnung) */
  readonly vomFinanzamtAufgefordert: boolean;
  /** Zahllast zur Gänze spätestens am Fälligkeitstag bezahlt; `null`, solange das noch offen ist */
  readonly rechtzeitigBezahlt: boolean | null;
}

export type UvaEinreichung =
  | { art: "einreichen"; grund: "vorjahresumsatz" | "aufforderung" | "nicht-rechtzeitig-bezahlt" }
  /** Keine Pflicht, aber ein Überschuss wird nur mit eingereichter Voranmeldung gutgeschrieben */
  | { art: "einreichen-fuer-gutschrift" }
  /** Interne Voranmeldung zu den Unterlagen; die Befreiung hängt an der rechtzeitigen Zahlung */
  | { art: "intern"; zahlungOffen: boolean }
  /** Weder Vorauszahlung noch Überschuss: auch keine interne Voranmeldung nötig (§ 21 Abs. 1 UStG 1994) */
  | { art: "nichts" }
  | { art: "nicht-unterstuetzt" };

/** Ob die Voranmeldung einzureichen ist oder eine interne genügt */
export function uvaEinreichung(angaben: UvaEinreichungAngaben): UvaEinreichung {
  const grenzen = grenzenFuer(angaben.zeitraum);
  if (!grenzen) return { art: "nicht-unterstuetzt" };
  if (angaben.vomFinanzamtAufgefordert) return { art: "einreichen", grund: "aufforderung" };
  // UStR 2000 Rz 2751 mit Beispiel (Arzt): gilt auch über der Grenze des Vorjahres
  if (angaben.nurUnechtBefreiteUmsaetze && angaben.zahllast === 0) return { art: "nichts" };
  if (angaben.vorjahresumsatzOhneBefreite > grenzen.einreichung) return { art: "einreichen", grund: "vorjahresumsatz" };
  if (angaben.zahllast < 0) return { art: "einreichen-fuer-gutschrift" };
  if (angaben.zahllast === 0) return { art: "nichts" };
  if (angaben.rechtzeitigBezahlt === false) return { art: "einreichen", grund: "nicht-rechtzeitig-bezahlt" };
  return { art: "intern", zahlungOffen: angaben.rechtzeitigBezahlt === null };
}
