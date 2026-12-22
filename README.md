# SoundCombo

Web-App, die dein Tempo per GPS misst und daraus Motorsound macht, für Radfahrer (bis 25 km/h) und Fußgänger oder Läufer (bis 13 km/h).

**Live:** https://deisling22.github.io/soundcombo/

created by David & Leon Dice

## Benutzen

1. Seite auf dem Handy in Safari oder Chrome öffnen. Über „Zum Home-Bildschirm“ lässt sie sich wie eine App installieren.
2. Sound auswählen (Antippen spielt eine Hörprobe) und mit dem Knopf oben rechts zwischen Fußgänger und Radfahrer wechseln.
3. „Los geht's“ antippen und den Standort erlauben.

Der Ton läuft über das Bluetooth-Gerät, das in den Handy-Einstellungen verbunden ist. Das Display muss an bleiben, weil Browser das GPS im Hintergrund anhalten. Die App verhindert deshalb, soweit das Gerät es erlaubt, dass sich der Bildschirm abschaltet.

Standortdaten werden nur auf dem Gerät verarbeitet und nicht gespeichert oder übertragen.

## Entwickeln

```sh
npm install
npm run dev
npm test
npm run build
```

Vite, TypeScript und Web Audio, ohne UI-Framework.

| Datei | Aufgabe |
| --- | --- |
| `src/speed.ts` | GPS-Positionen zu km/h, inklusive Rauschfilter |
| `src/drive.ts` | Modi, virtuelles Getriebe, Drehzahl und Last |
| `src/audio/synth.ts` | Klangsynthese der vier Themes |
| `src/themes.ts` | Namen und Grafiken der Kacheln |

Alle Sounds werden live berechnet, es sind keine Aufnahmen enthalten. Die Themes sind von bekannten Fahrzeugen inspiriert. Es besteht keine Verbindung zu den genannten Herstellern.

Jeder Push auf `main` wird getestet und über GitHub Pages veröffentlicht.
