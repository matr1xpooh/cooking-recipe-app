# Recipes

A personal recipe book, built as a mobile app. Save recipes from videos, web pages or screenshots, keep your own notes and photos with them, cook through them step by step (with voice commands), and build a shopping list from them. Read every recipe in Catalan, Spanish, English or Russian, and share one as text with its photos.

The product brief is in [APP_PROMPT.md](APP_PROMPT.md). It is the standing spec for this repository.

## What it does

- **Recipes:** create once, then edit in place on the recipe page: the text, each ingredient and step, notes, photos, the source link and start time. Archive, restore and delete; delete asks for confirmation. A video link can carry a start time and opens at that point.
- **Ingredient lines:** a line can be turned into a section heading, given a tip (the first step can have one), or deleted. Adding ingredients and steps is possible on a recipe with none yet.
- **Scaling:** set one ingredient's quantity and the rest rescale to match; ×½ and ×2 buttons scale the whole recipe. Amounts keep their written form ("1/2", "1,5"). The scaled amounts are shown on the recipe page, and a recipe added to the shopping list is added at its chosen scale.
- **Icons:** an emoji at the start of an ingredient line. Picked from a word in the line or typed by hand; the recipe text does not change.
- **Cooking mode:** one step at a time, with the notes under it. The screen stays awake. Say "next", "back" or "repeat" (in each interface language) to move on, where the browser supports speech recognition.
- **Duplicates:** a recipe with the same source link, start time and title as an existing one is rejected, and the existing recipe is shown.
- **Import from a web page or video description:** title, ingredients, steps and a picture are filled in. Credit, hashtag and sign-off lines are dropped. Private and loopback addresses are refused.
- **Import from a photo:** AWS Textract reads ingredient lines from a screenshot or photo.
- **Notes:** each ingredient or step can have notes. A line starting with `> ` is a note on the line above it; `> - ` makes it a bullet. Notes take **bold**, _italic_, colours and `[link text](https://...)` links (http and https only). Ingredient lines starting with `# ` are headings.
- **Photos:** several per recipe, shown as a gallery and as the first picture on each list card. "Take photo" opens the camera on a phone; "Choose photo" opens the library. PNG or JPEG, up to 5 MB, originals kept. Each picture has an "Edit image" menu: read text from it, add more pictures, or remove it.
- **Sharing:** "Share" on a recipe offers Send and Copy. Send opens the phone's share sheet with the text the page is showing (the translation, your edited one, or the original while "Read original" is on) and the recipe's photos, when there are any. Copy copies the text only.
- **Tags and search:** built-in tags plus typed ones (up to 10 per recipe, 30 characters each, stored lowercase), with suggestions taken from the ingredient list. Search ignores case and accents. Tag manager merges and removes tags.
- **Languages:** Catalan, Spanish, English and Russian for the interface. The choice is saved to your account, so a new browser or phone signed in to the same account opens in the same language. Switching language updates the page in place, without a reload. Recipe content is machine-translated with AWS Translate for signed-in users, cached by a hash of the original text, and can be edited by hand. Edited translations are flagged when the original changes, and can be reset.
- **Translation fixes:** when a translated ingredient is corrected by hand, the wrong word can be saved as a fix. The fix replaces that word in the original text before translation, for every recipe in that language (`src/lib/recipes/glossary.ts`). The API is `/api/glossary`: list (GET), add (POST) and delete (`DELETE /api/glossary/<id>`).
- **Recipe list:** the title and a menu at the top right holding the languages, text size (A− / A+) and sign-out, links to add a recipe and manage tags, Active and Archived tabs, search, and tag filters folded behind a Filters button. Press and hold a recipe (or Space on it) to select several; the bar then offers Shopping list, Archive or Delete for them, and Done leaves selecting. A recipe screen has "+ Shopping list", and the shopping list shows which recipes it covers, with a remove button for each.
- **Phone use:** installable to the home screen as a Progressive Web App (PWA: a website that installs like an app, with no app store), the screen stays awake while a recipe is open, and recipes already viewed open without a connection.
- **Sign-in:** every page and API route needs a signed-in user. A signed-out visit goes to the sign-in form and returns to the page after signing in. Accounts are created by an administrator in Amazon Cognito; there is no public sign-up. Sign-in is by password for now, with the app's own form.

