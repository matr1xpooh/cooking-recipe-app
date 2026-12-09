# Recipe App — Build Brief

Standing brief for building and changing this repository. It states what the app must do and how it is built. Operational steps are in [README.md](README.md).

## 1. Purpose

A personal recipe book for 1–10 known users (household, family, friends). Users save recipes from videos and web pages, keep notes and photos with them, cook through them step by step, build a shopping list, share a recipe as text with its photos, and read every recipe in their preferred language. Mostly used on phones.

## 2. Access

- No public sign-up. Accounts are created by the owner, either with a one-time invitation link (`/invite` makes it, for the emails in `ADMIN_EMAILS`; `/join/<token>` is where the friend sets an email and password; the link works once and expires after 7 days), or by script in Amazon Cognito (user pool, username is the email, sign-up disabled).
- Every page and every `/api/**` route needs a signed-in user. Signed-out requests to pages redirect to `/signin?next=…`; API requests get `401`. Open without sign-in: the sign-in page, `/auth/logout`, and static files (`/_app/`, `/icons/`, `robots.txt`, `favicon.svg`, `manifest.webmanifest`, `service-worker.js`).
- Local development may set `AUTH=off`. That is the only bypass; a deployed server never runs without sign-in.
- Sign-in: the app's own email and password form. The browser posts to the app's server, which calls Cognito's `InitiateAuth` with `USER_PASSWORD_AUTH`. The browser never calls Cognito directly. A user with a temporary password is asked for a new one (`NEW_PASSWORD_REQUIRED` challenge).
- The server verifies the returned ID token: RS256 signature against the pool's JWKS (by `kid`), issuer, audience (client id), token use, and expiry.
- Session: an HMAC-signed, httpOnly cookie holding the user's identity, valid 8 hours. Secret from `SESSION_SECRET` (at least 32 characters).
- Sign-out: clears the session cookie, then redirects to the Cognito domain's `/logout` with `client_id` and `logout_uri` set to `/signin`.
- Cognito app client: no client secret, `USER_PASSWORD_AUTH` and refresh-token flows only, ID and access tokens 60 minutes, refresh token 30 days. Invitation links create the account through Cognito's admin API with no email; the script-based invitation email is written in the locale the administrator picks (en, es, ca, ru), through a custom-message Lambda.
- Recipes are shared by all users. Recipe text is readable by signed-in users only.
- Machine translation is for signed-in users only.

## 3. Functionality

### 3.1 Recipes

- A recipe has: id, title, optional source URL (video or web page), optional start time in seconds, ingredient lines, ordered steps, notes, tags, images (zero or more), where the ingredient list came from (`typed`, `web` or `image`), `createdAt`, `archived`.
- Create a recipe, then edit it in place on the recipe page: text, ingredient and step lines, notes, photos, source link and start time. Add ingredients and steps on a recipe with none.
- Line editing: a line can become a section heading, a tip (the first step can have one), or be deleted.
- Archive, restore, delete, one or several at once. Select by press-and-hold on a recipe in the list, or Space on it. Delete asks for confirmation.
- A link with a start time opens the video at that time.
- Duplicate rule: two recipes are duplicates when source URL, start time and title all match. A save that would duplicate is rejected and the existing recipe is shown. Several dishes from one video are allowed.
- Sanitise on save: HTML character references in text are decoded, so stored text is plain text. Text is always displayed as text, never as HTML.

### 3.2 Import

