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
        if (german[text])
          node.textContent = original.replace(
            text,
            currentLanguage === "de" ? german[text] : text,
          );
      }
    }
    const isStudio = document.body.classList.contains("hb-studio-mode");
    enter.textContent =
      currentLanguage === "de"
        ? isStudio
          ? "← Produktstart"
          : "Studio öffnen →"
        : isStudio
          ? "← Product home"
          : "Open Studio →";
    language.setAttribute(
      "aria-label",
      currentLanguage === "de"
        ? "Sprache der Oberfläche"
        : "Interface language",
    );
    theme.setAttribute(
      "aria-label",
      currentLanguage === "de"
        ? currentTheme === "dark"
          ? "Helles Design einschalten"
          : "Dunkles Design einschalten"
        : currentTheme === "dark"
          ? "Switch to light theme"
          : "Switch to dark theme",
    );
    theme.title = theme.getAttribute("aria-label");
    preferencesOpener.textContent = currentLanguage.toUpperCase() + " ◐";
    preferencesOpener.setAttribute(
      "aria-label",
      currentLanguage === "de"
        ? "Sprache und Darstellung"
        : "Language and appearance",
    );
    preferencesDialog.setAttribute(
      "aria-label",
      preferencesOpener.getAttribute("aria-label"),
    );
    preferencesClose.textContent =
      currentLanguage === "de" ? "Schließen" : "Close";
  }
  currentLanguage =
    readPreference("hb-eplan-language", "en") === "de" ? "de" : "en";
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
