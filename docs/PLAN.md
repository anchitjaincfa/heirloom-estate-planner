# Heirloom Estate Planner — product and delivery plan

Source: Ideabrowser's [October 10, 2026 estate sale planner email](https://www.ideabrowser.com/emails/2026-10-10). The email proposes filming a parent's home, using vision AI to flag potentially valuable objects, producing sell and keep/toss lists, swipe decisions, and a one tap cleanout call. Its $2.4M/year figure is a newsletter opportunity estimate, not product revenue or a verified forecast.

## Product intent

Help a family executor and relatives document a home, avoid losing objects that may need review, and reach clear disposition decisions during a stressful transition. Use calm language and progressive disclosure. Treat every model output as a suggestion. Keep an audit trail of the family's decisions. Never turn an image into a confident appraisal.

## People and jobs

- Family executor: open an estate, organize rooms, photograph or film contents, invite relatives, resolve claims, and prepare handoff.
- Relative: view an item, request to keep it, add its story, comment, and see the disposition decision.
- Professional appraiser: receive a scoped review packet and return an independent assessment.
- Estate sale organizer or donation/hauling partner: receive only the approved handoff list.
- Privacy sensitive household: use a single device manually and offline with an export or restore path.

## Complete feature inventory

### Capture and inventory

- Guided estate setup, role and consent explanation, room map, checklist, and progress dashboard.
- Phone camera photos, video walkthrough, frame sampling, compression, retake, upload status, and duplicate review.
- Room based item records, multiple photos, measurements, maker/markings, condition notes, provenance, documents, tags, and private memories.
- Fast capture queue and batch room processing; clear failures and retry without duplicated items.
- Search, filters, sorting, saved views, bulk edit, missing photo flags, and room completion.
- QR or printable item labels for physical bins; location and container tracking.
- Documents and receipts as attachments with explicit permission and sensitivity controls.
- Separate sensitive document review for IDs, account numbers, medication, firearms, and other regulated or hazardous property.
- Manual item entry and editing available independently of AI.

### Review and decisions

- Two useful work queues: review for sell/appraise and keep, donate, recycle, or remove.
- Swipe or keyboard decisions with undo and confirmation for irreversible handoffs.
- Separate triage from final disposition; uncertain items remain in review.
- Family claims, competing claims, executor resolution, comments, memories, and decision history.
- Record will bequests and executor authority as user supplied constraints before any sale or transfer; legal review belongs with qualified counsel.
- Possible high value flag, appraisal referral, source attributed comparable links, user entered price range, source/date, and confidence labels.
- Sale channel suggestions: estate sale, auction, consignment, local marketplace, specialist dealer.
- Donation destination, pickup plan, recycling or hazardous item routing, cleanout quote, and completion tracking.
- Settlement ledger for listed, sold, fees, payouts, tax receipts, date of death evidence, and unresolved items, after a supported multiuser backend exists.

### Collaboration and operations

- Invitations, roles, least privilege access, per item privacy, activity timeline, notifications, and shared progress.
- Family review sessions with time boxed decisions and unresolved queue.
- Partner handoff packets with selected item data and consent.
- Appointment scheduling, cleanout call, partner referrals, and affiliate disclosure.
- Exportable inventory, printable room lists, CSV/JSON archive, backup, restore, and deletion.
- Tablet and desktop review, mobile capture, accessibility including screen reader and keyboard operation.
- Gentle guidance for grief, disagreements, and stopping points; no manipulative urgency.

### AI and trust

- Optional vision description and category suggestions; visible markings only.
- Potential value triage based on observable cues with a prominent uncertainty state.
- Human confirmation before records or decisions are committed.
- No fabricated prices or unsupported authenticity/provenance claims.
- Comparable evidence only from user supplied links or a traceable future source integration.
- Clear opt in for sending images to an AI provider, retention explanation, redaction guidance, and fallback manual workflow.
- Model evaluation across ordinary objects, antiques, art, collections, blurry images, and false negative cases.
- A route to professional appraisal when monetary stakes or uncertainty justify it.

## Architecture and boundaries

1. Launch as a static, installable, mobile first PWA. The browser stores estate records locally. The service worker caches only the app shell; it never caches API responses or personal content.
2. Record schema distinguishes capture, review, claim, disposition, sale evidence, and completed handoff. Every user decision has a timestamp and can be undone until final handoff.
3. Provide deliberate export and restore, schema versioning, validation, and migration. Local browser storage can be evicted, especially on iOS; the UI must explain and surface backup status.
4. The optional Vercel function can call the AI Gateway to describe a single image after explicit configuration. It validates type and size and returns only descriptive fields, never price. Production remains disabled until identity, durable rate limiting, spend caps, observability, and consent UX are implemented.
5. Cross device sharing, invitations, ledger, partner integrations, and durable photo storage require an authenticated backend. A static demo must not imply these are live.
6. Do not put personal images, API keys, or backups in the public repository. The GitHub source repository is private, but deployment access must be considered separately.

