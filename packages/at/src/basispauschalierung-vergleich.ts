import { type BasisPoints, type Cents, roundHalfAwayFromZero } from "@haben/core";
import {
  type BasispauschalierungUmsatzgrenzePruefungAT,
  type BasispauschalierungVorjahrAT,
  pruefeBasispauschalierungUmsatzgrenzeAT,
} from "./basispauschalierung.ts";
import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT, type BasispauschalierungRechtsstandAT } from "./basispauschalierung-saetze.ts";
import {
  type BasispauschalierungSperrfristOffenAT,
  type BasispauschalierungSperrfristPruefungAT,
  type BasispauschalierungWechselgrundAT,
  type BasispauschalierungWechselPruefungAT,
  type GewinnermittlungJahrAT,
  pruefeBasispauschalierungSperrfristAT,
  pruefeWechselVonBasispauschalierungAT,
} from "./basispauschalierung-sperrfrist.ts";
import {
  type BetriebsausgabenpauschaleEingabeAT,
  type BetriebsausgabenpauschaleErgebnisAT,
  berechneBetriebsausgabenpauschaleAT,
} from "./betriebsausgabenpauschale.ts";
import {
  berechneZusaetzlicheBetriebsausgabenAT,
  entscheideAusgabe,
  type ZusaetzlicheAusgabeAT,
  type ZusaetzlicheBetriebsausgabenErgebnisAT,
} from "./zusaetzliche-betriebsausgaben.ts";

const METHODEN = ["einnahmen-ausgaben-rechnung", "basispauschalierung"] as const;

/** Die Einnahmen-Ausgaben-Rechnung mit den tatsächlichen Betriebsausgaben oder mit der Betriebsausgabenpauschale. */
type Methode = (typeof METHODEN)[number];

export interface VergleichsAusgabeAT extends ZusaetzlicheAusgabeAT {
  /**
   * Nur bei der Öffi-Zeitkarte: nachgewiesener betrieblicher Teil des Betrags, der bei tatsächlichen Betriebsausgaben statt der
   * 50 % zählt (§ 4 Abs. 4 Z 5 erster Satz EStG 1988).
   */
  earAbziehbar?: Cents;
}

export interface BasispauschalierungVergleichEingabeAT {
  /** Veranlagungsjahr. */
  jahr: number;
  vorjahr: BasispauschalierungVorjahrAT;
  vorgeschichte: readonly GewinnermittlungJahrAT[];
  /** Wie bei der Betriebsausgabenpauschale, aber ohne die Sperrfrist: Sie ergibt sich aus `vorgeschichte`. */
  voraussetzungen: Exclude<BetriebsausgabenpauschaleEingabeAT["voraussetzungen"], "sperrfrist">;
  satz: BetriebsausgabenpauschaleEingabeAT["satz"];
  /**
   * Betriebseinnahmen des Jahres, auch die, die kein Umsatz nach § 125 BAO sind (EStR 2000 Rz 4109), beim Bruttosystem mit
   * Umsatzsteuer. Ohne Grundstücks- und Kapitaleinkünfte, die neben der Pauschalierung gesondert zu ermitteln sind (Rz 4107a).
   */
  betriebseinnahmen: Cents;
  /** Umsatz des Jahres nach § 125 BAO, wie bei der Betriebsausgabenpauschale. */
  umsatz: Cents;
  /** Alle Betriebsausgaben mit dem Betrag, der bei tatsächlichen Betriebsausgaben abziehbar ist, die Zeitkarte mit den ganzen Kosten. */
  ausgaben: readonly VergleichsAusgabeAT[];
  /**
   * Was andere Betriebe derselben Person in diesem Jahr vom Grundfreibetrag verbrauchen (EStR 2000 Rz 3711), 0 bei nur einem Betrieb.
   * Gilt für beide Methoden, setzt also über 33.000 € Gesamtgewinn eine eigene Zuordnung voraus (§ 10 Abs. 1 Z 7 EStG 1988).
   */
  grundfreibetragAndererBetriebe: Cents | "unbekannt";
  gewaehlteMethode?: Methode;
}

