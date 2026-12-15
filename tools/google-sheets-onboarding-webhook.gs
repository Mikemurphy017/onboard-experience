/**
 * Onboarding funnel -> Google Sheet (v2)
 * One row per client: questionnaire answers, then the time they finished the video, the
 * time they reached the scheduling calendar, and the onboarding call they booked.
 *
 * Setup / update: open the Sheet > Extensions > Apps Script > replace everything with this
 * file > Save > Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy.
 * Editing the existing deployment keeps the same /exec URL.
 */
var SCRIPT_VERSION = '2.1';
var TAB = 'Onboarding Funnel';
var COLS = [
  ['submittedAt', 'Submitted'], ['rep', 'Client Success Manager'], ['name', 'Name'], ['firm', 'Firm'],
  ['email', 'Email'], ['ideal', 'Ideal client'], ['pain', 'Biggest pain points'],
  ['solve', 'Problems they solve'], ['services', 'Services & strategies'],
  ['videoCompletedAt', 'Video completed'], ['calendarOpenedAt', 'Calendar opened'],
  ['pageUrl', 'Funnel URL'], ['id', 'Submission ID'],
  ['callBookedFor', 'Call booked for'] // added in 2.1: kept last so existing rows don't shift
];
var UPDATABLE = ['videoCompletedAt', 'calendarOpenedAt', 'callBookedFor'];

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(TAB) || ss.insertSheet(TAB, 0);
  if (sh.getLastRow() === 0) {
    sh.appendRow(COLS.map(function (c) { return c[1]; }));
    sh.getRange(1, 1, 1, COLS.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  } else if (sh.getLastColumn() < COLS.length) {
    var hdr = sh.getRange(1, 1, 1, COLS.length);
    hdr.setValues([COLS.map(function (c) { return c[1]; })]);
    hdr.setFontWeight('bold');
  }
  return sh;
}

function clean_(v) {
  v = String(v == null ? '' : v);
  return /^[=+\-@]/.test(v) ? "'" + v : v; // stop values being read as formulas
}

function col_(key) {
  for (var i = 0; i < COLS.length; i++) if (COLS[i][0] === key) return i + 1;
  return 0;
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
    var sh = sheet_();
    if (p.action === 'update') {
      var idCol = col_('id'), last = sh.getLastRow();
      if (last < 2) return ContentService.createTextOutput('OK: no rows');
      var ids = sh.getRange(2, idCol, last - 1, 1).getValues();
      for (var r = ids.length - 1; r >= 0; r--) {
        if (String(ids[r][0]) === String(p.id)) {
          UPDATABLE.forEach(function (k) {
            if (!p[k] || !col_(k)) return;
            var cell = sh.getRange(r + 2, col_(k));
            if (!cell.getValue()) cell.setValue(clean_(p[k]));
          });
          return ContentService.createTextOutput('OK');
        }
      }
      return ContentService.createTextOutput('OK: id not found');
    }
    sh.appendRow(COLS.map(function (c) { return clean_(p[c[0]]); }));
    return ContentService.createTextOutput('OK');
  } catch (err) {
    return ContentService.createTextOutput('ERROR: ' + err);
  } finally {
    lock.releaseLock();
  }
}
