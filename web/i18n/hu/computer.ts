import { MAC_DRIVER_APP } from "../../../shared/computer-setup.ts";
import type { Messages } from "../en/index.ts";

export const computer: Messages["computer"] = {
  title: "Számítógép irányítása",
  intro:
    "Az ágensek látják az ezen a gépen megnyitott alkalmazásokat, és a háttérben kattintanak és gépelnek bennük. Minden beszélgetésben alkalmazásonként egyszer kérnek engedélyt. A sandboxban vagy szobában dolgozó ágensek nem kapják meg.",
  unsupported: "Ehhez a rendszerhez nincs cua-driver, ezért az ágensek nem irányíthatják ezt a gépet.",
  setUp: (megabytes) => `Beállítás (${megabytes} MB letöltése)`,
  tryAgain: "Újra",
  about: "A nyílt forráskódú cua-drivert tölti le. Használati adatot nem küld, és magától nem frissül.",
  settingUp: "A számítógép irányításának beállítása",
  downloading: (done, total) => `Letöltés: ${done} / ${total} MB`,
  cancel: "Mégse",
  grantsTitle: "Engedélyek a macOS-ben",
  grants: { accessibility: "Kisegítő lehetőségek", screenRecording: "Képernyőfelvétel" },
  grantsFor: { accessibility: "kattintáshoz és gépeléshez", screenRecording: "hogy lássa az ablakokat" },
  given: "Megvan",
  missing: "Hiányzik",
  openSystemSettings: "Megnyitás a Rendszerbeállításokban",
  openSystemSettingsFor: (grant) => `${grant} megnyitása a Rendszerbeállításokban`,
  addByHand: "Nyisd meg a listát a fenti gombbal, és kattints a + gombra. A macOS magától nem kérdez rá, ezért neked kell hozzáadnod.",
  chooseDriver: `Válaszd ki a ${MAC_DRIVER_APP} alkalmazást.`,
  showDriver: "Megmutatás a Finderben",
  turnOnDriver: `Nyisd meg a listát a fenti gombbal, és kapcsold be a ${MAC_DRIVER_APP} alkalmazást. Ha nincs a listában, add hozzá a + gombbal.`,
  movesOn: "Amint mindkét engedély megvan, ez az oldal magától továbblép.",
  allow: "Az ágensek irányíthatják ezt a gépet",
  states: { ready: "Kész", checking: "Ellenőrzés…", off: "Kikapcsolva", problem: "Nem működik" },
  caution:
    "Az engedélykérés a tévedésektől véd, nem biztonsági határ: amíg ez be van állítva, a sandbox nélkül futó ágens a shellből a Mirador kérdése nélkül is elérheti.",
  remove: "Eltávolítás",
  confirmRemove: "Eltávolítod?",
  confirmRemoveHint: "Az eltávolításhoz kattints még egyszer",
  removeHint: "Törli a letöltött programot.",
  removeHintMac: "Törli a letöltött programot. A macOS-ben adott engedélyt a Rendszerbeállításokban vonhatod vissza.",
  card: {
    control: (app) => `${app} irányítása`,
    controlHint: "Az ágens látja az alkalmazás ablakait, és a háttérben kattint és gépel bennük. Közben te más alkalmazásban dolgozhatsz.",
    reach: {
      terminal: "Ez egy terminál, így az ágens bármilyen parancsot futtathat benne.",
      browser: "Ez egy böngésző, így az ágens azokat az oldalakat is használhatja, ahol be vagy jelentkezve.",
    },
    foreground: (app) => `${app} előtérbe hozása`,
    foregroundHint: "Ez a háttérben nem megy. Az ágens a te egeredet és billentyűzetedet használja, és az alkalmazás előre kerül.",
    options: {
      conversation: "Engedélyezés ebben a beszélgetésben",
      turn: "Engedélyezés a kör végéig",
      once: "Engedélyezés csak most",
      deny: "Elutasítás",
    },
  },
  yolo: "Gép-YOLO",
};
