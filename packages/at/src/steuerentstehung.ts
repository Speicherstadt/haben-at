import { type BasisPoints, type Cents, formatTaxRate, taxIncluded } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";
import { istRegulaererSteuersatzAT, steuersaetzeAmAT } from "./steuersaetze.ts";

/*
 * Wann die Umsatzsteuer einer gewöhnlichen inländischen Ausgangsrechnung entsteht (#38), nach § 19 Abs. 2 Z 1 UStG 1994
 * idF BGBl. I Nr. 97/2025, https://www.ris.bka.gv.at/NormDokument.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10004873&Paragraf=19
 *
 * - Soll (lit. a): mit Ablauf des Leistungsmonats; ist die Rechnung erst nach dessen Ende ausgestellt, einen Monat später,
 *   höchstens einen (auch USP, Zeitpunkt des Entstehens der Steuerschuld).
 * - Anzahlung (lit. a, zweiter Satz): Entgelt vor der Leistung entsteht insoweit im Zeitraum der Vereinnahmung, auch bei Soll.
 * - Ist (lit. b): mit Ablauf des Monats, in dem das Entgelt vereinnahmt ist.
 *
 * Ergebnis sind Monate (JJJJ-MM). Bei vierteljährlicher Voranmeldung fasst die UVA (#17) die Monate zusammen; das passt
 * auch zur Anzahlung, die das Gesetz dem Voranmeldungszeitraum zuordnet. Den Satz bestimmt der Tag der Leistung, nicht
 * der Monat der Steuer (#36). Was die Regel nicht kennt (Korrekturen, steuerfreie Umsätze, Überzahlung, Anzahlung über
 * einen Satzwechsel), kommt als `pruefen` zurück, statt still falsch zu rechnen.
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

/** Ein Teil der Steuer: je Anzahlung, Zahlung oder Leistung ein Eintrag, ein Monat kann also mehrmals vorkommen */
export interface SteuerImMonat {
  /** JJJJ-MM */
  monat: string;
  /** Bemessungsgrundlage dieses Teils, für die Kennzahlen der UVA (#17) */
  entgelt: Cents;
  steuer: Cents;
  /** ohne-rechnung: Soll-Monat einer noch nicht fakturierten Leistung, vorläufig; die UVA-Prüfung (#17) muss es sehen */
  grund: "anzahlung" | "leistung" | "ohne-rechnung" | "zahlung";
}

export type UmsatzsteuerNachMonat = { monate: SteuerImMonat[] } | { pruefen: string };

const monatVon = (datum: string) => datum.slice(0, 7);

