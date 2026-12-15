// Portfolio constants shared by the public pages, the local Studio and the local content API.

export const ALL_WORK = "All work";

export const DEFAULT_GROUPS = ["Documentary", "Longform", "Motion Graphics", "SaaS", "Shortform", "Typography"];

export const GROUP_CAPTIONS = {
  Documentary: "Human stories, shaped with care.",
  Longform: "Full-length storytelling built to hold attention.",
  "Motion Graphics": "Design, type, and imagery brought to life.",
  SaaS: "Clear product stories for digital tools.",
  Shortform: "Fast, focused edits made for the scroll.",
  Typography: "Letters finding rhythm through motion.",
  "Brand film": "Brand stories with a cinematic point of view.",
  "Motion design": "Visual identities and ideas set in motion.",
  Photography: "Still frames with a strong point of view.",
};

export function getShowcaseGroups(groups, projects) {
  return groups.filter((group) =>
    DEFAULT_GROUPS.includes(group) ||
    projects.some((project) => !project.archived && project.category === group));
}
