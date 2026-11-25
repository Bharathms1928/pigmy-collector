# Pigmy Collector

An Android app for a pigmy (daily deposit) agent. It works fully offline. The data stays on his phone, with optional backup to his own Google Sheet.

**APK to send him:** [PigmyCollector.apk](PigmyCollector.apk) (3.7 MB)

## How pigmy collection works (short version)
- A cooperative bank or society runs a **pigmy deposit** scheme. Each shopkeeper has a pigmy **account number**.
- The **agent** visits each shop every day, collects a small amount and gives a receipt.
- Each evening he hands the cash and a **collection list** to the bank. The bank pays him a **commission**, usually 2–4%.
- The shopkeeper gets the total back with interest at **maturity**, often after 12 months.

## Installing on his phone
1. Send `PigmyCollector.apk` to him on WhatsApp, or copy it over USB.
2. On his phone, tap the file → **Install**. Android will ask to allow installs from WhatsApp or Files. Allow it once.
3. If Play Protect warns "unknown app", tap **Install anyway**. This happens because the app isn't from the Play Store.
4. The first time he taps 🎤, allow the **microphone**.

## Adding his old records (choose one)
**A. Fastest: just the balances.** For each shop he types the **"Balance till now"** from his book when adding the customer. Totals and reports include it from day one.

**B. Many shops at once.** Fill [templates/balances.csv](templates/balances.csv) in Excel or Google Sheets, one row per shop:
`Name, Account, Shop, Area, Phone, Daily, Balance till now`
Save it as **CSV**, send it to his phone, then go to **Settings → Import CSV file**.

**C. Full day-by-day history.** If his old records are in Excel, use [templates/daily-history.csv](templates/daily-history.csv):
`Date, Account, Name, Amount`, one row per payment. Dates can be `22-11-2026`, `22/11/26` or `2026-11-22`. Shops that aren't in the app yet are created automatically.

Column order doesn't matter, and extra columns are ignored. Before saving, the app shows how many customers and entries it found and which rows it skipped. Importing the same file twice won't double-count: the same shop + date is replaced, not added.

## Features
| | |
|---|---|
| **Today** | One tap **+₹amount** per shop, or ✏️ for a different amount. Shows today's total and shops done (e.g. 12/20). Pick another date at the top to fill in a missed day. |
| **🎤 Voice** | Say *"Ravi 200, Suresh hotel 150"* or *"account 102 300"*. A confirm screen comes up before saving. With two shops of the same name it won't guess: it asks him to pick (or he says the shop name or account no.). If an area is selected, names in that area win. English, Kannada or Hindi. |
| **💵 Cash in hand + 🏦 bank deposit** | Cash in hand = collected minus deposited. Tap **Bank deposit** when he hands cash to the bank, so the numbers always match his pocket. |
| **📤 Share list** | Sends the day's list (account, name, amount, total) on WhatsApp, ready to forward to the bank. |
| **📲 WhatsApp receipt** | From a shop's page: today's amount and total balance, sent to the shopkeeper. |
| **Areas + visit order** | Give each shop an **Area / street** and a **Visit order no.** (Edit, or the `Area` column when importing). Today shows chips per area plus progress for that area (e.g. "Market: 40/75"). The list follows his walking order. |
| **To collect / Done / All** | Tabs on Today. Tapping **+₹** moves the shop out of "To collect", so the next shop comes to the top. Every tap has an **UNDO** for 4 seconds. |
| **Built for 500+ shops** | Tested with 600 shops and a full year of history (161,000 entries) on an Android emulator: about 0.05 s per tap, fully saved across restarts, backup file 5.8 MB. Lists draw 200 rows at a time (with "Show more"), and search covers name, shop, account and area. |
| **⏳ Maturity** | Set the start date and term in months on a customer. Reports lists accounts maturing in the next 30 days. |
| **📊 Reports** | Today, this month, commission, average per day, a chart of the last 30 days, top savers, shops that haven't paid for 3+ days, deposits, and the **month sheet** (Excel: shops × days, with totals). |
| **Backup** | A yellow banner appears if no backup or sync has happened in the last day. |

## Keeping data safe ⚠️
The data lives **inside the app** (IndexedDB, saved month by month, with no practical size limit). **Uninstalling the app or clearing its storage deletes everything.** He should do one of these regularly:
- **Settings → Save backup** → send the file to himself on WhatsApp or save it to Drive. On a new phone: install, then **Restore**.
- **Google Sheet sync**: one-time setup below, then tap **Sync now** each evening.

### Google Sheet setup (one time, 3 minutes)
1. Make a new Google Sheet in his account.
2. **Extensions → Apps Script**. Delete what's there, paste in [google-sheet-script.gs](google-sheet-script.gs), and save.
3. **Deploy → New deployment → Web app**. Set Execute as: **Me** and Who has access: **Anyone**. Click Deploy and allow access.
4. Copy the URL ending in `/exec` into **Settings → Google Sheet backup**, then tap **Sync now**.

## For you: changing and rebuilding
- Screens: `www/app.js` and `www/index.html`. Maths: `www/logic.js`. Check it with `node test.js`.
- Preview in a browser: launch config `pigmy` → http://localhost:8060
- Rebuild the APK (needs JDK 17 + Android SDK at `C:/Android/Sdk`):
  ```powershell
  npm run apk
  ```
  The result is `android/app/build/outputs/apk/debug/app-debug.apk`. Copy it over `PigmyCollector.apk`.
- **Build updates on this same PC.** The APK is signed with this PC's debug key (`~/.android/debug.keystore`). An APK built elsewhere won't install over his copy unless he uninstalls first, and uninstalling deletes his data. Bump `versionCode` in `android/app/build.gradle` for each update.
- **Test on the emulator** (virtual phone "PigmyPhone", stored in `D:\AndroidAvd`):
  ```powershell
  $env:ANDROID_AVD_HOME="D:\AndroidAvd"; & C:\Android\Sdk\emulator\emulator.exe -avd PigmyPhone
  ```
  ```powershell
  C:\Android\Sdk\platform-tools\adb.exe install -r PigmyCollector.apk
  ```