function folgemonat(monat: string): string {
  const [jahr, m] = monat.split("-").map(Number) as [number, number];
  return m === 12 ? `${jahr + 1}-01` : `${jahr}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Monat, in dem bei Sollbesteuerung die Steuer entsteht: der Leistungsmonat, oder der Folgemonat, wenn die Rechnung erst
 * nach dessen Ende ausgestellt ist. Mehr als einen Monat verschiebt sich nichts, auch wenn die Rechnung noch später oder
 * gar nicht kommt; ohne Rechnung (null) ist es deshalb der Folgemonat, solange im Leistungsmonat keine mehr kommt.
 * Null bei ungültigem Datum.
 */
export function sollMonatAT(leistungsdatum: string, rechnungsdatum: string | null): string | null {
  if (!istKalenderdatum(leistungsdatum) || (rechnungsdatum !== null && !istKalenderdatum(rechnungsdatum))) return null;
  const leistungsmonat = monatVon(leistungsdatum);
  const spaet = rechnungsdatum === null || monatVon(rechnungsdatum) > leistungsmonat;
  return spaet ? folgemonat(leistungsmonat) : leistungsmonat;
}

const ganzeCent = (betrag: number) => Number.isInteger(betrag) && betrag > 0;

/**
 * Was die Regel nicht rechnet. Die Prüfung auf einen Satzwechsel bei Anzahlungen sieht nur, ob der Satz am Tag der
 * Anzahlung überhaupt galt, nicht für welche Ware: Wechselt eine Ware künftig zwischen zwei bestehenden Sätzen, braucht
 * es hier mehr.
 */
function pruefgrund(r: AusgangsrechnungAT): string | null {
  if (!istKalenderdatum(r.leistungsdatum) || (r.rechnungsdatum !== null && !istKalenderdatum(r.rechnungsdatum)))
    return "Leistungs- oder Rechnungsdatum ist kein gültiges Datum.";
  if (r.zahlungen.some((z) => !istKalenderdatum(z.datum))) return "Ein Zahlungsdatum ist kein gültiges Datum.";
  if (!ganzeCent(r.brutto) || !r.zahlungen.every((z) => ganzeCent(z.betrag)))
    return "Nur positive Beträge in ganzen Cent; Korrekturen und Gutschriften rechnet diese Regel nicht.";
  if (!steuersaetzeAmAT(r.leistungsdatum)) return "Für Leistungen vor 2025 rechnet Haben AT keine Umsatzsteuer.";
  if (r.satz === 0) return "Steuerfreie Umsätze zu 0 % rechnet diese Regel nicht.";
  if (!istRegulaererSteuersatzAT(r.satz, r.leistungsdatum))
    return `${formatTaxRate(r.satz)} ist am Tag der Leistung (${r.leistungsdatum}) kein regulärer österreichischer Satz.`;
  if (r.zahlungen.reduce((summe, z) => summe + z.betrag, 0) > r.brutto) return "Es ist mehr bezahlt, als die Rechnung ausweist.";
  if (r.zahlungen.some((z) => z.datum < r.leistungsdatum && !istRegulaererSteuersatzAT(r.satz, z.datum)))
    return `Anzahlung über einen Satzwechsel: ${formatTaxRate(r.satz)} galt am Tag der Anzahlung noch nicht.`;
  return null;
}

/**
 * Steuer je Zahlung aus dem kumulierten Betrag, Zahlungen nach Datum: Jede trägt die Differenz der enthaltenen Steuer bis
 * zu ihr. So ergeben alle Zahlungen zusammen genau die Steuer der Rechnung, ohne Rundungsrest und ohne doppelte Besteuerung.
 */
function jeZahlung(zahlungen: readonly ZahlungAT[], satz: BasisPoints): { datum: string; betrag: Cents; steuer: Cents }[] {
  let bezahlt = 0;
  let versteuert = 0;
  return [...zahlungen]
    .sort((a, b) => (a.datum < b.datum ? -1 : a.datum > b.datum ? 1 : 0))
    .map((z) => {
      bezahlt += z.betrag;
      const bisHier = taxIncluded(bezahlt, satz);
      const steuer = bisHier - versteuert;
      versteuert = bisHier;
      return { datum: z.datum, betrag: z.betrag, steuer };
    });
}

const teil = (monat: string, brutto: Cents, steuer: Cents, grund: SteuerImMonat["grund"]): SteuerImMonat => ({
  monat,
  entgelt: brutto - steuer,
  steuer,
  grund,
});

/** Die Umsatzsteuer der Rechnung mit Bemessungsgrundlage, aufgeteilt auf die Monate, in denen sie entsteht */
export function umsatzsteuerNachMonatAT(r: AusgangsrechnungAT): UmsatzsteuerNachMonat {
  const grund = pruefgrund(r);
  if (grund) return { pruefen: grund };
  const zahlungen = jeZahlung(r.zahlungen, r.satz);
  if (r.besteuerung === "ist") return { monate: zahlungen.map((z) => teil(monatVon(z.datum), z.betrag, z.steuer, "zahlung")) };
  // Anzahlung ist nur Entgelt vor dem Tag der Leistung; am Leistungstag Gezahltes ist Zug um Zug und folgt dem Soll-Monat
  const anzahlungen = zahlungen.filter((z) => z.datum < r.leistungsdatum);
  const monate = anzahlungen.map((z) => teil(monatVon(z.datum), z.betrag, z.steuer, "anzahlung"));
  const restBrutto = r.brutto - anzahlungen.reduce((summe, z) => summe + z.betrag, 0);
  const restSteuer = taxIncluded(r.brutto, r.satz) - anzahlungen.reduce((summe, z) => summe + z.steuer, 0);
  const sollMonat = sollMonatAT(r.leistungsdatum, r.rechnungsdatum)!;
  if (restBrutto > 0) monate.push(teil(sollMonat, restBrutto, restSteuer, r.rechnungsdatum === null ? "ohne-rechnung" : "leistung"));
  return { monate };
}