export type BasispauschalierungAusschlussAT =
  | { grund: "umsatzgrenze"; umsatzgrenze: Cents }
  | { grund: "einkunftsart" | "buchfuehrung" }
  | { grund: "sperrfrist"; wechseljahr: number; fruehesteRueckkehr: number };

export type BasispauschalierungOffenAT =
  | { grund: "vorjahr" | "voraussetzungen" | "satz" }
  | { grund: "vorgeschichte"; offen: readonly BasispauschalierungSperrfristOffenAT[] }
  | { grund: "ausgaben"; ausgabeIds: readonly string[] };

interface GewinnNachGrundfreibetrag {
  vorlaeufigerGewinn: Cents;
  /** Null, solange unbekannt ist, was andere Betriebe davon verbrauchen. */
  grundfreibetrag: Cents | null;
  gewinnNachGrundfreibetrag: Cents | null;
}

type BasispauschalierungGewinnAT =
  | ({
      status: "berechnet";
      bemessungsgrundlage: Cents;
      satz: BasisPoints;
      hoechstbetrag: Cents;
      hoechstbetragErreicht: boolean;
      pauschale: Cents;
      /** Neben der Pauschale abziehbar. */
      zusaetzlicheAusgaben: Cents;
      /** Steuerberatung mindert hier nicht den Gewinn, ist aber als Sonderausgabe abziehbar (EStR 2000 Rz 4116a). */
      sonderausgabenSteuerberatung: Cents;
    } & GewinnNachGrundfreibetrag)
  | { status: "nicht-zulaessig"; gruende: readonly BasispauschalierungAusschlussAT[] }
  | { status: "klaerungsbedarf"; offen: readonly BasispauschalierungOffenAT[] };

type Teilergebnis =
  | BasispauschalierungSperrfristPruefungAT
  | BasispauschalierungUmsatzgrenzePruefungAT
  | BetriebsausgabenpauschaleErgebnisAT
  | ZusaetzlicheBetriebsausgabenErgebnisAT;

type UngueltigeEingabe =
  | Extract<Teilergebnis, { status: "ungueltige-eingabe" }>
  | { status: "ungueltige-eingabe"; feld: "betriebseinnahmen" | "gewaehlteMethode" | "grundfreibetragAndererBetriebe" | "summe" }
  | { status: "ungueltige-eingabe"; feld: "earAbziehbar"; ausgabeId: string };

export type BasispauschalierungVergleichAT =
  | {
      status: "verglichen";
      rechtsstand: number;
      betriebseinnahmen: Cents;
      /** Einnahmen-Ausgaben-Rechnung mit den tatsächlichen Betriebsausgaben. Bei Buchführung ist auch sie nicht zulässig (§ 4 Abs. 3 EStG 1988). */
      ear: { betriebsausgaben: Cents } & GewinnNachGrundfreibetrag;
      basispauschalierung: BasispauschalierungGewinnAT;
      /** Vor dem Grundfreibetrag. Null, solange die Pauschalierung nicht zulässig oder etwas offen ist. Die Differenz ist kein Steuervorteil. */
      vergleich: { niedrigererGewinn: Methode | "gleich"; differenz: Cents } | null;
      /** Der Umsatz schließt die Pauschalierung im Folgejahr aus. Ist dessen Grenze noch nicht hinterlegt, gilt die des Rechtsstands als Richtwert. */
      folgejahrUmsatzgrenzeUeberschritten: { umsatzgrenze: Cents; rechtsstand: number } | null;
      /** Folge für die Sperrfrist, wenn in diesem Jahr die tatsächlichen Betriebsausgaben gelten. Null, wenn das Vorjahr nicht pauschaliert war. */
      wechselZurEar: BasispauschalierungWechselPruefungAT | null;
      /** Die andere Methode ist zulässig und ergibt den niedrigeren vorläufigen Gewinn. */
      gewaehlteMethodeUnguenstiger: boolean;
    }
  | { status: "rechtsstand-nicht-unterstuetzt" }
  | UngueltigeEingabe;

const summe = (betraege: readonly Cents[]): Cents => betraege.reduce((bisher, betrag) => bisher + betrag, 0);

