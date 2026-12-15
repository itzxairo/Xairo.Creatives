// Behaviour shared by every public page: background art, reveal animations,
// section focus, scroll-linked gradient, and small DOM helpers.
import "../styles.css";

const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const CHARCOAL_ART = `
  <svg class="charcoal-current" viewBox="0 0 1000 1000" preserveAspectRatio="none">
    <path class="charcoal-current-line"
      d="M 190 0 C 120 40, 90 75, 140 115 S 280 180, 210 235 S 75 295, 130 355 S 285 415, 205 475 S 65 535, 125 595 S 285 655, 205 715 S 70 775, 130 835 S 275 895, 190 955 S 90 985, 150 1000" />
  </svg>
  <svg class="charcoal-cursor" viewBox="0 0 220 140">
    <path class="charcoal-cursor-trail" d="M 8 102 C 30 55, 48 119, 70 78 S 112 102, 137 57" />
    <path class="charcoal-cursor-pointer" d="M 147 24 L 147 91 L 164 75 L 181 111 L 194 105 L 177 68 L 200 67 Z" />
  </svg>
  ${["circle", "square", "triangle", "diamond", "small-circle", "green-ring", "green-diamond", "green-chip",
    "dot-cluster", "bar", "hexagon", "outline-square", "green-dot", "green-slash"]
    .map((shape) => `<span class="charcoal-shape charcoal-shape--${shape}"></span>`).join("")}
`;

export const ARROW_SVG = '<svg aria-hidden="true" class="arrow" viewBox="0 0 24 24"><path d="M4 12h15m-7-7 7 7-7 7"/></svg>';
export const ARROW_DIAGONAL_SVG = '<svg aria-hidden="true" class="arrow" viewBox="0 0 24 24"><path d="M7 17 17 7M7 7h10v10"/></svg>';

/** Tiny element builder: h("p", { className: "x" }, "text", childNode) */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "className") element.className = value;
    else if (key === "html") element.innerHTML = value; // only ever used with static, trusted markup
    else if (key === "style") Object.assign(element.style, value);
    else if (key.startsWith("on")) element.addEventListener(key.slice(2).toLowerCase(), value);
    else element.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

/** Turns a trusted, static markup string (e.g. an icon) into a DOM node. */
export function markup(html) {
  const template = document.createElement("template");
  template.innerHTML = html.trim();
  return template.content.firstElementChild;
}

let revealObserver = null;

/** Starts the reveal animation for any [data-reveal] element that has not been shown yet. */
export function observeReveals(root = document) {
  const targets = root.querySelectorAll(".public-site [data-reveal]:not(.is-visible)");
  if (!("IntersectionObserver" in window)) {
    targets.forEach((target) => target.classList.add("is-visible"));
    return;
  }
  revealObserver ??= new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      revealObserver.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -32px 0px" });
  targets.forEach((target) => revealObserver.observe(target));
}

function setupSectionFocus(site) {
  const sections = Array.from(site.querySelectorAll("[data-focus-section]"));
  if (!sections.length) return;
  site.classList.add("has-section-focus");

  if (prefersReducedMotion()) {
    sections.forEach((section) => section.classList.add("is-focused"));
    return;
  }

  let frame = 0;
  function updateFocus() {
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const viewportCenter = viewportHeight / 2;
    const ranked = sections
      .map((section, index) => {
        const rect = section.getBoundingClientRect();
        const visibleTop = Math.max(0, rect.top);
        const visibleBottom = Math.min(viewportHeight, rect.bottom);
        const visibleHeight = Math.max(0, visibleBottom - visibleTop);
        return {
          section,
          index,
          visibility: visibleHeight / viewportHeight,
          centerDistance: Math.abs((visibleTop + visibleBottom) / 2 - viewportCenter),
        };
      })
      .filter((entry) => entry.visibility > 0)
      .sort((a, b) => b.visibility - a.visibility || a.centerDistance - b.centerDistance || a.index - b.index);
    const focused = new Set(ranked.slice(0, 2).map((entry) => entry.section));
    sections.forEach((section) => section.classList.toggle("is-focused", focused.has(section)));
  }
  function schedule() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      updateFocus();
    });
  }

  if ("ResizeObserver" in window) {
    const resizeObserver = new ResizeObserver(schedule);
    sections.forEach((section) => resizeObserver.observe(section));
  }
  updateFocus();
  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
}

