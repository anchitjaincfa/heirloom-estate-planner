# Heirloom Estate Planner

A calm, local first estate inventory for families sorting a home. Based on Ideabrowser's [October 10, 2026 estate sale planner idea](https://www.ideabrowser.com/emails/2026-10-10).

## What this version is

The app is a static mobile friendly PWA. The intended workflow is to document rooms and items, review what to keep, sell, donate, or remove, and export the record. Check the deployed build before using it with real estate data. Manual entry, photo capture, and reviewable walkthrough frames are supported. Manual estate data is designed to stay in the browser until the user exports it. If AI is enabled and the user consents, the selected image is sent to Vercel AI Gateway and its model provider; inspect their current retention policies before using sensitive images. Exported files are the user's responsibility to store safely.

The app does **not** authenticate family members, sync devices, produce an appraisal, publish listings, book a cleanout service, or guarantee that a pictured object has value. A photo or AI description should never replace a qualified appraiser for a consequential decision. Local browser storage can be cleared or evicted; make regular backups.

The [product plan](docs/PLAN.md) documents the full feature inventory and the four Claude review rounds.

## Repository and deployment

This is a no build static site with a Vercel serverless function at `/api/describe`. Connect the private GitHub repository to Vercel and deploy the root directory. GitHub repository privacy does not make a Vercel URL private; set deployment access deliberately before entering real estate data.

The service worker caches only the static app shell for offline use. It excludes API traffic and user data. After changing shell files, increment `CACHE` in `sw.js` so a complete new shell can install; the old worker remains in use until the app activates the waiting worker or the existing tabs close. Test offline behavior after deployment.

## Optional image description API

`GET /api/describe` returns `{ "enabled": false, "maxImageBytes": 2097152 }` by default. The browser should use this to present AI as unavailable until configured.

`POST /api/describe` accepts JSON with a `image` data URL containing a JPEG, PNG, or WebP image up to 2 MB. A successful response contains `title`, `category`, `description`, `markings`, and `confidence` (`low`, `medium`, or `high`). It has no dedicated price or appraisal field, and model text must be reviewed for unsupported claims. The function calls [Vercel AI Gateway's image chat completions endpoint](https://vercel.com/docs/ai-gateway/openai-compat/rest-api) when enabled.

For controlled owner testing on the protected ai-preview branch, configure server side `AI_ENABLED=true`, `AI_GATEWAY_API_KEY`, and a random `AI_ACCESS_TOKEN` of at least 24 characters. POST requests then need `Authorization: Bearer <AI_ACCESS_TOKEN>`. Do not embed either secret in repository code or ship the access token in browser JavaScript. Do not enable AI on a broadly accessible production deployment until there is owner authentication, durable rate limiting, spend limits, consent UX, and monitoring. With AI disabled, manual inventory remains available.

The endpoint verifies image type and size, places a 20 second limit on the Gateway call, and rejects malformed output. Model descriptions can still be wrong; review them before saving. The app should never infer market value from this response.

## Project layout

- `index.html`, `styles.css`, `src/`: static interface and browser data workflows.
- `manifest.webmanifest`, `sw.js`: installable offline shell.
- `api/describe.js`: disabled by default optional image description.
- `docs/PLAN.md`: product roadmap, architecture, acceptance gates, and review decisions.