- **From a URL:** fetch the public page (at most 3 redirects, at most 2 MB), and pre-fill title, ingredients, steps and a picture. For video descriptions, drop credit, hashtag and sign-off lines. Private and loopback addresses are refused.
- **From a photo:** the user takes a photo or picks a screenshot. Optical character recognition (OCR) through AWS Textract `DetectDocumentText` turns it into ingredient lines. Section headings, bullets and sub-headings in the result are dropped.
- Accepted images: PNG or JPEG, identified by file signature (not the client's type), at most 5 MB.
- Every imported field stays editable.

### 3.3 Notes

- Notes are free text on the recipe, and also attached to each ingredient or step.
- Note lines: a line starting with `> ` is a note on the line above it; `> - ` makes it a bullet. A line starting with `# ` in an ingredient list is a heading.
- Markup (no HTML): `**bold**`, `*italic*`, `[red]…[/red]` (colours: red, orange, green, blue, purple), and `[link text](https://…)`. Links accept only http and https; link text is plain. An unmatched marker runs to the end of the notes.

### 3.4 Photos

- Several images per recipe, shown as a gallery on the recipe page and in the form. Originals are kept in a private bucket; the server serves them.
- On a phone, "Take photo" opens the camera (`<input type="file" accept="image/*" capture="environment">`); "Choose photo" opens the library.
- The first picture is the thumbnail on the recipe's card in the list.
- Each picture has an "Edit image" menu: "Read text from image" (OCR, adds the ingredient lines the recipe does not have yet), add more pictures, or remove the picture.

### 3.5 Tags and search

- Built-in tags: meat, poultry, fish, vegetarian, soup, dessert, baking, drinks. A typed tag is available on every recipe.
- Up to 10 tags per recipe, each up to 30 characters, stored lowercase, no duplicates.
- Tag suggestions come from the ingredient list (word match, with a trailing `*` for stems).
- Tag manager: list with counts, merge tags, remove a tag from every recipe after confirmation.
- Search by title, ignoring case and accents. Filter by tag and by archived state.

### 3.6 Languages and translation

- Interface languages: Catalan (ca), Spanish (es), English (en), Russian (ru). The language switch updates the page in place, takes under 100 ms, and is saved to the user's account on the server. A new browser signed in to the same account opens in that language. Before sign-in or without a language cookie, the browser's preferred language is used.
- Recipe content (title, ingredients, steps, notes) is machine-translated with AWS Translate into the selected language on demand. Text is sent with `SourceLanguageCode: auto`; if Translate returns an unsupported language and the text contains Cyrillic characters, the call is retried with `ru` as the source. Other failures are reported as they are.
- The translation cache is on the server, in the table, keyed by a hash of the original text and the target language. A translation is made once for everyone.
- Same-language text is kept as it is.
- A user can edit a translation by hand. A hand-edited translation is flagged when the original changes, and can be reset, which discards the edit and translates again.
- "Read original" shows the original text. Edits made there change the recipe in every language.
- Tags display in the selected language.
- Translation fixes: when a translated ingredient is corrected by hand, the wrong word can be saved as a fix. A fix replaces that word in the original text before translation, for every recipe in that language. A fix can apply only to lines measured by volume or by weight.

### 3.7 Phone experience

- Mobile-first, usable one-handed: large tap targets, high contrast.
- Progressive Web App: a website that installs to the home screen (manifest, icons, full-screen launch). No app store.
- `/install` shows a QR code of the app's address and the "Add to Home Screen" steps for iPhone (Safari → Share → Add to Home Screen) and Android (Chrome → menu → Install app).
- The screen stays awake (Screen Wake Lock API) while a recipe or cooking mode is open.
- Service worker: caches the app shell and the recipes already viewed, so they open without a connection. Offline reading works for viewed recipes.
- Text size: an A− / A+ control in the menu steps the root font size through eight steps: 56%, 70%, 84%, 98%, 112%, 128%, 144%, 168%. Default 112%. Saved per device.

### 3.8 Shopping list

- A recipe page has a "+ Shopping list" button.
- Several recipes can be added at once: select them in the list and choose Shopping list.
- A recipe is added at the scale it was shown at.
- The shopping list shows which recipes it covers, with a remove button for each.

### 3.9 Sharing

- "Share" on a recipe offers Send and Copy.
- Send opens the phone's share sheet with the text the page shows (the translation, the user's edited translation, or the original while "Read original" is on), and the recipe's photos when there are any.
- Copy copies the text only.

### 3.10 Cooking mode