## Delivery phases and gates

| Phase | Deliverable | Acceptance gate |
| --- | --- | --- |
| 0. Discovery | Confirm executor workflow, interview families and estate professionals, threat model, data model, privacy copy | Recorded assumptions and prioritized risks; no value claim without evidence |
| 1. Local first foundation | Installable PWA, estate and room creation, manual item entry, photos, lists, decisions, undo | Complete a one device estate sorting session offline after install; export and restore without data loss |
| 2. Capture workflow | Phone walkthrough and sampled frames, compression, batch review, duplicate detection, quality prompts | A 10 minute walkthrough yields a reviewable room queue within device limits, with recoverable errors |
| 3. Evidence and family review | Authenticated backend, per estate roles, comparable links, user entered ranges, appraisal packet, family claims, decision log | Two authorized people can resolve a contested item with attribution; appraiser packet excludes private notes by default |
| 4. Sale and removal | Listing packets, ledger on the Phase 3 backend, donation/recycling/hauling handoffs, provider links and disclosures | No provider receives an item or is called without an explicit human action; fees and affiliate relationships are clear |
| 5. Production AI | Consent, access control, durable rate limits, spending caps, vision evaluation, monitoring | Opt in descriptions are useful and auditable; no unsupported prices; abuse and cost bounds verified |
| 6. Scale and polish | Partner APIs, cross estate templates, accessibility audit, recovery drills, analytics | Measured outcomes improve without sacrificing privacy or accessibility |

## Current vertical slice

The initial build targets a single device, local first planner. Its manual inventory and decisions are primary. The AI capability check reports disabled unless an operator has explicitly configured the server endpoint. A generated description is optional and does not appraise an object. There is no live multiuser sync, partner booking, marketplace listing, or automatic cash value estimate. These remain planned work.

## Four Claude review rounds

1. **Lifecycle and roles.** Claude challenged gaps in item lifecycle, household roles, offline conflicts, photo throughput, and a financial ledger. The launch was narrowed to the family executor's workflow, with professional point of sale accounting reserved for a later phase.
2. **Truthful local first scope.** Claude required real offline behavior, no simulated success, explicit gates for external services, export/restore, and appraisal escalation. It highlighted iOS storage eviction and limits on remote family collaboration. Those risks are now explicit in architecture and acceptance gates.
3. **Vision and data placement.** Claude favored opt in AI with manual fallback plus frame sampling and compression. It challenged adding Vercel Blob and Neon before authentication and controls for sensitive interior images. The initial build uses local storage and leaves those services for a security reviewed backend phase.
4. **Valuation and abuse.** Claude rejected COCO-SSD as misleading for this use case and an access code as sufficient protection for a billable API. Production AI is configured off by default and must remain off until owner identity, durable rate limits, and spending controls exist. The plan retains user entered comparable evidence and price ranges but prohibits invented value.

## Launch acceptance details

- Export contains item records and photos or clearly marks omitted media; restore validates schema, previews replace behavior, and survives a refresh. Test on iOS Safari and desktop, with visible backup status and eviction guidance.
- A keyboard and screen reader user can perform every capture and disposition action, including the equivalent of swiping.
- Manual capture works when AI is unavailable. The AI capability endpoint reports disabled with incomplete configuration; no image is sent before explicit user consent.
- The deployment test includes a fresh offline install, a subsequent cache version update, failed install rollback, and a private data cache inspection.
- Before a family shares an estate, role enforcement, deletion, consent, and photo access must be tested end to end. Shared-device privacy needs a local lock or equivalent protection.
- The first vision evaluation needs a documented image set, false negative review, cost per image bound, and escalation rule before production enablement.

## Measures and open risks

- Time to inventory a room, percentage of items reaching a decision, disputed items resolved, backup completion, and user reported stress.
- False reassurance is the key product risk: a missed valuable object is more harmful than an extra appraiser review. Evaluate false negatives, uncertainty labels, and escalation.
- Browser storage eviction, device loss, shared devices, private photographs, model hallucination, provider spend, accessibility, and family conflict each need explicit testing before broader release.
