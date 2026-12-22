# SoundCombo

Web-App, die dein Tempo per GPS und Bewegungssensor misst und daraus Motorsound macht, für Radfahrer (bis 25 km/h) und Fußgänger oder Läufer (bis 13 km/h).

**Live:** https://deisling22.github.io/soundcombo/

created by David & Leon Dice

## Benutzen

1. Seite auf dem Handy in Safari oder Chrome öffnen. Über „Zum Home-Bildschirm“ lässt sie sich wie eine App installieren.
2. Sound auswählen (Antippen spielt eine Hörprobe) und mit dem Knopf oben rechts zwischen Fußgänger und Radfahrer wechseln.
3. „Los geht's“ antippen und Standort und Bewegungssensor erlauben.

Als Fußgänger erkennt die App deine Schritte und reagiert dadurch nach wenigen Schritten. GPS korrigiert dabei laufend die Schrittlänge. Auf dem Fahrrad kommt das Tempo vom GPS, der Bewegungssensor erkennt den Stillstand. Ohne Bewegungssensor läuft alles über GPS.

Der Ton läuft über das Bluetooth-Gerät, das in den Handy-Einstellungen verbunden ist. Das Display muss an bleiben, weil Browser das GPS im Hintergrund anhalten. Die App verhindert deshalb, soweit das Gerät es erlaubt, dass sich der Bildschirm abschaltet.

Falls ein Berechtigungsdialog oder eine andere App den Ton unterbricht, auf „Ton aktivieren“ tippen, sobald der Knopf erscheint.

Standort- und Bewegungsdaten werden nur auf dem Gerät verarbeitet und nicht übertragen. Gespeichert wird nur ein Korrekturwert für die Schrittlänge, im Browser.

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
| `src/motion.ts` | Schritterkennung und Abgleich mit dem GPS |
| `src/drive.ts` | Modi, virtuelles Getriebe, Drehzahl und Last |
| `src/audio/voices.ts` | Macht aus den Aufnahmen den Sound zum aktuellen Tempo |
| `src/audio/synth.ts` | Themenwechsel und Blenden |
| `src/themes.ts` | Namen und Grafiken der Kacheln |
| `scripts/build-sounds.mjs` | Erzeugt `public/sounds` und `src/audio/sounds.json` aus den Rohaufnahmen |

Die Rohaufnahmen liegen nicht im Repository. `build-sounds.mjs` erwartet sie als WAV-Dateien in `aufnahmen/work` und wird nur gebraucht, wenn sich die Klangdateien ändern sollen.

## Aufnahmen

Alle Aufnahmen wurden geschnitten, in der Lautstärke angeglichen und werden in der App je nach Tempo verändert abgespielt.

| Sound | Quelle | Lizenz |
| --- | --- | --- |
| Lambo | [Lamborghini Aventador SV - engine and exhaust sound](https://commons.wikimedia.org/wiki/File:Lamborghini_Aventador_SV_-_engine_and_exhaust_sound_(YouTube_rhVwG9PpGgQ).opus) von Chester Ng | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/deed.de) |
| Eres6, Auspuffknaller | [Freesound 505321](https://freesound.org/s/505321/) von marcelweiss | CC0 |
| Posche Geteh3 Eres | [Freesound 55727](https://freesound.org/s/55727/) (Porsche 911) von mharo | CC0 |
| Volt Roadster | [Freesound 761685](https://freesound.org/s/761685/) von justVova | CC0 |
| Furz Turbo | Freesound [555418](https://freesound.org/s/555418/) (kuchtaa), [465486](https://freesound.org/s/465486/) (shaundoogan), [183551](https://freesound.org/s/183551/) (Zott820), [685269](https://freesound.org/s/685269/) (prousername), [381948](https://freesound.org/s/381948/) (maker666), [405902](https://freesound.org/s/405902/) und [405870](https://freesound.org/s/405870/) (SoundGod77) | CC0 |

Die Themes sind von bekannten Fahrzeugen inspiriert. Es besteht keine Verbindung zu den genannten Herstellern.

Jeder Push auf `main` wird getestet und über GitHub Pages veröffentlicht.
