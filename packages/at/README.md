# @haben/at

Österreichische Regeln für Haben AT, ohne Datenbank und ohne Bezug auf die App. Die App nutzt das Paket erst, wenn Haben dafür eine Nahtstelle hat oder die Stelle vorläufig im Fork geändert ist (`.claude/rules/haben-at.md`, „Erst im Fork“).

Regelwerte stehen als Daten je Rechtsstand mit Quelle im RIS. Für einen Zeitraum ohne Rechtsstand rechnet das Paket nicht, statt einen anderen Satz zu nehmen.

| Thema | Datei | Issue |
| --- | --- | --- |
| Amtliches Kilometergeld nach Fahrtdatum und Fahrzeugart (Pkw, Motorrad, Fahrrad) ab 2025; Strecke in Tausendsteln Kilometer | `src/kilometergeld.ts`, Sätze in `src/kilometergeld-saetze.ts` | [haben-at#14](https://github.com/Speicherstadt/haben-at/issues/14) |

Ein neues Jahr beim Kilometergeld: die dann geltende Fassung von § 10 RGV lesen, einen Stand in `KILOMETERGELD_STAENDE` ergänzen oder den letzten verlängern, und die Tests um das Jahr erweitern.
