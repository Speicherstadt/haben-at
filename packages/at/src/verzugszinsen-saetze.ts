import type { BasisPoints } from "@haben/core";

/**
 * Basiszinssatz der OeNB am ersten Tag jedes Halbjahres, maßgebend für das ganze Halbjahr (§ 456 UGB). Schlüssel ist dieser Tag.
 * Werte: „Anknüpfungszinssatz gem. § 456 UGB“, https://www.oenb.at/Service/Zins--und-Wechselkurse/Anknuepfungszinssaetze.html,
 * abgerufen am 26.12.2026. Jedes Halbjahr steht einzeln hier, auch ohne Änderung: Ein fehlender Wert soll auffallen.
 */
export const BASISZINSSAETZE_AT: Readonly<Record<string, BasisPoints>> = {
  "2013-01-01": 38,
  "2013-07-01": -12,
  "2014-01-01": -12,
  "2014-07-01": -12,
  "2015-01-01": -12,
  "2015-07-01": -12,
  "2016-01-01": -12,
  "2016-07-01": -62,
  "2017-01-01": -62,
  "2017-07-01": -62,
  "2018-01-01": -62,
  "2018-07-01": -62,
  "2019-01-01": -62,
  "2019-07-01": -62,
  "2020-01-01": -62,
  "2020-07-01": -62,
  "2021-01-01": -62,
  "2021-07-01": -62,
  "2022-01-01": -62,
  "2022-07-01": -62,
  "2023-01-01": 188,
  "2023-07-01": 338,
  "2024-01-01": 388,
  "2024-07-01": 388,
  "2025-01-01": 253,
  "2025-07-01": 153,
  "2026-01-01": 153,
  "2026-07-01": 153,
};
