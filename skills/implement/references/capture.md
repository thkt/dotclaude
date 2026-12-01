# Capture and the media an Issue requires

`launch.ts` decides whether to capture from the content of the change, without reading any setting of the target repo. Write the Issue's required media to match that behavior. When the Issue's requirements and the behavior of `launch.ts` disagree, the review returns a required finding, and repair and review make no progress and stop.

`launch.ts` runs the Playwright adapter that this repo bundles, outside the sandbox. On macOS, Chromium cannot start inside the Claude Code sandbox (Mach service registration is denied, and no setting allows it). When `launch.ts` is called inside the sandbox, the capture stops with `capture-unavailable`.

The only preparation the target repo needs is to install Playwright and commit a config file (such as `playwright.config.ts`). The implementation session writes the capture spec. The spec is named `capture.spec.ts`, `capture.spec.js`, or the like, and the repo holds exactly one. The spec writes the media into the directory in the environment variable `CAPTURE_OUTPUT`. `launch.ts` replaces the content of `capture-media/` at the repo root with the captured media. Put only media in `capture-media/`. The captured media go into the accepted tree and appear in the `## Media` section of the PR body.

Capture-related files are of four kinds: screen files, the capture spec, Playwright config files, and files under `capture-media/`. A screen file is a file whose extension is `.tsx`, `.jsx`, `.vue`, `.svelte`, `.astro`, `.html`, `.css`, `.scss`, `.sass`, or `.less`. An Issue that changes a screen without changing a screen file states its required media. The implementation session then fixes the spec, so the screen is captured.

| Repo and change | What `launch.ts` does | What the Issue states |
| --- | --- | --- |
| No Playwright config file | Does not capture. When the change contains capture-related files, writes in the PR body that nothing was captured | The agreement that no media are needed. An Issue that needs media installs Playwright first |
| A config file, and the change contains capture-related files | Captures and replaces the media in `capture-media/` | The screens and operations to capture, and that the media in `capture-media/` get replaced |
| A config file, and the change contains no capture-related file | Does not capture, and keeps the existing media | The agreement that no media are needed |
