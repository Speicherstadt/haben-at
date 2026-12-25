import { type Cents, kalenderjahr } from "@haben/core";
import { KLEINUNTERNEHMER_RECHTSSTAENDE_AT, type KleinunternehmerRechtsstandAT } from "./kleinunternehmer-saetze.ts";
import { istKalenderdatum } from "./kilometergeld.ts";

export type KleinunternehmerVorjahrAT =
  | { art: "bestaetigt"; umsatz: Cents }
  | { art: "neugruendung" }
  | { art: "unbekannt" }
  | { art: "klaerungsbedarf"; grund: "tatsaechliche-umsatzsteuer" };

type Sonderfall = "regelbesteuerungsoption" | "eu-verfahren" | "abweichender-ust-veranlagungszeitraum";
type UmsatzKlaerungsgrund = "einordnung" | "fixpreis" | "korrektur";

export type KleinunternehmerUmsatzAT = {
  id: string;
  leistungsdatum: string | null;
  /** Bestätigte Reihenfolge der Leistungen dieses Tages, kleinster Wert zuerst. */
  reihenfolgeAmTag?: number;
} & ({ art: "grenzrelevant"; grenzbetrag: Cents } | { art: "nicht-grenzrelevant" } | { art: "klaerungsbedarf"; grund: UmsatzKlaerungsgrund });

export interface KleinunternehmerEingabeAT {
  jahr: number;
  vorjahr: KleinunternehmerVorjahrAT;
  voraussetzungen: "bestaetigt" | "unbekannt" | Sonderfall;
  umsaetzeVollstaendig: boolean;
  umsaetze: readonly KleinunternehmerUmsatzAT[];
}

export interface KleinunternehmerUmsatzentscheidungAT {
  id: string;
  status: "befreit" | "befreit-mit-toleranz" | "keine-ku-befreiung" | "nicht-grenzrelevant";
}

type Eingabefehler =
  | { status: "ungueltige-eingabe"; feld: string; umsatzId?: string }
  | {
      status: "klaerungsbedarf";
      grund: "voraussetzungen" | "vorjahr" | "vorjahres-umsatzsteuer" | "umsatzdaten" | "leistungsdatum" | "reihenfolge" | UmsatzKlaerungsgrund;
      umsatzId?: string;
    };

export type KleinunternehmerErgebnisAT =
  | {
      status: "ausgewertet";
      rechtsstand: number;
      jahresumsatz: Cents;
      restBisGrenze: Cents;
      restBisToleranzgrenze: Cents;
      vorwarnschwelle: Cents;
      vorwarnschwelleErreicht: boolean;
      vorjahresgrenzeUeberschritten: boolean;
      folgejahrVorjahresgrenzeUeberschritten: boolean;
      umsaetze: readonly KleinunternehmerUmsatzentscheidungAT[];
    }
  | { status: "rechtsstand-nicht-unterstuetzt" }
  | { status: "ausserhalb-umfang"; grund: Sonderfall }
  | Eingabefehler;

type RelevanterUmsatz = Extract<KleinunternehmerUmsatzAT, { art: "grenzrelevant" }> & { leistungsdatum: string };

const istObjekt = (wert: unknown): boolean => typeof wert === "object" && wert !== null && !Array.isArray(wert);
const istBetrag = (betrag: Cents): boolean => Number.isSafeInteger(betrag) && betrag >= 0;
const istRelevanterUmsatz = (umsatz: KleinunternehmerUmsatzAT): umsatz is RelevanterUmsatz => umsatz.art === "grenzrelevant" && umsatz.leistungsdatum !== null;

function pruefeUmsaetze(umsaetze: readonly KleinunternehmerUmsatzAT[], jahr: number): Eingabefehler | null {
  const ids = new Set<string>();
  for (const umsatz of umsaetze) {
    if (!istObjekt(umsatz)) return { status: "ungueltige-eingabe", feld: "umsaetze" };
    const { id, leistungsdatum, reihenfolgeAmTag } = umsatz;
    if (typeof id !== "string") return { status: "ungueltige-eingabe", feld: "id" };
    if (!id.trim() || ids.has(id)) return { status: "ungueltige-eingabe", feld: "id", umsatzId: id };
    ids.add(id);
    if (leistungsdatum !== null && (typeof leistungsdatum !== "string" || !istKalenderdatum(leistungsdatum) || kalenderjahr(leistungsdatum) !== jahr)) {
      return { status: "ungueltige-eingabe", feld: "leistungsdatum", umsatzId: id };
    }
    if (reihenfolgeAmTag !== undefined && (!Number.isSafeInteger(reihenfolgeAmTag) || reihenfolgeAmTag < 1)) {
      return { status: "ungueltige-eingabe", feld: "reihenfolgeAmTag", umsatzId: id };
    }
    switch (umsatz.art) {
      case "grenzrelevant":
        if (!istBetrag(umsatz.grenzbetrag)) return { status: "ungueltige-eingabe", feld: "grenzbetrag", umsatzId: id };
        if (leistungsdatum === null) return { status: "klaerungsbedarf", grund: "leistungsdatum", umsatzId: id };
        break;
      case "nicht-grenzrelevant":
        break;
      case "klaerungsbedarf":
        if (umsatz.grund === "einordnung" || umsatz.grund === "fixpreis" || umsatz.grund === "korrektur") {
          return { status: "klaerungsbedarf", grund: umsatz.grund, umsatzId: id };
        }
        return { status: "ungueltige-eingabe", feld: "klaerungsgrund", umsatzId: id };
      default:
        return { status: "ungueltige-eingabe", feld: "umsatzart", umsatzId: id };
    }
  }
  return null;
}