function setupScrollGradient(site) {
  if (prefersReducedMotion()) return;
  let frame = 0;
  function update() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      const progress = scrollable > 0 ? Math.max(0, Math.min(window.scrollY / scrollable, 1)) : 0;
      site.style.setProperty("--scroll-phase", `${(progress * 100).toFixed(2)}%`);
      frame = 0;
    });
  }
  update();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", update);
}

/**
 * Header/CTA links point at the standalone pages (work.html, about.html, …). When the target
 * section is on the current page — always the case on the one-page index — scroll to it instead,
 * exactly like the original single-page site.
 */
function linkSections() {
  document.querySelectorAll("a[data-section]").forEach((link) => {
    if (document.getElementById(link.dataset.section)) link.setAttribute("href", `#${link.dataset.section}`);
  });
  const page = document.body.dataset.page;
  if (page && page !== "home") {
    document.querySelectorAll(`.main-nav a[data-section="${page}"]`).forEach((link) => link.setAttribute("aria-current", "page"));
  }
}

/**
 * The green background line draws itself as you scroll (CSS scroll timeline on
 * .charcoal-current-line). Its stroke is non-scaling, so browsers measure dashes in screen
 * pixels; give the CSS the line's real on-screen length so the draw runs from 0% to 100% of the
 * scroll. Re-measured whenever the page (and so the stretched line) changes size.
 */
function setupCurrentLine(site) {
  const svg = site.querySelector(".charcoal-current");
  const line = svg?.querySelector(".charcoal-current-line");
  if (!line?.getTotalLength) return;
  let frame = 0;
  function measure() {
    frame = 0;
    const matrix = line.getCTM();
    if (!matrix) return;
    const total = line.getTotalLength();
    const steps = 240;
    let length = 0;
    let previous = line.getPointAtLength(0);
    for (let step = 1; step <= steps; step += 1) {
      const point = line.getPointAtLength((total * step) / steps);
      length += Math.hypot((point.x - previous.x) * matrix.a, (point.y - previous.y) * matrix.d);
      previous = point;
    }
    line.style.setProperty("--current-length", `${Math.ceil(length) + 4}px`);
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(measure);
  };
  measure();
  if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(svg);
  else window.addEventListener("resize", schedule);
}

/**
 * The cursor doodle "clicks" something real instead of floating at a fixed spot (on the one-page
 * index that spot sat behind the project video): the "Good work only" stamp, else the
 * next-project button. With neither on the page it keeps its CSS position.
 */
const CURSOR_TARGETS = [
  { selector: ".about-stamp", at: [0.72, 0.55] },
  { selector: ".preview-controls button:last-child", at: [0.55, 0.6] },
];
const CURSOR_SIZE = 220; // the drawing's viewBox width
const CURSOR_TIP = [147, 24]; // where the pointer's tip sits in the drawing

/** Layout position in the page, ignoring transforms (reveal slides, the stamp's tilt). */
function pagePosition(element) {
  let x = 0;
  let y = 0;
  for (let node = element; node; node = node.offsetParent) {
    x += node.offsetLeft;
    y += node.offsetTop;
  }
  return { x, y };
}

