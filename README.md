# hyperframes-render

Automated cloud video rendering for [HyperFrames](https://github.com/heygen-com/hyperframes) compositions using GitHub Actions.

## Structure

- `projects/<video-name>/index.html` — Each video composition lives in its own folder under `projects/`.
- `scripts/resolve-targets.mjs` — Validates inputs and resolves changed or requested project folders.
- `.github/workflows/render.yml` — Checks (`hyperframes check --json`) and renders (`hyperframes render`) on `ubuntu-latest`, uploading results as downloadable GitHub Actions artifacts.

## Mobile-to-Cloud Workflow

1. **Create or edit a composition** under `projects/<name>/index.html` (see `projects/hello-world/index.html` as a starter).
2. **Push to `main`** to automatically render only the changed project folder(s):
   ```bash
   git add projects/my-video
   git commit -m "feat: add my-video"
   git push
   ```
3. **Or trigger manually from your phone (`gh` CLI)**:
   ```bash
   gh workflow run render.yml -f project=hello-world -f quality=looks -f format=mp4
   ```
   Pass `project=all` to render every folder under `projects/`.
4. **Download the rendered video**:
   ```bash
   gh run list --limit 5
   gh run download <run-id>
   ```
   Or open the **Actions** tab on GitHub and download the `hyperframes-renders-*` artifact zip.

## Local Verification

```bash
pnpm test
pnpm exec hyperframes check --json projects/hello-world
```
