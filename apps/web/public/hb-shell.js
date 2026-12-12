/* Local company chrome; native product state and commands remain independent. */
(() => {
  if (window.parent !== window || document.getElementById("hb-company-header"))
    return;
  const script = document.currentScript;
  const root = new URL("../", script.src);
  const assetRoot = new URL(".", script.src);
  const company = "https://hephzibahbehulah.com";
  const brands = [
    ["⚡", "Elektroniker"],
    ["📈", "Trading"],
    ["🤖", "AI"],
    ["✝️", "Evangelist"],
    ["🏛️", "Politics"],
  ];
  const links = [
    ["About", company + "/about", "ⓘ"],
    ["GitHub", "https://github.com/HephzibahBehulah", "GH"],
    ["Contact", company + "/contact", "✉"],
    ["Website", company + "/", "↗"],
    ["Facebook", "https://www.facebook.com/Hephzibahbehulah/", "f"],
    ["X", "https://x.com/HephzibaBehulah", "𝕏"],
    ["Instagram", "https://www.instagram.com/hephzibahbehulah/", "IG"],
    ["TikTok", "https://www.tiktok.com/@hephzibahbhehulah", "♪"],
    ["LinkedIn", "https://www.linkedin.com/in/isaacoluwoleadigun/", "in"],
  ];
  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    return e;
  };
  function brandNav() {
    const nav = make("nav", "hb-brand-links");
    nav.setAttribute("aria-label", "Hephzibah Behulah brands");
    for (const [icon, name] of brands) {
      const a = make("a", "hb-brand-link");
      a.href = company + "/products?brand=" + name;
      a.title = name;
      a.setAttribute("aria-label", name);
      const mark = make("span", "hb-brand-icon", icon);
      mark.setAttribute("aria-hidden", "true");
      a.append(mark, make("span", "hb-brand-label", name));
      nav.append(a);
    }
    return nav;
  }
  const header = make("header", "hb-company-bar");
  header.id = "hb-company-header";
  const identity = make("a", "hb-company-identity");
  identity.href = company + "/";
  identity.title = "Hephzibah Behulah home";
  identity.setAttribute("aria-label", "Hephzibah Behulah home");
  const logo = document.createElement("img");
  logo.src = new URL("hb-official.jpg", assetRoot);
  logo.alt = "Hephzibah Behulah";
  logo.width = 68;
  logo.height = 40;
  identity.append(logo, make("span", "hb-company-name", "HEPHZIBAH BEHULAH"));
  const enter = make("a", "hb-studio-link", "Open Studio →");
  enter.href = new URL("#studio", root);
  enter.setAttribute("aria-label", "Open AdigunEplanAI Studio");
  const preferences = make("div", "hb-view-preferences");
  const language = make("select", "hb-language");
  language.setAttribute("aria-label", "Interface language");
  for (const [value, label] of [
    ["en", "English"],
    ["de", "Deutsch"],
    ["yo", "Yorùbá"],
    ["pcm", "Nigerian Pidgin"],
  ]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;
    language.append(option);
  }
  const theme = make("button", "hb-theme", "☀");
  theme.type = "button";
  preferences.append(language, theme);
  const preferencesOpener = make("button", "hb-preferences-opener", "EN ◐");
  preferencesOpener.type = "button";
  preferencesOpener.hidden = true;
  preferencesOpener.setAttribute("aria-haspopup", "dialog");
  preferencesOpener.setAttribute("aria-controls", "hb-interface-preferences");
  const preferencesDialog = document.createElement("dialog");
  preferencesDialog.id = "hb-interface-preferences";
  preferencesDialog.addEventListener("keydown", (event) =>
    event.stopPropagation(),
  );
  preferencesDialog.setAttribute("aria-label", "Language and appearance");
  const preferencesClose = make("button", "hb-preferences-close", "Close");
  preferencesClose.type = "button";
  preferencesClose.addEventListener("click", () => preferencesDialog.close());
  preferencesDialog.append(preferencesClose);
  preferencesOpener.addEventListener("click", () =>
    preferencesDialog.showModal(),
  );
  preferencesDialog.addEventListener("close", () => preferencesOpener.focus());
  header.append(identity, brandNav(), preferences, preferencesOpener, enter);
  const footer = make("footer", "hb-company-footer");
  footer.id = "hb-company-footer";
  const footerIdentity = make("a", "hb-footer-identity", "HB · ADIGUNEPLANAI");
  footerIdentity.href = company + "/";
  footer.append(footerIdentity, brandNav());
  const socials = make("nav", "hb-social-links");
  socials.setAttribute("aria-label", "Company contact and social links");
  for (const [label, href, icon] of links) {
    const a = make("a", "hb-social-link");
    a.href = href;
    a.title = label;
    a.setAttribute("aria-label", label);
    const mark = make("span", "hb-social-icon", icon);
    mark.setAttribute("aria-hidden", "true");
    a.append(mark, make("span", "hb-social-label", label));
    socials.append(a);
  }
  footer.append(socials);
  document.body.prepend(header);
  document.body.append(footer, preferencesDialog);
  const compactPreferences = matchMedia("(max-width: 650px)");
  function placePreferences() {
    const compact =
      compactPreferences.matches &&
      document.body.classList.contains("hb-studio-mode");
    preferencesOpener.hidden = !compact;
    if (compact) preferencesDialog.append(preferences);
    else {
      if (preferencesDialog.open) preferencesDialog.close();
      header.insertBefore(preferences, preferencesOpener);
    }
  }
  compactPreferences.addEventListener("change", () => {
    placePreferences();
    resizeNativeWorkspace();
  });
  const german = {
    Close: "Schließen",
    "Open Studio →": "Studio öffnen →",
    "← Product home": "← Produktstart",
    "Draw it. Wire it. Make it editable.":
      "Zeichnen. Verdrahten. Weiterbearbeiten.",
    "Build electrical schematics, cabinet layouts and building plans in a browser. Place real parts, connect terminals and take your drawings and schedules with you.":
      "Erstelle Stromlaufpläne, Schaltschranklayouts und Gebäudepläne im Browser. Platziere Bauteile, verbinde Anschlüsse und exportiere Zeichnungen und Listen.",
    "Launch Studio": "Studio starten",
    "Actual native Studio · editable indicator wiring project":
      "Original-Studio · bearbeitbare Meldeleuchte",
    Drawing: "Zeichnen",
    Wiring: "Verdrahten",
    Examples: "Beispiele",
    "Draw in model space": "Im Modellbereich zeichnen",
    "Use the grid, rulers and coordinates to place parts. Pan or zoom while you work, then turn on the print frame when you need a sheet.":
      "Platziere Bauteile mit Raster, Linealen und Koordinaten. Verschiebe und vergrößere die Ansicht. Blende den Druckrahmen ein, wenn du ein Blatt benötigst.",
    "Open a blank workspace →": "Leeren Arbeitsbereich öffnen →",
    "Wires follow terminals": "Leitungen folgen den Anschlüssen",
    "The editor stores the terminal at each end. Move or rotate a part and its wires follow. Electrical Checks shows open ends and unconnected terminals.":
      "Der Editor speichert beide Anschlussenden. Beim Verschieben oder Drehen folgen die Leitungen dem Bauteil. Die elektrische Prüfung zeigt offene Enden und unverbundene Anschlüsse.",
    "Try the indicator preset →": "Meldeleuchten-Beispiel testen →",
    "Start with an editable example":
      "Mit einem bearbeitbaren Beispiel starten",
    "Open a project preset, select a part to edit it in Properties, and open More tools when space is tight. Save a local project file to keep your changes.":
      "Öffne eine Projektvorlage und bearbeite Bauteile in den Eigenschaften. Bei wenig Platz findest du weitere Werkzeuge im Menü. Speichere Änderungen als lokale Projektdatei.",
    "Explore the pump starter preset →": "Pumpenstarter-Beispiel öffnen →",
    "← Back to Overview": "← Zur Übersicht",
    Electrical: "Elektrotechnik",
    Automation: "Automatisierung",
    "Panel Design": "Schaltschrank",
    "EPLAN-Style": "EPLAN-Stil",
    "IEC / DIN / US Standards": "IEC / DIN / US-Normen",
    Commands: "Befehle suchen",
    Account: "Konto",
    About: "Über uns",
    Contact: "Kontakt",
    Website: "Webseite",
  };
  Object.assign(german, {
    File: "Datei",
    Edit: "Bearbeiten",
    View: "Ansicht",
    Insert: "Einfügen",
    Tools: "Werkzeuge",
    Projects: "Projekte",
    Help: "Hilfe",
    Save: "Speichern",
    Open: "Öffnen",
    New: "Neu",
    Settings: "Einstellungen",
    "More tools": "Weitere Werkzeuge",
    Fit: "Einpassen",
    Select: "Auswählen",
    "Interface language": "Sprache der Oberfläche",
    "Language and appearance": "Sprache und Darstellung",
    "Switch to light theme": "Helles Design einschalten",
    "Switch to dark theme": "Dunkles Design einschalten",
  });
  const dictionaries = {
    de: german,
    yo: {
      Close: "Pa á dé",
      "Open Studio →": "Ṣí Studio →",
      "← Product home": "← Ojú ìbẹ̀rẹ̀",
      "Draw it. Wire it. Make it editable.": "Yà á. So okun rẹ̀. Tún un ṣe.",
      "Build electrical schematics, cabinet layouts and building plans in a browser. Place real parts, connect terminals and take your drawings and schedules with you.":
        "Ṣẹ̀dá àwòrán iyíká iná, ètò àpótí ẹ̀rọ àti ètò ilé nínú aṣàwákiri. Gbé àwọn ẹ̀yà sípò, so àwọn ebute pọ̀, kí o sì gba àwòrán àti àtòjọ rẹ jáde.",
      "Launch Studio": "Bẹ̀rẹ̀ Studio",
      "Actual native Studio · editable indicator wiring project":
        "Studio gidi · iṣẹ́ ìsopọ̀ iná àmì tí o lè tún ṣe",
      Drawing: "Yíyà",
      Wiring: "Ìsopọ̀ okun",
      Examples: "Àpẹẹrẹ",
      "Draw in model space": "Yà ní àyè àwòṣe",
      "Use the grid, rulers and coordinates to place parts. Pan or zoom while you work, then turn on the print frame when you need a sheet.":
        "Lo àwọ̀n, òṣùwọ̀n àti ipò láti gbé àwọn ẹ̀yà sípò. Gbé àwòrán lọ tàbí sun un mọ́ra bí o ṣe ń ṣiṣẹ́; fi férémù ìtẹ̀wé hàn nígbà tí o bá nílò ewé.",
      "Open a blank workspace →": "Ṣí àyè iṣẹ́ òfo →",
      "Wires follow terminals": "Okun ń tẹ̀lé àwọn ebute",
      "The editor stores the terminal at each end. Move or rotate a part and its wires follow. Electrical Checks shows open ends and unconnected terminals.":
        "Olóòtú ń tọ́jú ebute tó wà ní ìpẹ̀kun méjèèjì. Gbé tàbí yí ẹ̀yà kan; okun rẹ̀ yóò tẹ̀lé e. Àyẹ̀wò iná ń fi ìpẹ̀kun ṣíṣí àti ebute tí a kò so hàn.",
      "Try the indicator preset →": "Gbìyànjú àpẹẹrẹ iná àmì →",
      "Start with an editable example": "Bẹ̀rẹ̀ pẹ̀lú àpẹẹrẹ tí o lè tún ṣe",
      "Open a project preset, select a part to edit it in Properties, and open More tools when space is tight. Save a local project file to keep your changes.":
        "Ṣí àpẹẹrẹ iṣẹ́, yan ẹ̀yà kan kí o tún un ṣe ní Properties. Ṣí More tools bí àyè bá kéré. Fi fáìlì iṣẹ́ pamọ́ sórí ẹ̀rọ rẹ láti tọ́jú àtúnṣe rẹ.",
      "Explore the pump starter preset →": "Ṣàwárí àpẹẹrẹ ìbẹ̀rẹ̀ pọọmu →",
      "← Back to Overview": "← Padà sí àkótán",
      Electrical: "Ìmọ̀ iná",
      Automation: "Ìṣàkóso aládàáṣiṣẹ́",
      "Panel Design": "Àpẹrẹ àpótí ẹ̀rọ",
      "EPLAN-Style": "Àṣà EPLAN",
      "IEC / DIN / US Standards": "Ìlànà IEC / DIN / US",
      Commands: "Wá àṣẹ",
      Account: "Àkọọ́lẹ̀",
      About: "Nípa wa",
      Contact: "Kan sí wa",
      Website: "Ojúlé wẹ́ẹ̀bù",
      File: "Fáìlì",
      Edit: "Àtúnṣe",
      View: "Ìwò",
      Insert: "Fi kún un",
      Tools: "Irinṣẹ́",
      Projects: "Àwọn iṣẹ́",
      Help: "Ìrànlọ́wọ́",
      Save: "Fi pamọ́",
      Open: "Ṣí",
      New: "Tuntun",
      Settings: "Ètò",
      "More tools": "Irinṣẹ́ míì",
      Fit: "Bá àyè mu",
      Select: "Yàn",
      "Interface language": "Èdè ojú iṣẹ́",
      "Language and appearance": "Èdè àti ìrísí",
      "Switch to light theme": "Lo àwọ̀ ìmọ́lẹ̀",
      "Switch to dark theme": "Lo àwọ̀ òkùnkùn",
    },
    pcm: {
      Close: "Close am",
      "Open Studio →": "Enter Studio →",
      "← Product home": "← Product front page",
      "Draw it. Wire it. Make it editable.":
        "Draw am. Connect wire. Change am as you need.",
      "Build electrical schematics, cabinet layouts and building plans in a browser. Place real parts, connect terminals and take your drawings and schedules with you.":
        "Use your browser draw electrical circuits, cabinet layouts and building plans. Put real parts for place, join their terminals, then download your drawings and lists.",
      "Launch Studio": "Enter Studio",
      "Actual native Studio · editable indicator wiring project":
        "Real Studio · indicator wiring project wey you fit edit",
      Drawing: "Draw am",
      Wiring: "Connect wire",
      Examples: "Try examples",
      "Draw in model space": "Draw inside model space",
      "Use the grid, rulers and coordinates to place parts. Pan or zoom while you work, then turn on the print frame when you need a sheet.":
        "Use grid, ruler and coordinates put parts for place. Move the view or zoom as you work. Show print frame when you need sheet.",
      "Open a blank workspace →": "Open empty workspace →",
      "Wires follow terminals": "Wire dey follow terminal",
      "The editor stores the terminal at each end. Move or rotate a part and its wires follow. Electrical Checks shows open ends and unconnected terminals.":
        "The editor dey remember terminal for both ends. Move or turn one part and the wire go follow am. Electrical Checks dey show open ends and terminals wey never connect.",
      "Try the indicator preset →": "Try the indicator example →",
      "Start with an editable example": "Start with example wey you fit change",
      "Open a project preset, select a part to edit it in Properties, and open More tools when space is tight. Save a local project file to keep your changes.":
        "Open project example, choose one part and change am for Properties. Open More tools when space small. Save project file for your device so your changes go remain.",
      "Explore the pump starter preset →": "Try the pump starter example →",
      "← Back to Overview": "← Back to main view",
      Electrical: "Electrical work",
      Automation: "Automatic control",
      "Panel Design": "Panel design",
      "EPLAN-Style": "EPLAN style",
      "IEC / DIN / US Standards": "IEC / DIN / US standards",
      Commands: "Find command",
      Account: "Your account",
      About: "About us",
      Contact: "Reach us",
      Website: "Our website",
      File: "Your file",
      Edit: "Change am",
      View: "See view",
      Insert: "Add am",
      Tools: "Work tools",
      Projects: "Your projects",
      Help: "Get help",
      Save: "Save am",
      Open: "Open am",
      New: "Start new",
      Settings: "Set am",
      "More tools": "More work tools",
      Fit: "Fit for view",
      Select: "Choose am",
      "Interface language": "Language for this page",
      "Language and appearance": "Language and how e look",
      "Switch to light theme": "Use light colour",
      "Switch to dark theme": "Use dark colour",
    },
  };
  const translate = (text) => dictionaries[currentLanguage]?.[text] ?? text;
  const originalText = new WeakMap();
  let currentLanguage = "en";
  let currentTheme = "dark";
  function readPreference(key, fallback) {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }
  function savePreference(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* The controls still work if storage is unavailable. */
    }
  }
  function translateInterface() {
    document.documentElement.lang = currentLanguage;
    for (const scope of [
      header,
      footer,
      document.querySelector("#studioOverview"),
      document.querySelector("#app > .topbar"),
    ]) {
      if (!scope) continue;
      const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement?.closest("select, input, textarea, kbd"))
          continue;
        const original = originalText.get(node) ?? node.textContent;
        originalText.set(node, original);
        const text = original.trim();
        if (Object.values(dictionaries).some((dictionary) => dictionary[text]))
          node.textContent = original.replace(text, translate(text));
      }
    }
    const isStudio = document.body.classList.contains("hb-studio-mode");
    enter.textContent = translate(
      isStudio ? "← Product home" : "Open Studio →",
    );
    language.setAttribute("aria-label", translate("Interface language"));
    theme.setAttribute(
      "aria-label",
      translate(
        currentTheme === "dark"
          ? "Switch to light theme"
          : "Switch to dark theme",
      ),
    );
    theme.title = theme.getAttribute("aria-label");
    preferencesOpener.textContent = currentLanguage.toUpperCase() + " ◐";
    preferencesOpener.setAttribute(
      "aria-label",
      translate("Language and appearance"),
    );
    preferencesDialog.setAttribute(
      "aria-label",
      preferencesOpener.getAttribute("aria-label"),
    );
    preferencesClose.textContent = translate("Close");
  }
  const savedLanguage = readPreference("hb-eplan-language", "en");
  currentLanguage = ["en", "de", "yo", "pcm"].includes(savedLanguage)
    ? savedLanguage
    : "en";
  currentTheme =
    readPreference("hb-eplan-theme", "dark") === "light" ? "light" : "dark";
  language.value = currentLanguage;
  function applyTheme() {
    document.documentElement.dataset.hbTheme = currentTheme;
    theme.textContent = currentTheme === "dark" ? "☀" : "☾";
    theme.setAttribute("aria-pressed", String(currentTheme === "light"));
    translateInterface();
  }
  language.addEventListener("change", () => {
    currentLanguage = language.value;
    savePreference("hb-eplan-language", currentLanguage);
    translateInterface();
  });
  theme.addEventListener("click", () => {
    currentTheme = currentTheme === "dark" ? "light" : "dark";
    savePreference("hb-eplan-theme", currentTheme);
    applyTheme();
  });
  applyTheme();
  let nativeResizeFrame;
  function resizeNativeWorkspace() {
    cancelAnimationFrame(nativeResizeFrame);
    nativeResizeFrame = requestAnimationFrame(() => {
      if (
        document.body.classList.contains("hb-studio-mode") &&
        document.getElementById("app")?.offsetWidth
      )
        window.dispatchEvent(new Event("resize"));
    });
  }
  function route() {
    const studio =
      document.body.dataset.hbDirect === "true" ||
      /^#studio(?:\/|$)/.test(location.hash);
    document.body.classList.toggle("hb-studio-mode", studio);
    enter.textContent = studio ? "← Product home" : "Open Studio →";
    enter.setAttribute(
      "aria-label",
      studio ? "Return to product landing" : "Open AdigunEplanAI Studio",
    );
    placePreferences();
    translateInterface();
    resizeNativeWorkspace();
    enter.href = studio
      ? document.body.dataset.hbDirect === "true"
        ? new URL(".", root)
        : "#"
      : "#studio";
  }
  const observer = new ResizeObserver(() => {
    resizeNativeWorkspace();
    document.documentElement.style.setProperty(
      "--hb-header-height",
      header.offsetHeight + "px",
    );
    document.documentElement.style.setProperty(
      "--hb-footer-height",
      footer.offsetHeight + "px",
    );
  });
  observer.observe(header);
  observer.observe(footer);
  window.addEventListener("hashchange", route);
  window.addEventListener("popstate", route);
  new MutationObserver(route).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-studio", "data-route"],
  });
  route();
})();
