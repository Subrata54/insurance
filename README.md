# RenewDesk

Vehicle insurance expiry tracking and WhatsApp reminder application.

The latest commit's `insurance-reminder (1).zip` archive has been extracted into the [`insurance-reminder`](./insurance-reminder) directory. See that directory for the complete application source.

For project-specific setup and deployment instructions, see [`insurance-reminder/README.md`](./insurance-reminder/README.md).

## Deploy to GitHub Pages

Every push to `main` runs `.github/workflows/deploy-pages.yml` and publishes the static application under the repository's GitHub Pages site.

GitHub Pages supports static files only. Database access and the WhatsApp/API routes require a server deployment such as Vercel; those features do not run on GitHub Pages.

## Full application deployment (works on Vercel's free Hobby plan)
1. Push this folder to a GitHub repository.
2. vercel.com → **Add New → Project** → import the repository → **Deploy**. No environment variables are needed.
3. Open the app. It shows **Connect a database**. In Vercel: project → **Storage** → **Create Database** → **Neon** (region Mumbai/Singapore, free) → **Connect** to the project → **Deployments → Redeploy**.
   Tables are created automatically the first time the app runs.
4. In the app: **Settings → Connect WhatsApp**:
   1. Paste the access token, Phone Number ID, WhatsApp Business Account ID, and the App secret (recommended) → **Connect**.
   2. Pick your approved template and choose what fills each `{{variable}}` → **Use this template**.
   3. Copy the Callback URL and Verify token into Meta → WhatsApp → Configuration → Webhook, then subscribe to **messages**.
   4. Send a test message to your own number.

## What you need from Meta (developers.facebook.com + business.facebook.com)
- A verified Meta Business account, and a WhatsApp Business Platform (Cloud API) app.
- A phone number that is not already used in the normal WhatsApp app.
- A **permanent System User token** with `whatsapp_business_messaging` and `whatsapp_business_management`.
  The temporary token on the API Setup page expires after 24 hours.
- An approved template, category **Utility**, for example:
  ```
  Hi {{1}}, the insurance for your vehicle {{2}} expires on {{3}}.
  Please renew on time to stay covered. Reply STOP to stop these reminders.
  ```
  Templates with a media header, a header variable, or a dynamic-URL button are not supported. The Settings page tells you if one won't work.

## Sending schedule
- **Send now** (Reminders page) sends continuously while the page is open.
- Vercel runs the sender once a day between 9:00 and 9:59 AM IST (about 4,000 messages per run). Hobby plans allow only daily jobs.
- To send automatically all day: create a free job at cron-job.org that opens the **Auto-send URL** shown in Settings every minute.
- Optional: set `CRON_SECRET` in Vercel to protect that URL. Vercel's own scheduler then sends it automatically.

## Reliability
- The queue is stored in Postgres. Rows are locked while being sent (`FOR UPDATE SKIP LOCKED`), so the scheduler and "Send now" never send the same message twice.
- Temporary errors are retried with backoff (1m, 2m, 4m … up to 6h, max 8 attempts). When WhatsApp rate-limits, sending pauses for 60 seconds without using up an attempt.
- **Retry all failed** re-queues every failure, except numbers that are not on WhatsApp and customers who opted out.
- Customers who reply **STOP** are marked as opted out, and their queued messages are cancelled. **START** opts them back in.

## Legal checklist (India)
- Soliciting insurance renewals requires an IRDAI licence (insurer, agent, POSP, broker or corporate agent). Message only your own customers.
- WhatsApp Business policy requires prior opt-in, and you must honour opt-outs.
- Use only your own customer data. Bought or scraped vehicle-owner lists are not a lawful source.
- DPDP Act 2023: notice and consent duties apply from May 2027. Start collecting consent now.

## Local development
`DATABASE_URL=postgres://… npm run dev`. Turn on **Test mode** in Settings to simulate sending.
`npm run seed:fake` creates `sample-200000.csv`. Optional env `WA_DRY_RUN_FAIL_RATE=0.2` simulates failures.