function umsatzstatus(
  nachUmsatz: Cents,
  stand: KleinunternehmerRechtsstandAT,
  vorjahresgrenzeUeberschritten: boolean,
): KleinunternehmerUmsatzentscheidungAT["status"] {
  // § 6 Abs. 1 Z 27 UStG und UStR 2000 Rz 996, Beispiel 2: Die Befreiung entfällt für den ganzen auslösenden Umsatz.
  // https://findok.bmf.gv.at/findok/resources/pdf/e13778e5-c8ce-460d-87cb-fbf73d461300/19969.22.1.pdf#page=332
  // https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html
  if (vorjahresgrenzeUeberschritten || nachUmsatz > stand.toleranzgrenze) return "keine-ku-befreiung";
  return nachUmsatz <= stand.grenze ? "befreit" : "befreit-mit-toleranz";
}

function entscheideAmTag(
  umsaetze: readonly RelevanterUmsatz[],
  vorTag: Cents,
  nachTag: Cents,
  stand: KleinunternehmerRechtsstandAT,
  vorjahresgrenzeUeberschritten: boolean,
): KleinunternehmerUmsatzentscheidungAT[] | Eingabefehler {
  const geordnet = umsaetze.filter(({ reihenfolgeAmTag }) => reihenfolgeAmTag !== undefined);
  const ungeordnet = umsaetze.filter(({ reihenfolgeAmTag }) => reihenfolgeAmTag === undefined);
  if (new Set(geordnet.map(({ reihenfolgeAmTag }) => reihenfolgeAmTag)).size !== geordnet.length) {
    return { status: "ungueltige-eingabe", feld: "reihenfolgeAmTag" };
  }
  geordnet.sort((a, b) => a.reihenfolgeAmTag! - b.reihenfolgeAmTag!);
  const summeUngeordnet = ungeordnet.reduce((summe, umsatz) => summe + umsatz.grenzbetrag, 0);
  const ergebnisse: KleinunternehmerUmsatzentscheidungAT[] = [];

  // let: Bei vorgegebenem Rang zählt die Summe aller Vorgänge mit kleinerem Rang zwingend mit.
  let standGeordnet = vorTag;
  for (const { id, grenzbetrag, reihenfolgeAmTag } of [...geordnet, ...ungeordnet]) {
    const rangBekannt = reihenfolgeAmTag !== undefined;
    // Bei bekanntem Rang können alle ungerankten Umsätze davor oder danach liegen. Ein Umsatz ohne Rang kann
    // selbst zuerst oder zuletzt liegen. Bei nichtnegativen Beträgen genügen diese beiden erreichbaren Grenzen.
    const minimal = (rangBekannt ? standGeordnet : vorTag) + grenzbetrag;
    const maximal = rangBekannt ? minimal + summeUngeordnet : nachTag;
    const status = umsatzstatus(minimal, stand, vorjahresgrenzeUeberschritten);
    if (status !== umsatzstatus(maximal, stand, vorjahresgrenzeUeberschritten)) {
      return { status: "klaerungsbedarf", grund: "reihenfolge" };
    }
    ergebnisse.push({ id, status });
    if (rangBekannt) standGeordnet = minimal;
  }
  return ergebnisse;
}

function entscheideUmsaetze(
  umsaetze: readonly RelevanterUmsatz[],
  stand: KleinunternehmerRechtsstandAT,
  vorjahresgrenzeUeberschritten: boolean,
): KleinunternehmerUmsatzentscheidungAT[] | Eingabefehler {
  const tage = new Map<string, RelevanterUmsatz[]>();
  for (const umsatz of umsaetze) {
    const tag = tage.get(umsatz.leistungsdatum);
    if (tag) tag.push(umsatz);
    else tage.set(umsatz.leistungsdatum, [umsatz]);
  }

  const ergebnisse: KleinunternehmerUmsatzentscheidungAT[] = [];
  // let: Der laufende Stand wird von Tag zu Tag fortgeschrieben.
  let bisher = 0;
  for (const datum of [...tage.keys()].sort()) {
    const tag = tage.get(datum)!;
    const danach = tag.reduce((summe, umsatz) => summe + umsatz.grenzbetrag, bisher);
    const ergebnis = entscheideAmTag(tag, bisher, danach, stand, vorjahresgrenzeUeberschritten);
    if (!Array.isArray(ergebnis)) return ergebnis;
    for (const entscheidung of ergebnis) ergebnisse.push(entscheidung);
    bisher = danach;
  }
  return ergebnisse;
}

