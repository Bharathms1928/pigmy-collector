// Paste into Google Sheet → Extensions → Apps Script, then Deploy → New deployment → Web app
// (Execute as: Me, Who has access: Anyone). Copy the /exec URL into the app's Settings.
// Each sync rewrites the "Collections" and "Customers" tabs with the phone's full data.
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    write(ss, 'Customers', ['Account', 'Name', 'Shop', 'Phone', 'Daily amount', 'Old balance', 'Total balance'], data.customers);
    write(ss, 'Collections', ['Date', 'Account', 'Name', 'Amount'], data.entries);
    return json({ ok: true, entries: data.entries.length });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  }
}

function write(ss, name, head, rows) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clearContents();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sh.setFrozenRows(1);
  // keep account numbers like 0102 as text, else Sheets drops the leading zero
  const accCol = head.indexOf('Account') + 1;
  if (rows.length) {
    sh.getRange(2, accCol, rows.length, 1).setNumberFormat('@');
    sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
