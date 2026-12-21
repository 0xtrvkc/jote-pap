# Jote Pap · จดแป๊ป

A fast money tracker you open from your phone's home screen. Plain HTML, CSS and JavaScript: no build step, no ads, no tracking.

Live: <https://0xtrvkc.github.io/jote-pap/>

## What it does

- **Phone first.** The yellow box shows what you can still spend today. Add an entry in two taps: a category, then the amount. Each category has a small icon. Three quick buttons, **Lunch**, **Dinner** and **Drink**, switch to Food, fill in the name and bring back the last amount you used for it. Amount boxes work like a spreadsheet cell: type `+20+50`, `45+30`, `3*45` or `(120+80)/2` and it turns into the result when you leave the box or press Enter. On a phone, a row of + − × ÷ ( ) = keys sits above the number pad while an amount box is open.
- **Fixed & income chat.** The round yellow button holds rent, bills, salary and savings, shown as chat bubbles. Tap a number to change it, add or remove lines, and use the arrows to switch months. It always opens on the current month, and the red dot counts bills still waiting for an amount.
- **Monthly template.** Fixed costs and salary are added on the 1st of each month. Water and electricity start blank so you can fill them in. Edit the template with the gear in the chat, or by tapping your avatar.
- **Four sections.** On a phone, the bar at the bottom switches between **Today** (summary, add form and today's list, one compact line per entry), **Data**, **Card** and **Insights**. On a computer, Today stays on the left and a switch above the right side picks Data, Card or Insights.
- **Data table.** Every entry in one table: Date, Name, Category and Amount.
  - Each day has its own colour: red, blue and yellow tints in turn, with a strip of the full colour on the left. A day keeps its colour however you sort. When sorted by date, the date shows only on a day's first row.
  - Tap a column title to sort, tap again to reverse.
  - Filter by name, category, "Blank only" (bills still to fill in) and time range: the month in the top bar, the last 3 months, that year, or all time.
  - The line above the table totals what you see: rows, spent, income, fixed and saving.
  - Tap a row to edit or delete it; on a phone you come back to the table after saving.
  - **Export CSV** downloads exactly the rows you see.
- **Credit card.** Reads the CardX alert emails ("แจ้งการทำรายการผ่านบัตรที่ลงท้ายด้วย …") with fixed rules, no AI. The shop, amount, currency, date and credit left are pulled out of the email text.
  - The blue box shows what you owe on the card now and have not paid yet (card limit − the latest "credit left"), across all months. Type the card limit once in the box (or in Set my balance). Under it: this month's card spend and the credit left. Without a limit it shows only this month's card spend.
  - **Press and hold** the big number (or press **Set owed**) to type what you owe yourself, for example right after paying the card bill. With no limit yet, the app works the limit out from it, so later emails keep the number right. Otherwise the typed amount holds until CardX's next email; after that new charges are added on top of it, unless the "credit left" went up (a payment reached CardX), and then CardX's own number takes over. **Use CardX** goes back to CardX's number. Once you have set your balance this month, changing the card owed keeps Month left where it is (your bank hasn't changed) and moves only "after card".
  - New charges wait in **To check**. Nothing counts in your budget until you press its button, so you can verify each one first. **Add all** does them all at once.
  - Each charge says what pressing its button will do:
    - **Link**: you already typed the same amount within a day (for example "socks ฿115" for a SHOPEE ฿115 charge). The two are tied together and nothing is counted twice.
    - **Update** a fixed cost: a charge whose shop name contains one of your Fixed & income bills (for example TRUEISERVICE PAY → "TrueiService Pay"), and AIA, Netflix, iCloud, gg drive, claude and TRUE charges, fill in that month's bill instead of adding a second one. Bills from Fixed & income are never linked just because the amount matches.
    - **Add**: a new entry, with the category from shop rules (7-11, Grab Food, Lotus… → Food; Shopee, Lazada, Uniqlo… → Shopping; anything else → Etc.).
  - **Put in** lets you choose where a charge goes before you add it: daily spending (a new entry), one of your Fixed & income bills, or an entry already in Data with the same amount. A bill you pick is remembered for that shop.
  - **Edit** changes the name, category, baht amount and date. A charge in another currency (USD) waits for you to type the baht amount. The app remembers what you choose for a shop and suggests it next time.
  - **Skip** keeps a charge out of Data. **Redo** on an added charge takes it back out of Data and returns it to To check, so you can choose again. Tap an added charge to edit or delete it. Entries that came from the card show a small "card" tag in Data.
  - **Split** is for one payment that covers several things (at 7-11: noodles ฿50 Food + razor ฿80 Shopping). Type each part with its own name, category and amount. A part left without an amount gets what is left. Each part becomes its own entry in Data, tied to the one charge. Tap the charge to change the parts, or press Redo to take them all out.
  - **Refunds** (แจ้งการทำรายการคืนเงินสำเร็จ) wait in To check with a green "Refund" tag. Adding one puts a negative entry ("Refund · shop") in the category of that shop's charge, so the money comes back to your budget. It links instead if you already typed the refund by hand. "Owed on card" goes down by the refund straight away; the next charge email's "credit left" already includes it.
  - **Paste a card email** reads an email the script doesn't fetch, such as a refund: copy the email text in Gmail and paste it in. The same email pasted twice is added once. A pasted charge is timed on its own day, so an old charge can't replace the newest "credit left"; a pasted refund is timed when you paste it.
  - Emails the rules can't read are listed separately, so nothing is dropped silently.
  - Alerts forwarded from another inbox work too, as long as the forwarded text still shows CardX's address. Forwarding the same email twice adds it once.
  - Emails are checked when the app opens, when you open Card, when you come back to the app (at most every 2 minutes) and with **Check email**. Only charges from your first month in the app onward are fetched.
