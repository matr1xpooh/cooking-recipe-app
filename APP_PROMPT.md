# Recipe App — Product & Architecture Prompt

Use this document as the standing brief for any work on this repository.

## 1. Purpose

A personal recipe book for a small group of known users (household, family, friends). Users save recipes they find in videos and on web pages, keep their own notes and photos with them, cook through them step by step, build a shopping list from them, share one as text with its photos, and read every recipe in their preferred language. The app is used mostly on phones, in the kitchen.

## 2. Users and access

- 1–10 known users. No public sign-up.
- Everything needs a signed-in user: pages redirect to sign-in, API routes answer 401. Only the sign-in page, sign-out and static files are open. Recipes are not readable without signing in.
- Machine translation is for signed-in users only, so translation spend stays with the household.
- Sign-in is the app's own email and password form. The browser posts it to the app's server, and the server calls Cognito's sign-in API (`USER_PASSWORD_AUTH`). The browser never calls Cognito directly. Cognito's hosted pages and the authorization code flow with PKCE are not used. Sign-out also ends the Cognito session, through the hosted domain. The session is a signed, httpOnly cookie that lasts 8 hours. Sign-in is by password for now; passkeys and an authenticator code are planned but blocked (see section 7).
- All users share one recipe collection.

## 3. Functionality

### 3.1 Recipes

- A recipe has: title, optional source URL (video or web page), optional video start time in seconds, ingredient list, ordered steps, notes, tags, and zero or more images.
- Create recipes, then edit them in place on the recipe page: the text, lines, notes, photos, and source link. Archive, restore, and delete, one recipe or several at once: press and hold a recipe in the list (or press Space on it) to select it. Delete asks for confirmation.
- A link with a start time opens the video at that time.
- Duplicate rule: two recipes are duplicates when source URL, start time, and title all match. Saving a duplicate is rejected and the existing recipe is shown. Several dishes from one video are allowed.

### 3.2 Import

- **From a URL:** fetch the public page and pre-fill title, ingredients, steps, and a picture. For video descriptions, drop credit, hashtag, and sign-off lines. Fetching blocks private and loopback addresses.
- **From an image:** the user takes a photo or picks a screenshot; optical character recognition (OCR, via AWS Textract) turns it into ingredient lines.
- Every imported field stays editable. The recipe records where its ingredient list came from: typed, web, or image.
- Target: a recipe imported and saved in under 30 seconds.

### 3.3 Notes

- Free-form notes per recipe, plus notes attached to each ingredient or step.
- A line starting with `> ` is a note on the line above it; `> - ` makes it a bullet.
- Notes take bold, italic, colours and links. Links accept only http and https addresses.
- Ingredient lines starting with `# ` are headings.

### 3.4 Photos

- Several images per recipe, shown as a gallery on the recipe page and in the form.
- On a phone, "Take photo" opens the camera and "Choose photo" opens the photo library.
- The first picture is the thumbnail on the recipe's card in the list.
- Each picture has an "Edit image" menu: read text from it (OCR), add more pictures, or remove it.
- Images up to 5 MB, PNG or JPEG; originals are kept.

### 3.5 Tags and search

- Built-in tags: meat, poultry, fish, vegetarian, soup, dessert, baking. Users can type new tags; a typed tag becomes available on every recipe.
- Up to 10 tags per recipe, each up to 30 characters, stored lowercase.
- Tag suggestions come from the ingredient list.
- Tag manager page: merge tags, and remove a tag from all recipes after confirmation.
- Search recipes by title, ignoring case and accents. Filter by tag and by archived state.

### 3.6 Languages

- Interface languages: Catalan, Spanish, English, Russian. Switching language takes under 100 ms, updates the page in place without a reload, and is saved to the user's account. A new browser or phone signed in to the same account opens in the same language.
- Recipe content is machine-translated (AWS Translate) into the selected language on demand and cached; the cache entry is keyed by a hash of the original text.
- A user can edit a translation by hand. When the original recipe later changes, the edited translation is flagged as out of date. A user can reset it to the machine translation.
- Tags display in the selected language.

### 3.7 Phone experience

- Mobile-first layout; usable one-handed with wet hands: large tap targets, high contrast.
- Installable to the home screen from a link (Progressive Web App): app icon, full-screen launch, splash screen.
- The screen stays awake while a recipe is open (Screen Wake Lock API).
- Recipes already viewed open without a network connection (read-only offline).

### 3.8 Shopping list

- A recipe screen has a "+ Shopping list" button.
- Several recipes can be added at once: select them in the recipe list and choose Shopping list.
- The shopping list shows which recipes it covers, with a remove button for each.

### 3.9 Sharing

- "Share" on a recipe offers Send and Copy.
- Send opens the phone's share sheet with the text the page is showing (the translation, the user's edited translation, or the original while "Read original" is on), and the recipe's photos when there are any.
- Copy copies the text only.

### 3.10 Cooking mode

- A recipe's cook page shows one step at a time, with the notes written under that step. Notes written before the first step belong to no step, so cooking mode does not show them.
- The cook can say "next", "back" or "repeat" in each interface language, where the browser supports speech recognition. Accented and plain spellings both count.
- The screen stays awake while the page is open.

