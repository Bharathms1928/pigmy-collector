# Pigmy Collector

A free Android app for pigmy (daily deposit) agents. It works **fully offline** — your data stays on your phone, with optional backup to **your own** Google Sheet. No account, no subscription, no ads.

### 📥 [Download the APK](../../releases/latest) · 3.7 MB

---

## Installing

1. Download `PigmyCollector.apk` from the link above.
2. Tap the downloaded file → **Install**. Android will ask to allow installs from your browser or Files app — allow it once.
3. If Play Protect warns **"unsafe app blocked"** or **"unknown app"**, tap **More details → Install anyway**. Every app from outside the Play Store shows this.
4. The first time you tap 🎤, allow the **microphone**.

## How pigmy collection works (short version)

- A cooperative bank or society runs a **pigmy deposit** scheme. Each shopkeeper has a pigmy **account number**.
- The **agent** visits each shop every day, collects a small amount and gives a receipt.
- Each evening the agent hands the cash and a **collection list** to the bank, and earns a **commission**, usually 2–4%.
- The shopkeeper gets the total back with interest at **maturity**, often after 12 months.

## Adding your existing records (choose one)

**A. Fastest — just the balances.** For each shop, type the **"Balance till now"** from your book when you add the customer. Totals and reports include it from day one.

**B. Many shops at once.** Fill [templates/balances.csv](templates/balances.csv) in Excel or Google Sheets, one row per shop:
`Name, Account, Shop, Area, Phone, Daily, Balance till now`
Save as **CSV**, send it to your phone, then **Settings → Import CSV file**.

**C. Full day-by-day history.** If your old records are in Excel, use [templates/daily-history.csv](templates/daily-history.csv):
`Date, Account, Name, Amount`, one row per payment. Dates can be `22-11-2026`, `22/11/26` or `2026-11-22`. Shops that aren't in the app yet are created automatically.

Column order doesn't matter and extra columns are ignored. Before saving, the app shows how many customers and entries it found and which rows it skipped. Importing the same file twice won't double-count: the same shop + date is replaced, not added.

## What's in it

| | |
|---|---|
| **Today** | One tap **+₹amount** per shop, or ✏️ for a different amount. Shows today's total and shops done (e.g. 12/20). Pick another date at the top to fill in a missed day. |
| **🎤 Voice** | Say *"Ravi 200, Suresh hotel 150"* or *"account 102 300"*. A confirm screen comes up before saving. With two shops of the same name it won't guess — it asks you to pick. English, Kannada or Hindi. |
| **💵 Cash in hand + 🏦 bank deposit** | Cash in hand = collected minus deposited. Tap **Bank deposit** when you hand cash to the bank, so the numbers always match your pocket. |
| **📤 Share list** | Sends the day's list (account, name, amount, total) on WhatsApp, ready to forward to the bank. |
| **📲 WhatsApp receipt** | From a shop's page: today's amount and total balance, sent to the shopkeeper. |
| **Areas + visit order** | Give each shop an **Area / street** and a **Visit order no.** Today shows chips per area plus progress for that area (e.g. "Market: 40/75"). The list follows your walking order. |
| **To collect / Done / All** | Tabs on Today. Tapping **+₹** moves the shop out of "To collect", so the next shop comes to the top. Every tap has an **UNDO** for 4 seconds. |
| **Built for 500+ shops** | Tested with 600 shops and a full year of history (161,000 entries): about 0.05 s per tap, fully saved across restarts. Lists draw 200 rows at a time, and search covers name, shop, account and area. |
| **⏳ Maturity** | Set the start date and term in months on a customer. Reports lists accounts maturing in the next 30 days. |
| **📊 Reports** | Today, this month, commission, average per day, a chart of the last 30 days, top savers, shops that haven't paid for 3+ days, deposits, and the **month sheet** (shops × days, with totals). |

## Keeping your data safe ⚠️

The data lives **inside the app** on your phone. **Uninstalling the app or clearing its storage deletes everything.** Do one of these regularly:

- **Settings → Save backup** → send the file to yourself on WhatsApp or save it to Drive. On a new phone: install, then **Restore**.
- **Google Sheet sync** — one-time setup below, then tap **Sync now** each evening.

### Google Sheet setup (one time, 3 minutes)

1. Make a new Google Sheet in your own account.
2. **Extensions → Apps Script**. Delete what's there, paste in [google-sheet-script.gs](google-sheet-script.gs), and save.
3. **Deploy → New deployment → Web app**. Execute as: **Me**, Who has access: **Anyone**. Deploy, and allow access.
4. Copy the URL ending in `/exec` into **Settings → Google Sheet backup**, then tap **Sync now**.

The sheet is yours. Nothing is sent anywhere else — the app has no server.

## Updating

Install the new APK over the old one. Your data stays. Don't uninstall first, or you'll lose it — take a backup before any update.
