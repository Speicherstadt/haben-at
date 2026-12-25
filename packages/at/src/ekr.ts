import type { BasisPoints, ExpenseCategory, Kontenrahmen } from "@haben/core";
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_KEYS } from "@haben/core";

/*
 * Zuordnung der Ausgabenkategorien von Haben und der österreichischen Erlöse zum Kontenrahmen SAF-T des BMF, der
 * Weiterentwicklung des Einheitskontenrahmens (EKR), nach der Entscheidung in #3 (#95). Nummern aus dem Handbuch,
 * Bezeichnungen eigene Worte, bis geklärt ist, ob die des Handbuchs übernommen werden dürfen. Vor dem Echtbetrieb mit
 * der Steuerberatung abgleichen.
 *
 * Eine Kategorie ohne eindeutiges Konto steht mit Grund unter `offen`, statt dass ein Konto geraten wird. Eine
 * Zuordnung von anderswo (etwa für den BMD-Export, #64) ersetzt einfach den Eintrag.
 */

const HANDBUCH = "BMF, Handbuch SAF-T AT (2009), Anhang 5.2 Kontenrahmen SAF-T";

export type EkrZuordnung = { konto: string; bezeichnung: string; quelle: string } | { offen: string };

const ekr = (konto: string, bezeichnung: string, seite: number): EkrZuordnung => ({ konto, bezeichnung, quelle: `${HANDBUCH}, S. ${seite}` });

export const EKR_KATEGORIEN: Readonly<Record<ExpenseCategory, EkrZuordnung>> = {
  software: ekr("7480", "Gebühren für Lizenzen", 154),
  edv: { offen: "Kein Konto für Hosting und IT-Dienste; ob Internet (7381) oder übriger Aufwand (7840), klärt die Steuerberatung" },
  reparatur: ekr("7205", "Instandhaltung der Geschäftsausstattung", 153),
  miete: { offen: "Das Konto hängt vom Steuersatz der Miete ab (7400 20 %, 7401 10 %, 7402 0 %); die Kategorie kennt ihn nicht" },
  arbeitszimmer: { offen: "Das Arbeitszimmer regelt Österreich anders (§ 20 Abs. 1 Z 2 lit. d EStG 1988); kein Konto dafür" },
  geraeteMiete: { offen: "Das Konto hängt vom Steuersatz der Miete ab (7400 20 %, 7401 10 %, 7402 0 %); die Kategorie kennt ihn nicht" },
  geraeteLeasing: ekr("7440", "Leasing", 154),
  hardware: ekr("0680", "Geringwertige Wirtschaftsgüter außerhalb der Erzeugung", 141),
  telefon: ekr("7380", "Telefonkosten", 154),
  internet: ekr("7381", "Internetkosten", 154),
  buero: ekr("7600", "Bürobedarf und Drucksachen", 154),
  betriebsbedarf: { offen: "Kein Konto für sonstigen Betriebsbedarf; ob Betriebsstoffe (5400) oder übriger Aufwand (7840), klärt die Steuerberatung" },
  entsorgung: ekr("7225", "Entsorgung von Abfall", 154),
  literatur: ekr("7630", "Fachbücher und Zeitschriften", 154),
  fortbildung: ekr("7770", "Aus- und Fortbildung", 155),
  // Tatsächliche Reisekosten; Kilometergeld (7345) und Pauschalen (7350 bis 7370) haben eigene Konten
  fahrtkosten: ekr("7340", "Reisekosten", 154),
  uebernachtung: ekr("7340", "Reisekosten", 154),
  porto: ekr("7390", "Postgebühren", 154),
  verpackung: ekr("5450", "Material zum Verpacken", 150),
  ausgangsfrachten: ekr("7300", "Transporte durch andere", 154),
  werbung: ekr("7650", "Werbekosten", 154),
  // Die Abzugsfähigkeit folgt in Österreich § 20 Abs. 1 Z 3 EStG 1988, nicht der deutschen 70-%-Regel der Kategorie
  bewirtung: ekr("7660", "Repräsentation", 155),
  geschenke: { offen: "Österreich kennt keine 50-€-Grenze; ob Werbung (7650) oder nicht abzugsfähige Repräsentation (7661), hängt vom Einzelfall ab" },
  geschenkeNichtAbziehbar: {
    offen: "Die Kategorie trennt nach der deutschen 50-€-Grenze; ob nicht abzugsfähige Repräsentation (7661) oder Werbung (7650), klärt die Steuerberatung",
  },
  beratung: ekr("7750", "Rechtsberatung und sonstige Beratung", 155),
  buchfuehrung: ekr("7740", "Steuerberatung", 155),
  wareneinkauf: ekr("5000", "Einsatz von Waren", 150),
  bezugsnebenkosten: ekr("5440", "Nebenkosten des Bezugs", 150),
  // Zoll gehört wie die Fracht zu den Nebenkosten der Anschaffung; ein eigenes Konto hat das Handbuch nicht
  zoelle: ekr("5440", "Nebenkosten des Bezugs", 150),
  fremdleistung: ekr("5700", "Leistungen anderer", 151),
  geldverkehr: ekr("7790", "Bankspesen", 155),
  // Ohne Angabe zum Fahrzeug: die Konten für Pkw
  kfzBetrieb: ekr("7323", "Treibstoff und Energie für den Pkw", 154),
  kfzVersicherung: ekr("7330", "Versicherung für Fahrzeuge", 154),
  kfzSteuer: ekr("7332", "Steuer für Fahrzeuge", 154),
  kfzReparatur: ekr("7325", "Reparatur und Service am Pkw", 154),
  kfzLeasing: ekr("7440", "Leasing", 154),
  kfzSonstige: ekr("7335", "Übrige Kosten des Pkw", 154),
  versicherung: ekr("7700", "Versicherungsprämien", 155),
  beitraege: ekr("7785", "Beiträge für Mitgliedschaften", 155),
  berufsgenossenschaft: { offen: "Eine Berufsgenossenschaft gibt es in Österreich nicht; die Unfallversicherung läuft über die Sozialversicherung" },
  versorgungskassen: { offen: "Pensionskasse (6454) oder übrige Altersversorgung (6455); welches, entscheidet die Steuerberatung" },
  sonstiges: ekr("7840", "Übriger betrieblicher Aufwand", 155),
  anlage: ekr("0660", "Übrige Betriebs- und Geschäftsausstattung", 141),
  einfuhrumsatzsteuer: ekr("2510", "Einfuhrumsatzsteuer aus Bescheiden des Zolls", 144),
  privatentnahme: ekr("9610", "Entnahmen", 159),
};

