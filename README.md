# Jote Pap · จดแป๊ป

A fast money tracker you open from your iPhone home screen. Plain HTML/CSS/JS, no build step.

- **Phone first**: what's left for today at the top, add an entry in two taps (category, then amount; recent names are one tap).
- **Desktop**: entry panel on the left, a dark "desk" on the right: pace, burn rate, month-end projection, runway, daily spend with plan and 7-day average, category table against last month, weekday profile, stats, 6-month table and top items. On mobile it is the Insights tab.
- **Monthly template**: fixed costs and salary are added on the 1st of each month. Water and electricity start blank; fill them in from the Month tab. Edit the template in Settings (tap the avatar).

## How the numbers work

- **Pool** for the month = income − fixed costs − saving.
- **Daily budget** = (pool − spending before today) ÷ days left including today.
- **Left today** = daily budget − spent today.
- Spending means Food, Shopping and Etc. Amounts accept sums like `45+30`. Etc. also takes negative amounts (`-50`) to correct the money left after a wrong entry.

## Storage

Each month is one small record (a few KB, even with many entries a day), so a year is about 12 records.
The app only loads the month you are looking at, the 5 before it (for the 6-month chart) and the current month.
Older months stay stored but are never downloaded until you go back to them or export a CSV, so it stays just as fast after years of use.
The app files are cached on the phone (`sw.js`), so it opens instantly and works offline. After an update, the new version shows on the next open.

## Run it

Open `index.html` through any static server (or GitHub Pages). Without Firebase it runs on this device only (localStorage).

## Turn on Google sign-in (sync across devices)

1. Create a project at <https://console.firebase.google.com>.
2. **Build > Authentication > Sign-in method**: enable **Google**.
3. **Authentication > Settings > Authorized domains**: add `0xtrvkc.github.io` (or your domain).
4. **Build > Firestore Database**: create a database, then paste `firestore.rules` into the **Rules** tab. To allow only your Google account, add the email check described in that file (in the console, so it stays out of this public repo).
5. **Project settings > Your apps > Web**: register a web app and copy its config object into `config.js`.

The Firebase web config is a public identifier, not a secret; access is controlled by the Firestore rules.

## Add to iPhone home screen

Open the site in Safari → Share → **Add to Home Screen**.