### 3.11 Scaling and icons

- Set one ingredient's quantity and the other amounts rescale to match; ×½ and ×2 scale the whole recipe. Amounts keep their written form ("1/2" stays a fraction, "1,5" keeps its comma). Text around the amounts is untouched.
- An ingredient line can begin with an icon: typed by the user, imported, or picked from a word in the line. A picked icon is for display only; the recipe text does not change.

### 3.12 Translation fixes

- When a translated ingredient is corrected by hand, the wrong word can be saved as a fix. A fix replaces that word in the original text before the recipe is translated, so it applies to every recipe in that language. A fix can be limited to lines measured by volume or by weight.

## 4. Architecture (decided)

### 4.1 Shape

- One SvelteKit codebase holds the UI and the server API (`src/routes/api/**`). There is no separate native app and no separate backend service.
- The app ships to phones as a Progressive Web App (PWA): an ordinary website that a phone can install to its home screen. Users open the URL and choose "Add to Home Screen". It is not distributed through an app store.
- Camera access uses `<input type="file" accept="image/*" capture="environment">`.

### 4.2 AWS deployment

- Infrastructure as code with SST v3: `sst.aws.SvelteKit` → server on AWS Lambda, static assets on S3, served through CloudFront.
- The site is served by CloudFront on its default address and certificate. A custom domain needs a TLS certificate (the certificate that makes HTTPS work) from AWS Certificate Manager (ACM), created in us-east-1 because CloudFront requires it there, plus a Route 53 DNS record. **Deferred:** no domain has been chosen; the domain block stays commented in `sst.config.ts` until then.
- Cognito is not in front of CloudFront. The browser never calls the Cognito domain for sign-in; the server does. The Cognito domain is used only for sign-out. A custom Cognito domain would also need an ACM certificate in us-east-1.
- Storage:
  - Recipes, tags, and translation cache: DynamoDB (one table, on-demand billing).
  - Images: private S3 bucket; the app serves them through the server. No signed URLs.
- The Lambda's role in AWS Identity and Access Management (IAM) grants Textract `DetectDocumentText`, Translate `TranslateText`, Comprehend `DetectDominantLanguage` (Translate's automatic language detection uses it), and access to the table and bucket — nothing else. No AWS keys in code or environment files.
- Authentication: Amazon Cognito user pool with admin-created users, enforced in `hooks.server.ts`.
- AWS Budgets at $10/month: an email at 80% of actual spend and at a forecast of 100%. A budget action at 80% of actual spend attaches a deny-all policy (`StopAppPolicy`) to the server's role, so the app can no longer reach its table, photos, Translate or Textract. Budgets updates spend only a few times a day, so the stop can come hours late.

### 4.3 Storage abstraction

- All persistence goes through one interface, `RecipeStore` in `src/lib/server/store.ts`, backed by DynamoDB + S3 everywhere: deployed, local runs (DynamoDB Local and an S3 emulator) and tests. There is no local-file store.
- Data migrations: `src/lib/server/migrations.ts` holds numbered, reversible migrations, recorded in the recipe table. The deploy runs them before `sst deploy`. A release only adds data; the list is empty for now.
- Usage counts: one record per action (recipe saved or deleted, photo added, translation shown or failed, import failed, sign-in), with the recipe it concerns and no person. Records expire after about 13 months. `scripts/usage-summary.ts` prints them.
- The machine-translation cache is on the server, in DynamoDB, keyed by a hash of the original text and the target language. A translation is only made once for everyone.

### 4.4 Distribution

- The install link is the app URL. An `/install` page shows a QR code and step-by-step "Add to Home Screen" instructions for iPhone (Safari → Share → Add to Home Screen) and Android (Chrome → menu → Install app). Done: the QR code is made in the browser from the page's own address.

### 4.5 Build, test and deploy

- GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request: a `check` job (Prettier and ESLint, `vite build`, `svelte-check`, unit tests) and an `e2e` job (Playwright against DynamoDB Local and an S3 emulator, with Java for DynamoDB Local).
- A `deploy` job runs only on `main`, after both pass, and waits for approval in the `production` environment. It assumes an AWS role through OpenID Connect (OIDC), with no stored keys, applies data migrations, then runs `sst deploy --stage production`. The deploy job runs only the Vite build; the gates run earlier in CI.
- A `smoke` job then runs read-only checks on the live site (`scripts/smoke-prod.ts`). It is not a gate.
- Production needs the `APP_ORIGIN` variable and the `BUDGET_EMAIL` secret set on each deploy. The README describes the manual deploy as a fallback.

## 5. Quality bar

- Development needs Node.js 22.17 or newer; `.npmrc` sets `engine-strict`, so older versions refuse to install.
- TypeScript strict; `npm run check`, `npm run lint`, and `npm test` pass before each commit. `npm run verify` runs the full set, including the end-to-end tests.
- Unit tests for parsing, validation, duplicate detection, tag logic, scaling, cooking steps, translation caching and migrations; Playwright end-to-end tests in a phone-sized browser for the main flows (`e2e/`).
- No secrets in the repository.

