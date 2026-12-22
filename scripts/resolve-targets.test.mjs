import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  resolveTargets,
  validateProjectName,
  validateRenderOptions,
} from "./resolve-targets.mjs";

const tempRoots = [];

function createTempProjects(namesWithIndex, emptyDirs = []) {
  const root = mkdtempSync(join(tmpdir(), "hf-render-test-"));
  tempRoots.push(root);
  const projectsRoot = join(root, "projects");
  mkdirSync(projectsRoot, { recursive: true });
  for (const name of namesWithIndex) {
    const dir = join(projectsRoot, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "index.html"), "<html></html>\n");
  }
  for (const name of emptyDirs) {
    mkdirSync(join(projectsRoot, name), { recursive: true });
  }
  return projectsRoot;
}

afterEach(() => {
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop(), { recursive: true, force: true });
  }
});

describe("validateProjectName", () => {
  it("accepts safe kebab, dot, and underscore names", () => {
    assert.equal(validateProjectName("hello-world"), "hello-world");
    assert.equal(validateProjectName("demo_v1.2"), "demo_v1.2");
  });

  it("rejects traversal, slashes, empty strings, and shell metacharacters", () => {
    for (const bad of ["", "   ", "../secrets", "a/b", "a\\b", ".hidden", "hello;rm", "foo bar"]) {
      assert.throws(() => validateProjectName(bad), /Invalid project name/);
    }
  });
});

describe("validateRenderOptions", () => {
  it("accepts defaults and valid quality, format, integer and rational fps", () => {
    assert.deepEqual(validateRenderOptions({}), {
      quality: "looks",
      format: "mp4",
      fps: undefined,
    });
    assert.deepEqual(
      validateRenderOptions({ quality: "delivery", format: "webm", fps: "60" }),
      { quality: "delivery", format: "webm", fps: "60" },
    );
    assert.deepEqual(
      validateRenderOptions({ quality: "draft", format: "gif", fps: "30000/1001" }),
      { quality: "draft", format: "gif", fps: "30000/1001" },
    );
  });

  it("treats blank fps as omitted", () => {
    assert.equal(validateRenderOptions({ fps: "   " }).fps, undefined);
  });

  it("rejects invalid quality, format, or fps", () => {
    assert.throws(() => validateRenderOptions({ quality: "ultra" }), /Invalid quality/);
    assert.throws(() => validateRenderOptions({ format: "avi" }), /Invalid format/);
    for (const badFps of ["0", "-5", "241", "abc", "30;ls", "30/0", "0/1"]) {
      assert.throws(() => validateRenderOptions({ fps: badFps }), /Invalid fps/);
    }
  });
});

describe("resolveTargets", () => {
  it("resolves single and comma-separated explicit targets", () => {
    const projectsRoot = createTempProjects(["hello-world", "promo"]);
    assert.deepEqual(
      resolveTargets({ projectsRoot, mode: "explicit", projectInput: "hello-world" }),
      ["hello-world"],
    );
    assert.deepEqual(
      resolveTargets({ projectsRoot, mode: "explicit", projectInput: " promo , hello-world , promo " }),
      ["promo", "hello-world"],
    );
  });

  it("resolves all valid projects sorted when projectInput is all", () => {
    const projectsRoot = createTempProjects(["zeta", "alpha"], ["no-index"]);
    assert.deepEqual(
      resolveTargets({ projectsRoot, mode: "explicit", projectInput: "all" }),
      ["alpha", "zeta"],
    );
  });

  it("rejects explicit target missing directory or index.html", () => {
    const projectsRoot = createTempProjects(["hello-world"], ["empty-dir"]);
    assert.throws(
      () => resolveTargets({ projectsRoot, mode: "explicit", projectInput: "missing" }),
      /missing index\.html/,
    );
    assert.throws(
      () => resolveTargets({ projectsRoot, mode: "explicit", projectInput: "empty-dir" }),
      /missing index\.html/,
    );
  });

  it("deduplicates changed files inside one project and ignores non-project or deleted dirs", () => {
    const projectsRoot = createTempProjects(["demo", "other"], ["orphan"]);
    const targets = resolveTargets({
      projectsRoot,
      mode: "changed",
      changedFiles: [
        "README.md",
        "projects/demo/index.html",
        "projects/demo/styles.css",
        "projects/deleted-project/index.html",
        "projects/orphan/notes.txt",
      ],
    });
    assert.deepEqual(targets, ["demo"]);
  });

  it("returns empty array in changed mode when nothing under projects/ changed", () => {
    const projectsRoot = createTempProjects(["demo"]);
    assert.deepEqual(
      resolveTargets({
        projectsRoot,
        mode: "changed",
        changedFiles: ["README.md", ".github/workflows/render.yml"],
      }),
      [],
    );
  });
});
