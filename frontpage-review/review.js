const gallery = document.querySelector("#gallery");
const cards = document.querySelector("#cards");
const playtest = document.querySelector("#playtest");
const picker = document.querySelector("#design-picker");
const frames = document.querySelector("#frames");
const botsButton = document.querySelector("#toggle-bots");
const panelObservers = new Map();

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function designLink(design, label) {
  const link = node("a", label);
  link.href = "#" + design.id;
  return link;
}

for (const design of directions) {
  const card = designLink(design);
  card.className = "card";
  const image = node("img");
  image.alt = "";
  if (design.image) image.src = design.image;
  const copy = node("div", "", "card-copy");
  const title = node("h2", design.name);
  const arrow = node("span", "↗");
  arrow.setAttribute("aria-hidden", "true");
  title.append(arrow);
  copy.append(title, node("p", design.description));
  card.append(image, copy);
  cards.append(card);
  picker.append(designLink(design, design.name));
}

function updateBotsButton() {
  const running = campusWarReview.running();
  botsButton.textContent = running ? "Pause bots" : "Run bots";
  botsButton.setAttribute("aria-pressed", String(running));
}

function mountFrame(panel, id) {
  panelObservers.get(panel)?.disconnect();
  const design = directions.find(option => option.id === id);
  const frame = node("iframe");
  frame.title = design.name;
  frame.addEventListener("load", () => {
    const content = frame.contentDocument.body;
    const resize = () => {
      // Measure even when the document is initially shorter than the frame.
      frame.style.height = Math.ceil(content.getBoundingClientRect().height) + "px";
    };
    const observer = new ResizeObserver(resize);
    panelObservers.set(panel, observer);
    observer.observe(content);
    resize();
  }, { once: true });
  frame.srcdoc = design.page;
  panel.querySelector("iframe")?.remove();
  panel.append(frame);
}

function makePanel(id, compareLabel) {
  const panel = node("div", "", "frame-panel");
  if (compareLabel) {
    const label = node("label", compareLabel, "frame-choice");
    const select = node("select");
    select.setAttribute("aria-label", compareLabel);
    for (const design of directions) select.add(new Option(design.name, design.id));
    select.value = id;
    select.addEventListener("change", () => mountFrame(panel, select.value));
    label.append(select);
    panel.append(label);
  }
  mountFrame(panel, id);
  return panel;
}

function updateReview() {
  const route = location.hash.slice(1);
  const comparing = route === "compare";
  const design = directions.find(option => option.id === route);
  const showGallery = !design && !comparing;
  gallery.hidden = !showGallery;
  playtest.hidden = showGallery;
  for (const observer of panelObservers.values()) observer.disconnect();
  panelObservers.clear();
  frames.replaceChildren();
  if (showGallery) return;

  document.querySelector("#preview-title").textContent = comparing ? "Compare front pages" : design.name;
  document.querySelector("#preview-description").textContent = comparing
    ? "Both views share the same local match. Moves in either view appear in both."
    : design.description;
  picker.hidden = comparing;
  for (const link of picker.children) {
    if (link.getAttribute("href") === location.hash) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  frames.classList.toggle("split", comparing);
  if (comparing) {
    frames.append(makePanel("original", "First design"), makePanel("continental", "Second design"));
  } else {
    frames.append(makePanel(design.id));
  }
  updateBotsButton();
}

document.querySelector("#show-compare").addEventListener("click", () => { location.hash = "compare"; });
document.querySelector("#reset-match").addEventListener("click", () => {
  campusWarReview.reset();
  for (const panel of frames.children) {
    const id = panel.querySelector("select")?.value ?? location.hash.slice(1);
    mountFrame(panel, id);
  }
  updateBotsButton();
});
botsButton.addEventListener("click", () => {
  campusWarReview.toggleBots();
  updateBotsButton();
});
window.addEventListener("hashchange", updateReview);
updateReview();
