# Geo Tag App

A Next.js dashboard for assigning physical verification cases to six employees and receiving GPS-tagged photos. This standalone edition uses independent credentials and a local SQLite database through libSQL. It ships with synthetic examples and no production data.

## Run locally

Install Node.js 24. From the project directory, run

```sh
npm ci
npm run setup
node -e "require('node:fs').writeFileSync('.env.local', 'ADMIN_PASSWORD='+require('node:crypto').randomBytes(32).toString('hex')+'\\n',{flag:'wx',mode:0o600})"
npm run dev
```

Open [the admin login](http://localhost:3000/) and use the generated password from your private .env.local file. Keep this file out of Git. The app will refuse admin passwords shorter than 32 characters. Run setup once on a fresh database. By default it creates geo.db and evenly distributes 18 sample cases with dummy phone numbers. Do not send WhatsApp messages to test numbers.

## Workflow

1. In Employees, create a password for each ID from EMP1 to EMP6. Share each credential separately and privately. Reset removes the credential and existing sessions. Pause suspends access.
2. Sign in at [the employee portal](http://localhost:3000/?employee). Search by reference, name or phone and filter by status and dates. The server scopes employee queries by assignment.
3. Confirm consent before preparing a WhatsApp draft. The employee must send the message and record the result. Manual confirmation does not verify delivery. Links are bearer credentials and expire after seven days. Reassigning a pending record revokes its current link.
4. Open the camera link on a device with HTTPS or localhost, allow camera and location, check the preview, then retake or submit. Both dashboards check for submission changes. Photo access requires a valid authorized session.

## Optional private import

For an empty database, use `npm run setup -- /absolute/private/records.json` instead of the demo setup. Keep imports outside this repository. Supply a JSON array of objects with a unique GSM reference, name, ten-digit Indian phone as a string, creation date and optional state and birth date. Example using dummy values

```json
[{"id":"GSM-TEST-001","name":"Example","phone":"0000000000","created":"2026-01-01","state":"Example","dob":"1990-01-01"}]
```

Setup shuffles the references before assigning one employee per case. This does not migrate an existing deployment or its assignment history.

## Checks and deployment notes

Run `npm run build` followed by `npm test`. Tests launch a temporary local server and database. They exercise permissions and upload handling without contacting WhatsApp or requesting real GPS data.

For hosted use configure a durable database through DATABASE_URL and DATABASE_AUTH_TOKEN, set APP_ORIGIN to the canonical HTTPS origin without a trailing slash, and protect ADMIN_PASSWORD as a runtime secret. Pass database settings to the setup script through the shell environment. Local files are unsuitable for ephemeral servers. Production sessions require HTTPS. Never publish a database or credentials in Git.

Review upload limits, private photo storage capacity, access logs, backups, data retention, rate limiting and location provider terms before processing real cases. BigDataCloud receives coordinates, OpenStreetMap receives tile requests and WhatsApp receives the message when the chat opens. Device-reported GPS is not proof of physical presence.

## Recovering from a workspace error

1. Check Vercel runtime logs for the failing request. The API logs a limited failure category without request data. Check the production environment's DATABASE_URL and DATABASE_AUTH_TOKEN against the intended durable database.
2. Run `npm run check:db` in a trusted shell with those variables set. This checks connectivity and selected columns without reading employee rows or testing writes. If the schema check fails, compare the database with schema.sql and back up existing data before applying reviewed migrations. Do not run the demo setup on an existing database.
3. After correcting configuration, redeploy and verify signed-out startup returns 401 with a sign-in prompt. This path skips storage. Verify real database access separately with a test employee login, dashboard load, reload and sign-out.

## Render API with a Vercel frontend

Deploy the Node web service from this repository in Singapore. Use the commands in render.yaml. The root page checks that the process is running. Before directing traffic, set DATABASE_URL, DATABASE_AUTH_TOKEN and ADMIN_PASSWORD as Render secrets. Use the existing remote database. Never run setup against it. Set APP_ORIGIN to https://geo-tag.vercel.app on Render. Keep RENDER_API_ORIGIN unset on Render.

Verify /healthz returns HTTP 200 with ready true and check sign-in using a test account. On Vercel only, set RENDER_API_ORIGIN to the exact verified HTTPS service origin without a trailing slash. Rebuild Vercel. The frontend proxies /api and /healthz. Verify the employee dashboard and sign-out through Vercel. To roll back, restore the previous Vercel deployment.
