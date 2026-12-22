# HyperFrames GitHub Auto-Render Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and publish `jagdishpaliyaljat-dev/hyperframes-render`, a public `pnpm` repository that automatically validates and renders HyperFrames compositions via GitHub Actions and uploads finished videos as downloadable artifacts.

**Architecture:** Compositions live in `projects/<name>/index.html`. A Node helper (`scripts/resolve-targets.mjs`) validates workflow inputs and resolves target project directories from either `workflow_dispatch` inputs or `git diff` changed paths. `.github/workflows/render.yml` installs `pnpm` dependencies and system FFmpeg/Chrome dependencies on `ubuntu-latest`, runs `hyperframes check --json` and `hyperframes render` for each resolved target, and uploads `renders/<name>.<format>` as an Actions artifact.

**Architecture Diagram:**

```mermaid
graph TD
    A[Mobile Edit / Push or workflow_dispatch] --> B[GitHub Actions: render.yml]
    B --> C[scripts/resolve-targets.mjs]
    C -->|Validated targets + options| D[hyperframes check --json]
    D --> E[hyperframes render --quality --output]
    E --> F[actions/upload-artifact: renders/*]
```

**Tech Stack:** Node.js `>=22.19.0`, `pnpm`, `hyperframes@0.10.63`, GSAP (via CDN in starter HTML), GitHub Actions (`ubuntu-latest`), `node:test`.

