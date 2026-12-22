#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_NAME_RE = /^[a-z0-9][a-z0-9._-]*$/i;
const ALLOWED_QUALITIES = new Set(["draft", "looks", "delivery"]);
const ALLOWED_FORMATS = new Set(["mp4", "webm", "mov", "gif"]);

/** Validate a project folder name, rejecting traversal or shell metacharacters. */
export function validateProjectName(name) {
  const trimmed = String(name ?? "").trim();
  if (!trimmed || !PROJECT_NAME_RE.test(trimmed) || trimmed === "." || trimmed === "..") {
    throw new Error(`Invalid project name: "${name}"`);
  }
  return trimmed;
}

function isValidFps(value) {
  if (/^\d+$/.test(value)) {
    const n = Number(value);
    return n >= 1 && n <= 240;
  }
  const rational = /^(\d+)\/(\d+)$/.exec(value);
  if (!rational) return false;
  const num = Number(rational[1]);
  const den = Number(rational[2]);
  if (num <= 0 || den <= 0) return false;
  const rate = num / den;
  return rate >= 1 && rate <= 240;
}

/** Validate workflow render options (quality, format, optional fps). */
export function validateRenderOptions({ quality = "looks", format = "mp4", fps } = {}) {
  if (!ALLOWED_QUALITIES.has(quality)) {
    throw new Error(`Invalid quality: "${quality}". Allowed: draft, looks, delivery`);
  }
  if (!ALLOWED_FORMATS.has(format)) {
    throw new Error(`Invalid format: "${format}". Allowed: mp4, webm, mov, gif`);
  }
  const trimmedFps = fps === undefined || fps === null ? "" : String(fps).trim();
  if (trimmedFps !== "" && !isValidFps(trimmedFps)) {
    throw new Error(`Invalid fps: "${fps}". Expected 1..240 or N/D rational.`);
  }
  return {
    quality,
    format,
    fps: trimmedFps === "" ? undefined : trimmedFps,
  };
}

function hasIndexHtml(projectsRoot, name) {
  return existsSync(join(projectsRoot, name, "index.html"));
}

function listValidProjects(projectsRoot) {
  if (!existsSync(projectsRoot)) return [];
  return readdirSync(projectsRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && PROJECT_NAME_RE.test(entry.name))
    .map((entry) => entry.name)
    .filter((name) => hasIndexHtml(projectsRoot, name))
    .sort();
}

/** Resolve validated HyperFrames project folder names under projectsRoot. */
export function resolveTargets({ projectsRoot, mode, projectInput = "", changedFiles = [] }) {
  if (mode === "explicit") {
    const trimmed = String(projectInput ?? "").trim();
    if (trimmed === "all") {
      return listValidProjects(projectsRoot);
    }
    const rawNames = trimmed.split(",").map((part) => part.trim());
    const seen = new Set();
    const out = [];
    for (const raw of rawNames) {
      const name = validateProjectName(raw);
      if (!hasIndexHtml(projectsRoot, name)) {
        throw new Error(`Project "${name}" is missing index.html under ${projectsRoot}`);
      }
      if (!seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }

  if (mode === "changed") {
    const seen = new Set();
    const out = [];
    for (const file of changedFiles) {
      const normalized = String(file ?? "").trim().replaceAll("\\", "/");
      const match = /^projects\/([^/]+)\/.+$/.exec(normalized);
      if (!match) continue;
      const candidate = match[1];
      if (!PROJECT_NAME_RE.test(candidate)) continue;
      if (!hasIndexHtml(projectsRoot, candidate)) continue;
      if (!seen.has(candidate)) {
        seen.add(candidate);
        out.push(candidate);
      }
    }
    return out;
  }

  throw new Error(`Unsupported mode: "${mode}"`);
}

function parseCliArgs(argv) {
  const args = { mode: "explicit", project: "", quality: "looks", format: "mp4", fps: "", changedFilesStdin: false, projectsRoot: resolve("projects") };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--changed-files-stdin") {
      args.changedFilesStdin = true;
    } else if (arg === "--mode") {
      args.mode = argv[++i];
    } else if (arg === "--project") {
      args.project = argv[++i] ?? "";
    } else if (arg === "--quality") {
      args.quality = argv[++i] ?? "looks";
    } else if (arg === "--format") {
      args.format = argv[++i] ?? "mp4";
    } else if (arg === "--fps") {
      args.fps = argv[++i] ?? "";
    } else if (arg === "--projects-root") {
      args.projectsRoot = resolve(argv[++i]);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return args;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const options = validateRenderOptions({
    quality: args.quality,
    format: args.format,
    fps: args.fps,
  });
  const changedFiles = args.changedFilesStdin
    ? readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean)
    : [];
  const targets = resolveTargets({
    projectsRoot: args.projectsRoot,
    mode: args.mode,
    projectInput: args.project,
    changedFiles,
  });
  process.stdout.write(
    `${JSON.stringify({ targets, quality: options.quality, format: options.format, fps: options.fps ?? null })}\n`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  main();
}
