# Blobfest

Partyspiel für 2 bis 8 Leute. Das Spiel läuft am PC oder Fernseher, die Handys sind die Controller. Niemand muss etwas installieren.

## Starten

Einmalig `npm install`, danach:

```bash
npm start
```

1. Am PC `http://localhost:4321/host` öffnen, mit F11 auf Vollbild.
2. Alle scannen den QR-Code. Handys und PC müssen im selben WLAN sein.
3. In der Lobby können alle schon herumspringen. Ab zwei Leuten Rundenzahl wählen und auf "Turnier starten" klicken.

Ein Turnier hat 4, 6 oder 10 Runden. Action- und Kopfspiele wechseln sich ab, die letzte Runde zählt doppelt.

| Action (Joystick und Stoß) | Kopf (am Handy) |
|---|---|
| Schubsen: als Letztes auf der Matratze bleiben | Bluff-Quiz: falsche Antworten erfinden, echte finden |
| Münzregen: Münzen sammeln und anderen abjagen | Blitzquiz: schnell die richtige Antwort tippen |
| Heiße Bombe: die Bombe rechtzeitig weitergeben | Schätz mal: wer am nächsten dran ist |
| Farbklecks: den Boden in deiner Farbe anmalen | Wer von euch?: mit der Mehrheit stimmen (ab 3 Leuten) |
| Kronenklau: die Krone am längsten halten | Kritzelkunst: zeichnen und das beste Bild wählen (ab 3 Leuten) |

Der Ton kommt vom PC und startet nach dem ersten Klick auf der Seite.

## Handys kommen nicht rein

- Windows-Firewall: Freigaben gelten getrennt für private und öffentliche Netzwerke. Unter "Eine App durch die Windows-Firewall zulassen" muss bei Node.js der Haken bei dem Typ sitzen, den dein aktuelles WLAN hat.
- Zeigt der QR-Code eine falsche Adresse (zum Beispiel durch ein VPN), die richtige vorgeben: `$env:HOST_IP = '192.168.0.10'; npm start`
- Manche Netze (Schule, Hotel, Gäste-WLAN) trennen Geräte voneinander. Dann hilft ein Handy-Hotspot.
- Ist Port 4321 belegt: `$env:PORT = '5000'; npm start`

## Eigene Fragen

Alle Texte liegen in `inhalte/`. Datei ändern und neu starten. Bei einem Tippfehler nennt das Spiel beim Start den kaputten Eintrag.

- `fragen.json`: Bluff-Quiz, mindestens zwei Texte in `falsch`
- `blitz.json`: Blitzquiz, gleich aufgebaut, mindestens drei Texte in `falsch`
- `schaetzen.json`: `frage`, eine Zahl als `antwort` und `einheit` (bei Jahreszahlen leer lassen)
- `wer.json` und `kritzeln.json`: einfache Listen von Texten

```json
{ "frage": "Das Nationaltier von Schottland ist ____.", "antwort": "das Einhorn", "falsch": ["der Dachs", "das Hochlandrind"] }
```

## Entwickeln

`npm test` prüft Regeln und ganze Turniere mit simulierten Handys, `npm run check` die Typen. Die Regeln stehen in `server/game.ts`, `server/arena.ts` und `server/quiz.ts`.
