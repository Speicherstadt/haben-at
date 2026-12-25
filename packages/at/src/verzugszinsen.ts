import { addDays, type BasisPoints, type Cents, daysOverdue, kalenderjahr, kalenderjahrZeitraum } from "@haben/core";
import { istKalenderdatum } from "./kilometergeld.ts";
import { BASISZINSSAETZE_AT } from "./verzugszinsen-saetze.ts";

/** § 456 UGB: 9,2 Prozentpunkte über dem Basiszinssatz. https://www.ris.bka.gv.at/eli/drgbl/1897/219/P456/NOR40148644 */
const AUFSCHLAG_UGB: BasisPoints = 920;
/** § 1000 Abs. 1 ABGB: 4 % auf ein Jahr. https://www.ris.bka.gv.at/eli/jgs/1811/946/P1000/NOR40117762 */
const ZINSSATZ_ABGB: BasisPoints = 400;
/** § 458 UGB. https://www.ris.bka.gv.at/eli/drgbl/1897/219/P458/NOR40148646 */
const PAUSCHALE_UGB: Cents = 4_000;

const GESCHAEFTE = ["unternehmerisch", "verbraucher"] as const;
/**
 * „Unternehmerisch“ ist ein Geschäft zwischen Unternehmern oder mit einer juristischen Person des öffentlichen Rechts (§ 455 UGB).
 * Entscheidend ist das einzelne Geschäft: Kauft eine Selbständige privat, ist es „verbraucher“.
 */
export type VerzugGeschaeftAT = (typeof GESCHAEFTE)[number];

export interface VerzugszinsenEingabeAT {
  /** Offener Betrag, während des ganzen Verzugs gleich */
  offen: Cents;
  /** Letzter Tag, an dem rechtzeitig gezahlt werden konnte, `JJJJ-MM-TT`; der Verzug beginnt am Tag danach */
  faelligkeit: string;
  /** Letzter Tag des Verzugs, `JJJJ-MM-TT`: der Tag der Zahlung, bei offener Forderung etwa der Tag der Mahnung */
  stichtag: string;
  geschaeft: VerzugGeschaeftAT;
  /** Ob der Schuldner für die Verzögerung verantwortlich ist, während des ganzen Verzugs gleich; sonst gelten auch nach UGB nur 4 % */
  verantwortlich: boolean;
}

export interface VerzugsabschnittAT {
  von: string;
  bis: string;
  tage: number;
  satz: BasisPoints;
}

export type VerzugszinsenErgebnisAT =
  | { status: "berechnet"; zinsen: Cents; abschnitte: VerzugsabschnittAT[] }
  /** Für das Halbjahr ab diesem Tag ist kein Basiszinssatz hinterlegt */
  | { status: "basiszinssatz-fehlt"; halbjahr: string }
  | { status: "ungueltige-eingabe"; feld: keyof VerzugszinsenEingabeAT };

function ungueltigesFeld(eingabe: VerzugszinsenEingabeAT): keyof VerzugszinsenEingabeAT | null {
  if (!Number.isSafeInteger(eingabe.offen) || eingabe.offen < 0) return "offen";
  if (!istKalenderdatum(eingabe.faelligkeit)) return "faelligkeit";
  if (!istKalenderdatum(eingabe.stichtag)) return "stichtag";
  if (!GESCHAEFTE.includes(eingabe.geschaeft)) return "geschaeft";
  return typeof eingabe.verantwortlich === "boolean" ? null : "verantwortlich";
}

const abschnitt = (von: string, bis: string, satz: BasisPoints): VerzugsabschnittAT => ({ von, bis, tage: daysOverdue(von, bis) + 1, satz });

/** Beginn des Halbjahres, in dem der Tag liegt, und des nächsten */
function halbjahr(tag: string): { beginn: string; naechstes: string } {
  const jahr = kalenderjahr(tag);
  const { von, bis } = kalenderjahrZeitraum(jahr);
  const juli = `${jahr}-07-01`;
  return tag < juli ? { beginn: von, naechstes: juli } : { beginn: juli, naechstes: addDays(bis, 1) };
}

