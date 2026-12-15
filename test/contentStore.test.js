import assert from "node:assert/strict";
import test from "node:test";
import {
  addGroup,
  removeGroup,
  removeProject,
  removeSocial,
  resetSocials,
  upsertProject,
  upsertSocial,
} from "../server/contentStore.js";
import { DEFAULT_SOCIALS } from "../shared/socials.js";

const base = () => ({ groups: ["Documentary", "Shortform"], projects: [], socials: [] });

const videoProject = {
  id: "p1",
  title: "Harbor",
  category: "Documentary",
  fileType: "video/mp4",
  mediaPath: "media/projects/a.mp4",
  posterPath: "media/posters/a.jpg",
  createdAt: 1,
};

test("projects are saved with site-relative media paths", () => {
  const { content, saved } = upsertProject(base(), videoProject);
  assert.equal(saved.media, "media/projects/a.mp4");
  assert.equal(saved.poster, "media/posters/a.jpg");
  assert.equal(content.projects.length, 1);
});

test("project media paths outside public/media are rejected", () => {
  assert.throws(() => upsertProject(base(), { ...videoProject, mediaPath: "../.env" }), /not a valid uploaded file/);
  assert.throws(() => upsertProject(base(), { ...videoProject, mediaPath: "media/socials/a.mp4" }), /not a valid uploaded file/);
});

test("projects must use an existing group", () => {
  assert.throws(() => upsertProject(base(), { ...videoProject, category: "Nope" }), /existing portfolio group/);
});

test("external projects keep only the normalized URL", () => {
  const { saved } = upsertProject(base(), {
    id: "p2", title: "Clip", category: "Shortform", fileType: "external", externalUrl: "https://youtu.be/Abcdef12345",
  });
  assert.equal(saved.media, "");
  assert.equal(saved.externalUrl, "https://youtu.be/Abcdef12345");
});

test("deleting a project reports its now-unused files", () => {
  const { content } = upsertProject(base(), videoProject);
  const result = removeProject(content, "p1");
  assert.deepEqual(result.removedFiles.sort(), ["media/posters/a.jpg", "media/projects/a.mp4"]);
  assert.equal(result.content.projects.length, 0);
});

test("archiving keeps the media files", () => {
  const { content } = upsertProject(base(), videoProject);
  const result = upsertProject(content, { ...videoProject, archived: true });
  assert.deepEqual(result.removedFiles, []);
  assert.equal(result.saved.archived, true);
});

test("groups: reserved and duplicate names are refused", () => {
  assert.throws(() => addGroup(base(), "All work"), /reserved/);
  assert.throws(() => addGroup(base(), "documentary"), /already exists/);
  assert.deepEqual(addGroup(base(), "Music").content.groups, ["Documentary", "Shortform", "Music"]);
});

test("removing a group moves its projects", () => {
  const { content } = upsertProject(base(), videoProject);
  assert.throws(() => removeGroup(content, "Documentary"), /destination group/);
  const result = removeGroup(content, "Documentary", "Shortform");
  assert.deepEqual(result.content.groups, ["Shortform"]);
  assert.equal(result.content.projects[0].category, "Shortform");
  assert.throws(() => removeGroup(result.content, "Shortform"), /At least one/);
});

test("socials: replacing a custom logo frees the old file, reset restores defaults", () => {
  const social = { id: "s1", name: "Site", url: "https://example.com", logoPath: "media/socials/old.png", order: 0 };
  const first = upsertSocial(base(), social).content;
  const replaced = upsertSocial(first, { ...social, logoPath: "media/socials/new.png" });
  assert.deepEqual(replaced.removedFiles, ["media/socials/old.png"]);
  assert.throws(() => upsertSocial(base(), { ...social, url: "javascript:alert(1)" }), /valid http/);

  const reset = resetSocials(replaced.content);
  assert.equal(reset.content.socials.length, DEFAULT_SOCIALS.length);
  assert.deepEqual(reset.removedFiles, ["media/socials/new.png"]);
  assert.deepEqual(removeSocial(reset.content, "social-discord").content.socials.map((s) => s.id),
    ["social-instagram", "social-facebook", "social-email", "social-github"]);
});