**Spec:** [2026-12-23-hyperframes-render-design.md](file:///data/user/0/ai.antigem/files/home/projects/hyperframes-render/docs/superpowers/specs/2026-12-23-hyperframes-render-design.md)

## Global Constraints

- Package manager: `pnpm` (`pnpm-lock.yaml` committed).
- CLI pin: `hyperframes@0.10.63`, Node.js `>=22.19.0`.
- Project names must match `/^[a-z0-9][a-z0-9._-]*$/i`; reject path traversal (`..`, `/`, `\`).
- Allowed `quality`: `draft`, `looks`, `delivery`.
- Allowed `format`: `mp4`, `webm`, `mov`, `gif`.
- Optional `fps`: integer `1..240` or rational `N/D` (positive numbers); empty string omits `--fps`.
- Rendered files (`renders/`, `.hyperframes/`, `node_modules/`) are gitignored and never committed.

## Review Focus

- **Path traversal or shell metacharacters in `project` input** (e.g. `../secrets`, `a/b`, `hello;rm`): must throw an explicit validation error and exit non-zero before any CLI command runs.
- **Project directory missing `index.html`**: in explicit `workflow_dispatch` mode must throw; in `changed-files` push mode (e.g. deleted project or asset-only orphan dir) must skip safely without crashing.
- **Non-project push / empty diff** (e.g. editing `README.md` or empty file list): `resolveTargets` returns `[]` cleanly so the workflow exits 0 with a "nothing to render" summary.
- **Duplicate file changes inside one project** (e.g. `projects/demo/index.html` and `projects/demo/style.css`): deduplicated into a single `["demo"]` render target.
- **Invalid `fps`, `quality`, or `format` input** (e.g. `fps: "0"`, `fps: "300"`, `fps: "abc"`, `quality: "ultra"`): rejected with a clear error message; valid `fps: "60"` and `fps: "30000/1001"` accepted.

---

### Task 1: Repository Scaffolding & `pnpm` Setup

**Files:**
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/package.json`
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/.gitignore`
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/pnpm-lock.yaml`

**Interfaces:**
- Produces: initialized Git repository on `main` branch with `hyperframes@0.10.63` installed via `pnpm` and `test` script running `node --test scripts/*.test.mjs`.

- [ ] **Step 1: Initialize Git repository on `main`**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && git init -b main
```
Expected: `Initialized empty Git repository` on branch `main`.

- [ ] **Step 2: Write `package.json` and `.gitignore`**

`package.json`:
- `"name": "hyperframes-render"`, `"private": true`, `"type": "module"`
- `"engines": { "node": ">=22.19.0" }`
- `"scripts": { "test": "node --test scripts/*.test.mjs", "lint": "hyperframes lint", "check": "hyperframes check --json" }`
- `"dependencies": { "hyperframes": "0.10.63" }`

`.gitignore`:
- Ignore `node_modules/`, `renders/`, `.hyperframes/`, `*.mp4`, `*.webm`, `*.mov`, `*.gif`, `.DS_Store`.

- [ ] **Step 3: Install dependencies with `pnpm` to generate `pnpm-lock.yaml`**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && pnpm install
```
Expected: `pnpm-lock.yaml` created and `node_modules/.bin/hyperframes` resolves cleanly.

- [ ] **Step 4: Commit scaffolding**

```bash
git add package.json pnpm-lock.yaml .gitignore docs/superpowers/specs/2026-12-23-hyperframes-render-design.md docs/superpowers/plans/2026-12-23-hyperframes-render.md
git commit -m "chore: initialize hyperframes-render workspace"
```

---

### Task 2: Target Resolution & Input Validation Helper

**Files:**
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/scripts/resolve-targets.mjs`
- Test: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/scripts/resolve-targets.test.mjs`

**Interfaces:**
- Produces:
  - `validateProjectName(name: string): string`
  - `validateRenderOptions(opts: { quality?: string; format?: string; fps?: string }): { quality: "draft" | "looks" | "delivery"; format: "mp4" | "webm" | "mov" | "gif"; fps?: string }`
  - `resolveTargets(opts: { projectsRoot: string; mode: "explicit" | "changed"; projectInput?: string; changedFiles?: string[] }): string[]`
  - CLI entrypoint writing JSON `{ targets: string[], quality: string, format: string, fps: string | null }` to stdout when invoked directly.

- [ ] **Step 1: Write failing tests in `scripts/resolve-targets.test.mjs`**

Cover all 5 Review Focus cases plus normal paths:
- `explicit` single project (`"hello-world"`) and `"all"` scanning `projectsRoot`
- `explicit` comma-separated projects (`"hello-world, promo"`)
- Rejects path traversal (`"../foo"`, `"a/b"`, `""`, `"hello;rm"`)
- Rejects explicit project missing `index.html`
- `changed` mode deduplicates multiple files under `projects/demo/...`, ignores `README.md` or deleted project dirs without `index.html`, returns `[]` when nothing in `projects/` changed
- `validateRenderOptions` accepts valid `quality`, `format`, integer `fps` (`"60"`), rational `fps` (`"30000/1001"`), empty `fps`, and rejects invalid `quality`, `format`, `fps` (`"0"`, `"300"`, `"abc"`, `"30;ls"`)

- [ ] **Step 2: Run tests to verify they fail**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && pnpm test
```
Expected: FAIL (`Cannot find module './resolve-targets.mjs'`).

- [ ] **Step 3: Implement `scripts/resolve-targets.mjs`**

Implement `validateProjectName`, `validateRenderOptions`, `resolveTargets`, and CLI `main()` using only `node:fs`, `node:path`, `node:url`.

- [ ] **Step 4: Run tests to verify they pass**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && pnpm test
```
Expected: all tests PASS with 0 failures.

- [ ] **Step 5: Commit**

```bash
git add scripts/resolve-targets.mjs scripts/resolve-targets.test.mjs
git commit -m "feat: add tested target resolution and option validation script"
```

---

### Task 3: Starter Composition (`projects/hello-world/index.html`)

**Files:**
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/projects/hello-world/index.html`

**Interfaces:**
- Produces: valid 1920×1080 30fps 4s HyperFrames composition using GSAP timeline (`window.__timelines["hello-world"]`) that passes `hyperframes lint` and `hyperframes check --json`.

- [ ] **Step 1: Write `projects/hello-world/index.html`**

Create a clean, high-contrast 1920×1080 (`data-width="1920" data-height="1080" data-fps="30" data-duration="4"`) dark-editorial title card with `data-composition-id="hello-world"` and GSAP paused timeline registered on `window.__timelines["hello-world"]` animating title, subtitle, and accent bar so motion and contrast audits pass cleanly.

- [ ] **Step 2: Validate starter composition with HyperFrames CLI**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && hyperframes lint projects/hello-world && hyperframes check --json projects/hello-world
```
Expected: `lint` reports 0 errors and `check --json` reports `ok: true` (or zero error-level issues).

- [ ] **Step 3: Commit**

```bash
git add projects/hello-world/index.html
git commit -m "feat: add hello-world starter composition"
```

---

### Task 4: GitHub Actions Render Workflow & Documentation

**Files:**
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/.github/workflows/render.yml`
- Create: `/data/user/0/ai.antigem/files/home/projects/hyperframes-render/README.md`

**Interfaces:**
- Consumes: `scripts/resolve-targets.mjs` CLI interface (`--mode`, `--project`, `--changed-files-stdin`, `--quality`, `--format`, `--fps`).
- Produces: `.github/workflows/render.yml` (`push` on `projects/**` and `workflow_dispatch`) and `README.md`.

- [ ] **Step 1: Create `.github/workflows/render.yml`**

Workflow requirements:
- Name: `Render HyperFrames Videos`
- Triggers:
  - `push` on `branches: [main]` and `paths: ["projects/**", ".github/workflows/render.yml", "scripts/**", "package.json", "pnpm-lock.yaml"]`
  - `workflow_dispatch` with inputs: `project` (string, default `hello-world`, description `Project folder under projects/ or "all"`), `quality` (choice: `looks`, `draft`, `delivery`, default `looks`), `format` (choice: `mp4`, `webm`, `mov`, `gif`, default `mp4`), `fps` (string, default `""`)
- Job `render` on `ubuntu-latest` (`timeout-minutes: 30`):
  - `actions/checkout@v4` with `fetch-depth: 2`
  - `pnpm/action-setup@v4`
  - `actions/setup-node@v4` with `node-version: "22"`, `cache: "pnpm"`
  - `pnpm install --frozen-lockfile`
  - `pnpm test`
  - Resolve targets via `node scripts/resolve-targets.mjs` into `$GITHUB_OUTPUT` (`targets`, `has_targets`, `quality`, `format`, `fps`). On `push`, guard against initial-commit pushes where `github.event.before` is all zeros (`0000...`) or `HEAD~1` is absent (in that case fall back to `all`, otherwise run `git diff --name-only "$BEFORE" "$GITHUB_SHA"`). When `has_targets` is `false`, skip rendering cleanly with exit 0.
  - Only when `steps.resolve.outputs.has_targets == 'true'`:
    - Install Ubuntu runtime deps if missing (`sudo apt-get update && sudo apt-get install -y ffmpeg fonts-dejavu-core`)
    - Run `pnpm exec hyperframes browser ensure`
    - Run `pnpm exec hyperframes check --json "projects/$target"` and `pnpm exec hyperframes render "projects/$target" --quality "$QUALITY" --output "renders/${target}.${FORMAT}"` (passing `--fps "$FPS"` only if non-empty)
    - Upload `renders/` via `actions/upload-artifact@v4` with `name: hyperframes-renders-${{ github.run_number }}`, `retention-days: 30`, `if-no-files-found: error`.

- [ ] **Step 2: Write `README.md`**

Document in simple steps: adding a folder under `projects/<name>/index.html`, pushing from mobile (`git push`), triggering manually (`gh workflow run render.yml -f project=hello-world -f quality=looks`), and downloading rendered artifacts (`gh run download` or GitHub UI).

- [ ] **Step 3: Validate YAML syntax and workflow script locally**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && python3 -c "import yaml; yaml.safe_load(open('.github/workflows/render.yml'))" 2>/dev/null || node -e "const fs=require('fs'); console.log('workflow lines:', fs.readFileSync('.github/workflows/render.yml','utf8').split('\n').length)"
pnpm test
```
Expected: YAML parses cleanly (if `pyyaml` present) and `pnpm test` passes.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/render.yml README.md
git commit -m "ci: add GitHub Actions render workflow and README"
```

---

### Task 5: Publish Public GitHub Repo & Verify Live Cloud Render

**Files:**
- Remote: `https://github.com/jagdishpaliyaljat-dev/hyperframes-render` (Public)

- [ ] **Step 1: Create public GitHub repo and push `main`**

Run:
```bash
cd /data/user/0/ai.antigem/files/home/projects/hyperframes-render && gh repo create jagdishpaliyaljat-dev/hyperframes-render --public --source=. --remote=origin --push --description "Automated cloud video rendering for HyperFrames via GitHub Actions"
```
Expected: Repo created at `https://github.com/jagdishpaliyaljat-dev/hyperframes-render` and `main` pushed.

- [ ] **Step 2: Trigger `workflow_dispatch` on `hello-world` and watch until completion**

Run:
```bash
gh workflow run render.yml --repo jagdishpaliyaljat-dev/hyperframes-render -f project=hello-world -f quality=looks -f format=mp4
gh run list --repo jagdishpaliyaljat-dev/hyperframes-render --limit 3
```
Then watch the active run with `gh run watch <run-id> --repo jagdishpaliyaljat-dev/hyperframes-render --exit-status`.
Expected: Workflow completes with `conclusion: success` and uploads artifact `hyperframes-renders-*` containing `hello-world.mp4`.

- [ ] **Step 3: Verify artifact exists via `gh api` / `gh run view`**

Run:
```bash
gh run view <run-id> --repo jagdishpaliyaljat-dev/hyperframes-render
```
Expected: Artifact listed with non-zero size and zero failed steps.
