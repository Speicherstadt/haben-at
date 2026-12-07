# Haben AT: was hier anders gilt

Dieses Repository ist Haben AT, die österreichische Fassung von [Haben](https://github.com/Speicherstadt/haben). Es gelten alle Regeln von Haben (`CLAUDE.md`, `docs/entwicklung.md`, `docs/mitwirken.md`, `DESIGN.md`). Wo diese Datei etwas anderes sagt, geht sie vor.

## Grundsatz: nur eigene Pakete

Haben AT unterscheidet sich von Haben nur durch eigene österreichische Pakete und eigene neue Dateien. Alles andere ist der Stand von Haben und kommt per Merge aus `Speicherstadt/haben`. So läuft jeder Merge von Haben ohne Konflikte.

Erlaubt sind nur diese Abweichungen von Haben:

- Pakete `packages/at` und `packages/at-*`, etwa für FinanzOnline, den EKR oder ebInterface
- eigene Workflows `.github/workflows/at-*`
- diese Datei und die Warnung oben in `README.md`
- in `bun.lock` die Einträge der Pakete `packages/at*`
- `compose.override.yml`: die Volumes für `node_modules` der Pakete `packages/at*` im Dev-Container

Muss eine Änderung eine andere Datei anfassen (Code, Doku, Skill, `CLAUDE.md`, `AGENTS.md`, Migration oder Konfiguration von Haben), fehlt in Haben eine Nahtstelle: eine Stelle, an der Haben das Deutsche hinter eine Schnittstelle legt, die ein österreichisches Paket ebenso erfüllen kann. Typisch sind das Einbinden eines Länderpakets, Steuerland, Kontenrahmen, Übermittlung, ein weiteres Rechnungsformat, Felder an Kontakt oder Beleg sowie Tabellen und Migrationen eines Pakets. Nicht im Fork um die deutsche Stelle herumbauen und nichts „vorläufig“ hier ändern. Ein Fehler im gemeinsamen Teil wird ebenfalls in Haben behoben.

## Abweichungen prüfen

Vor dem Bauen überlegen, welche Dateien die Änderung braucht; vor jedem Push und in jedem Review (`beitrag-pruefen`, `tdd-review`) nachsehen:

```sh
git fetch -q https://github.com/Speicherstadt/haben main
git diff --name-only "$(git merge-base FETCH_HEAD HEAD)" HEAD \
  | grep -vE '^(packages/at(-[^/]+)?/|\.github/workflows/at-[^/]+$|\.claude/rules/haben-at\.md$|compose\.override\.yml$|README\.md$|bun\.lock$)'
```

Keine Ausgabe: in Ordnung (bei `README.md` nur die Warnung oben, bei `bun.lock` nur die Einträge der AT-Pakete). Dieselbe Prüfung läuft bei jedem Pull Request als Workflow `.github/workflows/at-abweichungen.yml`; ändert sich die Liste, beide zusammen ändern. Jede Zeile ist eine Datei von Haben, die der Fork ändert: im Review ein Befund, bei der eigenen Arbeit die Änderung zurücknehmen und die Nahtstelle in Haben bauen.

## Merge von Haben

Konflikte gibt es nur in den zwei Dateien, die auch Haben hat; alles andere ist neu im Fork:

- `README.md`: die Fassung von Haben nehmen und die Warnung oben behalten.
- `bun.lock`: die Fassung von Haben nehmen, `bun install` laufen lassen, das Ergebnis committen.

Danach die Prüfung oben laufen lassen.

## Nahtstelle in Haben bauen

1. Issue in `Speicherstadt/haben` nach dem Skill `issue-schreiben`: welches Issue in Haben AT es braucht (Link), Skizze der Schnittstelle (TypeScript-Typ, Paket oder Modul), wie die deutsche Umsetzung dahinter wandert, was ein österreichisches Paket liefert. Bedingung: für deutsche Nutzer ändert sich nichts, bestehende Tests bleiben unverändert grün. Issues nur anlegen, wenn die Person, für die du arbeitest, das will; vor dem Bauen auf die Rückmeldung des Maintainers von Haben warten.
2. In einem Clone von `Speicherstadt/haben`, nicht hier (in einer Cloud-Session mit `add_repo`): die deutsche Umsetzung als eigenes Modul oder Paket hinter die Schnittstelle legen, ohne ihr Verhalten zu ändern. Je Nahtstelle ein kleiner Pull Request nach den Skills `beitrag` und `checks`. Das Einbinden gehört dazu: Haben wählt die Umsetzung über eine Einstellung oder ein Register, sodass Haben AT nur sein Paket und einen Konfigurationswert ergänzt.
3. Nach dem Merge in Haben holt der Maintainer von Haben AT den Stand mit einem Merge (`git fetch upstream && git merge upstream/main`), nie mit Rebase oder Squash. Erst dann entsteht die österreichische Umsetzung unter `packages/at*`, mit eigenen Tests für die österreichischen Regeln.

## Oberfläche

Die Oberfläche bleibt so weit wie möglich in `apps/web` von Haben – kein eigenes UI-Paket auf Vorrat:

1. **Bestehende Masken (Regelfall):** Formulare, Tabellen und Auswertungen (etwa Kilometergeld, Steuersätze, Kontenrahmen, UVA-Kennzahlen) bleiben in Haben und beziehen Daten, Labels, Validierung und Rechenlogik über eine Nahtstelle aus `packages/at*`.
2. **Parallele Behörden-Abläufe:** Seiten mit deutschem Gegenstück (etwa Übermittlung ELSTER/FinanzOnline oder Registerprüfung USt-IdNr./GISA) leben fachlich neutral in Haben; das österreichische Paket liefert den Adapter und nötige Eingabefelder.
3. **Rein österreichische Seiten:** Erst wenn eine Ansicht kein deutsches Gegenstück hat (etwa WEBEKU/SVS), entsteht in Haben ein minimaler UI-Einhängepunkt (Route/Slot) und die Ansicht im passenden `packages/at-*`-Paket.

## Issues, Pull Requests, Skills

- Österreichisches (UVA, EKR, ebInterface, GISA, Kleinunternehmer nach österreichischem UStG …): Issue und Pull Request in `Speicherstadt/haben-at`. Nahtstelle oder Fehler im gemeinsamen Teil: in `Speicherstadt/haben`.
- Keine Releases und keine Container-Images, bis Haben AT für die echte Buchhaltung taugt.
- Die Skills von Haben gelten hier mit `Speicherstadt/haben-at` als Repository, außer `release` (siehe oben), `board-pflegen` (siehe nächster Punkt) und `jahreswerte` (deutsche Werte kommen mit dem Merge, österreichische gehören in die AT-Pakete).
- Das Board von Haben AT ist das [Project „Roadmap Haben AT“](https://github.com/orgs/Speicherstadt/projects/7), Nummer 7. Das Board von Haben (Nummer 3) nie von hier aus ändern. Wo Skills, Doku und Vorlagen aus Haben Project 3 oder „Roadmap“ nennen, gilt hier Nummer 7. Für `board-pflegen` heißt das:
    - in jedem Befehl 7 statt 3 und `Speicherstadt/haben-at` statt `Speicherstadt/haben`; jedes `gh issue` und `gh pr` mit `--repo Speicherstadt/haben-at` (mit dem Remote `upstream` nimmt `gh` sonst Haben), in GraphQL-Abfragen `haben-at` als Repository. Die ID des Projects ist `PVT_kwDOFUf8k84BtNO6`.
    - Nummern in `git log` sind meist die von Haben und kein Beleg für „Erledigt“.
    - Status und Aufwand wie in Haben. Das Feld „Bereich“ hat hier eigene Werte: Rechnungen, Umsatzsteuer, Einkommensteuer und SVS, Buchhaltung, Register und Schnittstellen, Oberfläche, Plattform. Die Bereiche von Haben (Bank und Kasse, Belege, Steuern, Lohn, Umzug) gibt es hier nicht.
    - Labels nur die von Haben AT (`gh label list --repo Speicherstadt/haben-at`). Typ wie in Haben (`fehler`, `wunsch`, `steuer`, `umzug`, `frage`, `technik`, `doku`); als Themen-Label gibt es hier nur `oberfläche` und `jahreswerte`, `buchung`, `schnittstelle` und `hosting` fehlen. Keine Labels anlegen; ein fehlendes schlägt der Maintainer vor bzw. legt es an.
    - Links in Kommentaren auf die Doku von Haben AT statt auf haben.app: [Etwas übernehmen](https://speicherstadt.org/haben-at/mitwirken.html#etwas-übernehmen), [Bewusst nicht](https://speicherstadt.org/haben-at/roadmap.html#bewusst-nicht).
    - `PROJECT_TOKEN` ist gesetzt: `/übernehmen` und der Workflow „Board“ schieben die Karten auf Board 7 wie in Haben.
- Die Automatik von Haben (`scripts/board/projekt.ts`) nimmt die Nummer aus der Variable `BOARD_NUMMER` des Repositorys; hier steht sie auf `7`. Ohne die Variable bricht sie in Haben AT ab, statt auf Board 3 zu schreiben. Das Secret `PROJECT_TOKEN` ist gesetzt.