- A cook page per recipe shows one step at a time, with the notes written under that step. Notes written before the first step are not shown.
- Voice commands, where the browser has speech recognition: "next", "back" and "repeat", in each interface language. Accented and plain spellings both count. Words: en: next, back, repeat; es: siguiente, atrás/atras, repetir; ca: següent/seguent, enrere, repeteix/repetir; ru: далее/дальше, назад, повтори/повторить.

### 3.11 Scaling and icons

- Set one ingredient's quantity and the other amounts rescale to match. ×½ and ×2 scale the whole recipe.
- Every amount in a line is multiplied and written the way it was written ("1/2" stays a fraction, "1,5" keeps its comma). Text around the amounts is unchanged.
- An ingredient line can begin with an emoji icon: typed by the user, imported, or picked from a word in the line. A picked icon is for display only; the recipe text does not change.

### 3.12 Usage counts

- One record per action: recipe saved, recipe deleted, photo added, translation shown, translation failed, import failed, sign-in. Each record has the recipe id where it applies and no person. Records expire after about 13 months (TTL).
- A script prints counts per action and per recipe for a number of days (default 7).

## 4. Architecture

### 4.1 Shape

- One SvelteKit 3 codebase (Svelte 5, runes) holds the UI and the server API under `src/routes/api/**`. No separate backend.
- Paraglide JS for the four interface languages (`messages/*.json`).
- Server clients: AWS SDK for DynamoDB, S3, Textract, Translate, Cognito.

### 4.2 Runtime on AWS (eu-west-1)

- SST v3, `sst.aws.SvelteKit`: the server runs on AWS Lambda `nodejs24.x`; static files are served from S3 through CloudFront. The site uses CloudFront's default address and certificate.
- Cognito user pool with no self sign-up, and a hosted-domain prefix (default `recipes-<stage>`). The hosted domain is used only for sign-out.
- DynamoDB: one table on on-demand billing. Layout is in §4.3. Production table has deletion protection and is retained on removal.
- S3: one private bucket for photos.
- Lambda role (least privilege): DynamoDB `GetItem`, `PutItem`, `DeleteItem`, `Query` on the table and its indexes; S3 access to the photo bucket; `textract:DetectDocumentText`; `translate:TranslateText`; `comprehend:DetectDominantLanguage`. No AWS keys in code or environment files. Local runs use the developer's standard AWS credential chain.
- Invitation email (script path only): a Cognito custom-message Lambda (no SES) writes the message in the admin-chosen locale.
- Invitation links: the server role may call `AdminCreateUser`, `AdminSetUserPassword` and `AdminDeleteUser` on this user pool only. Each link is stored as `INVITE#<sha256 of token>` in the recipe table, with a TTL of 7 days, and is claimed with a conditional update so it works once.
- Budget: AWS Budgets at $10 a month. Email at 80% of actual spend and at a forecast of 100%. At 80% of actual spend, a budget action attaches a deny-all policy (`StopAppPolicy`) to the server role. Budgets updates spend a few times a day, so the stop can come late.
- Rate limits: per user, in memory, per server instance, a token bucket on translate (20 capacity, 20 per minute), OCR (10, 5), import (20, 10) and import-image (30, 15). These are a safety net; the budget is the real cost cap.

### 4.3 Storage

- All persistence goes through the `RecipeStore` interface (`src/lib/server/store.ts`). Its one implementation uses DynamoDB and S3. Tests and local runs use DynamoDB Local and an S3 emulator, with the same code. Local runs point every other AWS endpoint at a closed port so nothing reaches AWS.
- Table keys `pk` / `sk`, JSON in `data`, and index `gsi1` (`gsi1pk`, `gsi1sk`, projecting `data`). Items:
  - `RECIPE#<id>` / `META`: the recipe. `gsi1pk = RECIPES`, `gsi1sk = createdAt`.
  - `RECIPE#<id>` / `TRANS#<lang>`: an edited translation.
  - `CACHE#<key>` / `TEXT`: one machine translation.
  - `USER#<sub>` / `PROFILE`: the user's language, in `language`.
  - `GLOSSARY` / `RULE#<id>`: a translation fix.
  - `ACTIVITY#<day>` / `<time>#<uuid>`: a usage record, with `expireAt` as TTL.
  - `MIGRATIONS` / `APPLIED#<id>`: an applied data migration.
