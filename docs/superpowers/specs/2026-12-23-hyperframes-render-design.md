# HyperFrames GitHub Auto-Render Design

**Date:** 2026-12-23
**Status:** Approved (Approach 1: Dedicated public render repository)
**Target Repo:** `https://github.com/jagdishpaliyaljat-dev/hyperframes-render` (Public)
**Local Path:** `/data/user/0/ai.antigem/files/home/projects/hyperframes-render`

## Intent & Why

Mobile hardware (`android arm64`, ~1.4 GB available RAM, software screenshot capture) can run light HyperFrames renders, but 1080p/long compositions risk OOM or slow renders. A dedicated public GitHub repository paired with GitHub Actions (`ubuntu-latest`) offloads heavy rendering to cloud runners with unlimited public Actions minutes and uploads finished videos as downloadable workflow artifacts.

## Goals

1. Maintain a lightweight, `pnpm`-managed HyperFrames workspace pinning `hyperframes@0.10.63` (`engines.node >= 22.19.0`).
2. Organize compositions under `projects/<name>/index.html`, starting with a valid, animated 1080p starter composition `projects/hello-world/index.html`.
3. Provide a tested target-resolution helper (`scripts/resolve-targets.mjs`) that safely resolves render targets from `workflow_dispatch` inputs or `git diff` changed paths and validates `fps`, `quality`, and `format`.
4. Automate checking (`hyperframes check --json`) and rendering (`hyperframes render`) in `.github/workflows/render.yml` on `push` to `projects/**` and manual `workflow_dispatch`, uploading outputs under `renders/` as Actions artifacts (30-day retention).
5. Publish to `jagdishpaliyaljat-dev/hyperframes-render` (public) and verify a live cloud render run end-to-end.

## Non-Goals & Anti-Goals

- Do not fork `heygen-com/hyperframes` or include monorepo/Git LFS test fixtures.
- Do not commit rendered binary outputs (`.mp4`, `.webm`, `.mov`, `.gif`, `.hyperframes/`, `renders/`) to Git.

## Global Constraints

- Package manager: `pnpm` (`pnpm-lock.yaml` committed).
- CLI pin: `hyperframes@0.10.63`, Node.js `>=22.19.0`.
- Project names must match `/^[a-z0-9][a-z0-9._-]*$/i`; reject path traversal (`..`, `/`, `\`).
- `quality` allowed values: `draft`, `looks`, `delivery`.
- `format` allowed values: `mp4`, `webm`, `mov`, `gif`.
- `fps` optional; when provided must be an integer `1..240` or rational `N/D` (e.g., `30000/1001`).
