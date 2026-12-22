import { MAC_DRIVER_APP } from "../../../shared/computer-setup.ts";
import type { Messages } from "../en/index.ts";

export const computer: Messages["computer"] = {
  title: "Computersteuerung",
  intro:
    "Agenten sehen die auf diesem Computer geöffneten Apps und klicken und tippen darin im Hintergrund. In jeder Unterhaltung fragen sie dich einmal pro App. Agenten, die in einer Sandbox oder einem Raum arbeiten, bekommen das nicht.",
  unsupported: "Für dieses System gibt es keine Version von cua-driver, daher können Agenten diesen Computer nicht steuern.",
  setUp: (megabytes) => `Einrichten (lädt ${megabytes} MB herunter)`,
  tryAgain: "Erneut versuchen",
  about: "Lädt cua-driver herunter, ein Open-Source-Programm. Es sendet keine Nutzungsdaten und aktualisiert sich nicht von selbst.",
  settingUp: "Computersteuerung wird eingerichtet",
  downloading: (done, total) => `Wird heruntergeladen: ${done} von ${total} MB`,
  cancel: "Abbrechen",
  grantsTitle: "Berechtigungen in macOS",
  grants: { accessibility: "Bedienungshilfen", screenRecording: "Bildschirmaufnahme" },
  grantsFor: { accessibility: "zum Klicken und Tippen", screenRecording: "um die Fenster zu sehen" },
  given: "Erlaubt",
  missing: "Fehlt",
  openSystemSettings: "In den Systemeinstellungen öffnen",
  openSystemSettingsFor: (grant) => `${grant} in den Systemeinstellungen öffnen`,
  addByHand: "Öffne die Liste mit der Schaltfläche oben und klicke auf +. macOS fragt nicht von selbst, deshalb fügst du es hinzu.",
  chooseDriver: `Wähle die App ${MAC_DRIVER_APP}.`,
  showDriver: "Im Finder zeigen",
  turnOnDriver: `Öffne die Liste mit der Schaltfläche oben und schalte ${MAC_DRIVER_APP} ein. Fehlt es in der Liste, füge es mit + hinzu.`,
  movesOn: "Sobald beides erlaubt ist, geht es auf dieser Seite von selbst weiter.",
  allow: "Agenten dürfen diesen Computer steuern",
  states: { ready: "Bereit", checking: "Wird geprüft…", off: "Aus", problem: "Funktioniert nicht" },
  caution:
    "Die Nachfrage schützt vor Fehlern, ist aber keine Sicherheitsgrenze: Solange das eingerichtet ist, kann ein Agent außerhalb einer Sandbox es auch aus seiner Shell nutzen, ohne dass Mirador dich fragt.",
  remove: "Entfernen",
  confirmRemove: "Entfernen?",
  confirmRemoveHint: "Zum Entfernen noch einmal klicken",
  removeHint: "Löscht das heruntergeladene Programm.",
  removeHintMac: "Löscht das heruntergeladene Programm. Was du ihm in macOS erlaubt hast, nimmst du in den Systemeinstellungen zurück.",
  card: {
    control: (app) => `${app} steuern`,
    controlHint: "Der Agent sieht die Fenster der App und klickt und tippt darin im Hintergrund. Du kannst währenddessen in anderen Apps arbeiten.",
    reach: {
      terminal: "Das ist ein Terminal, der Agent kann darin also jeden Befehl ausführen.",
      browser: "Das ist ein Browser, der Agent kann also die Websites nutzen, bei denen du angemeldet bist.",
    },
    foreground: (app) => `${app} in den Vordergrund holen`,
    foregroundHint: "Das geht nicht im Hintergrund. Der Agent benutzt deine Maus und Tastatur, und die App kommt nach vorn.",
    options: {
      conversation: "In dieser Unterhaltung erlauben",
      turn: "Bis zum Ende dieser Runde erlauben",
      once: "Einmal erlauben",
      deny: "Ablehnen",
    },
  },
  yolo: "Computer-YOLO",
};