/** Je Halbjahr ein Abschnitt mit dessen Satz; ein Text ist das erste Halbjahr ohne Basiszinssatz */
function abschnitteNachUgb(von: string, bis: string): VerzugsabschnittAT[] | string {
  if (von > bis) return [];
  const { beginn, naechstes } = halbjahr(von);
  const basis = BASISZINSSAETZE_AT[beginn];
  if (basis === undefined) return beginn;
  const ende = addDays(naechstes, -1);
  const weitere = abschnitteNachUgb(naechstes, bis);
  return typeof weitere === "string" ? weitere : [abschnitt(von, ende < bis ? ende : bis, basis + AUFSCHLAG_UGB), ...weitere];
}

/** Summe der Abschnitte, einmal am Ende kaufmännisch auf Cent gerundet. Ganzzahlig, damit auch große Beträge genau bleiben. */
function summe(offen: Cents, abschnitte: readonly VerzugsabschnittAT[]): Cents {
  const zaehler = abschnitte.reduce((bisher, { tage, satz }) => bisher + BigInt(offen) * BigInt(satz) * BigInt(tage), 0n);
  const nenner = 10_000n * 365n;
  return Number((2n * zaehler + nenner) / (2n * nenner));
}

/**
 * Gesetzliche Verzugszinsen in Österreich: 9,2 Prozentpunkte über dem Basiszinssatz des jeweiligen Halbjahres (§ 456 UGB), sonst
 * 4 % (§ 1000 Abs. 1, § 1333 Abs. 1 ABGB). Taggenau und wie in Haben immer mit 365 Tagen je Jahr. Ein fehlender Basiszinssatz
 * wird gemeldet und nicht durch den letzten bekannten ersetzt.
 */
export function verzugszinsenAT(eingabe: VerzugszinsenEingabeAT): VerzugszinsenErgebnisAT {
  const feld = ungueltigesFeld(eingabe);
  if (feld) return { status: "ungueltige-eingabe", feld };
  const { offen, faelligkeit, stichtag, geschaeft, verantwortlich } = eingabe;
  if (offen === 0 || stichtag <= faelligkeit) return { status: "berechnet", zinsen: 0, abschnitte: [] };
  const beginn = addDays(faelligkeit, 1);
  const nachUgb = geschaeft === "unternehmerisch" && verantwortlich;
  const abschnitte = nachUgb ? abschnitteNachUgb(beginn, stichtag) : [abschnitt(beginn, stichtag, ZINSSATZ_ABGB)];
  if (typeof abschnitte === "string") return { status: "basiszinssatz-fehlt", halbjahr: abschnitte };
  return { status: "berechnet", zinsen: summe(offen, abschnitte), abschnitte };
}

/**
 * Pauschale für Betreibungskosten je Forderung (§ 458 UGB): 40 €, sobald bei einem unternehmerischen Geschäft Verzug besteht, sonst 0.
 * Es braucht weder Mahnung noch Verschulden oder nachgewiesene Kosten (Erläuterungen zu § 458, RV 2111 BlgNR 24. GP,
 * https://www.parlament.gv.at/dokument/XXIV/I/2111/fname_278868.pdf). `null` bei ungültiger Eingabe.
 */
export function verzugspauschaleAT({ faelligkeit, stichtag, geschaeft }: Pick<VerzugszinsenEingabeAT, "faelligkeit" | "stichtag" | "geschaeft">): Cents | null {
  if (!istKalenderdatum(faelligkeit) || !istKalenderdatum(stichtag) || !GESCHAEFTE.includes(geschaeft)) return null;
  return geschaeft === "unternehmerisch" && stichtag > faelligkeit ? PAUSCHALE_UGB : 0;
}