Not yet done, see [Status](#status) and [Known issues](#known-issues): passkey and authenticator sign-in (blocked until the app has a custom domain), and the Safari list problem.

## Stack

- SvelteKit 3 with Svelte 5 (runes), one codebase for the UI and the server API under `src/routes/api/**`.
- Paraglide JS for the four interface languages (`messages/*.json`). Its generated modules (`src/lib/paraglide`) are built, not committed.
- Server-side AWS SDK clients for Textract, Translate and Comprehend (through Translate's automatic language detection), plus DynamoDB and S3.
- SST v3 for the AWS deployment (`sst.config.ts`, `infra/`).
- Vitest for unit tests, and Playwright for the phone-sized end-to-end tests (`e2e/`).
- GitHub Actions for CI and the production deploy (`.github/workflows/ci.yml`).
- Node.js 24 or newer (the Lambda runs `nodejs24.x`, and CI uses Node 24). `.npmrc` sets `engine-strict`.

## Architecture

```mermaid
flowchart LR
  phone["Phone browser or home-screen app"]
  subgraph aws["AWS, eu-west-1"]
    cf["CloudFront"]
    sitefiles[("S3: app files")]
    server["Lambda: SvelteKit server<br/>pages and /api"]
    ddb[("DynamoDB: recipes, edited translations,<br/>cached translations, user language")]
    photos[("S3: private photo bucket")]
    pool["Cognito user pool<br/>sign-in, no self sign-up"]
    invite["Lambda: invite message<br/>writes the invitation in the user's language"]
    textract["Textract: reads photos"]
    translate["Translate"]
    comprehend["Comprehend: detects language"]
    budget["Budgets: monthly cost alarm"]
  end
  phone -->|HTTPS| cf
  cf -->|static files| sitefiles
  cf -->|pages and API| server
  server --> ddb
  server --> photos
  server -->|sign-in: server calls the Cognito API| pool
  server -->|sign-out redirect to the hosted /logout| pool
  pool -->|invitation email| invite
  server --> textract
  server --> translate
  server --> comprehend
  budget -->|email| owner["Owner's inbox"]
```

| Piece                           | What it is for                                                                                                             |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| CloudFront                      | The one address the app is served from. Static files come from S3, everything else from the Lambda.                        |
| Lambda (server)                 | Runs the SvelteKit server: pages, the JSON API, sign-in checks, translation and optical character recognition (OCR) calls. |
| DynamoDB                        | One table: recipes, edited translations, cached machine translations, and each user's language.                            |
| S3 (photos)                     | The original photos, in a private bucket. The app reads them through the server.                                           |
| S3 (app files)                  | The built client files, served through CloudFront.                                                                         |
| Cognito                         | Sign-in for the household. Accounts are created by the owner; nobody can sign up.                                          |
| Lambda (invite message)         | Cognito calls it when it invites a user. It writes the email in the language the owner chose (`locale`).                   |
| Textract, Translate, Comprehend | Read recipe photos, translate recipe text, and detect the language of text.                                                |
| Budgets                         | Emails the owner at 80% of $10 a month spent, and when the forecast passes 100%.                                           |

There is no SES. Cognito sends the invitation emails itself, from its default sender.

Locally, the same code talks to DynamoDB Local and an S3 emulator instead of AWS. See [Storage](#storage).

The site has no custom domain yet, so CloudFront serves it on its default address with its default certificate. Nothing in AWS Certificate Manager (ACM) is in use. A custom domain would need an ACM certificate in us-east-1 and a Route 53 record.

### Sign-in

The browser never calls Cognito. It posts the form to the app's server, and the server calls the Cognito API.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as App server (Lambda, via CloudFront)
  participant C as Cognito API (user pool)
  B->>S: POST /signin (email, password)
  S->>C: InitiateAuth, USER_PASSWORD_AUTH
  C-->>S: ID token, or a new-password challenge
  S->>S: check the ID token against the pool's keys, issuer, client id and expiry
  S-->>B: signed httpOnly session cookie (8 hours), redirect to the page asked for
  B->>S: POST /auth/logout
  S-->>B: redirect to the Cognito domain /logout, then back to /signin
```

### Deployment

```mermaid
flowchart LR
  push["Push to main"] --> ci["GitHub Actions: check and e2e jobs"]
  ci --> approval["Reviewer approves the production environment"]
  approval --> oidc["OIDC: assume recipes-github-deploy role"]
  oidc --> migrate["scripts/migrate.ts up"]
  migrate --> deploy["npx sst deploy --stage production"]
  deploy --> aws["AWS stack: CloudFront, Lambda, DynamoDB, S3, Cognito, Budgets"]
  aws --> smoke["smoke job: read-only checks on the live site"]
```

## Getting started

```sh
npm install
cp .env.example .env   # then fill in, see below
```

### Run locally without sign-in

For development on your own machine only:

```sh
AUTH=off npm run dev -- --host 127.0.0.1
```

Open http://127.0.0.1:5173/recipes. Every request is treated as the local user. Sign-in is not checked, so never set `AUTH=off` on a server that anyone else can reach.

Service workers only register on `localhost` or HTTPS. Use `localhost` to test the offline behaviour.

### Run with sign-in

Set these in `.env` (git-ignored):

| Variable            | Purpose                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COGNITO_ISSUER`    | The user pool's issuer URL.                                                                                                                              |
| `COGNITO_DOMAIN`    | The Cognito domain, with `https://`. Used for sign-out.                                                                                                  |
| `COGNITO_CLIENT_ID` | The app client's id. The client needs the `USER_PASSWORD_AUTH` flow.                                                                                     |
| `SESSION_SECRET`    | At least 32 random characters. Signs the session cookies.                                                                                                |
| `AWS_REGION`        | Region for Textract and Translate.                                                                                                                       |
| `AUTH`              | Leave unset. `off` disables sign-in (local development only).                                                                                            |
| `TRANSLATE`         | Leave unset. `off` turns machine translation off: no AWS Translate calls, and the original text is shown with a note (local development and tests only). |

AWS credentials for Textract and Translate come from the standard AWS credential chain on your machine. Do not put keys in `.env`.

## Scripts

| Command                                                                                   | What it does                                                                                                                                |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev:stack`                                                                       | Development server with the local AWS stack (DynamoDB Local and an S3 emulator), data kept in `.local-data/`. Use this, not `npm run dev`.  |
| `npm run build`                                                                           | Vite build only. Generates the Paraglide modules, so it must run before the type check. The production deploy runs it through SST.          |
| `npm run verify`                                                                          | Lint, type check, unit tests, then the end-to-end tests against the built app. Run it before pushing; CI runs the same gates on every push. |
| `npm run format`                                                                          | Prettier, writing the files. `.prettierignore` skips the generated Paraglide files.                                                         |
| `npm run preview`                                                                         | Serves the production build locally.                                                                                                        |
| `npm run check`                                                                           | Type check (svelte-check).                                                                                                                  |
| `npm run lint`                                                                            | Prettier and ESLint.                                                                                                                        |
| `npm test`                                                                                | Unit tests (server and client projects).                                                                                                    |
| `npm run test:e2e:deployed`                                                               | Deploys a throwaway `e2e` stage, runs the same end-to-end tests against it, then removes it. Never touches production.                      |
| `npx sst shell --stage production -- tsx scripts/invite-user.ts <email> [en\|es\|ca\|ru]` | Invites a user in the chosen language (see Deploying).                                                                                      |
| `npx sst shell --stage production -- tsx scripts/usage-summary.ts [days]`                 | Prints counts per action and per recipe (see Usage).                                                                                        |
| `npx sst shell --stage production -- tsx scripts/migrate.ts up`                           | Applies pending data migrations (src/lib/server/migrations.ts). The deploy runs it first.                                                   |
| `npx sst shell --stage production -- tsx scripts/migrate.ts rollback <id \| none>`        | Undoes applied data migrations after `<id>`, newest first.                                                                                  |
| `npm run test:e2e`                                                                        | Builds the app and runs the end-to-end tests in a phone-sized browser, on the local stack. Nothing is kept afterwards.                      |

Before each commit: `npm run check`, `npm run lint` and `npm test` should pass.

## Layout

```
src/
  hooks.server.ts        sign-in check for every request, language cookie
  routes/
    recipes/             list, new recipe, recipe page, cooking mode (recipes/[id]/cook)
    shopping/            shopping list
    tags/                tag manager
    api/                 JSON API: recipes (with images, lines, translations, import,
                         OCR, translate), glossary (translation fixes), me/language
    auth/logout/         sign-out (the sign-in form lives on signin/)
    signin/, install/    sign-in page and home-screen install page
  service-worker.ts      offline reading: caches the app shell and viewed recipes
  lib/
    recipes/             model, validation, notes markup, scaling, cooking steps, voice
                         commands, ingredient icons, translation fields and fixes, client stores
    server/              store, migrations, usage counts, sessions, Cognito, rate limits,
                         import, OCR, Translate
messages/                interface strings in four languages
static/                  manifest, icons
e2e/                     Playwright end-to-end tests (phone-sized)
scripts/                 local stack, migrations, invitations, usage summary, smoke and e2e runs
infra/                   the DynamoDB table layout, shared by the deploy and local runs
```

### Storage

All persistence goes through the `RecipeStore` interface in `src/lib/server/store.ts`. Routes never touch the files directly. There is one store, on AWS: one DynamoDB table for recipes, edited translations, cached machine translations, each user's language, usage counts and migration records, and a private S3 bucket for the original photos. Key layout is in `src/lib/server/aws-store.ts`.

Local runs and the end-to-end tests use the same code against **DynamoDB Local** (AWS's own emulator, a Java program, downloaded once into `.emulators/`) and **s3rver** (an S3 emulator). `scripts/local-stack.ts` starts them and sets the endpoint variables, and points every other AWS service at a closed port, so nothing reaches AWS. The table layout is shared with the deploy (`infra/table.ts`). Java must be installed for the local stack.

Each time the app loads, it checks the browser for recipes from the old local store (`src/lib/recipes/legacy-local.ts`, called from `store.svelte.ts`). Any that are not on the server yet are uploaded, with their photo. The browser copy is removed only after every item is confirmed on the server. When the browser has no old data, the check does nothing.

A guard test (`src/lib/server/guard.spec.ts`) checks that every API route needs a signed-in user and that the store modules read no local files.

### Schema

DynamoDB does not enforce a schema. Each item has a partition key `pk` and a sort key `sk`, plus a JSON document in `data` (or plain attributes, for the few items that need them). The shape of that JSON is defined in code: the `Recipe` type in `src/lib/recipes/recipe.ts`, checked and filled in by `src/lib/recipes/validate.ts`.

Item layout, from the header of `src/lib/server/aws-store.ts`:

| Item (`pk` / `sk`)               | Holds                                                                  |
| -------------------------------- | ---------------------------------------------------------------------- |
| `RECIPE#<id>` / `META`           | The recipe in `data`. Also indexed by `gsi1` (`RECIPES`, `createdAt`). |
| `RECIPE#<id>` / `TRANS#<lang>`   | An edited translation in `data`.                                       |
| `CACHE#<key>` / `TEXT`           | One machine translation, text in `data`.                               |
| `USER#<sub>` / `PROFILE`         | The user's language, in `language`.                                    |
| `GLOSSARY` / `RULE#<id>`         | One translation fix, in `data`.                                        |
| `ACTIVITY#<day>` / `<time>#<id>` | One usage record. Expires through the `expireAt` attribute (TTL).      |
| `MIGRATIONS` / `APPLIED#<id>`    | A data migration that has been applied.                                |

Photos are not in the table. They are S3 objects at `<recipe id>/<image id>.png` or `.jpg`.

**Where the table is defined.** `infra/table.ts` holds the key and index layout once. The deploy (`sst.config.ts`) and the local emulator (`scripts/local-stack.ts`) both build the table from it, so they cannot drift apart. Adding an index is a change to that file. Changing a primary key needs a new table, and production keeps its table (deletion protection, retained on removal), so plan that as a separate migration rather than an in-place edit.

**Reading old records.** `normalizeRecipe` runs when a recipe is read or saved. It fills in fields that older records lack (for example `source` and `tags`). The old single-screenshot flag (`hasImage`) is gone from the server code; the browser's old local store converts it when it is moved (see the paragraph above). Code that reads records must keep handling every shape already stored, until a migration has rewritten them.

**Changing stored data.** Use a data migration (see Deploying). The release rule applies: a release only adds fields, items and indexes. Removing or reinterpreting a field waits for a later release, after no code reads the old form.

## Usage

The app counts what happens, per recipe: recipes saved and deleted, photos added, translations shown or failed, imports that failed, and sign-ins. No person is recorded with them, and no recipe content is stored. Records expire after about 13 months.

Print the last week (or any number of days). It shows totals, and counts per recipe:

```
npx sst shell --stage production -- tsx scripts/usage-summary.ts 7
```

Not recorded yet: edits made outside the lines API, cooking, sharing, and adding to the shopping list. Those happen in the browser and need a reporting endpoint.

## Build, tests and CI

**Build.** `npm run build` runs `vite build`. It writes the Paraglide message modules first, which the type check and the unit tests import, so any check run on a clean checkout must build first (CI does this).

**Unit tests.** `npm test` runs Vitest in two projects: `server` (Node, `src/**/*.spec.ts`, with `src/lib/server/test-env.ts` setting up the environment) and `client` (a browser project for `*.svelte.spec.ts` files, run in Chromium). The client project currently holds only the example spec from the Vitest template.

**End-to-end tests.** `e2e/` holds Playwright tests that drive the built app in a phone-sized browser (Pixel 7 viewport). They cover adding and editing recipes, photos, the menu and selection, shopping, scaling, translation and the recipe flow. `npm run test:e2e` builds the app, starts it with `scripts/local-stack.ts` (DynamoDB Local and the S3 emulator, with sign-in and machine translation off), runs the tests and keeps nothing afterwards. `npm run test:e2e:deployed` runs the same tests against the throwaway `e2e` stage (see Deploying).

**Continuous integration.** `.github/workflows/ci.yml` runs on every push to `main` and on every pull request:

| Job      | What it runs                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `check`  | Prettier and ESLint (`npm run lint`), `vite build`, `svelte-check`, Chromium, and the unit tests.                                         |
| `e2e`    | Java 21 for DynamoDB Local, Chromium, and `npm run test:e2e`. The Playwright report and traces are uploaded when a test fails.            |
| `deploy` | Only on `main`, after `check` and `e2e` pass, and only after a reviewer approves it in the `production` environment. See Deploying.       |
| `smoke`  | After the deploy: `scripts/smoke-prod.ts`, a read-only check of the live site. It is not a gate; the deploy is already live when it runs. |

## Deploying

The deployment uses SST v3 in `eu-west-1` (Ireland). The server runs on AWS Lambda on Node.js 24 (`nodejs24.x` in `sst.config.ts`). It creates the table, the photo bucket, a Cognito user pool with no self sign-up, a sign-in domain, the SvelteKit site on CloudFront and a monthly cost alarm.

**Normal release: push to `main`.** The `deploy` job runs after the `check` and `e2e` jobs pass. It waits for approval in the GitHub `production` environment, then:

1. assumes the `recipes-github-deploy` role through OpenID Connect (OIDC) (no AWS keys are stored in GitHub). The role's ARN is the `AWS_DEPLOY_ROLE_ARN` variable;
2. applies pending data migrations: `scripts/migrate.ts up` (see Data migrations below);
3. runs `npx sst deploy --stage production`, with `APP_ORIGIN` (the `APP_ORIGIN` variable) and `BUDGET_EMAIL` (the `BUDGET_EMAIL` secret) set.

The `smoke` job then checks the live site. Concurrent deploys are queued. The production deploy runs only `vite build`; lint, type checks and the tests run in the earlier jobs, not again in the deploy.

`APP_ORIGIN` is required on every production deploy, or the sign-in callback and the invitation links point at a placeholder address. Production is `https://dox9mfbva3xj.cloudfront.net`.

**Manual deploy** (first setup, or when CI is unavailable):

1. Sign in to AWS on your machine (`aws login` or your usual profile). Set `BUDGET_EMAIL` to the address the cost alarm should email.
2. Set the session secret once per stage: `npx sst secret set SessionSecret <at least 32 random characters>`.
3. First deploy: `npx sst deploy --stage production`. It prints the site URL.
4. Second deploy, so the sign-in client accepts the site's address: `APP_ORIGIN=<that URL> npx sst deploy --stage production`. Until this step the sign-in callback is a placeholder, because the first deploy cannot know the address.
5. On a release that ships data migrations, run them before the deploy that depends on them: `npx sst shell --stage production -- tsx scripts/migrate.ts up`. The table only exists after the first deploy.
6. Invite each user in the language they should get: `npx sst shell --stage production -- tsx scripts/invite-user.ts <email> [en|es|ca|ru]`. Cognito emails them a temporary password and the sign-in and install links, written in that language. They are asked to choose their own password at the first sign-in. Users cannot sign themselves up.

**Data migrations.** `src/lib/server/migrations.ts` holds numbered data migrations (`0001-name`), each with `up` and `down`. Applied ones are recorded in the recipe table as `MIGRATIONS / APPLIED#<id>`. `up` applies pending ones in order and stops at the first failure. `rollback <id | none>` undoes the ones after `<id>`, newest first. The list is currently empty. Release rule: a release only adds data (new fields, items and indexes); removing or reinterpreting data waits for a later release, once no code reads the old form. Never change or reuse a released id.

**Testing the deployed app.** `npm run test:e2e:deployed` deploys the `e2e` stage (its own table, bucket, user pool and site), creates a test user with a random password, runs the same end-to-end tests against the site, then deletes the test user and removes the stage. It sets that stage's `SessionSecret` and a placeholder `YouTubeApiKey`, and turns translation off on it. It needs AWS credentials and creates real resources for the few minutes it runs. It never touches production.

The Cognito domain defaults to `recipes-<stage>`. Set `COGNITO_DOMAIN_PREFIX` before the first deploy if that name is taken.

Not yet set up: a custom domain. The site is served on its default CloudFront address and certificate. A custom domain needs an AWS Certificate Manager (ACM) certificate in us-east-1 and a Route 53 record. Add the commented `domain` block in `sst.config.ts`, then set `APP_ORIGIN` to match. Cognito is not in front of CloudFront; the Cognito domain is used only for sign-out.

### Security notes

- Every page and `/api/**` route needs a session, except the sign-in page, sign-out and static files. Unauthenticated API calls get `401`; pages redirect to `/signin`. Recipes are not readable without signing in.
- Machine translation needs a session, so translation spend stays with the household.
- The AWS budget alarm emails at 80% of $10 of actual spend and at a forecast of 100%. At 80% of actual spend, a budget action attaches a deny-all policy to the server's role, which stops the app's AWS calls. To undo it, detach `StopAppPolicy` from the server role in AWS Identity and Access Management (IAM).
- Sessions are HMAC-signed httpOnly cookies. The Cognito ID token is checked against the pool's published keys (RS256, issuer, client id, expiry).
- Sign-in is the app's own email and password form. The browser posts it to the app's server over HTTPS, and the server calls Cognito's sign-in API (`USER_PASSWORD_AUTH`). The browser never calls Cognito directly. Cognito's hosted sign-in pages and the authorization code flow are not used. Accounts with a temporary password are asked for a new one.
- Sign-out ends the Cognito session too, through the hosted domain's `/logout`.
- The metered endpoints (translate, OCR, import) have a per-user rate limit. This is a safety net per server instance; the AWS budget alarm is the real cost cap.
- Image uploads are checked for size and for PNG or JPEG content.
- Recipe text is shown as text, never as HTML. Notes use a small markup subset (`src/lib/recipes/notes.ts`).

## Status

| Phase | Scope                                                                                                                                        | State                                                                                                            |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1     | Storage interface                                                                                                                            | Done                                                                                                             |
| 2     | Cognito sign-in, rate limits                                                                                                                 | Done; sign-in works on the deployed site                                                                         |
| 3     | Progressive Web App (PWA): manifest, icons, install page, wake lock, offline reading, sign-out                                               | Done; the app icon is the dumpling design                                                                        |
| 4     | Photo capture, list thumbnails, per-item notes, rich text, side-by-side translation edit, in-place language switch, tap targets and contrast | Done. The translated recipe body still waits for the translation service the first time a language is shown      |
| 5     | AWS (SST v3), DynamoDB and S3 storage, migration, budget alarm and stop, per-user language setting                                           | Deployed to production (eu-west-1). Per-user language saved on the server                                        |
| 6     | Browser tests for the main flows                                                                                                             | Done: Playwright end-to-end suite in `e2e/`, run in CI. The Vitest browser project has only the template example |
| 7     | CI and deploy: GitHub Actions checks, end-to-end tests, approval-gated production deploy, read-only smoke checks                             | Done. Pushes to `main` deploy after approval                                                                     |
| 8     | Data migrations framework (`src/lib/server/migrations.ts`), run before each deploy                                                           | Done. No migrations yet                                                                                          |
| 9     | Usage counts per recipe, with a summary script; no person recorded                                                                           | Done. Edits outside the lines API, cooking, sharing and the shopping list are not counted yet                    |

The domain is not chosen yet. The site runs on the default CloudFront address.

## Known issues

- **Safari:** the recipe list does not load in Safari ("Service Worker context closed" on reload). Firefox and Chrome work. Not fixed yet; offline reading must keep working.
- **Passkeys and authenticator codes:** not set up. Cognito will not require an authenticator code while the passkey setting is "single factor", and a passkey on the app's `*.cloudfront.net` address cannot be used on the Cognito sign-in domain. A custom domain shared by the app and the sign-in page is needed first, with an AWS Certificate Manager (ACM) certificate in us-east-1.
- **Service worker updates:** an installed app keeps the old version until its browser swaps it. On iPhone, close the app fully and reopen it, or remove and re-add it; on Android, clear the app's storage.
