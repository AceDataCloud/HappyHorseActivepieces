# HappyHorse for Activepieces

Create or edit HappyHorse videos with Ace Data Cloud, then query the **same task ID**. This is an independent Ace integration, not an official HappyHorse product. [中文指南](README.zh-CN.md)

**Release state (2026-10-19):** [`@acedatacloud/piece-happyhorse@0.1.0`](https://www.npmjs.com/package/@acedatacloud/piece-happyhorse/v/0.1.0) is published with provenance. Its public registry artifact and clean npm installation were verified. All seven Ace Pieces, including HappyHorse, also passed registry installation and credential-free quickstart import in official CE 0.92.3 ([validation receipt](https://github.com/AceDataCloud/SunoActivepieces/actions/runs/39173846837)), using server APIs without keys or action execution. Shared-catalog acceptance is still pending: this package is not automatically searchable in every Activepieces instance.

## 1. Install the released package

[Activepieces community publication guide](https://www.activepieces.com/docs/build-pieces/sharing-pieces/community). For Activepieces CE 0.92.2+, a platform administrator uses **Platform Admin → Catalogue → Pieces → Install Piece → NPM Registry** and enters `@acedatacloud/piece-happyhorse` with a published version (this source targets `0.1.6`). Once installed, search **HappyHorse** in a flow and confirm its name and icon. The six actions create from text, animate a first-frame image, create from reference images, edit a video, retrieve one task, and retrieve a batch of tasks.

![Official Activepieces custom-piece installation dialog](docs/screenshots/install-piece.png)

The screenshot is an official Activepieces documentation reference retrieved on 2026-10-18; it does not show this candidate installed. UI paths may differ by server version. Current contribution policy pauses unsolicited monorepo PRs; external npm publication is allowed. Official shared-catalog inclusion remains pending.

## 2. Register and obtain the correct API key

1. Register or sign in at [Ace Data Cloud Applications](https://platform.acedata.cloud/console/applications?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen). The page prepares your **General Application** card automatically. If the card has no key, select **Create API Key** first.
2. Use the **General Application** card and confirm your account has **HappyHorse** access. General keys access entitled services; service-specific keys are limited to that service. Check [current pricing](https://platform.acedata.cloud/models?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen) before running the action. If the General Application balance is low, click **Top Up** on that card.
3. Click the copy button beside **API KEY** (marked **1**), or **Manage Keys** marked **2** to create a dedicated key.

![Copy the API key or open Manage Keys; real redacted screenshot](docs/screenshots/get-api-key-en.png)

4. For a dedicated key, choose **Manage Keys → Create**, name it `Activepieces HappyHorse`, set expiry and usage limits as needed. If **Allowed APIs** is enabled, include `/happyhorse/videos` and `/happyhorse/tasks`. Copy the created key.

![Create a dedicated API key; real redacted screenshot](docs/screenshots/create-api-key-en.png)

These redacted Ace console screenshots are reused from the fixed source listed in [image provenance](docs/screenshots/source.json); they are not evidence of a new service request. Paste only the raw key into the Activepieces **Connection → Ace Data Cloud API key** field, without `Bearer `. A `platform-...` management token is not a generation API key. Never include credentials in exported flows.

## 3. First flow and result

1. Import [the credential-free quickstart](examples/quickstart.json). It has Manual Trigger → Create HappyHorse task → Get HappyHorse task. The target instance also needs official `@activepieces/piece-manual-trigger@0.0.8`.
2. Select your own connection in both actions. Start with model `happyhorse-1.1-t2v` and 3 seconds, 720P, 16:9. Review current price; these are sample inputs, not a price guarantee.
3. Run creation **once**, save `task_id`. Lookup maps that output automatically. If `pending`, wait and repeat only **Get HappyHorse task** using the same ID. Keep creation outside repeated polling.
4. Use `media_urls` only after `status=succeeded` and `success=true`; a pending preview is not final. Confirm one creation request and Credits deduction in [request history](https://platform.acedata.cloud/console/usages?utm_source=opensource&utm_medium=referral&utm_campaign=evergreen). Task lookup does not create another item.

### Other actions

| Action | Required inputs | Shape and duration | Example |
| --- | --- | --- | --- |
| Animate a HappyHorse image | First-frame image URL; description optional | Inherits image aspect ratio; 3–15 seconds | [Image quickstart](examples/image-quickstart.json) |
| Create HappyHorse video from references | Description and 1–9 reference **image** URLs | Choose aspect ratio and 3–15 seconds | [Reference quickstart](examples/reference-quickstart.json) |
| Edit a HappyHorse video | Description and input video URL; 0–5 reference image URLs optional | Inherits input video aspect ratio and duration | [Edit quickstart](examples/edit-quickstart.json) |
| Get HappyHorse tasks | 1–50 original task IDs | Read-only batch lookup; missing tasks are `not_found` | [Batch quickstart](examples/batch-quickstart.json) |

Replace the placeholder URLs and select your connection before running an example. Reference lists accept HTTP(S) URLs, one per line or a JSON array. Use accessible materials you are authorized to process. Each action selects only models supported for that mode; all expose 720P/1080P, optional seed, watermark and callback URL. The callback receives the completed task result, so use an endpoint you control. See the [video API contract](https://platform.acedata.cloud/api/v1/apis/d656e357-50cb-4390-b8c9-67464bc2a2f2/) and [task API contract](https://platform.acedata.cloud/api/v1/apis/4fedc9b2-45d7-4e8f-8ce4-8f00ae31c78a/) for current details.

Video editing can cost more than a same-length generation: it is billed on the **combined input and output video duration**. Check current pricing before submission. A batch result preserves requested order, includes per-task status and is successful only when every requested task succeeded. Pending or failed results do not expose preview URLs as final output; a finished task without a final video reports an error.

HTTP creation retries and template step retries are disabled. On creation timeout or 5xx inspect history before another submission; the task might already exist. No paid request was made during source validation.

## Troubleshooting and privacy

| Result | Action |
| --- | --- |
| 401/403 | Recheck raw API key, service entitlement, expiry and both Allowed APIs. |
| 400 | Check the selected model and required inputs against the current API guide. |
| pending | Query the same ID; do not repeat creation. |
| 429 | Reduce concurrency, wait, and inspect history; no automatic paid retry. |
| Failed or missing task | Check task/trace ID and retention in request history. |

Only chosen inputs and your key are sent to `https://api.acedata.cloud`; output removes internal routing and credentials. HTTPS certificates are verified; HTTPS proxy configuration is not supported. Prices and billing are in Credits; do not equate Credits with USD.

## Development

```sh
npm ci --legacy-peer-deps --ignore-scripts
npm test
npm pack --dry-run
```

Uses the pinned existing [Ace HappyHorse Dify contract](https://github.com/AceDataCloud/HappyHorseDify) as a mapping reference, not as publication proof. Source: https://github.com/AceDataCloud/HappyHorseActivepieces · Support: https://github.com/AceDataCloud/HappyHorseActivepieces/issues · dev@acedata.cloud · MIT.
