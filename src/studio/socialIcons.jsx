import React from "react";
import { getSocialIconSvg } from "../../shared/socials.js";

export {
  DEFAULT_SOCIALS,
  SOCIAL_PRESETS,
  formatDirectoryLabel,
  sanitizeLinkUrl,
} from "../../shared/socials.js";

// Icon markup comes from the static preset table in shared/socials.js (never from user input).

function iconElement(preset) {
  // Render the trusted SVG string as a real <svg> child so existing CSS (`… svg`) still applies.
  const html = getSocialIconSvg(preset);
  const inner = html.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const attributes = Object.fromEntries(
    [...html.match(/^<svg([^>]*)>/)[1].matchAll(/([a-zA-Z-]+)="([^"]*)"/g)]
      .map(([, name, value]) => [
        name.startsWith("aria-") ? name : name.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()),
        value,
      ]),
  );
  return <svg {...attributes} dangerouslySetInnerHTML={{ __html: inner }} />;
}

export function SocialPresetIcon({ preset }) {
  return iconElement(preset);
}

export function SocialLogo({ social, className = "" }) {
  if (social.logoUrl) {
    return (
      <span className={`social-logo-badge has-image ${className}`.trim()}>
        <img src={social.logoUrl} alt="" />
      </span>
    );
  }
  return (
    <span className={`social-logo-badge ${className}`.trim()}>
      <SocialPresetIcon preset={social.logoPreset || "website"} />
    </span>
  );
}