function setupCursor(site) {
  const art = site.querySelector(".charcoal-art");
  const cursor = art?.querySelector(".charcoal-cursor");
  if (!cursor) return;
  let frame = 0;
  function place() {
    frame = 0;
    const target = CURSOR_TARGETS
      .map(({ selector, at }) => ({ element: site.querySelector(selector), at }))
      .find(({ element }) => element?.offsetParent);
    if (!target) {
      cursor.style.removeProperty("left");
      cursor.style.removeProperty("right");
      cursor.style.removeProperty("top");
      return;
    }
    const origin = pagePosition(art);
    const box = pagePosition(target.element);
    const scale = cursor.getBoundingClientRect().width / CURSOR_SIZE || 1;
    const x = box.x + target.element.offsetWidth * target.at[0] - origin.x - CURSOR_TIP[0] * scale;
    const y = box.y + target.element.offsetHeight * target.at[1] - origin.y - CURSOR_TIP[1] * scale;
    cursor.style.left = `${Math.round(x)}px`;
    cursor.style.right = "auto";
    cursor.style.top = `${Math.round(y)}px`;
  }
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(place);
  };
  place();
  // Re-aim when the layout moves: resizes, fonts arriving, or the work preview re-rendering.
  if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(site);
  new MutationObserver(schedule).observe(site, { childList: true, subtree: true });
  window.addEventListener("resize", schedule);
  document.fonts?.ready.then(schedule);
}

/* ---------- Liquid Glass controls ---------- */

const GLASS_CONTROLS = ".preview-controls button, .round-link, .modal-close";

/**
 * A lens displacement map: neutral in the middle, bending light more and more toward the rim,
 * the way a drop of glass does. Red = horizontal shift, green = vertical (128 = none).
 */
