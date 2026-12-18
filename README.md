# Family Board app

A small phone app for the two parents in one household. It works with a family's own
Google Sheet through an Apps Script web app, and installs from Chrome on Android
(a web app: its own icon, full screen, no app store).

**This folder holds no family data.** No names, no addresses, no token. Everything the app
shows comes from the family's own Apps Script web app after the phone has been set up.

## How a phone gets set up

The Sheet's **Family Board > Show my links** makes one link per parent, like
`https://<site>/#setup=...`. The part after `#` holds the web app address, that parent's
token and their name. Browsers never send the part after `#` to the website, so it never
reaches GitHub. The app reads it once, keeps it on that phone only, and wipes it from the
address bar.

## Files

| File | What it is |
|---|---|
| `index.html` | The page and its look (one indigo brand color, light and dark; each person keeps their color from Config). Its security rules only let it run its own script and talk to Google's Apps Script. Tapping a calendar event opens Google Calendar as a normal link. |
| `app.js` | Everything the app does: Add, Ask (questions to Claude through the family's own Apps Script, which can add things, with Undo for 10 minutes, plus the recent questions from the board and the app), Calendar (today and the next 7 days, in Arizona time, and adding events, with an optional countdown on the family's board), Lists (to-dos grouped by parent), Kids (with task timers and reminder times, and a Lists | Stats switch at the top for the kids' stats), Inbox (what the family's own Apps Script found in forwarded emails, waiting to be approved, plus music practice). A change shows on screen at once and saves in the background, one at a time; if it doesn't save, it comes back off. Lists and kid tasks can be picked several at a time to remove. Settings (icons, colors, how often it refreshes) are at the top. |
| `sw.js` | Lets the app open with no signal. It keeps a copy of these files only, never list data or the token. |
| `manifest.webmanifest` | The app's name, colors and icons, for installing. |
| `icon-*.png` | The app icon. |

## Changing it

Edit the files, then bump `VERSION` at the top of `sw.js` so phones drop their old copy.
Phones pick up the new version the next time the app opens with signal.