/**
 * Erlöskonten nach österreichischem Steuersatz in Basispunkten, wie in `STEUERSAETZE_AT`. Das Handbuch ist von 2009 und
 * kennt kein Konto für 13 % und 4,9 %; die Nummern bestätigt erst eine Steuerberatung (#95).
 */
export const EKR_ERLOESE: ReadonlyMap<BasisPoints, EkrZuordnung> = new Map<BasisPoints, EkrZuordnung>([
  [2000, ekr("4000", "Umsatzerlöse zu 20 %", 147)],
  [1000, ekr("4010", "Umsatzerlöse zu 10 %", 147)],
  [1300, { offen: "Kein Konto für 13 % im Handbuch; die Nummer bestätigt eine Steuerberatung" }],
  [490, { offen: "Kein Konto für 4,9 % im Handbuch; die Nummer bestätigt eine Steuerberatung" }],
  [0, { offen: "Das Konto hängt vom Grund der Steuerfreiheit ab (etwa Ausfuhr, Kleinunternehmer, innergemeinschaftliche Lieferung)" }],
]);

/**
 * EKR-Konto zu einem Aufwandskonto aus SKR03 oder SKR04 über seine Ausgabenkategorie; dieselbe Kategorie, dasselbe Konto.
 * Ein eigenes Konto unter einer Kategorie (#270) fragt der Aufrufer über deren Konto an. Das Kilometergeld bucht Haben auf
 * das Konto von `fahrtkosten` (`PAUSCHALE_KONTEN.fahrt`): Die Nummer allein trennt es nicht von den tatsächlichen Kosten,
 * das kann nur der Aufrufer an der Herkunft der Buchung.
 */
export function ekrKonto(kontenrahmen: Kontenrahmen, konto: string): EkrZuordnung {
  const kategorie = EXPENSE_CATEGORY_KEYS.find((k) => EXPENSE_CATEGORIES[k][kontenrahmen] === konto);
  return kategorie ? EKR_KATEGORIEN[kategorie] : { offen: `Konto ${konto} im ${kontenrahmen} gehört zu keiner Ausgabenkategorie` };
}

/** EKR-Erlöskonto zu einem Steuersatz in Basispunkten; offen, wenn das Handbuch keins nennt oder der Satz unbekannt ist */
export function ekrErloeskonto(satz: BasisPoints): EkrZuordnung {
  return EKR_ERLOESE.get(satz) ?? { offen: `Kein Satz aus STEUERSAETZE_AT: ${satz} Basispunkte` };
}