function lensMapUrl(size = 64) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  const image = context.createImageData(size, size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = ((x + 0.5) / size) * 2 - 1;
      const v = ((y + 0.5) / size) * 2 - 1;
      const distance = Math.min(1, Math.hypot(u, v));
      const bend = distance < 0.5 ? 0 : ((distance - 0.5) / 0.5) ** 2;
      const index = (y * size + x) * 4;
      image.data[index] = 128 + 127 * (distance ? u / distance : 0) * bend;
      image.data[index + 1] = 128 + 127 * (distance ? v / distance : 0) * bend;
      image.data[index + 2] = 128;
      image.data[index + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/**
 * Glass buttons: the material itself is CSS. Chromium can also refract the backdrop through an
 * SVG filter (backdrop-filter: url()), which other engines do not render, so the lens is only
 * added there. The specular highlight follows the pointer across a control.
 */
function setupGlass() {
  const chromium = navigator.userAgentData?.brands?.some(({ brand }) => brand === "Chromium");
  if (chromium && !document.getElementById("glass-lens")) {
    document.body.append(markup(`
      <svg class="glass-defs" width="0" height="0" aria-hidden="true" focusable="false">
        <filter id="glass-lens" x="0" y="0" width="1" height="1" primitiveUnits="objectBoundingBox"
          color-interpolation-filters="sRGB">
          <feImage href="${lensMapUrl()}" x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="lens" />
          <feDisplacementMap in="SourceGraphic" in2="lens" scale="0.3" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>`));
    document.documentElement.classList.add("has-glass-lens");
  }
  document.addEventListener("pointermove", (event) => {
    const control = event.target.closest?.(GLASS_CONTROLS);
    if (!control) return;
    const box = control.getBoundingClientRect();
    control.style.setProperty("--glass-x", `${(((event.clientX - box.left) / box.width) * 100).toFixed(1)}%`);
    control.style.setProperty("--glass-y", `${(((event.clientY - box.top) / box.height) * 100).toFixed(1)}%`);
  }, { passive: true });
  document.addEventListener("pointerout", (event) => {
    const control = event.target.closest?.(GLASS_CONTROLS);
    if (!control || control.contains(event.relatedTarget)) return;
    control.style.removeProperty("--glass-x");
    control.style.removeProperty("--glass-y");
  });
}

/* ---------- Navigation pill ---------- */

const smoothstep = (from, to, value) => {
  const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return x * x * (3 - 2 * x);
};

/**
 * A glass capsule marks where you are in the main navigation. On the one-page index it is tied to
 * the scroll: as the next section comes up, the pill's leading edge stretches over to the next
 * link and its trailing edge follows, so it flows from link to link (and back when scrolling up).
 * On the other pages it rests on the current page's link.
 */
function setupNavPill() {
  const nav = document.querySelector(".main-nav");
  const links = nav ? Array.from(nav.querySelectorAll("a[data-section]")) : [];
  if (!links.length) return;
  const pill = h("span", { className: "nav-pill", "aria-hidden": "true" });
  nav.prepend(pill);

  const sections = links.map((link) => document.getElementById(link.dataset.section));
  const followsScroll = sections.every(Boolean);
  const pageLink = links.findIndex((link) => link.getAttribute("aria-current") === "page");

  /** Where the pill is: -1 before the first section, k on links[k], fractions in between. */
  function position() {
    if (!followsScroll) return pageLink;
    const viewport = window.innerHeight;
    const maxScroll = document.documentElement.scrollHeight - viewport;
    const zone = viewport * 0.4;
    let place = -1;
    sections.forEach((section) => {
      const arrives = section.getBoundingClientRect().top + window.scrollY - viewport * 0.45;
      const end = Math.min(arrives + zone / 2, maxScroll);
      place += Math.min(1, Math.max(0, (window.scrollY - (end - zone)) / zone));
    });
    return prefersReducedMotion() ? Math.round(place) : place;
  }

  function draw() {
    const place = position();
    const box = (index) => ({ left: links[index].offsetLeft, right: links[index].offsetLeft + links[index].offsetWidth });
    let left;
    let right;
    let shown = 1;
    let squish = 0;
    if (place < 0) {
      // Growing in from the middle of the first link as its section arrives.
      const grow = Math.max(0, place + 1);
      const { left: a, right: b } = box(0);
      const half = ((b - a) / 2) * (0.3 + 0.7 * smoothstep(0, 1, grow));
      left = (a + b) / 2 - half;
      right = (a + b) / 2 + half;
      shown = smoothstep(0, 1, grow);
    } else {
      const index = Math.min(Math.floor(place), links.length - 1);
      const t = index === links.length - 1 ? 0 : place - index;
      const from = box(index);
      const to = box(Math.min(index + 1, links.length - 1));
      left = from.left + (to.left - from.left) * smoothstep(0.35, 1, t);
      right = from.right + (to.right - from.right) * smoothstep(0, 0.65, t);
      squish = Math.sin(Math.PI * t);
    }
    pill.style.setProperty("--pill-x", `${left.toFixed(1)}px`);
    pill.style.setProperty("--pill-w", `${(right - left).toFixed(1)}px`);
    pill.style.setProperty("--pill-shown", shown.toFixed(3));
    pill.style.setProperty("--pill-squish", squish.toFixed(3));
    const current = place > -0.5 ? Math.round(place) : -1;
    links.forEach((link, index) => link.classList.toggle("is-current", index === current));
  }

  let frame = 0;
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
  };
  draw();
  pill.classList.add("is-ready");
  if (followsScroll) window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  if ("ResizeObserver" in window) {
    const observer = new ResizeObserver(schedule);
    observer.observe(nav);
    observer.observe(document.body);
  }
  document.fonts?.ready.then(schedule);
}

export function initPage() {
  const site = document.querySelector(".public-site");
  if (!site) return;
  linkSections();

  if (!site.querySelector(".charcoal-art")) {
    site.prepend(h("div", { className: "charcoal-art", "aria-hidden": "true", html: CHARCOAL_ART }));
  }
  document.querySelectorAll("[data-year]").forEach((node) => {
    node.textContent = String(new Date().getFullYear());
  });

  setupCurrentLine(site);
  setupCursor(site);
  setupGlass();
  setupNavPill();
  setupSectionFocus(site);
  observeReveals();
  setupScrollGradient(site);
}
