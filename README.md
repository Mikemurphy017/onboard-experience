# Onboard Experience

A one-question-at-a-time onboarding questionnaire that financial advisors fill in before their onboarding call. Each submission is added as a row in a Google Sheet.

**Questions**
1. Name, firm, email
2. Ideal client(s)
3. Client pain points (why they work with you)
4. Your superpower (how you solve those pain points)
5. Targeting exclusions (optional)

Then a review screen and a thank-you screen. Progress is saved in the advisor's browser as they type.

## Files

| File | What it does |
| --- | --- |
| `index.html` | The form (questions live in the `Q` array near the top of the script) |
| `server.js` | Zero-dependency Node server: serves the page, `POST /submit` forwards to the Sheet, `GET /health` |
| `tools/google-sheets-onboarding-webhook.gs` | Apps Script that appends each submission to the Sheet |

## Google Sheet setup

1. Open the responses Sheet and go to **Extensions › Apps Script**, paste `tools/google-sheets-onboarding-webhook.gs`, and save.
2. **Deploy › New deployment › Web app**, with "Execute as" set to **Me** and "Who has access" set to **Anyone**.
3. Open the `/exec` URL in a browser: it should say `OK: … connected to sheet …`.
4. In Railway, set the service variable `SHEET_WEBHOOK_URL` to that `/exec` URL.

The script writes to a tab named **Onboarding Responses**, creating it and its header row on the first submission. If the webhook isn't set or fails, the form shows an error and offers a **Copy answers** button so nothing is lost.

## Run locally

```bash
SHEET_WEBHOOK_URL=https://script.google.com/macros/s/.../exec npm start
```

Then open http://localhost:3000.

## Deploy

Railway deploys this repo on every push to `main` (`npm start`).