function pruefeZusatzangaben(
  {
    betriebseinnahmen,
    ausgaben,
    gewaehlteMethode,
    grundfreibetragAndererBetriebe: anderswo,
    jahr,
    voraussetzungen,
    vorgeschichte,
    vorjahr,
  }: BasispauschalierungVergleichEingabeAT,
  { grundfreibetrag }: BasispauschalierungRechtsstandAT,
): UngueltigeEingabe | null {
  if (!Number.isSafeInteger(betriebseinnahmen) || betriebseinnahmen < 0) return { status: "ungueltige-eingabe", feld: "betriebseinnahmen" };
  if (gewaehlteMethode !== undefined && !METHODEN.includes(gewaehlteMethode)) return { status: "ungueltige-eingabe", feld: "gewaehlteMethode" };
  if (anderswo !== "unbekannt" && (!Number.isSafeInteger(anderswo) || anderswo < 0 || anderswo > grundfreibetrag.hoechstbetrag)) {
    return { status: "ungueltige-eingabe", feld: "grundfreibetragAndererBetriebe" };
  }
  if ((voraussetzungen as string) === "sperrfrist") return { status: "ungueltige-eingabe", feld: "voraussetzungen" };
  // Eröffnung oder Übernahme erst in diesem Jahr schließt einen eigenen Betrieb im Vorjahr aus. Sonst zählte der falsche Vorjahresumsatz.
  const imVorjahr = vorgeschichte.find((eintrag) => eintrag.jahr === jahr - 1)?.art ?? "unbekannt";
  const ohneVorjahr = vorjahr.art !== "bestaetigt" && vorjahr.art !== "unbekannt";
  if (ohneVorjahr && imVorjahr !== "noch-kein-betrieb" && imVorjahr !== "unbekannt") return { status: "ungueltige-eingabe", feld: "vorjahr.art" };
  const falsch = ausgaben.find(
    ({ art, betrag, earAbziehbar }) =>
      earAbziehbar !== undefined && (art !== "oeffi-zeitkarte" || !Number.isSafeInteger(earAbziehbar) || earAbziehbar < 0 || earAbziehbar > betrag),
  );
  return falsch ? { status: "ungueltige-eingabe", feld: "earAbziehbar", ausgabeId: falsch.id } : null;
}

/** Für eine Ausgabe dieses Jahres: Abgegoltenes, Steuerberatung und offene Zuordnungen zählen hier voll, der Rest wie neben der Pauschale. */
function abzugOhnePauschale(ausgabe: VergleichsAusgabeAT, stand: BasispauschalierungRechtsstandAT): Cents {
  const neben = entscheideAusgabe(ausgabe, stand);
  if (neben === null || neben.status === "abgegolten" || neben.status === "sonderausgabe") return ausgabe.betrag;
  return ausgabe.earAbziehbar ?? neben.abziehbar;
}

/** Bei Verlust gibt es keinen Grundfreibetrag (EStR 2000 Rz 3705). Gerundet wird kaufmännisch auf Cent, § 10 regelt das nicht. */
function nachGrundfreibetrag(
  vorlaeufigerGewinn: Cents,
  { grundfreibetragAndererBetriebe: anderswo }: BasispauschalierungVergleichEingabeAT,
  { grundfreibetrag: { satz, hoechstbetrag } }: BasispauschalierungRechtsstandAT,
): GewinnNachGrundfreibetrag {
  if (anderswo === "unbekannt") return { vorlaeufigerGewinn, grundfreibetrag: null, gewinnNachGrundfreibetrag: null };
  const grundfreibetrag = Math.min(roundHalfAwayFromZero((Math.max(vorlaeufigerGewinn, 0) * satz) / 10_000), hoechstbetrag - anderswo);
  return { vorlaeufigerGewinn, grundfreibetrag, gewinnNachGrundfreibetrag: vorlaeufigerGewinn - grundfreibetrag };
}

