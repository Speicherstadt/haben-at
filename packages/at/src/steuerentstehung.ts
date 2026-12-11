import { type BasisPoints, type Cents, formatTaxRate, taxIncluded } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";
import { istRegulaererSteuersatzAT } from "./steuersaetze.ts";

/*
 * Wann die Umsatzsteuer einer gewöhnlichen inländischen Ausgangsrechnung entsteht (#38), nach § 19 Abs. 2 Z 1 UStG 1994
 * idF BGBl. I Nr. 97/2025, https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=19
 *
 * - Soll (lit. a): mit Ablauf des Leistungsmonats; ist die Rechnung erst nach dessen Ende ausgestellt, einen Monat später.
 * - Anzahlung (lit. a, zweiter Satz): Entgelt vor der Leistung entsteht insoweit im Zeitraum der Vereinnahmung, auch bei Soll.
 * - Ist (lit. b): mit Ablauf des Monats, in dem das Entgelt vereinnahmt ist.
 *
 * Ergebnis sind Monate (JJJJ-MM). Bei vierteljährlicher Voranmeldung fasst die UVA (#17) die Monate zusammen; das passt
 * auch zur Anzahlung, die das Gesetz dem Voranmeldungszeitraum zuordnet. Den Satz bestimmt der Tag der Leistung, nicht
 * der Monat der Steuer (#36). Was die Regel nicht kennt (Korrekturen, Überzahlung, Anzahlung über einen Satzwechsel),
 * kommt als `pruefen` zurück, statt still falsch zu rechnen.
 */

export type BesteuerungAT = "soll" | "ist";

/** Vereinnahmtes Entgelt, brutto */
export interface ZahlungAT {
  datum: string;
  betrag: Cents;
}

export interface AusgangsrechnungAT {
  besteuerung: BesteuerungAT;
  leistungsdatum: string;
  /** null: noch nicht fakturiert */
  rechnungsdatum: string | null;
  satz: BasisPoints;
  brutto: Cents;
  zahlungen: readonly ZahlungAT[];
}

export interface SteuerImMonat {
  /** JJJJ-MM */
  monat: string;
  steuer: Cents;
  grund: "anzahlung" | "leistung" | "zahlung";
}

export type UmsatzsteuerNachMonat = { monate: SteuerImMonat[] } | { pruefen: string };

const monatVon = (datum: string) => datum.slice(0, 7);

function folgemonat(monat: string): string {
  const [jahr, m] = monat.split("-").map(Number) as [number, number];
  return m === 12 ? `${jahr + 1}-01` : `${jahr}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Monat, in dem bei Sollbesteuerung die Steuer entsteht: der Leistungsmonat, oder der Folgemonat, wenn die Rechnung erst
 * nach dessen Ende ausgestellt ist oder noch fehlt. Ohne Rechnung gilt das, solange im Leistungsmonat keine mehr kommt.
 * Mehr als ein Monat verschiebt sich nichts. Null bei ungültigem Datum.
 */
export function sollMonatAT(leistungsdatum: string, rechnungsdatum: string | null): string | null {
  if (!istKalenderdatum(leistungsdatum) || (rechnungsdatum !== null && !istKalenderdatum(rechnungsdatum))) return null;
  const leistungsmonat = monatVon(leistungsdatum);
  const spaet = rechnungsdatum === null || monatVon(rechnungsdatum) > leistungsmonat;
  return spaet ? folgemonat(leistungsmonat) : leistungsmonat;
}

function pruefgrund(r: AusgangsrechnungAT): string | null {
  if (!istKalenderdatum(r.leistungsdatum) || (r.rechnungsdatum !== null && !istKalenderdatum(r.rechnungsdatum)))
    return "Leistungs- oder Rechnungsdatum ist kein gültiges Datum.";
  if (r.zahlungen.some((z) => !istKalenderdatum(z.datum))) return "Ein Zahlungsdatum ist kein gültiges Datum.";
  if (r.brutto <= 0 || r.zahlungen.some((z) => z.betrag <= 0)) return "Korrekturen und Gutschriften rechnet diese Regel nicht.";
  if (!istRegulaererSteuersatzAT(r.satz, r.leistungsdatum))
    return `${formatTaxRate(r.satz)} ist am Tag der Leistung (${r.leistungsdatum}) kein regulärer österreichischer Satz.`;
  if (r.zahlungen.reduce((summe, z) => summe + z.betrag, 0) > r.brutto) return "Es ist mehr bezahlt, als die Rechnung ausweist.";
  if (r.zahlungen.some((z) => z.datum < r.leistungsdatum && !istRegulaererSteuersatzAT(r.satz, z.datum)))
    return `Anzahlung über einen Satzwechsel: ${formatTaxRate(r.satz)} galt am Tag der Anzahlung noch nicht.`;
  return null;
}

/**
 * Steuer je Zahlung aus dem kumulierten Betrag: Jede Zahlung trägt die Differenz der enthaltenen Steuer bis zu ihr. So
 * ergeben alle Zahlungen zusammen genau die Steuer der Rechnung, ohne Rundungsrest und ohne doppelte Besteuerung.
 */
function steuerJeZahlung(zahlungen: readonly ZahlungAT[], satz: BasisPoints): { datum: string; steuer: Cents }[] {
  let bezahlt = 0;
  let versteuert = 0;
  return [...zahlungen]
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0))
    .map((z) => {
      bezahlt += z.betrag;
      const bisHier = taxIncluded(bezahlt, satz);
      const steuer = bisHier - versteuert;
      versteuert = bisHier;
      return { datum: z.datum, steuer };
    });
}

/** Die Umsatzsteuer der Rechnung, aufgeteilt auf die Monate, in denen sie entsteht; Monate ohne Steuer fehlen */
export function umsatzsteuerNachMonatAT(r: AusgangsrechnungAT): UmsatzsteuerNachMonat {
  const grund = pruefgrund(r);
  if (grund) return { pruefen: grund };
  const jeZahlung = steuerJeZahlung(r.zahlungen, r.satz);
  if (r.besteuerung === "ist") {
    return { monate: jeZahlung.filter((z) => z.steuer !== 0).map((z) => ({ monat: monatVon(z.datum), steuer: z.steuer, grund: "zahlung" })) };
  }
  const anzahlungen = jeZahlung.filter((z) => z.datum < r.leistungsdatum && z.steuer !== 0);
  const rest = taxIncluded(r.brutto, r.satz) - anzahlungen.reduce((summe, z) => summe + z.steuer, 0);
  const monate: SteuerImMonat[] = anzahlungen.map((z) => ({ monat: monatVon(z.datum), steuer: z.steuer, grund: "anzahlung" }));
  if (rest !== 0) monate.push({ monat: sollMonatAT(r.leistungsdatum, r.rechnungsdatum)!, steuer: rest, grund: "leistung" });
  return { monate };
}
