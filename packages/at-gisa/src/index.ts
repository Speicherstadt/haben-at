export { type Abweichung, type AbweichungFeld, type Kontaktdaten, type Namenssuche, type Pruefergebnis, pruefeGisaZahl, pruefeName } from "./abgleich.ts";
export type { Berechtigung, Gewerbe, Inhaber, Meldung, Standort } from "./antwort.ts";
export { type GisaAntwort, type GisaClient, type GisaClientOptionen, gisaClient, istGisaZahl } from "./client.ts";
export { GISA_URL, GISA_WSDL_URL } from "./soap.ts";
