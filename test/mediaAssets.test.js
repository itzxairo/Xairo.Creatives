import assert from "node:assert/strict";
import test from "node:test";
import { assetNameFor, mediaPathFor, planPull, planPush, referencedMedia } from "../scripts/lib/mediaAssets.js";

test("media paths map to flat release asset names and back", () => {
  assert.equal(assetNameFor("media/projects/a1.mp4"), "projects--a1.mp4");
  assert.equal(mediaPathFor("posters--b2.jpg"), "media/posters/b2.jpg");
  assert.equal(mediaPathFor("random.zip"), null);
  assert.throws(() => assetNameFor("../secret.txt"));
});

test("only media used by the content is referenced", () => {
  const content = {
    projects: [
      { media: "media/projects/a.mp4", poster: "media/posters/a.jpg" },
      { media: "", externalUrl: "https://youtu.be/x" },
    ],
    socials: [{ logo: "media/socials/l.png" }, { logo: "" }],
  };
  assert.deepEqual(referencedMedia(content), ["media/posters/a.jpg", "media/projects/a.mp4", "media/socials/l.png"]);
});

test("push uploads new or changed files and removes unused assets", () => {
  const referenced = ["media/projects/new.mp4", "media/projects/same.mp4", "media/projects/onlyRemote.mp4"];
  const local = new Map([["media/projects/new.mp4", 10], ["media/projects/same.mp4", 5]]);
  const remote = new Map([["projects--same.mp4", 5], ["projects--onlyRemote.mp4", 7], ["projects--deleted.mp4", 3]]);
  assert.deepEqual(planPush(referenced, local, remote), {
    upload: ["media/projects/new.mp4"],
    remove: ["projects--deleted.mp4"],
    missing: [],
  });
});

test("push reports media that exists nowhere", () => {
  const plan = planPush(["media/projects/lost.mp4"], new Map(), new Map());
  assert.deepEqual(plan.missing, ["media/projects/lost.mp4"]);
});

test("pull downloads what is missing locally and flags what the release lacks", () => {
  const referenced = ["media/projects/a.mp4", "media/projects/b.mp4", "media/projects/c.mp4"];
  const local = new Map([["media/projects/a.mp4", 1]]);
  const remote = new Map([["projects--a.mp4", 1], ["projects--b.mp4", 2]]);
  assert.deepEqual(planPull(referenced, local, remote), {
    download: ["media/projects/b.mp4"],
    missing: ["media/projects/c.mp4"],
  });
});
