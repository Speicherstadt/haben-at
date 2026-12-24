# Haben AT: was hier anders gilt

Dieses Repository ist Haben AT, die österreichische Fassung von [Haben](https://github.com/Speicherstadt/haben). Es gelten alle Regeln von Haben (`CLAUDE.md`, `docs/entwicklung.md`, `docs/mitwirken.md`, `DESIGN.md`). Wo diese Datei etwas anderes sagt, geht sie vor.

## Grundsatz: nur eigene Pakete

Haben AT unterscheidet sich von Haben nur durch eigene österreichische Pakete und eigene neue Dateien. Alles andere ist der Stand von Haben und kommt per Merge aus `Speicherstadt/haben`. So läuft jeder Merge von Haben ohne Konflikte; die einzige Ausnahme steht unter [Erst im Fork](#erst-im-fork).

Erlaubt sind nur diese Abweichungen von Haben:

- Pakete `packages/at` und `packages/at-*`, etwa für FinanzOnline, den EKR oder ebInterface
- eigene Workflows `.github/workflows/at-*`
- diese Datei und die Warnung oben in `README.md`
- in `bun.lock` die Einträge der Pakete `packages/at*`
- `compose.override.yml`: die Volumes für `node_modules` der Pakete `packages/at*` im Dev-Container
- vorläufig die Dateien in `.github/at-abweichungen.txt` und die Liste selbst ([Erst im Fork](#erst-im-fork))

Muss eine Änderung eine andere Datei anfassen (Code, Doku, Skill, `CLAUDE.md`, `AGENTS.md`, Migration oder Konfiguration von Haben), fehlt in Haben eine Nahtstelle: eine Stelle, an der Haben das Deutsche hinter eine Schnittstelle legt, die ein österreichisches Paket ebenso erfüllen kann. Typisch sind das Einbinden eines Länderpakets, Steuerland, Kontenrahmen, Übermittlung, ein weiteres Rechnungsformat, Felder an Kontakt oder Beleg sowie Tabellen und Migrationen eines Pakets. Dann gilt diese Reihenfolge:

1. **Nahtstelle in Haben, wenn möglich** ([Nahtstelle in Haben bauen](#nahtstelle-in-haben-bauen)). Sie ist reine Mechanik: Haben fragt an dieser Stelle das Land oder ein Register, mehr nicht. Steuerlogik, Rechenwege und Verhalten von Haben ändern sich nicht, Haben funktioniert für deutsche Nutzer weiter wie bisher, und die Tests von Haben bleiben unverändert grün. Österreichische Regeln, Sätze und Werte kommen nie nach Haben, sie liegen in `packages/at*`.
2. **Sonst im Fork** ([Erst im Fork](#erst-im-fork)). Ginge die Nahtstelle nur, indem Haben seine Steuerlogik oder sein Verhalten ändert, wird in Haben nichts geändert; Haben AT ändert die Datei dann selbst.

Nicht im Fork um eine deutsche Stelle herumbauen, für die eine solche Nahtstelle möglich ist. Ein Fehler im gemeinsamen Teil wird in Haben behoben.

## Abweichungen prüfen

Vor dem Bauen überlegen, welche Dateien die Änderung braucht; vor jedem Push und in jedem Review (`beitrag-pruefen`, `tdd-review`) nachsehen:

```sh
git fetch -q https://github.com/Speicherstadt/haben main
git diff --name-only "$(git merge-base FETCH_HEAD HEAD)" HEAD \
  | grep -vE '^(packages/at(-[^/]+)?/|\.github/workflows/at-[^/]+$|\.github/at-abweichungen\.txt$|\.claude/rules/haben-at\.md$|compose\.override\.yml$|README\.md$|bun\.lock$)' \
  | grep -vxFf <(grep -vE '^(#|$)' .github/at-abweichungen.txt | cut -d' ' -f1)
```

Keine Ausgabe: in Ordnung (bei `README.md` nur die Warnung oben, bei `bun.lock` nur die Einträge der AT-Pakete). Dieselbe Prüfung läuft bei jedem Pull Request als Workflow `.github/workflows/at-abweichungen.yml`; ändert sich die Liste, beide zusammen ändern. Jede Zeile ist eine Datei von Haben, die der Fork ändert, ohne dass sie in der Liste steht: im Review ein Befund, bei der eigenen Arbeit die Änderung zurücknehmen und die Nahtstelle in Haben bauen oder sie nach [Erst im Fork](#erst-im-fork) eintragen.

## Merge von Haben

Den Merge macht der Workflow `.github/workflows/at-haben-abgleich.yml`: täglich und auf Knopfdruck, immer im Branch `haben-abgleich` mit einem einzigen offenen Pull Request, der mit jedem Lauf mitwächst. Ihn nur als Merge-Commit mergen, nie per Squash oder Rebase; sonst merged der nächste Abgleich dieselben Commits von Haben noch einmal. Löst er einen Konflikt nicht selbst, wird der Lauf rot; dann den Merge von Hand wie hier beschrieben im Branch `haben-abgleich` machen und dafür einen Pull Request öffnen, sonst ersetzt ihn der nächste Lauf.

Konflikte gibt es nur in Dateien, die auch Haben hat; alles andere ist neu im Fork:

- `README.md`: die Fassung von Haben nehmen und die Warnung oben behalten.
- `bun.lock`: die Fassung von Haben nehmen, `bun install` laufen lassen, das Ergebnis committen.
- Dateien aus `.github/at-abweichungen.txt`: die Änderung aus Haben übernehmen und die österreichischen Zweige wieder einsetzen. Danach müssen die Tests von Haben und von `packages/at*` grün sein. Hat ein Agent den Konflikt gelöst, prüft ein Mensch die gelösten Stellen vor dem Merge.

Danach die Prüfung oben laufen lassen.

## Erst im Fork

Geht keine Nahtstelle ohne Änderung der Steuerlogik oder des Verhaltens von Haben, oder zeigt sich ihre Form erst an einer laufenden österreichischen Umsetzung, ändert Haben AT die Dateien von Haben selbst, nicht Haben:

- Für das Thema gibt es ein Issue in `Speicherstadt/haben`, das der Maintainer von Haben kennt.
- Jede geänderte Datei von Haben steht mit diesem Issue in `.github/at-abweichungen.txt`.
- In den Dateien von Haben nur Zweige ergänzen (etwa abhängig von `land`), den deutschen Weg nicht umschreiben.
- Die Tests von Haben bleiben unverändert grün; kein Test von Haben wird angepasst, damit ein Merge durchgeht. Jede österreichische Abweichung hat eigene Tests unter `packages/at*`.

Lässt sich aus einem laufenden Thema später eine Nahtstelle ableiten, die nur Mechanik ist, kommt sie in kleinen Schritten nach Haben ([Nahtstelle in Haben bauen](#nahtstelle-in-haben-bauen)); danach wandert der österreichische Teil nach `packages/at*`, und die Zeilen fliegen aus der Liste. Was sich nicht sinnvoll verallgemeinern lässt, bleibt bewusst im Fork und behält seine Zeile mit Begründung.

## Nahtstelle in Haben bauen

1. Issue in `Speicherstadt/haben` nach dem Skill `issue-schreiben`: welches Issue in Haben AT es braucht (Link), Skizze der Schnittstelle (TypeScript-Typ, Paket oder Modul), wie die deutsche Umsetzung dahinter wandert, was ein österreichisches Paket liefert. Bedingung: für deutsche Nutzer ändert sich nichts, keine Steuerlogik und kein Rechenweg von Haben ändert sich, bestehende Tests bleiben unverändert grün. Ist das nicht einzuhalten, keine Nahtstelle, sondern [Erst im Fork](#erst-im-fork). Issues nur anlegen, wenn die Person, für die du arbeitest, das will; vor dem Bauen auf die Rückmeldung des Maintainers von Haben warten.
2. In einem Clone von `Speicherstadt/haben`, nicht hier (in einer Cloud-Session mit `add_repo`): die deutsche Umsetzung als eigenes Modul oder Paket hinter die Schnittstelle legen, ohne ihr Verhalten zu ändern. Je Nahtstelle ein kleiner Pull Request nach den Skills `beitrag` und `checks`. Das Einbinden gehört dazu: Haben wählt die Umsetzung über eine Einstellung oder ein Register, sodass Haben AT nur sein Paket und einen Konfigurationswert ergänzt.
3. Nach dem Merge in Haben holt der Maintainer von Haben AT den Stand mit einem Merge (`git fetch upstream && git merge upstream/main`), nie mit Rebase oder Squash. Erst dann entsteht die österreichische Umsetzung unter `packages/at*`, mit eigenen Tests für die österreichischen Regeln.

## Oberfläche

Die Oberfläche bleibt so weit wie möglich in `apps/web` von Haben – kein eigenes UI-Paket auf Vorrat:

1. **Bestehende Masken (Regelfall):** Formulare, Tabellen und Auswertungen (etwa Kilometergeld, Steuersätze, Kontenrahmen, UVA-Kennzahlen) bleiben in Haben und beziehen Daten, Labels, Validierung und Rechenlogik über eine Nahtstelle aus `packages/at*`.
2. **Parallele Behörden-Abläufe:** Seiten mit deutschem Gegenstück (etwa Übermittlung ELSTER/FinanzOnline oder Registerprüfung USt-IdNr./GISA) leben fachlich neutral in Haben; das österreichische Paket liefert den Adapter und nötige Eingabefelder.
3. **Rein österreichische Seiten:** Erst wenn eine Ansicht kein deutsches Gegenstück hat (etwa WEBEKU/SVS), entsteht in Haben ein minimaler UI-Einhängepunkt (Route/Slot) und die Ansicht im passenden `packages/at-*`-Paket.

## Issues, Pull Requests, Skills

- Österreichisches (UVA, EKR, ebInterface, GISA, Kleinunternehmer nach österreichischem UStG …): Issue und Pull Request in `Speicherstadt/haben-at`. Nahtstelle oder Fehler im gemeinsamen Teil: in `Speicherstadt/haben`.
- Jeden Pull Request als Merge-Commit mergen; Squash und Rebase sind im Repository abgeschaltet, damit der [Merge von Haben](#merge-von-haben) nicht aus Versehen per Squash läuft. Wo Skills und Doku aus Haben „Squash“ verlangen, gilt hier: `gh api -X PUT repos/Speicherstadt/haben-at/pulls/<nr>/merge -f merge_method=merge -f sha=<voller Head-SHA>`, dazu `commit_title` mit dem Titel samt `(#<nr>)` und `commit_message` mit der Beschreibung.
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
