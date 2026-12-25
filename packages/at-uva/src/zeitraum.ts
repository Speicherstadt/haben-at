import { addDays, easterSunday, kalenderjahr } from "@haben/core";

/** Voranmeldungszeitraum nach § 21 Abs. 1 und 2 UStG 1994: Kalendermonat oder Kalendervierteljahr */
export type UvaZeitraum =
  | { readonly jahr: number; readonly art: "monat"; readonly monat: number }
  | { readonly jahr: number; readonly art: "quartal"; readonly quartal: number };

const zweistellig = (zahl: number) => String(zahl).padStart(2, "0");
const ganzzahlVonBis = (wert: number, von: number, bis: number) => Number.isInteger(wert) && wert >= von && wert <= bis;

export function istUvaZeitraum(zeitraum: UvaZeitraum): boolean {
  if (!ganzzahlVonBis(zeitraum.jahr, 2000, 2100)) return false;
  if (zeitraum.art === "monat") return ganzzahlVonBis(zeitraum.monat, 1, 12);
  return zeitraum.art === "quartal" && ganzzahlVonBis(zeitraum.quartal, 1, 4);
}

/** Erster und letzter Monat als `JJJJ-MM`, wie in ZRVON und ZRBIS; so geschrieben lassen sich Monate als Text vergleichen */
export function uvaMonate(zeitraum: UvaZeitraum): { von: string; bis: string } {
  if (!istUvaZeitraum(zeitraum)) throw new RangeError("Ungültiger Voranmeldungszeitraum");
  const [von, bis] = zeitraum.art === "monat" ? [zeitraum.monat, zeitraum.monat] : [zeitraum.quartal * 3 - 2, zeitraum.quartal * 3];
  return { von: `${zeitraum.jahr}-${zweistellig(von)}`, bis: `${zeitraum.jahr}-${zweistellig(bis)}` };
}

// § 7 Abs. 2 Arbeitsruhegesetz: https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008541
// dazu nach § 210 Abs. 3 BAO der 24. Dezember und der Karfreitag
const FREIE_TAGE = ["01-01", "01-06", "05-01", "08-15", "10-26", "11-01", "12-08", "12-24", "12-25", "12-26"];
/** Abstand zum Ostersonntag: Karfreitag, Ostermontag, Christi Himmelfahrt, Pfingstmontag, Fronleichnam */
const FREIE_TAGE_UM_OSTERN = [-2, 1, 39, 50, 60];

/** Ein Tag, an dem nach § 210 Abs. 3 BAO keine Abgabe fällig wird: Samstag, Sonntag, Feiertag, Karfreitag und 24. Dezember */
function verschiebtFaelligkeit(tag: string): boolean {
  const wochentag = new Date(`${tag}T00:00:00Z`).getUTCDay();
  if (wochentag === 0 || wochentag === 6) return true;
  if (FREIE_TAGE.includes(tag.slice(5))) return true;
  const ostern = easterSunday(kalenderjahr(tag));
  return FREIE_TAGE_UM_OSTERN.some((abstand) => addDays(ostern, abstand) === tag);
}

/**
 * Fälligkeitstag für Einreichung und Zahlung als ISO-Datum: der 15. des zweitfolgenden Monats (§ 21 Abs. 1 UStG 1994),
 * sonst der nächste Tag, der kein Samstag, Sonntag, gesetzlicher Feiertag, Karfreitag oder 24. Dezember ist (§ 108 Abs. 3
 * und § 210 Abs. 3 BAO). Landesfeiertage wie der 15. November (Leopold) sind keine gesetzlichen Feiertage nach dem ARG.
 */
export function uvaFaelligkeit(zeitraum: UvaZeitraum): string {
  const [jahr, monat] = uvaMonate(zeitraum).bis.split("-").map(Number) as [number, number];
  const faelligerMonat = monat + 2;
  const start = `${faelligerMonat > 12 ? jahr + 1 : jahr}-${zweistellig(((faelligerMonat - 1) % 12) + 1)}-15`;
  const tage = Array.from({ length: 10 }, (_, abstand) => addDays(start, abstand));
  return tage.find((tag) => !verschiebtFaelligkeit(tag))!;
}