/** Folge für die Umsatzgrenze des Folgejahres, die für dessen Vorjahr gilt, also für `umsatz` (§ 17 Abs. 2 Z 2 EStG 1988). */
function folgejahrGrenze(umsatz: Cents, stand: BasispauschalierungRechtsstandAT): { umsatzgrenze: Cents; rechtsstand: number } | null {
  const { umsatzgrenze, jahr: rechtsstand } = BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find(({ jahr }) => jahr === stand.jahr + 1) ?? stand;
  return umsatz > umsatzgrenze ? { umsatzgrenze, rechtsstand } : null;
}

function vergleicheGewinne(ear: Cents, basispauschalierung: Cents): { niedrigererGewinn: Methode | "gleich"; differenz: Cents } {
  if (ear === basispauschalierung) return { niedrigererGewinn: "gleich", differenz: 0 };
  return {
    niedrigererGewinn: ear < basispauschalierung ? "einnahmen-ausgaben-rechnung" : "basispauschalierung",
    differenz: Math.abs(ear - basispauschalierung),
  };
}

interface Zulaessigkeit {
  gruende: readonly BasispauschalierungAusschlussAT[];
  offen: readonly BasispauschalierungOffenAT[];
}

function pruefeZulaessigkeit(
  { jahr, vorjahr, voraussetzungen }: BasispauschalierungVergleichEingabeAT,
  sperrfrist: BasispauschalierungSperrfristPruefungAT,
): Zulaessigkeit {
  const grenze = pruefeBasispauschalierungUmsatzgrenzeAT({ jahr, vorjahr });
  return {
    gruende: [
      ...(grenze.status === "ueberschritten" ? [{ grund: "umsatzgrenze", umsatzgrenze: grenze.umsatzgrenze } as const] : []),
      ...(voraussetzungen === "einkunftsart" || voraussetzungen === "buchfuehrung" ? [{ grund: voraussetzungen }] : []),
      ...(sperrfrist.status === "gesperrt"
        ? [{ grund: "sperrfrist", wechseljahr: sperrfrist.wechseljahr, fruehesteRueckkehr: sperrfrist.fruehesteRueckkehr } as const]
        : []),
    ],
    offen: [
      ...(grenze.status === "klaerungsbedarf" ? [{ grund: grenze.grund }] : []),
      ...(voraussetzungen === "unbekannt" ? [{ grund: "voraussetzungen" } as const] : []),
      ...(sperrfrist.status === "klaerungsbedarf" ? [{ grund: "vorgeschichte", offen: sperrfrist.offen } as const] : []),
    ],
  };
}

/** Freiwillig ist der Wechsel, solange die Pauschalierung zulässig wäre. Ein offener Satz oder offene Ausgaben ändern daran nichts. */
function wechselgrund({ gruende, offen }: Zulaessigkeit): BasispauschalierungWechselgrundAT {
  if (gruende.some(({ grund }) => grund === "umsatzgrenze")) return "umsatzgrenze";
  return gruende.length === 0 && offen.length === 0 ? "freiwillig" : "unbekannt";
}

function gewinnMitPauschale(
  eingabe: BasispauschalierungVergleichEingabeAT,
  stand: BasispauschalierungRechtsstandAT,
  { gruende, offen }: Zulaessigkeit,
  pauschale: BetriebsausgabenpauschaleErgebnisAT,
  zusaetzlich: ZusaetzlicheBetriebsausgabenErgebnisAT,
  sonderausgabenSteuerberatung: Cents,
): BasispauschalierungGewinnAT {
  if (gruende.length > 0) return { status: "nicht-zulaessig", gruende };
  if (offen.length > 0 || pauschale.status !== "berechnet" || zusaetzlich.status !== "berechnet") {
    return {
      status: "klaerungsbedarf",
      offen: [
        ...offen,
        ...(eingabe.satz === "unbekannt" ? [{ grund: "satz" } as const] : []),
        ...(zusaetzlich.status === "klaerungsbedarf" ? [{ grund: "ausgaben", ausgabeIds: zusaetzlich.ausgabeIds } as const] : []),
      ],
    };
  }
  return {
    status: "berechnet",
    bemessungsgrundlage: pauschale.bemessungsgrundlage,
    satz: pauschale.satz,
    hoechstbetrag: pauschale.hoechstbetrag,
    hoechstbetragErreicht: pauschale.hoechstbetragErreicht,
    pauschale: pauschale.pauschale,
    zusaetzlicheAusgaben: zusaetzlich.summe,
    sonderausgabenSteuerberatung,
    ...nachGrundfreibetrag(eingabe.betriebseinnahmen - pauschale.pauschale - zusaetzlich.summe, eingabe, stand),
  };
}