## 6. Screens

1. **Recipe list** — title, with a menu at the top right holding the language switch, text size and sign-out; language switch and text size; text links to add a recipe and manage tags; Active and Archived tabs; search; tag filters folded behind a Filters button, with Select beside it; press and hold a recipe (or press Space on it) to select several, then the bar offers Shopping list, Archive or Delete; cards with photo, title, tags.
2. **Recipe page** — gallery, title, source link (with start time), ingredients, steps, inline notes, tags, language switch. Signed in: edit in place, add ingredients and steps, manage photos. A "+ Shopping list" button and a Share action.
3. **New recipe** — import from URL, import from photo, then the editable form. There is no separate edit page.
4. **Translation** — “Read original” shows the original text; edits made there change the recipe in every language. A hand-edited translation is flagged when the original changes, and “Reset edits” discards it and translates again.
5. **Tag manager** — list with counts, merge, remove.
6. **Sign in** and **Install** pages.
7. **Shopping list** — the recipes it covers, with a remove button for each.
8. **Cooking mode** — one step at a time, with its notes; "next", "back" and "repeat" by voice where supported.

## 7. Status and decisions

See [README.md](README.md) for how to run the app and the current phase table.

| Phase | Scope                                                                                                                                              | State                                                                                                                                          |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | Storage interface (`RecipeStore`)                                                                                                                  | Done                                                                                                                                           |
| 2     | Cognito sign-in, per-user rate limits                                                                                                              | Done. Sign-in works on the deployed site                                                                                                       |
| 3     | PWA: manifest, icons, install page with QR, wake lock, offline reading, sign-out                                                                   | Done. The app icon is the dumpling design                                                                                                      |
| 4     | UI gaps: photo capture, list thumbnails, per-item notes, rich text, side-by-side translation edit, language switch speed, tap targets and contrast | Done. Language switch takes about 10 ms; the translated recipe body still waits for the translation service the first time a language is shown |
| 5     | AWS: SST v3, DynamoDB and S3 storage, migration, budget alarm and stop, per-user language setting, server-side translation cache                   | Deployed to production (eu-west-1). Per-user language saved on the server                                                                      |
| 6     | Browser tests for the main flows                                                                                                                   | Done: Playwright end-to-end suite in `e2e/`, run in CI                                                                                         |
| 7     | CI and deploy: GitHub Actions checks, end-to-end tests, approval-gated production deploy, read-only smoke checks                                   | Done. Pushes to `main` deploy after approval                                                                                                   |
| 8     | Data migrations framework, run before each deploy                                                                                                  | Done. No migrations yet                                                                                                                        |
| 9     | Usage counts per recipe, with a summary script; no person recorded                                                                                 | Done. Edits outside the lines API, cooking, sharing and the shopping list are not counted yet                                                  |
| 10    | Cooking mode with voice commands, scaling, ingredient icons, translation fixes                                                                     | Done                                                                                                                                           |

Decisions made along the way:

- Rate limits are per user, in memory, per server instance. They are a safety net; the AWS Budget alarm is the real cost cap.
- Local development bypasses sign-in only with `AUTH=off`. There is no default bypass, so a deployed server never runs without sign-in by accident.
- The per-user language is saved on the server (DynamoDB, under the user's account) when the user switches language, and applied at sign-in when the browser has no language cookie. The cookie stays the fast path. Signed-out visitors only get the cookie.
- Notes stay in the same list as the items they belong to: a line starting with "> " is a note on the line above it ("> - " for a bullet), and a line starting with "# " is a heading. No schema change was needed.
- Links in notes accept only http and https addresses. Link text is plain (no nested styling).
- Language change re-renders the page in place.
- The archive is two tabs: Active and Archived.
- Machine translation is for signed-in users only. Signed-out visitors cannot reach recipes at all.
- Passkeys and authenticator codes are blocked for now. Cognito will not require an authenticator code while the passkey setting is "single factor", and a passkey on `*.cloudfront.net` cannot be used on the Cognito sign-in domain. Both need a custom domain shared by the app and the sign-in page, which needs an ACM certificate in us-east-1.
- Text size: an A− / A+ control in the menu steps the root font size through eight steps, from 56% to 168%, default 112%, saved per device (issue #20).
- Sign-out is an icon (a door with an arrow) in the menu. Signed-out visitors get a "Sign in" link in the same menu.
- Translate's automatic detection can return a language it does not support for short Cyrillic text (for example "cv" for Russian). Such text is retried with Russian as the source language. Any other failure is reported as it is. The retry does not check text length.
- Deploys go through CI and need the `APP_ORIGIN` variable and the `BUDGET_EMAIL` secret set; see the README.
- Pushes to `main` deploy to production only after the checks pass and a reviewer approves the `production` environment. Data migrations run before `sst deploy`, and each release only adds data.
- Repository hygiene: the README is kept current with each phase. Untracked folders such as `Claude outputs/` are not committed.
- Known issues are listed in [README.md](README.md#known-issues). Safari does not load the recipe list, and offline reading must keep working. An installed app keeps its old version until the browser swaps it.
