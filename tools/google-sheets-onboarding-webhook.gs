/**
 * Advisor onboarding questionnaire -> Google Sheet
 * Setup: open the Sheet > Extensions > Apps Script > paste this file > Save >
 * Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone) >
 * copy the /exec URL into the Railway variable SHEET_WEBHOOK_URL.
 */
var SCRIPT_VERSION = '1.0';
var TAB = 'Onboarding Responses';
var COLS = [
  ['submittedAt', 'Submitted'], ['name', 'Name'], ['firm', 'Firm'], ['email', 'Email'],
  ['ideal', 'Ideal client(s)'], ['pain', 'Client pain points'], ['power', 'Superpower'],
  ['exclude', 'Targeting exclusions'], ['pageUrl', 'Page URL']
];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB);
  if (sh.getLastRow() === 0) {
    sh.appendRow(COLS.map(function (c) { return c[1]; }));
    sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function clean_(v) {
  v = String(v == null ? '' : v);
  return /^[=+\-@]/.test(v) ? "'" + v : v; // stop values being read as formulas
}

function doGet() {
  return ContentService.createTextOutput('OK: onboarding webhook v' + SCRIPT_VERSION +
    ' connected to sheet "' + SpreadsheetApp.getActiveSpreadsheet().getName() + '"');
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var p = (e && e.parameter) || {};
    sheet_().appendRow(COLS.map(function (c) { return clean_(p[c[0]]); }));
    return ContentService.createTextOutput('OK');
  } catch (err) {
    return ContentService.createTextOutput('ERROR: ' + err);
  } finally {
    lock.releaseLock();
  }
}
