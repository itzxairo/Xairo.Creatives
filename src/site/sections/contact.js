// Contact section (sections/contact.html): the "Find me online" social links popup.
import content from "../../../content/portfolio.json";
import { formatDirectoryLabel, getSocialIconSvg, sanitizeLinkUrl } from "../../../shared/socials.js";
import { ARROW_DIAGONAL_SVG, h, markup } from "../common.js";

function socialLogo(social) {
  if (social.logo) {
    return h("span", { className: "social-logo-badge has-image" }, h("img", { src: social.logo, alt: "" }));
  }
  return h("span", { className: "social-logo-badge", html: getSocialIconSvg(social.logoPreset || "website") });
}

function buildSocialsModal(socials) {
  const sorted = [...socials].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const list = sorted.length === 0
    ? h("p", { className: "socials-empty" }, "No social media links have been added yet.")
    : h("ul", { className: "socials-list" }, sorted.map((social) => {
      const href = sanitizeLinkUrl(social.url) || "#";
      const external = /^https?:/i.test(href);
      return h("li", {},
        h("a", {
          className: "social-row",
          href,
          target: external ? "_blank" : undefined,
          rel: external ? "noopener noreferrer" : undefined,
        },
        socialLogo(social),
        h("div", { className: "social-row-text" },
          h("strong", {}, social.name),
          h("span", {}, social.handle || formatDirectoryLabel(href))),
        markup(ARROW_DIAGONAL_SVG)));
    }));

  const closeButton = h("button", {
    className: "modal-close",
    type: "button",
    "aria-label": "Close social links popup",
  }, "×");

  const dialog = h("div", {
    className: "socials-modal",
    role: "dialog",
    "aria-modal": "true",
    "aria-labelledby": "socials-modal-title",
  },
  h("div", { className: "socials-modal-header" },
    h("div", {},
      h("p", { className: "eyebrow" }, "CONNECT WITH XAIRO"),
      h("h3", { id: "socials-modal-title" }, "Find me online", h("span", { className: "green-dot" }, "."))),
    closeButton),
  h("p", { className: "socials-modal-subtitle" }, "Choose a platform below to reach out or explore more work."),
  list);

  const backdrop = h("div", { className: "modal-backdrop", role: "presentation" }, dialog);
  dialog.addEventListener("click", (event) => event.stopPropagation());
  return { backdrop, closeButton };
}

export function initContactSection() {
  const trigger = document.querySelector("[data-open-socials]");
  if (!trigger) return;
  const { backdrop, closeButton } = buildSocialsModal(content.socials || []);
  const site = document.querySelector(".public-site");

  // Like the original React popup, the dialog is only in the page while it is open.
  function close() {
    if (!backdrop.isConnected) return;
    backdrop.remove();
    document.removeEventListener("keydown", handleKeyDown);
    trigger.focus();
  }
  function handleKeyDown(event) {
    if (event.key === "Escape") close();
  }
  function open() {
    site.append(backdrop);
    document.addEventListener("keydown", handleKeyDown);
    closeButton.focus();
  }

  trigger.addEventListener("click", open);
  backdrop.addEventListener("click", close);
  closeButton.addEventListener("click", close);
}

// Dev only: when the Studio saves content/portfolio.json, refresh this page (and not the Studio).
if (import.meta.hot) {
  import.meta.hot.accept("../../../content/portfolio.json", () => window.location.reload());
}