- Photos are S3 objects at `<recipe id>/<image id>.png` or `.jpg`.
- The table layout is defined once, in `infra/table.ts`, and shared by the deploy and the local emulator.
- Recipe shape: `src/lib/recipes/recipe.ts`. Records are checked and filled in on read and save by `src/lib/recipes/validate.ts`, so older stored shapes must keep reading until a migration rewrites them.
- Data migrations: `src/lib/server/migrations.ts`, numbered `0001-name`, each with `up` and `down`, recorded in the table. The deploy runs them before `sst deploy`. Rule: a release only adds data (fields, items, indexes). Removing or reinterpreting data waits for a later release, once no code reads the old form.

### 4.4 Browser storage

- Recipes made before the server store existed may be in the browser's local storage and image store. On each app load, the app uploads any not already on the server, confirms each is saved, and then clears the browser copy. Nothing is cleared before the server copy is confirmed.

### 4.5 Build, test and deploy

- Build: `vite build`, which first generates the Paraglide message modules. Type checks and unit tests import them, so they run after the build.
- Checks: Prettier and ESLint; `svelte-check`; Vitest unit tests (`server` project in Node, `client` project in Chromium); Playwright end-to-end tests in a phone-sized browser (`e2e/`), run against DynamoDB Local and the S3 emulator with sign-in and translation off.
- CI (GitHub Actions, `.github/workflows/ci.yml`) on Node 24, on every push and pull request:
  - `check`: lint, build, type check, unit tests.
  - `e2e`: the end-to-end tests, with Java for DynamoDB Local. The Playwright report and traces are uploaded as an artifact on failure.
  - `deploy`: only on `main`, after `check` and `e2e` pass. Waits for approval in the `production` environment. Assumes an AWS role through OIDC with no stored keys. Runs data migrations, then `sst deploy --stage production`, with `APP_ORIGIN` (variable), `BUDGET_EMAIL` and `ADMIN_EMAILS` (secrets) set. Concurrent deploys are queued.
  - `smoke`: after the deploy, read-only checks on the live site. Not a gate.
- Development requires Node.js 24. `.npmrc` sets `engine-strict`.
- No secrets in the repository.

## 5. Screens

1. **Recipe list.** Title, and a menu at the top right holding the language switch, text size and sign-out (or a Sign in link when signed out). Links to add a recipe and to the tag manager. Active and Archived tabs. Search. Tag filters behind a Filters button, with Select beside it. Press-and-hold (or Space) selects recipes; the selection bar offers Shopping list, Archive or Delete. Cards show photo, title and tags.
2. **Recipe page.** Gallery, title, source link (with start time), ingredients, steps, inline notes, tags, language switch, "+ Shopping list", Share. Signed in: edit in place, add lines, manage photos, read text from a photo.
3. **New recipe.** Import from a URL or a photo, then the editable form. No separate edit page.
4. **Translation.** "Read original", "Reset edits", and the out-of-date flag (§3.6).
5. **Tag manager.** List with counts, merge, remove.
6. **Sign-in** and **Install** pages.
7. **Shopping list.** Recipes it covers, with a remove button for each.
8. **Cooking mode.** One step at a time, with its notes; voice commands where supported.

## 6. Quality bar

- TypeScript strict.
- Unit tests cover parsing, validation, duplicates, tags, scaling, cooking steps, translation caching, translation fixes, migrations, and the legacy-store conversion.
- End-to-end tests cover adding and editing recipes, photos, the menu and selection, shopping, scaling, translation and the recipe flow.
- Before a commit: `npm run check`, `npm run lint` and `npm test` pass. `npm run verify` runs them all with the end-to-end tests.
