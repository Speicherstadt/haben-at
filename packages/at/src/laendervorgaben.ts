import { type Land, normalizeUstId } from "@haben/core";

const UID_MUSTER = /^ATU\d{8}$/;
const UID_MELDUNG = "Die eigene UID hat die Form ATU10223006";

function eigeneUidFehler(eingabe: string): string | null {
  const uid = normalizeUstId(eingabe);
  if (uid === "") return null;
  if (!UID_MUSTER.test(uid)) return UID_MELDUNG;

  // BMF, UID-Konstruktionsregeln, November 2020, Abschnitt AT: Quersummen der gewichteten Ziffern plus 4.
  // https://www.bmf.gv.at/dam/jcr:d6794f8f-d321-43df-9840-1a841f9bf5dc/BMF_UID_Konstruktionsregeln_Stand_November%202020.pdf
  const summe = [...uid.slice(3, -1)].reduce((summe, ziffer, index) => {
    const produkt = Number(ziffer) * (index % 2 === 0 ? 1 : 2);
    return summe + Math.floor(produkt / 10) + (produkt % 10);
  }, 4);
  const pruefziffer = (10 - (summe % 10)) % 10;
  return Number(uid.at(-1)) === pruefziffer ? null : "Die Prüfziffer (letzte Ziffer) der UID passt nicht.";
}

export const LANDESVORGABEN_AT: Pick<Land, "inland" | "firmenPlz" | "eigeneUstId"> = {
  inland: "AT",
  firmenPlz: {
    // UPU, Austria, „Postcode type and position“: vier Ziffern.
    // https://www.upu.int/UPU/media/upu/PostalEntitiesFiles/addressingUnit/autEn.pdf
    muster: /^(\d{4})?$/,
    meldung: "PLZ hat vier Ziffern",
  },
  eigeneUstId: {
    muster: UID_MUSTER,
    meldung: UID_MELDUNG,
    beispiel: "ATU10223006",
    formatieren: normalizeUstId,
    fehler: eigeneUidFehler,
  },
};
