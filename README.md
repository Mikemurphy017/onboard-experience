# Onboard Experience

The client onboarding funnel. One funnel per Client Success Manager, at `/<rep>` (for example `/lloyd`). The bare domain redirects to the default funnel.

## The funnel

1. **Questionnaire**: name, firm and email, then four questions:
   - Who is your ideal client?
   - What are their biggest pain points?
   - What specific problems do you help them solve?
   - What services or strategies do you provide to help them get there?
2. **Onboarding video**: 60–90 seconds. The calendar stays locked until it ends. MP4 videos can't be skipped ahead; YouTube unlocks on the video's end event. Clients can rewatch any time.
3. **Schedule the call**: the rep's Roam booking page, embedded, with the earliest bookable date shown (3 business days out, US Eastern).

Progress is saved in the client's browser, so they can leave and come back to the same step.

Each client gets one row in the **Onboarding Funnel** tab of the Google Sheet: answers when they submit, then a timestamp when they finish the video and when they reach the calendar.

## Files

| File | What it does |
| --- | --- |
| `funnels.js` | Per-rep settings: names, Roam booking pages, video URL |
| `index.html` | The funnel page (questions are the `Q` array near the top of the script) |
| `server.js` | Zero-dependency Node server: serves each funnel, `POST /submit`, `POST /event`, `GET /health` |
| `tools/google-sheets-onboarding-webhook.gs` | Apps Script (v2) that writes rows and progress to the Sheet |

## The 3-business-day booking window

Step 3 is a time picker the funnel draws itself, on top of the rep's Roam booking page:

1. The server asks Roam's public booking API for the rep's open times (`GET /slots?rep=colin`) and drops everything before the 3rd business day (US Eastern). Change `businessDays` in `funnels.js` to move the line.
2. The client picks a day and time, shown in their own time zone. Their name and email come from the questionnaire.
3. **Confirm booking** posts to `/book`. The server checks the time again against fresh availability and the 3-day rule, then books it in Roam. Roam sends the calendar invite. The Sheet gets the time in **Call booked for**.

**Each rep's Roam booking page must allow agent booking** (Roam: booking page settings, "AI agents can book via API"). Until it does, the funnel falls back to showing the Roam page itself (`lobbyShort`/`lobbyLong`), which can't hide early slots.

## Adding a rep

Add an entry to `funnels` in `funnels.js` with `repName`, `repFull`, `roam.handle` (from `ro.am/<handle>`) and `lobbyShort`/`lobbyLong` (the fallback page), then push. The funnel is live at `/<key>`.

## The video

The onboarding video is `media/onboarding.mp4` (2:27, compressed for the web) with the still `media/onboarding-poster.jpg`. The server streams it from `/media/`. Clients can't skip ahead past what they've watched, and the calendar unlocks when it ends.

To replace it, swap those files (same names) and push. A YouTube link in `videoUrl` in `funnels.js` also works.

## Google Sheet setup

1. Open the Sheet > **Extensions › Apps Script**, replace everything with `tools/google-sheets-onboarding-webhook.gs`, and save.
2. **Deploy › Manage deployments**, edit the existing deployment, choose **Version: New version**, and deploy. The `/exec` URL stays the same. For a first-time setup, use **Deploy › New deployment › Web app** (Execute as **Me**, access **Anyone**) instead.
3. Open the `/exec` URL in a browser: it should say `OK: onboarding webhook v2.0 …`.
4. In Railway, `SHEET_WEBHOOK_URL` must be that `/exec` URL.

The server only writes to a v2 script; with an older one, submissions fail and the client is offered a **Copy answers** button.

## Run locally

```bash
SHEET_WEBHOOK_URL=https://script.google.com/macros/s/.../exec npm start
```

Then open http://localhost:3000/lloyd.

## Deploy

Railway deploys this repo on every push to `main` (`npm start`).