function pruefeVorjahr(vorjahr: KleinunternehmerVorjahrAT): Eingabefehler | null {
  if (!istObjekt(vorjahr)) return { status: "ungueltige-eingabe", feld: "vorjahr" };
  switch (vorjahr.art) {
    case "neugruendung":
      return null;
    case "bestaetigt":
      return istBetrag(vorjahr.umsatz) ? null : { status: "ungueltige-eingabe", feld: "vorjahresumsatz" };
    case "unbekannt":
      return { status: "klaerungsbedarf", grund: "vorjahr" };
    case "klaerungsbedarf":
      return vorjahr.grund === "tatsaechliche-umsatzsteuer"
        ? { status: "klaerungsbedarf", grund: "vorjahres-umsatzsteuer" }
        : { status: "ungueltige-eingabe", feld: "vorjahr.grund" };
    default:
      return { status: "ungueltige-eingabe", feld: "vorjahr.art" };
  }
}

/**
 * Nationale KU-Grenzprüfung für fachlich eingeordnete Umsätze eines Unternehmers im Kalenderjahr.
 * Maßgeblich sind ausgeführte Leistungen und die nach § 6 Abs. 1 Z 27 UStG ermittelten Grenzbeträge.
 * Die Eingabe umfasst alle Tätigkeiten bis zum gewählten Stichtag. Zahlung und Rechnung bestimmen das Leistungsjahr nicht.
 * https://www.usp.gv.at/themen/steuern-finanzen/umsatzsteuer-ueberblick/weitere-informationen-zur-umsatzsteuer/weitere-steuertatbestaende-und-befreiungen/kleinunternehmen.html
 */
export function pruefeKleinunternehmerAT(eingabe: KleinunternehmerEingabeAT): KleinunternehmerErgebnisAT {
  if (!istObjekt(eingabe)) return { status: "ungueltige-eingabe", feld: "eingabe" };
  const { jahr, vorjahr, voraussetzungen, umsaetzeVollstaendig, umsaetze } = eingabe;
  if (!Number.isSafeInteger(jahr) || jahr < 1 || jahr > 9999) return { status: "ungueltige-eingabe", feld: "jahr" };
  const stand = KLEINUNTERNEHMER_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (!stand) return { status: "rechtsstand-nicht-unterstuetzt" };
  switch (voraussetzungen) {
    case "bestaetigt":
      break;
    case "unbekannt":
      return { status: "klaerungsbedarf", grund: "voraussetzungen" };
    case "regelbesteuerungsoption":
    case "eu-verfahren":
    case "abweichender-ust-veranlagungszeitraum":
      return { status: "ausserhalb-umfang", grund: voraussetzungen };
    default:
      return { status: "ungueltige-eingabe", feld: "voraussetzungen" };
  }
  if (typeof umsaetzeVollstaendig !== "boolean") return { status: "ungueltige-eingabe", feld: "umsaetzeVollstaendig" };
  if (!Array.isArray(umsaetze)) return { status: "ungueltige-eingabe", feld: "umsaetze" };
  if (!umsaetzeVollstaendig) return { status: "klaerungsbedarf", grund: "umsatzdaten" };
  const fehler = pruefeVorjahr(vorjahr) ?? pruefeUmsaetze(umsaetze, jahr);
  if (fehler) return fehler;

  const relevanteUmsaetze = umsaetze.filter(istRelevanterUmsatz);
  const jahresumsatz = relevanteUmsaetze.reduce((summe, umsatz) => summe + umsatz.grenzbetrag, 0);
  if (!istBetrag(jahresumsatz)) return { status: "ungueltige-eingabe", feld: "jahresumsatz" };

  const vorjahresgrenzeUeberschritten = vorjahr.art === "bestaetigt" && vorjahr.umsatz > stand.grenze;
  const ergebnisse = entscheideUmsaetze(relevanteUmsaetze, stand, vorjahresgrenzeUeberschritten);
  if (!Array.isArray(ergebnisse)) return ergebnisse;

  const vorwarnschwelle = Math.ceil((stand.grenze * 4) / 5);
  return {
    status: "ausgewertet",
    rechtsstand: stand.jahr,
    jahresumsatz,
    restBisGrenze: Math.max(0, stand.grenze - jahresumsatz),
    restBisToleranzgrenze: Math.max(0, stand.toleranzgrenze - jahresumsatz),
    vorwarnschwelle,
    vorwarnschwelleErreicht: jahresumsatz >= vorwarnschwelle,
    vorjahresgrenzeUeberschritten,
    folgejahrVorjahresgrenzeUeberschritten: jahresumsatz > stand.grenze,
    umsaetze: [...ergebnisse, ...umsaetze.filter(({ art }) => art === "nicht-grenzrelevant").map(({ id }) => ({ id, status: "nicht-grenzrelevant" as const }))],
  };
}
