# Excalidraw auf GitHub Pages

Der Workflow `.github/workflows/deploy-github-pages.yml` baut die App bei jedem Push auf `master` (oder per Hand unter Actions → „Deploy to GitHub Pages“ → „Run workflow“) und veröffentlicht sie unter

`https://<github-name>.github.io/<repo-name>/`

## Einmalige Einrichtung

1. Repository → **Settings → Pages → Build and deployment → Source:** „GitHub Actions“ wählen.
2. Bei einem Fork: Unter **Actions** die Workflows einmal aktivieren („I understand my workflows, go ahead and enable them“).
3. Workflow „Deploy to GitHub Pages“ einmal starten oder auf `master` pushen.

## Was diese Version kann und was nicht

Gebaut wird mit `pnpm build:app:local-only` (`VITE_APP_LOCAL_ONLY=true`):

- Zeichnungen bleiben im Browser (Local Storage/IndexedDB). Speichern und Öffnen von `.excalidraw`-Dateien und Bildexport funktionieren wie gewohnt, auch offline (PWA).
- Abgeschaltet: Teilen-Links, Live-Zusammenarbeit, KI-Funktionen, Excalidraw+, „Bibliothek veröffentlichen“, die Links zu GitHub, X, Discord und YouTube, Sentry und Analytics. Schriften kommen nur vom eigenen Pages-Host, es gibt keine Verbindungen zu excalidraw.com, Google Fonts oder CDNs (auch nicht als Ausweichquelle).
- Weiterhin verfügbar, aber nur auf Klick: der Link „Bibliotheken durchsuchen“ (libraries.excalidraw.com). Eine Bibliothek von dort wird erst nach Rückfrage hinzugefügt.
- Welche Funktionen ein Local-only-Build abschaltet, steht an einer Stelle: `APP_FEATURES` in `excalidraw-app/app_constants.ts`.

## Automatische Tests

Bevor der Workflow veröffentlicht, prüft er den Build mit `scripts/e2e/local-only.e2e.mjs` in Chromium: Er läuft unter dem Unterpfad, zeigt keine Cloud-Funktionen, behält Zeichnungen nach dem Neuladen, exportiert PNG, SVG und `.excalidraw`, ignoriert `#room=`-Links, funktioniert offline und stellt keine einzige Anfrage an fremde Hosts. Schlägt ein Test fehl, bleibt die alte Version online.

## Lokal testen

```bash
pnpm install
VITE_APP_BASE_PATH=/excalidraw/ pnpm build:app:local-only
# excalidraw-app/build unter /excalidraw/ ausliefern, z. B.:
mkdir -p /tmp/site && cp -r excalidraw-app/build /tmp/site/excalidraw
python3 -m http.server 8080 --directory /tmp/site   # → http://localhost:8080/excalidraw/

# oder automatisch prüfen
pnpm exec playwright install chromium
E2E_BASE_PATH=/excalidraw/ pnpm test:e2e:local-only
```