- **Insights desk.** On a computer it is the right side's default view; on a phone it is the Insights tab. It covers:
  - Pace, burn rate, month-end projection and runway.
  - Daily spend against the plan, with a 7-day average. Tap a day to list what was bought.
  - Categories against last month, a weekday profile, 6-month history and top items.
  - A deep dive: chance of finishing the month above zero, expected month-end balance with a 90% range, mean and standard deviation per day, a histogram, outlier days, a 60-day band and a 6-month calendar heatmap.
  - A readout at the very end: the same numbers written out as plain sentences, covering position, the daily pace needed to finish at zero, the 30-day trend, the last 7 days, weekends, whether heavy days come in runs, big purchases and which category drives the swings. Each note has its test statistic underneath and says "noise" when the effect is weaker than 2 standard errors.
- **Friends owe me.** When you pay for a friend and they pay you back later, press **Friend owes me** under the amount, type their name and what they owe (leave it blank for an equal share; add more friends for a group dinner). The entry keeps the whole amount. Insights and the Data totals count only your share, but Today and Month left count the money as gone until the friend pays you back, because it isn't in your bank. Press **Paid** in "Owed to me" when they pay: a "Paid back · name" income entry goes on that day and Month left goes up by it. It works on any entry: food, bills, and card charges (tap the charge in Data to edit it).
  - In Fixed & income, the people button next to a bill opens it with the split box.
  - To split a bill every month, type the friend's name under it in the monthly template (for example electricity → Ploy). Each month's bill then shows "Ploy owes ฿600" as soon as you fill in the amount. Saving the template also adds the split to this month's bill.
  - **Owed to me** under Today lists what each friend still owes. Press **Paid** (or **All paid**) when they pay you back. Your budget doesn't move, because it never counted their share.
  - Data shows the friend's part next to the name, and its line of totals adds "Friends owe". CSV exports have "my share" and "friends owe" columns.
