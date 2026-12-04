/**
 * Jote Pap · card emails
 *
 * Runs in YOUR Google account (the Gmail that receives the CardX alerts), as a Google Apps Script web app.
 * Jote Pap asks it for new card alert emails; it answers with their text. Nothing is stored here,
 * nothing is sent anywhere else, and it only answers requests that carry your secret key.
 * The app reads the amount, shop and date out of the text with fixed rules (app.js, parseCardMail).
 *
 * Set up (once):
 *  1. Open https://script.google.com while signed in to the Gmail that gets the CardX emails. New project.
 *  2. Replace everything in Code.gs with this file. Save.
 *  3. Project Settings (gear) > Script Properties > Add property: KEY = a long random password you make up.
 *  4. Deploy > New deployment > type Web app. Execute as: Me. Who has access: Anyone. Deploy, allow access.
 *  5. Copy the Web app URL. In Jote Pap: Card > Connect, paste the URL and the key.
 */

// Emails whose subject is the CardX purchase alert, sent by CardX, or forwarded to you with CardX's address in the
// forwarded text ("From: CardX Support <support@cardx.co.th>"). Add more subjects here for other alert types.
var SUBJECTS = ['"แจ้งการทำรายการผ่านบัตร"'];
var MAX = 300;
var VERSION = 2;   // the app warns when the deployed script is older than it expects

function doGet(e) {
  var p = (e && e.parameter) || {};
  var key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || p.key !== key) return out({ ok: false, error: 'bad-key' });

  var since = Number(p.since) || Date.now() - 60 * 864e5;        // default: last 60 days
  var days = Math.max(1, Math.ceil((Date.now() - since) / 864e5) + 1);
  var q = 'subject:(' + SUBJECTS.join(' OR ') + ') newer_than:' + days + 'd';
  var items = [], seen = 0;
  GmailApp.search(q, 0, 100).forEach(function (th) {
    th.getMessages().forEach(function (m) {
      seen++;
      var t = m.getDate().getTime();
      if (t < since || items.length >= MAX) return;
      var body = m.getPlainBody();
      if (!/cardx\.co\.th/i.test(m.getFrom()) && !/cardx\.co\.th/i.test(body)) return;   // not from CardX, not a forward of one
      items.push({ id: m.getId(), t: t, from: m.getFrom(), subject: m.getSubject(), body: body.slice(0, 2000) });
    });
  });
  return out({ ok: true, v: VERSION, seen: seen, items: items });
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