/**
 * Vergleicht für ein Veranlagungsjahr den vorläufigen Gewinn mit tatsächlichen Betriebsausgaben und mit der Basispauschalierung
 * (§ 4 Abs. 3 und § 17 Abs. 1 bis 3 EStG 1988), beide aus denselben Einnahmen und Ausgaben. Vom Gewinnfreibetrag (§ 10) zählt
 * nur der Grundfreibetrag, der Investitionsfreibetrag (§ 11) fehlt. Die Funktion speichert nichts, ein Vergleich ist also kein
 * Wechsel. Umfang im README.
 */
export function vergleicheBasispauschalierungAT(eingabe: BasispauschalierungVergleichEingabeAT): BasispauschalierungVergleichAT {
  const { jahr, vorjahr, vorgeschichte, voraussetzungen, satz, betriebseinnahmen, umsatz, ausgaben, gewaehlteMethode } = eingabe;
  const sperrfrist = pruefeBasispauschalierungSperrfristAT({ jahr, vorgeschichte });
  if (sperrfrist.status === "ungueltige-eingabe") return sperrfrist;
  const stand = BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (!stand) return { status: "rechtsstand-nicht-unterstuetzt" };
  const zusaetzlich = berechneZusaetzlicheBetriebsausgabenAT({ jahr, ausgaben });
  if (zusaetzlich.status === "ungueltige-eingabe") return zusaetzlich;
  const ungueltig = pruefeZusatzangaben(eingabe, stand);
  if (ungueltig) return ungueltig;

  const diesesJahr = ausgaben.filter(({ abzugsjahr }) => abzugsjahr === jahr);
  const summeDerArt = (gesucht: VergleichsAusgabeAT["art"]): Cents => summe(diesesJahr.filter(({ art }) => art === gesucht).map(({ betrag }) => betrag));
  const ersetzteReisekosten = summeDerArt("ersetzte-reisekosten");
  const pauschale = berechneBetriebsausgabenpauschaleAT({ jahr, vorjahr, voraussetzungen, satz, umsatz, ersetzteReisekosten });
  if (pauschale.status === "ungueltige-eingabe") return pauschale;
  const betriebsausgaben = summe(diesesJahr.map((ausgabe) => abzugOhnePauschale(ausgabe, stand)));
  if (!Number.isSafeInteger(betriebsausgaben)) return { status: "ungueltige-eingabe", feld: "summe" };

  const ear = { betriebsausgaben, ...nachGrundfreibetrag(betriebseinnahmen - betriebsausgaben, eingabe, stand) };
  const zulaessigkeit = pruefeZulaessigkeit(eingabe, sperrfrist);
  const basispauschalierung = gewinnMitPauschale(eingabe, stand, zulaessigkeit, pauschale, zusaetzlich, summeDerArt("steuerberatung"));
  const vergleich = basispauschalierung.status === "berechnet" ? vergleicheGewinne(ear.vorlaeufigerGewinn, basispauschalierung.vorlaeufigerGewinn) : null;
  const bisherPauschaliert = vorgeschichte.some((eintrag) => eintrag.jahr === jahr - 1 && eintrag.art === "basispauschalierung");
  return {
    status: "verglichen",
    rechtsstand: jahr,
    betriebseinnahmen,
    ear,
    basispauschalierung,
    vergleich,
    folgejahrUmsatzgrenzeUeberschritten: folgejahrGrenze(umsatz, stand),
    wechselZurEar: bisherPauschaliert ? pruefeWechselVonBasispauschalierungAT({ wechseljahr: jahr, wechselgrund: wechselgrund(zulaessigkeit) }) : null,
    gewaehlteMethodeUnguenstiger:
      gewaehlteMethode !== undefined && vergleich !== null && vergleich.niedrigererGewinn !== "gleich" && vergleich.niedrigererGewinn !== gewaehlteMethode,
  };
}