- **Set my balance** (Settings, or **press and hold Month left**). Type your bank balance; the Card debt box is filled in with the app's Owed on card (change it if it's wrong, and that becomes the Owed on card everywhere). Untick any bill not paid yet or income not received yet. The preview shows both numbers before you save:
  - **Month left** = bank − unpaid bills + income still to come (money friends still owe you isn't counted until they pay)
  - **After card bill** (what you really have) = Month left − card owed

  It changes one "Balance fix" entry, dated yesterday, so Today shows exactly those two numbers. Card charges still in To check are already in the card owed, so adding them later moves neither number. The Balance fix moves Month left but isn't spending: it never counts as spent today, and Insights leaves it out of the daily rate, the charts and the biggest purchases (the projection adds it once). The fix belongs to one month: a new month starts again from its own income and bills, so set your balance again early each month.
- **Pull down to refresh.** On the home-screen app there is no reload button, so pull the page down from the top and let go when the circle turns yellow. It checks for a new version and reloads.
- **Fix mistakes.** Tap any entry to edit it; while editing there is also a Delete button. × deletes it with an undo. A negative amount in Etc. (`-50`) puts money back to correct what's left.
- **Sync status.** The pill next to Today says where your entries are: *All synced*, *Saving*, *Offline* (saved on the phone, sent when you're back online), *Not saved*, or *Device only* in Try it now mode. Each added or edited row gets a small sticker until the server confirms it.
- **Opening screen.** The app never opens to a blank page. If starting takes more than 8 seconds it says where it stopped and offers **Try again** and **Reload fresh copy** (which fetches the newest app files and keeps your data).
- **Settings tools.**
  - **Check my data** shows how many months and entries the server holds for your account.
  - **Move entries from the old database again** (shown after Check my data) copies anything still in the old Firestore database across. It skips what's already there.
  - **Add missing template items to this month** adds bills from the template that this month doesn't have yet.
  - **Copy them into my account** appears when this device still has entries typed in Try it now mode, and copies them in. It skips duplicates.
- **Landing page.** First-time visitors see an animated page explaining the app. Anyone who has already used the app on that device goes straight in. To preview the landing page yourself, open `?tour`, for example <https://0xtrvkc.github.io/jote-pap/?tour>.

## How the numbers work

- **Spendable for the month** = income − fixed costs − saving.
- **Today's budget** = (spendable − spending before today) ÷ days left, including today. It is set at the start of the day and does not shrink as you spend today. **From tomorrow** = what is left after today ÷ the days after today (the same number as Safe / day in Insights).
- **Left today** = today's budget − spent today. Left today, Today's budget and From tomorrow each have their own card.
- **Card owed** (when the card limit is set): the Today numbers count the money before the card owed is taken off, because the card bill is paid later. Today's budget and Month left add the owed amount back in. Under them, **After card bill** shows the same budget with the owed amount taken off, which is what the data says. A new card charge leaves the main numbers the same (your bank hasn't changed). Paying the card bill lowers them once CardX's next email shows more credit left. Don't add the bill payment as an entry.
- **Spending** means Food, Shopping and Etc.
- **Split with a friend**: Insights count only your share (the amount − what friends owe you). Today and Month left count the whole amount until a friend pays you back; pressing Paid adds their part back as income that day.

## Storage

Data lives in Firebase **Realtime Database**: one live connection, so a change on one device shows on the others right away.
Each month is one small record (a few KB), so a year of use is about 12 records.
The app loads only the month you are looking at, the 5 before it (for the 6-month chart) and the current month, so it stays just as fast after years of use. The Data tab loads older months only when you pick a longer time range.
When you refresh, the app first shows what you saw last time (kept on the device), then swaps in the live data a moment later. Signing out removes that saved copy.
The app files are fetched fresh each time and kept on the phone only for offline starts (`sw.js`), so an update shows on the next reload.
Older copies that used Firestore move their entries to Realtime Database by themselves the first time you sign in. Nothing is deleted from Firestore.

---

## Make your own Jote Pap

A step-by-step guide. Do one step at a time. Each step says what you should see when it worked. If you get stuck, ask a grown-up to read it with you.

You need a computer, an internet connection and about 20 minutes.

### Part 1: Get your own copy (10 minutes)

**Step 1. Make a GitHub account.**
Go to <https://github.com> and press **Sign up**. Pick a name, for example `lucky-cat`. Remember it, because your app's address will use it.
**You should see:** You see your own GitHub page with your name at the top.

**Step 2. Copy this app.**
Go to <https://github.com/0xtrvkc/jote-pap>. Press the **Fork** button near the top right. On the next page press the green **Create fork** button.
**You should see:** The page now says `lucky-cat/jote-pap` (your name instead of `lucky-cat`). This copy is yours.

**Step 3. Make the app use only your device (for now).**
In your copy, click the file **config.js**, then the **pencil** button to edit it.
Delete everything in the file and type this in:

```js
window.JOTE_CONFIG = { firebase: null };
```

Press the green **Commit changes** button, then press it again in the small window.
**You should see:** config.js now has just that one line.

**Step 4. Turn your copy into a website.**
Click **Settings** at the top of your copy, then **Pages** on the left.
Under **Branch**, choose **main**, leave the folder as **/ (root)**, and press **Save**.
Wait 2 minutes, then refresh the page.
**You should see:** It says "Your site is live at `https://lucky-cat.github.io/jote-pap/`".

**Step 5. Open your app.**
Open that address. Press **Try it now**.
**You should see:** You see the yellow box. Add "candy, 10" and watch the number go down.

You're done with Part 1: your app works. Your money notes stay on that phone or computer. Part 2 makes them follow you to every device.

### Part 2: Sign in with Google, so your notes are on every device (10 minutes)

**Step 6. Make a Firebase project.** Firebase is Google's place for storing your notes safely.
Go to <https://console.firebase.google.com> and sign in with Google. Press **Create a project**, name it `jote-pap`, and press **Continue** until it's finished. You can turn Google Analytics off.
**You should see:** You see your project's home page.

**Step 7. Turn on Google sign-in.**
On the left, open **Build → Authentication**, press **Get started**, choose **Google**, switch it **on**, pick your email, and press **Save**.
**You should see:** Google shows as "Enabled".

**Step 8. Let your website use it.**
Still in Authentication, open the **Settings** tab, then **Authorized domains**. Press **Add domain** and type `lucky-cat.github.io` (your name), then **Add**.
**You should see:** Your domain is in the list.

**Step 9. Make the notes box.**
On the left, open **Build → Realtime Database** and press **Create Database**. For the location pick **Singapore (asia-southeast1)**, then choose **Start in locked mode** and press **Enable**.
Open the **Rules** tab, delete everything, and paste this, putting your own Gmail address in place of `YOUR_EMAIL@gmail.com`:

```json
{
  "rules": {
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid && auth.token.email === 'YOUR_EMAIL@gmail.com'",
        ".write": "auth != null && auth.uid === $uid && auth.token.email === 'YOUR_EMAIL@gmail.com'"
      }
    }
  }
}
```

Press **Publish**.
**You should see:** It says the rules were published. Now only you can read or write your notes.
Type your email only here in Firebase, never in your GitHub files, because GitHub files are public.
At the top of the Data tab there is a link that starts with `https://` and ends with `firebasedatabase.app`. Copy it; you need it in Step 11.

**Step 10. Get your app's keys.**
Press the **gear** next to "Project Overview", then **Project settings**. Scroll to **Your apps** and press the **`</>`** (web) button. Name it `jote-pap` and press **Register app**.
You will see a block that starts with `const firebaseConfig = {`. Keep this page open.
**You should see:** You can see `apiKey`, `authDomain`, `projectId`, `databaseURL` and a few more lines.
These keys are fine to put in public. They only say which project to use; the rules from Step 9 are what keep your notes safe.

**Step 11. Put the keys in your app.**
Back on GitHub, edit **config.js** again (pencil button) and make it look like this, copying each value from the Firebase page:

```js
window.JOTE_CONFIG = {
  firebase: {
    apiKey: "paste here",
    authDomain: "paste here",
    projectId: "paste here",
    databaseURL: "paste the link from Step 9 here",
    storageBucket: "paste here",
    messagingSenderId: "paste here",
    appId: "paste here",
  },
};
```

Press **Commit changes** twice.
**Then:** wait 2 minutes, open your app, and press **Sign in with Google**. Pick your account, and you're in.

If anything goes wrong, the app writes a red message under the button telling you which step to check.

### Part 3 (optional): Read your credit card emails

This works with CardX (SCB) card alerts. The emails stay in your Gmail; a small script in your own Google account hands them to the app.

1. Open <https://script.google.com>, signed in to the Gmail that receives the card alerts, and press **New project**.
2. Delete what's in `Code.gs`, paste in everything from [card/Code.gs](card/Code.gs), and press **Save**.
3. Press the **gear** (Project Settings), scroll to **Script Properties**, and add a property named `KEY`. For its value, make up a long password.
4. Press **Deploy → New deployment**, pick **Web app**, set *Execute as* to **Me** and *Who has access* to **Anyone**, and press **Deploy**. Allow the access Google asks for (it says the app isn't verified, because you made it: **Advanced → Go to project**).
5. Copy the **Web app URL**. In Jote Pap open **Card → Connect card emails**, paste the URL and your KEY, and press **Save and check**.

**You should see:** your recent card charges in **To check**.
"Anyone" only means the address answers without a Google sign-in. Without the right KEY it returns nothing, and with it it returns only the card alert emails. The URL and KEY are kept in your own Firebase account, not in GitHub.

### Part 4: Put it on your phone like a real app

- **iPhone:** open your address in **Safari** → press **Share** (the square with the arrow) → **Add to Home Screen**.
- **Android:** open it in **Chrome** → press **⋮** → **Add to Home screen**.

**You should see:** A Jote Pap icon sits on your home screen. Tap it, and it opens instantly, even without internet.

### Want to change something?

Every file is plain text you can edit right on GitHub with the pencil button:

| File | What it is |
|---|---|
| `index.html` | what's on the screen |
| `styles.css` | the colors and shapes |
| `app.js` | how it works and does the math |
| `landing.css`, `landing.js` | the welcome page for new visitors (its text is in `index.html`, under LANDING) |
| `config.js` | your Firebase keys |
| `card/Code.gs` | the Gmail script for card alert emails (Part 3) |
| `sw.js` | lets the app open offline (the files are fetched fresh when online) |
| `database.rules.json` | a copy of the Realtime Database rules, without an email (the real rules live in Firebase, Step 9) |
| `docs/ux-audit.md` | the accessibility and design audit: what was checked, what was wrong and what changed |

After you change a file, wait 2 minutes, then open the app twice (the first time it downloads the new version).
