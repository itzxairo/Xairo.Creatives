// Projects section (sections/work.html): category wheel + preview, driven by content/portfolio.json.
import content from "../../../content/portfolio.json";
import { parseProjectUrl } from "../../../shared/projectLinks.js";
import { ALL_WORK, GROUP_CAPTIONS, getShowcaseGroups } from "../../../shared/portfolio.js";
import { ARROW_DIAGONAL_SVG, ARROW_SVG, h, markup } from "../common.js";

const pad = (value) => String(value).padStart(2, "0");
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const allProjects = [...(content.projects || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
const publishedProjects = allProjects.filter((project) => !project.archived);
const categories = [ALL_WORK, ...getShowcaseGroups(content.groups || [], allProjects)];

let viewport;
let caption;
let countNode;
let preview;
const optionElements = new Map();

let filter = ALL_WORK;
let selectedIndex = 0;
let wheelTargetIndex = 0;

function projectsInFilter() {
  return filter === ALL_WORK
    ? publishedProjects
    : publishedProjects.filter((project) => project.category === filter);
}

function captionFor(category) {
  return GROUP_CAPTIONS[category] || "A focused collection of selected work.";
}

/* ---------- Category wheel ---------- */

function buildWheel() {
  for (const category of categories) {
    const count = category === ALL_WORK
      ? publishedProjects.length
      : publishedProjects.filter((project) => project.category === category).length;
    const option = h("button", {
      className: "category-option",
      role: "option",
      type: "button",
      onClick: () => selectCategory(category),
    }, h("span", {}, category), h("small", {}, pad(count)));
    optionElements.set(category, option);
    viewport.append(option);
  }
}

function updateWheel() {
  const activeIndex = Math.max(0, categories.indexOf(filter));
  categories.forEach((category, index) => {
    const option = optionElements.get(category);
    const distance = Math.abs(index - activeIndex);
    option.style.opacity = String(Math.max(0.18, 1 - distance * 0.27));
    option.style.transform = `scale(${Math.max(0.88, 1 - distance * 0.04)})`;
    option.classList.toggle("active", category === filter);
    option.setAttribute("aria-selected", String(category === filter));
  });
  caption.textContent = filter === ALL_WORK ? "Browse every selected project." : captionFor(filter);
}

function scrollWheelToActive() {
  const option = optionElements.get(filter);
  if (!option) return;
  wheelTargetIndex = Math.max(0, categories.indexOf(filter));
  const top = option.offsetTop - (viewport.clientHeight - option.offsetHeight) / 2;
  viewport.scrollTo({ top, behavior: reducedMotion() ? "auto" : "smooth" });
}

function selectCategory(category) {
  if (category === filter) return;
  wheelTargetIndex = categories.indexOf(category);
  filter = category;
  selectedIndex = 0;
  updateWheel();
  scrollWheelToActive();
  renderPreview();
}

function selectNearestCategory() {
  const center = viewport.scrollTop + viewport.clientHeight / 2;
  let closest = filter;
  let closestDistance = Infinity;
  for (const [category, option] of optionElements) {
    const distance = Math.abs(option.offsetTop + option.offsetHeight / 2 - center);
    if (distance < closestDistance) {
      closest = category;
      closestDistance = distance;
    }
  }
  wheelTargetIndex = categories.indexOf(closest);
  selectCategory(closest);
}

function bindWheelEvents() {
  let accumulatedDelta = 0;
  let resetTimeout = 0;
  viewport.addEventListener("wheel", (event) => {
    if (event.ctrlKey) return;
    event.preventDefault();
    const scale = event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport.clientHeight : 1;
    accumulatedDelta += event.deltaY * scale;
    clearTimeout(resetTimeout);
    resetTimeout = setTimeout(() => { accumulatedDelta = 0; }, 140);
    if (Math.abs(accumulatedDelta) < 80) return;
    const direction = Math.sign(accumulatedDelta);
    accumulatedDelta = 0;
    const nextIndex = Math.max(0, Math.min(categories.length - 1, wheelTargetIndex + direction));
    if (nextIndex === wheelTargetIndex) return;
    wheelTargetIndex = nextIndex;
    selectCategory(categories[nextIndex]);
  }, { passive: false });

  if ("onscrollend" in viewport) {
    viewport.addEventListener("scrollend", selectNearestCategory);
  } else {
    let scrollTimeout = 0;
    viewport.addEventListener("scroll", () => {
      clearTimeout(scrollTimeout);
      scrollTimeout = setTimeout(selectNearestCategory, 240);
    });
  }

  viewport.addEventListener("keydown", (event) => {
    const current = Math.max(0, categories.indexOf(filter));
    let next = current;
    if (event.key === "ArrowDown") next = Math.min(categories.length - 1, current + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, current - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = categories.length - 1;
    else return;
    event.preventDefault();
    selectCategory(categories[next]);
  });
}

/* ---------- Preview ---------- */

function externalPreview(project) {
  const link = parseProjectUrl(project.externalUrl);
  if (!link) {
    return h("div", { className: "external-project-card" }, h("span", {}, "PROJECT LINK UNAVAILABLE"));
  }
  if (link.embedUrl) {
    return h("iframe", {
      className: `external-project-embed external-project-embed-${link.provider.toLowerCase()}`,
      src: link.embedUrl,
      title: `${project.title} on ${link.provider}`,
      loading: "lazy",
      referrerpolicy: "strict-origin-when-cross-origin",
      allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
      allowfullscreen: true,
    });
  }
  return h("a", { className: "external-project-card", href: link.url, target: "_blank", rel: "noopener noreferrer" },
    h("span", {}, `EXTERNAL PROJECT · ${link.provider}`),
    h("strong", {}, project.title),
    h("span", { className: "external-project-cta" }, "OPEN PROJECT ", markup(ARROW_DIAGONAL_SVG)));
}

/**
 * A blurred, halftoned glow behind the video, sampled from its own frames, so vertical (9:16) and
 * square work shown whole inside the 16:9 stage is framed by its own colours instead of bars.
 */
function ambientFor(video) {
  const canvas = h("canvas", { className: "work-preview-ambient", width: 24, height: 24, "aria-hidden": "true" });
  const context = canvas.getContext("2d");
  const draw = () => {
    if (video.readyState >= 2) context.drawImage(video, 0, 0, canvas.width, canvas.height);
  };
  const follow = () => {
    draw();
    if (video.paused || video.ended || !video.isConnected) return;
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(follow);
    else requestAnimationFrame(follow);
  };
  // A frame can only be copied once it has been presented, which is later than "loadeddata".
  const drawWhenShown = () => {
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(draw);
    else requestAnimationFrame(draw);
  };
  video.addEventListener("loadeddata", drawWhenShown);
  video.addEventListener("seeked", drawWhenShown);
  video.addEventListener("play", follow);
  return canvas;
}

function mediaPreview(project) {
  if (project.externalUrl) return externalPreview(project);
  if (project.fileType?.startsWith("video/")) {
    const video = h("video", {
      controls: true,
      playsinline: true,
      preload: "metadata",
      src: project.media,
      poster: project.poster || undefined,
    });
    return [ambientFor(video), video];
  }
  return [
    h("img", { className: "work-preview-ambient", src: project.media, alt: "", "aria-hidden": "true" }),
    h("img", { src: project.media, alt: project.title }),
  ];
}

function renderPreview() {
  const projects = projectsInFilter();
  countNode.firstChild.textContent = `${pad(projects.length)} `;

  if (projects.length === 0) {
    preview.replaceChildren(h("div", { className: "work-preview-empty" },
      h("span", { className: "eyebrow" }, filter === ALL_WORK ? "YOUR NEXT FEATURE" : "SELECTED CATEGORY"),
      h("h3", {}, filter === ALL_WORK ? "The work goes here." : filter),
      h("p", {}, filter === ALL_WORK ? "Publish a project in Studio to see its preview here." : captionFor(filter))));
    return;
  }

  const activeIndex = selectedIndex % projects.length;
  const project = projects[activeIndex];
  const link = project.externalUrl ? parseProjectUrl(project.externalUrl) : null;

  const copy = h("div", { className: "work-preview-copy" },
    h("p", { className: "eyebrow" }, `${project.category} · ${project.year || "2025"}`),
    h("h3", { title: project.title }, project.title),
    h("p", { className: "work-preview-description" }, project.description || project.client || "Selected creative work."),
    link?.embedUrl && h("a", {
      className: "external-source-link",
      href: project.externalUrl,
      target: "_blank",
      rel: "noopener noreferrer",
    }, `Open original on ${link.provider} `, markup(ARROW_DIAGONAL_SVG)));
  // An invisible copy at the largest size the text can take (2-line title, 2-line description,
  // source link) shares the copy's grid cell, so the info area keeps one height for every
  // project and the buttons and everything below never shift.
  const sizer = h("div", { className: "work-preview-copy work-preview-sizer", "aria-hidden": "true" },
    h("p", { className: "eyebrow" }, "\u00a0"),
    h("h3", {}, "\u00a0", h("br"), "\u00a0"),
    h("p", { className: "work-preview-description" }, "\u00a0", h("br"), "\u00a0"),
    h("span", { className: "external-source-link" }, "\u00a0"));

  const controls = projects.length > 1 && h("div", { className: "preview-controls", "aria-label": "Preview navigation" },
    h("button", { type: "button", "aria-label": "Previous project", onClick: () => showProject(-1) }, markup(ARROW_SVG)),
    h("button", { type: "button", "aria-label": "Next project", onClick: () => showProject(1) }, markup(ARROW_SVG)));

  preview.replaceChildren(
    h("div", { className: "work-preview-media" },
      mediaPreview(project),
      h("span", { className: "preview-number" }, `${pad(activeIndex + 1)} / ${pad(projects.length)}`)),
    h("div", { className: "work-preview-info" }, h("div", { className: "work-preview-text" }, sizer, copy), controls));
}

function showProject(direction) {
  const count = projectsInFilter().length;
  if (count < 2) return;
  const hadFocus = preview.contains(document.activeElement);
  selectedIndex = (selectedIndex + direction + count) % count;
  renderPreview();
  // The controls are re-created on render; keep keyboard focus on the button that was pressed.
  if (hadFocus) {
    preview.querySelector(`[aria-label="${direction < 0 ? "Previous" : "Next"} project"]`)?.focus();
  }
}

export function initWorkSection() {
  const section = document.querySelector(".work-section");
  if (!section) return;
  viewport = section.querySelector(".category-wheel-viewport");
  caption = section.querySelector(".wheel-caption");
  countNode = section.querySelector("[data-work-count]");
  preview = section.querySelector(".work-preview");
  buildWheel();
  updateWheel();
  renderPreview();
  bindWheelEvents();
  scrollWheelToActive();
}

// Dev only: when the Studio saves content/portfolio.json, refresh this page (and not the Studio).
if (import.meta.hot) {
  import.meta.hot.accept("../../../content/portfolio.json", () => window.location.reload());
}
