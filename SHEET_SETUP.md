# Connect Pigmy Collector to your own Google Sheet (one time, ~5 min)

Do this on a **laptop/computer**, signed in to **your** Google account.

1. Open this link and click **Make a copy**:
   https://docs.google.com/spreadsheets/d/1D2-mzc9juskcfN9HPvbF-JB3mHEV4Jhf5i6ub6F1uUc/copy
   (The sync script is copied with it. The new sheet is yours only.)
2. In your copy: **Extensions → Apps Script**.
3. Top right: **Deploy → New deployment**.
4. Click the ⚙️ next to "Select type" → **Web app**.
5. Set **Execute as: Me** and **Who has access: Anyone** → **Deploy**.
6. Click **Authorize access** → pick your account.
   Google says "Google hasn't verified this app" — that's normal, it's your own script.
   Click **Advanced → Go to Pigmy Sync (unsafe) → Allow**.
7. Copy the **Web app URL** (ends in `/exec`) and send it to your phone (WhatsApp to yourself).
8. In the app: **Settings → Google Sheet backup** → paste → **Save URL** → **Sync now**.
   You should see "Synced … entries ✓", and the sheet gets **Customers** and **Collections** tabs.

Every evening tap **Sync now**. The phone keeps all data; the sheet is a copy you can open anywhere.
Keep the `/exec` URL private — anyone with it can overwrite the sheet.
