/* global window, document, URL, URLSearchParams, location, localStorage, Image, Blob, setTimeout, matchMedia */
/* Product-local presentation and bounded actual CAD lesson; no project/auth substitution. */
(() => {
  "use strict";
  if (
    new URLSearchParams(location.search).get("cinema") !== "1" &&
    !(
      document.documentElement.dataset.cinematicPreview === "true" &&
      new URLSearchParams(location.search).get("cinema") !== "0"
    )
  )
    return;
  const asset = new URL(".", document.currentScript.src),
    root = document.querySelector("#studioOverview");
  document.documentElement.setAttribute("data-cinematic", "");
  const C = {
    en: {
      actions: "Product actions",
      enter: "Open native Studio",
      learn: "Native terminal and wire study",
      guide: "Existing workflow guide",
      search: "Find a task",
      motion: "Play / pause background",
      close: "Close",
      move: "Move R2",
      rotate: "Rotate R2 90°",
      reset: "Reset study",
      save: "Download native project",
      task: "Move or rotate R2. Its terminal-bound wire must follow. These are isolated native CAD objects, drawn by this product’s actual renderer. Compare the real endpoint coordinates below, then download the native project.",
      limit:
        "A bounded native drafting/wiring study, not a full editor or a circuit-physics/manufacturer certification. The original Studio keeps its account rules and empty startup.",
      indicator: "Indicator wiring preset",
      pump: "Pump starter project preset",
      blank: "Empty native Studio",
      result: "Wire end / native terminal",
      language: "Learning language",
    },
    de: {
      actions: "Produktaktionen",
      enter: "Natives Studio öffnen",
      learn: "Native Klemmen- und Drahtstudie",
      guide: "Vorhandene Arbeitsanleitung",
      search: "Aufgabe suchen",
      motion: "Hintergrund starten / pausieren",
      close: "Schließen",
      move: "R2 bewegen",
      rotate: "R2 um90° drehen",
      reset: "Studie zurücksetzen",
      save: "Natives Projekt herunterladen",
      task: "R2 bewegen oder drehen. Der mit der Klemme verbundene Draht muss folgen. Dies sind getrennte native CAD-Objekte, mit dem echten Renderer dieses Produkts gezeichnet. Reale Endpunktkoordinaten vergleichen und das native Projekt herunterladen.",
      limit:
        "Begrenzte native Zeichen-/Verdrahtungsstudie, kein vollständiger Editor und keine Physik-/Herstellerzertifizierung. Die Kontoregeln und der leere Studiostart bleiben erhalten.",
      indicator: "Anzeige-Verdrahtungsvorlage",
      pump: "Pumpenstarter-Projektvorlage",
      blank: "Leeres natives Studio",
      result: "Drahtende / native Klemme",
      language: "Lernsprache",
    },
    yo: {
      actions: "Àwọn iṣẹ́ ọja",
      enter: "Ṣí Studio gidi",
      learn: "Ìdánwò terminal àti wire gidi",
      guide: "Ìtọ́sọ́nà iṣẹ́ tó wà",
      search: "Wá iṣẹ́ kan",
      motion: "Ṣeré / dá abẹ́lẹ̀ dúró",
      close: "Pa",
      move: "Gbé R2",
      rotate: "Yí R2 sí90°",
      reset: "Tún ìdánwò bẹ̀rẹ̀",
      save: "Gba project gidi",
      task: "Gbé R2 tàbí yí i. Wire tí a so mọ́ terminal rẹ gbọ́dọ̀ tẹ̀lé. Àwọn CAD object gidi tó yà sọ́tọ̀ ni; renderer ọja yìí gidi ló yà wọ́n. Fi coordinate terminal gidi wé ara wọn kí o sì gba project gidi.",
      limit:
        "Ìdánwò yíya/wiring gidi tó ní ààlà ni; kì í ṣe editor kíkún tàbí ìjẹ́rìí physics/manufacturer. Àwọn òfin àkọọ́lẹ̀ àti ìbẹ̀rẹ̀ Studio aláìsí project kò yí padà.",
      indicator: "Àpẹẹrẹ indicator wiring",
      pump: "Àpẹẹrẹ project pump starter",
      blank: "Studio gidi aláìsí project",
      result: "Òpin wire / terminal gidi",
      language: "Èdè ẹ̀kọ́",
    },
    pcm: {
      actions: "Product actions",
      enter: "Open real Studio",
      learn: "Real terminal and wire study",
      guide: "Original workflow guide",
      search: "Find one task",
      motion: "Play / pause background",
      close: "Close am",
      move: "Move R2",
      rotate: "Turn R2 by90°",
      reset: "Reset study",
      save: "Download real project",
      task: "Move R2 or turn am. Wire wey join the terminal must follow am. Na separate real CAD objects, and this product own renderer dey draw them. Compare real endpoint coordinates below, then download native project.",
      limit:
        "Na bounded real drawing/wiring study, no be full editor or physics/manufacturer certificate. Original Studio account rules and empty startup still dey work.",
      indicator: "Indicator wiring preset",
      pump: "Pump starter project preset",
      blank: "Empty real Studio",
      result: "Wire end / real terminal",
      language: "Learning language",
    },
  };
  let language = "en";
  try {
    const l = localStorage.getItem("adiguneplanai-cinema-language");
    if (Object.hasOwn(C, l)) language = l;
  } catch {
    /* Storage may be disabled; keep in-memory preferences. */
  }
  const t = () => C[language];
  const background = document.createElement("video");
  background.id = "cinema-background";
  let scene = "city";
  try {
    const saved = localStorage.getItem("adiguneplanai-cinema-scene");
    if (["automation", "carving", "city"].includes(saved)) scene = saved;
  } catch {
    /* Optional scene preference only. */
  }
  function loadScene() {
    const playing = !background.paused;
    background.pause();
    const stem =
      scene === "city"
        ? "chicago-aerial"
        : scene === "carving"
          ? "automation-carving"
          : "automation-pick-place";
    background.replaceChildren();
    for (const [extension, type] of scene === "city"
      ? [
          ["mp4", 'video/mp4; codecs="avc1.640028"'],
          ["webm", "video/webm"],
        ]
      : [
          ["webm", "video/webm"],
          ["mp4", "video/mp4"],
        ]) {
      const source = document.createElement("source");
      source.src = new URL(stem + "." + extension, asset);
      source.type = type;
      background.append(source);
    }
    background.poster = new URL(stem + ".jpg", asset);
    background.load();
    if (playing) background.play().catch(() => {});
  }
  background.loop = true;
  background.muted = true;
  background.playsInline = true;
  background.setAttribute("aria-hidden", "true");
  background.tabIndex = -1;
  root.prepend(background);
  loadScene();
  const mark = document.createElement("a");
  mark.id = "cinema-mark";
  mark.href = "https://hephzibahbehulah.com/";
  mark.target = "_blank";
  mark.rel = "noopener noreferrer";
  mark.setAttribute("aria-label", "Hephzibah Behulah");
  const image = new Image();
  image.src = new URL("company-official.jpg", asset);
  image.alt = "Hephzibah Behulah";
  mark.append(image);
  root.append(mark);
  const stage = document.createElement("section");
  stage.id = "cinema-stage";
  const h = document.createElement("h1"),
    enter = document.createElement("a");
  h.textContent = "AdigunEplanAI";
  enter.className = "cinema-enter";
  enter.href = "#studio";
  enter.innerHTML =
    '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 18 18 6M6 6h12v12"/></svg>';
  stage.append(h, enter);
  root.append(stage);
  const header = document.createElement("div");
  header.className = "cinema-reference-header";
  mark.removeAttribute("id");
  mark.className = "cinema-reference-logo";
  header.append(mark);
  const brands = document.createElement("nav");
  brands.className = "cinema-reference-brands";
  brands.setAttribute("aria-label", "Five brands");
  for (const [icon, key, label] of [
    ["⚡", "elektroniker", "Elektroniker"],
    ["📈", "trading", "Trading"],
    ["🤖", "ai", "AI"],
    ["✝️", "evangelist", "Evangelist"],
    ["🏛️", "politics", "Politics"],
  ]) {
    const a = document.createElement("a");
    a.href = "https://hephzibahbehulah.com/brands/" + key;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = label;
    a.setAttribute("aria-label", label);
    const glyph = document.createElement("span"),
      text = document.createElement("span");
    glyph.textContent = icon;
    text.className = "brand-label";
    text.textContent = label;
    a.append(glyph, text);
    brands.append(a);
  }
  header.append(brands);
  const topEntry = enter.cloneNode(true);
  topEntry.id = "cinema-top-entry";
  topEntry.className = "cinema-top-entry";
  header.append(topEntry);
  root.append(header);
  stage.className = "cinema-reference-center";
  const dock = document.createElement("nav");
  dock.id = "cinema-dock";
  dock.className = "cinema-reference-dock";
  dock.setAttribute("aria-label", "Product controls");
  root.append(dock);
  const shade = document.createElement("div");
  shade.className = "cinema-reference-shade";
  shade.setAttribute("aria-hidden", "true");
  background.after(shade);
  const footer = document.createElement("nav");
  footer.className = "cinema-reference-footer";
  footer.setAttribute("aria-label", "Company information");
  for (const a of document.querySelectorAll(
    "#hb-company-footer .hb-social-links a",
  )) {
    const link = a.cloneNode(false);
    link.title = a.title;
    link.setAttribute("aria-label", a.title);
    link.textContent = a.querySelector(".hb-social-icon")?.textContent || "ⓘ";
    if (a.title === "Website")
      link.innerHTML =
        '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v12h14V9M9 21v-8h6v8"/></svg>';
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    footer.append(link);
  }
  root.append(footer);
  const dialog = document.createElement("dialog");
  dialog.id = "cinema-dialog";
  root.append(dialog);
  const actions = document.createElement("dialog");
  actions.id = "cinema-actions";
  root.append(actions);
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "cinema-actions-open";
  trigger.textContent = "⚙";
  dock.append(trigger);
  function open(title) {
    opener = document.activeElement;
    background.pause();
    const label = document.createElement("h2"),
      close = document.createElement("button");
    label.id = "cinema-dialog-title";
    label.textContent = title;
    close.type = "button";
    close.className = "cinema-close";
    close.textContent = t().close;
    close.onclick = () => dialog.close();
    dialog.replaceChildren(close, label);
    dialog.setAttribute("aria-labelledby", label.id);
    if (!dialog.open) dialog.showModal();
  }
  let opener;
  dialog.addEventListener("close", () => {
    if (opener?.isConnected) opener.focus();
  });
  let lesson;
  function fresh() {
    const E = window.AdigunCADEngine,
      a = E.createInstance("eplan-resistor", 30, 40, "R1"),
      b = E.createInstance("eplan-resistor", 80, 40, "R2");
    for (const o of [a, b]) o.sheetId = "lesson";
    const p = E.worldPins(a)[1],
      q = E.worldPins(b)[0],
      wire = E.attachWire(
        {
          id: "native-lesson-wire",
          kind: "wire",
          sheetId: "lesson",
          x: p.x,
          y: p.y,
          x1: p.x,
          y1: p.y,
          x2: q.x,
          y2: q.y,
        },
        { attachment: { instanceId: a.id, pinId: p.id } },
        { attachment: { instanceId: b.id, pinId: q.id } },
      );
    lesson = { a, b, wire, objects: [a, b, wire] };
  }
  function learn() {
    open(t().learn);
    fresh();
    const task = document.createElement("p"),
      limit = document.createElement("p"),
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      controls = document.createElement("div"),
      result = document.createElement("output");
    task.textContent = t().task;
    limit.textContent = t().limit;
    svg.id = "native-lesson-drawing";
    svg.setAttribute("viewBox", "0 0 140 100");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t().learn);
    result.id = "native-lesson-result";
    result.setAttribute("aria-live", "polite");
    const paint = () => {
      const E = window.AdigunCADEngine;
      E.synchronizeWireAttachments(lesson.objects);
      window.AdigunEplanNativeLesson.render(lesson.objects, svg);
      const p = E.worldPins(lesson.b)[0];
      result.textContent =
        t().result +
        ": " +
        lesson.wire.x2 +
        "," +
        lesson.wire.y2 +
        " / " +
        p.x +
        "," +
        p.y;
      result.dataset.connected = String(
        lesson.wire.x2 === p.x && lesson.wire.y2 === p.y,
      );
    };
    for (const [key, fn] of [
      [
        "move",
        () => {
          window.AdigunCADEngine.moveInstance(
            lesson.b,
            lesson.b.x >= 100 ? 70 : lesson.b.x + 10,
            lesson.b.y === 40 ? 55 : 40,
          );
          paint();
        },
      ],
      [
        "rotate",
        () => {
          window.AdigunCADEngine.rotateInstance(lesson.b, 90);
          paint();
        },
      ],
      [
        "reset",
        () => {
          fresh();
          paint();
        },
      ],
      [
        "save",
        () => {
          const E = window.AdigunCADEngine,
            p = {
              project: "Native terminal movement study",
              sheet: "lesson",
              sections: E.defaultProjectSections(),
              sheets: [
                {
                  id: "lesson",
                  name: "Terminal movement study",
                  number: "A2/000",
                  sectionId: "A2",
                },
              ],
              objects: lesson.objects,
            },
            raw = E.serializeProject(p),
            url = URL.createObjectURL(
              new Blob([raw], { type: "application/json" }),
            ),
            a = document.createElement("a");
          a.href = url;
          a.download = "native-terminal-study.adigun.json";
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        },
      ],
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.lessonAction = key;
      b.textContent = t()[key];
      b.onclick = fn;
      controls.append(b);
    }
    dialog.append(task, svg, controls, result, limit);
    paint();
  }
  function guide() {
    open(t().guide);
    for (const [id, key] of [
      ["studio", "blank"],
      ["studio/indicator", "indicator"],
      ["studio/eng0601", "pump"],
    ]) {
      const a = document.createElement("a");
      a.href = "#" + id;
      a.textContent = t()[key];
      a.onclick = () => dialog.close();
      dialog.append(a);
    }
    const p = document.createElement("p");
    p.textContent = t().limit;
    dialog.append(p);
  }
  function renderMenu() {
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", t().close);
    close.onclick = () => actions.close();
    actions.replaceChildren(close);
    const select = document.createElement("select");
    select.id = "cinema-language";
    select.setAttribute("aria-label", t().language);
    for (const [v, label] of [
      ["en", "English"],
      ["de", "Deutsch"],
      ["yo", "Yorùbá"],
      ["pcm", "Nigerian Pidgin"],
    ]) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = label;
      select.append(o);
    }
    select.value = language;
    select.onchange = () => {
      language = select.value;
      try {
        localStorage.setItem("adiguneplanai-cinema-language", language);
      } catch {
        /* Storage may be disabled; keep in-memory preferences. */
      }
      renderMenu();
      sync();
    };
    actions.append(select);
    const sceneLabel = document.createElement("label"),
      sceneSelect = document.createElement("select");
    sceneSelect.id = "cinema-scene";
    sceneLabel.textContent = {
      en: "Scene",
      de: "Szene",
      yo: "Ìran",
      pcm: "Scene",
    }[language];
    sceneSelect.setAttribute("aria-label", sceneLabel.textContent);
    for (const [value, label] of [
      [
        "city",
        {
          en: "Chicago aerial",
          de: "Chicago Luftbild",
          yo: "Chicago láti òfurufú",
          pcm: "Chicago aerial",
        }[language],
      ],
      [
        "automation",
        {
          en: "Pick-and-place robot",
          de: "Pick-and-Place-Roboter",
          yo: "Róbọ́tì tí ń gbé ohun",
          pcm: "Pick-and-place robot",
        }[language],
      ],
      [
        "carving",
        {
          en: "Robotic carving",
          de: "Robotergestütztes Fräsen",
          yo: "Róbọ́tì gbígbẹ́ igi",
          pcm: "Robot carving",
        }[language],
      ],
    ]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      sceneSelect.append(option);
    }
    sceneSelect.value = scene;
    sceneSelect.onchange = () => {
      scene = sceneSelect.value;
      try {
        localStorage.setItem("adiguneplanai-cinema-scene", scene);
      } catch {
        /* Optional preference. */
      }
      loadScene();
    };
    sceneLabel.append(sceneSelect);
    actions.append(sceneLabel);
    const theme = document.createElement("button");
    theme.textContent = "◐";
    theme.title = "Light / dark";
    theme.setAttribute("aria-label", theme.title);
    theme.onclick = () => {
      document.documentElement.toggleAttribute("data-cinema-light");
    };
    actions.append(theme);
  }
  for (const [icon, key, fn] of [
    ["◈", "learn", learn],
    [
      "⌕",
      "search",
      () => {
        open(t().search);
        const input = document.createElement("input"),
          results = document.createElement("div");
        input.type = "search";
        input.setAttribute("aria-label", t().search);
        function find() {
          results.replaceChildren();
          for (const key of ["learn", "blank", "indicator", "pump"])
            if (t()[key].toLowerCase().includes(input.value.toLowerCase())) {
              const b = document.createElement("button");
              b.type = "button";
              b.textContent = t()[key];
              b.onclick = () => {
                if (key === "learn") learn();
                else {
                  dialog.close();
                  location.hash =
                    key === "blank"
                      ? "studio"
                      : key === "indicator"
                        ? "studio/indicator"
                        : "studio/eng0601";
                }
              };
              results.append(b);
            }
        }
        input.oninput = find;
        dialog.append(input, results);
        find();
        input.focus();
      },
    ],
    ["☷", "guide", guide],
    [
      "Ⅱ",
      "motion",
      () =>
        background.paused
          ? background.play().catch(() => {})
          : background.pause(),
    ],
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = icon;
    if (key === "motion")
      b.innerHTML =
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
    b.title = t()[key];
    b.setAttribute("aria-label", t()[key]);
    b.dataset.cinemaAction = key;
    b.onclick = () => {
      actions.close();
      fn();
    };
    dock.append(b);
  }
  const credits = document.createElement("button");
  credits.type = "button";
  credits.textContent = "ⓘ";
  credits.dataset.cinemaAction = "credits";
  credits.onclick = () => {
    open(
      {
        en: "Media credits",
        de: "Mediennachweise",
        yo: "Orísun media",
        pcm: "Media credits",
      }[language],
    );
    const p = document.createElement("p");
    p.textContent =
      "Chicago aerial footage by Life with Neil, CC BY3.0; excerpt/resized, original audio excluded. Cinematic atmosphere only, not a CAD model. Rajdhani font: SIL OFL1.1. All code, media and native learning are local to AdigunEplanAI.";
    const links = document.createElement("p");
    links.innerHTML =
      '<a href="https://commons.wikimedia.org/wiki/File:EVERY_ANGLE_OF_DOWNTOWN_CHICAGO_CAPTURED_BY_DRONE!.webm" target="_blank" rel="noopener noreferrer">Source</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY3.0</a> · <a href="' +
      new URL("Rajdhani-OFL.txt", asset) +
      '">SIL OFL1.1</a>';
    const related = document.createElement("p");
    related.textContent =
      "Additional optional real automation films: Stäubli TP80 pick-and-place by no_kids_for_dads (CC BY3.0), silent 14-second excerpt; robotic carving of the 7Xstool by designboom (CC BY3.0), silent 10-second excerpt. Native CAD lessons remain this product’s actual engine/renderer; these films do not imply machine control, manufacturer affiliation or engineering certification.";
    const relatedLinks = document.createElement("p");
    relatedLinks.innerHTML =
      '<a href="https://commons.wikimedia.org/wiki/File:Staubli_TP80_pick_and_place.ogv" target="_blank" rel="noopener noreferrer">no_kids_for_dads · pick-and-place source</a> · <a href="https://commons.wikimedia.org/wiki/File:Chainsaw_robot_carves_the_7Xstool_by_tom_pawlofsky_-_tibor_weissmahr.webm" target="_blank" rel="noopener noreferrer">designboom · carving source</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY3.0</a>';
    dialog.append(p, links, related, relatedLinks);
  };
  dock.append(credits);
  dock.append(trigger);
  function sync() {
    trigger.title = t().actions;
    trigger.setAttribute("aria-label", t().actions);
    enter.title = t().enter;
    enter.setAttribute("aria-label", t().enter);
    topEntry.title = t().enter;
    topEntry.setAttribute("aria-label", t().enter);
    for (const b of dock.querySelectorAll("[data-cinema-action]")) {
      const label =
        t()[b.dataset.cinemaAction] ||
        {
          en: "Media credits",
          de: "Mediennachweise",
          yo: "Orísun media",
          pcm: "Media credits",
        }[language];
      b.title = label;
      b.setAttribute("aria-label", label);
    }
    actions.setAttribute("aria-label", t().actions);
  }
  trigger.onclick = () => {
    renderMenu();
    actions.showModal();
    actions.querySelector("button").focus();
  };
  actions.addEventListener("close", () => {
    if (!dialog.open) trigger.focus();
  });
  window.addEventListener("hashchange", () => {
    if (location.hash.startsWith("#studio")) {
      background.pause();
      if (dialog.open) dialog.close();
      if (actions.open) actions.close();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) background.pause();
  });
  if (
    !matchMedia("(prefers-reduced-motion: reduce)").matches &&
    !location.hash.startsWith("#studio")
  )
    background.play().catch(() => {});
  renderMenu();
  sync();
})();
