import { type BasisPoints, type Cents, roundHalfAwayFromZero } from "@haben/core";
import {
  type BasispauschalierungUmsatzgrenzePruefungAT,
  type BasispauschalierungVorjahrAT,
  pruefeBasispauschalierungUmsatzgrenzeAT,
} from "./basispauschalierung.ts";
import { BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT } from "./basispauschalierung-saetze.ts";

const AUSSCHLUSSGRUENDE = ["einkunftsart", "buchfuehrung", "sperrfrist"] as const;
const VORAUSSETZUNGEN = ["bestaetigt", ...AUSSCHLUSSGRUENDE, "unbekannt"] as const;
const SAETZE = ["allgemein", "reduziert", "unbekannt"] as const;

export interface BetriebsausgabenpauschaleEingabeAT {
  /** Veranlagungsjahr. */
  jahr: number;
  vorjahr: BasispauschalierungVorjahrAT;
  /**
   * „Bestätigt“ heißt: Einkünfte aus einer aktiv ausgeübten Tätigkeit nach § 22 oder § 23 EStG 1988, keine Buchführungspflicht,
   * keine freiwillige Buchführung und keine Sperrfrist (§ 17 Abs. 1, Abs. 2 Z 1 und Abs. 3 EStG 1988, EStR 2000 Rz 4101 und
   * 4113a). Sonst der Grund, der entgegensteht.
   */
  voraussetzungen: (typeof VORAUSSETZUNGEN)[number];
  /**
   * Satz nach der ausgeübten Tätigkeit. „Unbekannt“ auch bei mehreren Berufsbildern mit verschiedenen Sätzen: Rz 4114 setzt
   * die Sätze dann je Einkünfteteil an, sagt aber nicht, wie die Höchstbeträge zusammenwirken.
   * https://findok.bmf.gv.at/findok/volltext?segmentId=29747bc1-a59d-4672-8e44-336bc1bf18f6 (EStR 2000 Rz 4113 bis 4127b)
   */
  satz: (typeof SAETZE)[number];
  /**
   * Umsatz des Veranlagungsjahres nach § 125 BAO, einschließlich `ersetzteReisekosten`, ohne Umsatzsteuer (EStR 2000 Rz 4130 bis 4132).
   * https://findok.bmf.gv.at/findok/volltext?segmentId=f157be22-9d14-433f-ae42-7ad0b8178f05
   */
  umsatz: Cents;
  /** Reise- und Fahrtkosten, soweit ihnen ein Kostenersatz in gleicher Höhe gegenübersteht (EStR 2000 Rz 4127a), mit dem Betrag, der in `umsatz` enthalten ist. */
  ersetzteReisekosten: Cents;
}

type UngueltigeEingabe = {
  status: "ungueltige-eingabe";
  feld: Extract<BasispauschalierungUmsatzgrenzePruefungAT, { feld: string }>["feld"] | "voraussetzungen" | "satz" | "umsatz" | "ersetzteReisekosten";
};

export type BetriebsausgabenpauschaleErgebnisAT =
  | {
      status: "berechnet";
      rechtsstand: number;
      /** Umsatz abzüglich der ersetzten Reise- und Fahrtkosten. */
      bemessungsgrundlage: Cents;
      satz: BasisPoints;
      hoechstbetrag: Cents;
      pauschale: Cents;
      hoechstbetragErreicht: boolean;
    }
  | { status: "nicht-zulaessig"; grund: "umsatzgrenze" | (typeof AUSSCHLUSSGRUENDE)[number] }
  | { status: "klaerungsbedarf"; grund: "vorjahr" | "voraussetzungen" | "satz" }
  | { status: "rechtsstand-nicht-unterstuetzt" }
  | UngueltigeEingabe;

const istBetrag = (betrag: Cents): boolean => Number.isSafeInteger(betrag) && betrag >= 0;

function pruefeEingabe({ voraussetzungen, satz, umsatz, ersetzteReisekosten }: BetriebsausgabenpauschaleEingabeAT): UngueltigeEingabe | null {
  if (!VORAUSSETZUNGEN.includes(voraussetzungen)) return { status: "ungueltige-eingabe", feld: "voraussetzungen" };
  if (!SAETZE.includes(satz)) return { status: "ungueltige-eingabe", feld: "satz" };
  if (!istBetrag(umsatz)) return { status: "ungueltige-eingabe", feld: "umsatz" };
  if (!istBetrag(ersetzteReisekosten) || ersetzteReisekosten > umsatz) return { status: "ungueltige-eingabe", feld: "ersetzteReisekosten" };
  return null;
}

/**
 * Betriebsausgabenpauschale der Basispauschalierung (§ 17 Abs. 1 EStG 1988): Satz des Jahres vom Umsatz ohne ersetzte Reise-
 * und Fahrtkosten, höchstens der Höchstbetrag. Einen Betrag gibt es nur, wenn die Pauschalierung zulässig ist; ein
 * feststehender Ausschluss geht einer offenen Klärung vor. Gerundet wird kaufmännisch auf Cent, § 17 regelt das nicht.
 */
export function berechneBetriebsausgabenpauschaleAT(eingabe: BetriebsausgabenpauschaleEingabeAT): BetriebsausgabenpauschaleErgebnisAT {
  const { jahr, vorjahr, voraussetzungen, satz, umsatz, ersetzteReisekosten } = eingabe;
  const grenze = pruefeBasispauschalierungUmsatzgrenzeAT({ jahr, vorjahr });
  if (grenze.status === "ungueltige-eingabe") return grenze;
  const stand = BASISPAUSCHALIERUNG_RECHTSSTAENDE_AT.find((rechtsstand) => rechtsstand.jahr === jahr);
  if (!stand || grenze.status === "rechtsstand-nicht-unterstuetzt") return { status: "rechtsstand-nicht-unterstuetzt" };
  const ungueltig = pruefeEingabe(eingabe);
  if (ungueltig) return ungueltig;

  if (grenze.status === "ueberschritten") return { status: "nicht-zulaessig", grund: "umsatzgrenze" };
  if (voraussetzungen !== "bestaetigt" && voraussetzungen !== "unbekannt") return { status: "nicht-zulaessig", grund: voraussetzungen };
  if (grenze.status === "klaerungsbedarf") return grenze;
  if (voraussetzungen === "unbekannt") return { status: "klaerungsbedarf", grund: "voraussetzungen" };
  if (satz === "unbekannt") return { status: "klaerungsbedarf", grund: "satz" };

  const { satz: basispunkte, hoechstbetrag } = stand[satz];
  const bemessungsgrundlage = umsatz - ersetzteReisekosten;
  const pauschale = Math.min(roundHalfAwayFromZero((bemessungsgrundlage * basispunkte) / 10_000), hoechstbetrag);
  return {
    status: "berechnet",
    rechtsstand: stand.jahr,
    bemessungsgrundlage,
    satz: basispunkte,
    hoechstbetrag,
    pauschale,
    hoechstbetragErreicht: pauschale === hoechstbetrag,
  };
}
