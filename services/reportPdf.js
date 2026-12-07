// Builds the downloadable A4 PDF health report. All numbers go through the helpers below
// so the PDF always shows whole numbers, Indian digit grouping and a score between 0 and 100.
const PDFDocument = require('pdfkit');
const path = require('path');

const FONT = path.join(__dirname, '..', 'fonts', 'DejaVuSans.ttf');
const BOLD = path.join(__dirname, '..', 'fonts', 'DejaVuSans-Bold.ttf');
const C = { ink: '#14171F', body: '#4A5260', mute: '#8A93A1', line: '#DDE1E7', soft: '#F3F5F8', brand: '#0B7285',
            ok: '#1E9E5A', fair: '#0B7285', warn: '#C77700', bad: '#D6382C' };

const num = (n) => (n == null || n === '' || !Number.isFinite(Number(n))) ? '—' : Math.round(Number(n)).toLocaleString('en-IN');
const km = (n) => (n == null || !Number.isFinite(Number(n))) ? 'Unknown' : num(n) + ' km';
const inr = (n) => (n == null || !Number.isFinite(Number(n))) ? '—' : '₹' + num(n);
const clampScore = (s) => (s == null || !Number.isFinite(Number(s))) ? null : Math.max(0, Math.min(100, Math.round(Number(s))));
const scoreColor = (s) => s == null ? C.mute : s >= 80 ? C.ok : s >= 60 ? C.fair : s >= 40 ? C.warn : C.bad;
const bandOf = (s) => s == null ? 'No data' : s >= 80 ? 'Good' : s >= 60 ? 'Fair' : s >= 40 ? 'Poor' : 'Critical';
const dateStr = (d) => { const x = new Date(d); return isNaN(x) ? '—' : x.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }); };
const stamp = (d) => { const x = new Date(d); return isNaN(x) ? '—' : x.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }) + ' IST'; };
const LABELS = { ac: 'AC', fluids_filters: 'Fluids & Filters' };
const nice = (k) => LABELS[k] || String(k || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const words = (s) => String(s || '').trim().split(/\s+/).map((w) => /^(ev|cng|xuv|cb|sp)$/i.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');

function buildReportPdf(r, stream) {
  const doc = new PDFDocument({ size: 'A4', margins: { top: 56, bottom: 56, left: 44, right: 44 }, bufferPages: true,
    info: { Title: 'AutoPulse AI Vehicle Health Report', Author: 'AutoPulse AI' } });
  doc.registerFont('R', FONT); doc.registerFont('B', BOLD);
  doc.pipe(stream);
  const L = doc.page.margins.left, W = doc.page.width - L - doc.page.margins.right, bottom = () => doc.page.height - doc.page.margins.bottom;
  const need = (h) => { if (doc.y + h > bottom()) doc.addPage(); };
  const h2 = (t) => { need(60); doc.moveDown(.9); doc.font('B').fontSize(13).fillColor(C.ink).text(t, L, doc.y); doc.moveTo(L, doc.y + 3).lineTo(L + W, doc.y + 3).strokeColor(C.line).lineWidth(1).stroke(); doc.moveDown(.6); };
  const p = (t, o = {}) => doc.font(o.b ? 'B' : 'R').fontSize(o.s || 9.5).fillColor(o.c || C.body).text(t, L, doc.y, { width: W, lineGap: 2 });

  const v = r.vehicle || {};
  // ---- header band
  doc.rect(0, 0, doc.page.width, 92).fill(C.brand);
  doc.font('B').fontSize(11).fillColor('#BDE6EC').text('AutoPulse AI', L, 28);
  doc.font('B').fontSize(22).fillColor('#FFFFFF').text('Vehicle health report', L, 44);
  doc.font('R').fontSize(9).fillColor('#BDE6EC').text('Generated ' + stamp(r.generatedAt), L, 34, { width: W, align: 'right' });
  doc.y = 112;
  doc.font('B').fontSize(16).fillColor(C.ink).text(`${words(v.brand)} ${words(v.model)}`, L, doc.y);
  p(`${v.year ?? '—'}  ·  ${String(v.fuel_type || '').toUpperCase()}  ·  Odometer ${km(v.current_mileage)}`, { s: 10 });

  if (!r.reportAvailable) {
    h2('Report not available yet');
    p('There is not enough data to calculate a health score. Add at least one service record, then download the report again.');
    (r.missingInputs || []).forEach((m) => p(`•  ${m.title}: ${m.desc}`));
    return finish();
  }

  const h = r.health || {}, score = clampScore(h.score), comp = r.completeness || h.completeness || {};
  // ---- score block
  need(130); doc.moveDown(.8);
  const y0 = doc.y;
  doc.roundedRect(L, y0, W, 104, 8).fill(C.soft);
  doc.font('B').fontSize(52).fillColor(scoreColor(score)).text(score == null ? '—' : String(score), L + 20, y0 + 16, { width: 110, align: 'left', lineBreak: false });
  doc.font('R').fontSize(11).fillColor(C.mute).text('/ 100', L + 20 + (score != null && score >= 100 ? 92 : score != null && score >= 10 ? 66 : 38), y0 + 48, { lineBreak: false });
  doc.font('B').fontSize(13).fillColor(scoreColor(score)).text(h.band && score != null ? bandOf(score) : bandOf(score), L + 20, y0 + 78, { lineBreak: false });
  const comps = Object.entries(h.breakdown?.components || {}), cx = L + 190, cw = W - 210;
  comps.slice(0, 6).forEach(([k, s], i) => {
    const meta = h.breakdown?.componentMeta?.[k], has = meta?.hasData && s != null, sc = clampScore(s), yy = y0 + 12 + i * 14.5;
    doc.font('R').fontSize(8.5).fillColor(C.body).text(meta?.name || nice(k), cx, yy, { width: 100, lineBreak: false });
    doc.roundedRect(cx + 104, yy + 2, cw - 150, 6, 3).fill(C.line);
    if (has) doc.roundedRect(cx + 104, yy + 2, Math.max(4, (cw - 150) * sc / 100), 6, 3).fill(scoreColor(sc));
    doc.font('B').fontSize(8.5).fillColor(has ? scoreColor(sc) : C.mute).text(has ? String(sc) : 'No data', cx + cw - 38, yy, { width: 38, align: 'right', lineBreak: false });
  });
  doc.y = y0 + 116;
  const conf = comp.confidence || 'Medium';
  p(`Data confidence: ${conf}. Based on ${num(comp.counts?.services ?? (r.recentServices || []).length)} service records and ${num(comp.counts?.symptoms ?? (r.recentSymptoms || []).length)} symptom reports. Screening indicator only, not a certified mechanical assessment.`, { s: 8.5, c: C.mute });
  if (h.usageRate?.isAvailable && h.usageRate.rate) p(`Driving rate: about ${num(h.usageRate.rate)} km per month.`, { s: 8.5, c: C.mute });
  if (h.hasSafetyAlert) { need(60); doc.moveDown(.5); const y = doc.y; const t = h.safetyWarning || 'Active critical safety hazard detected.';
    const hh = doc.font('B').fontSize(9.5).heightOfString('Safety warning: ' + t, { width: W - 24 }) + 18;
    doc.roundedRect(L, y, W, hh, 6).fill('#FDECEA'); doc.fillColor(C.bad).text('Safety warning: ' + t, L + 12, y + 9, { width: W - 24 }); doc.y = y + hh; }

  // ---- score reconciliation
  const factors = (h.factors || []).map((f) => ({ reason: f.reason, d: Math.round(Number(f.deduction) || 0) }));
  if (factors.length) {
    h2('How the score was calculated');
    const row = (a, b, o = {}) => { need(18); const y = doc.y; doc.font(o.b ? 'B' : 'R').fontSize(9.5).fillColor(o.c || C.body).text(a, L, y, { width: W - 90 }); const yb = doc.y; doc.text(b, L + W - 90, y, { width: 90, align: 'right' }); doc.y = Math.max(yb, doc.y) + 3; };
    row('Starting score', '100', { b: true, c: C.ink });
    factors.forEach((f) => row(f.reason, '−' + f.d, { c: C.body }));
    const sub = Math.max(0, 100 - factors.reduce((s, f) => s + f.d, 0));
    if (clampScore(h.score) !== sub || h.isOverrideActive) row('Subtotal after deductions', String(sub), { b: true, c: C.ink });
    if (h.isOverrideActive) row('Safety limit applied: ' + (h.overrideNotice || 'score capped'), String(score), { c: C.bad });
    doc.moveTo(L, doc.y).lineTo(L + W, doc.y).strokeColor(C.line).stroke(); doc.moveDown(.3);
    row('Final health score', `${score ?? '—'} / 100 (${bandOf(score)})`, { b: true, c: scoreColor(score) });
  }

  // ---- predictions table
  const preds = r.predictions || [];
  if (preds.length) {
    h2('What needs attention');
    const cols = [{ t: 'Component', w: .15 }, { t: 'Last service', w: .14 }, { t: 'Since', w: .10 }, { t: 'Due', w: .21 }, { t: 'Status', w: .12 }, { t: 'Urgency', w: .09 }, { t: 'Est. cost', w: .19 }];
    const xs = []; let acc = L; cols.forEach((c) => { xs.push(acc); acc += c.w * W; });
    const head = () => { const y = doc.y; doc.rect(L, y - 2, W, 18).fill(C.soft); cols.forEach((c, i) => doc.font('B').fontSize(8).fillColor(C.ink).text(c.t, xs[i] + 4, y + 2, { width: c.w * W - 8, lineBreak: false })); doc.y = y + 20; };
    head();
    preds.forEach((q) => {
      const cost = q.costFormatted ? String(q.costFormatted) : (q.costMin != null ? `${inr(q.costMin)}–${inr(q.costMax)}` : '—');
      const cells = [nice(q.component), q.lastServiceDisplay || 'Unknown', q.kmSinceService != null ? km(q.kmSinceService) : 'Unknown',
        q.historyAvailable ? (q.dueDisplay || '—') : (q.guidelineHint || 'Every 10,000 km (guideline)'), q.statusDisplay || q.status || 'Unknown', q.urgency || '—', cost];
      const hts = cells.map((c, i) => doc.font('R').fontSize(8).heightOfString(String(c), { width: cols[i].w * W - 8 }));
      const rh = Math.max(...hts) + 8; need(rh + 4); if (doc.y === doc.page.margins.top) head();
      const y = doc.y; const bad = q.isOverdue || q.urgency === 'Immediate';
      cells.forEach((c, i) => doc.font(i === 0 ? 'B' : 'R').fontSize(8).fillColor(bad && (i === 4 || i === 5) ? C.bad : (i === 0 ? C.ink : C.body)).text(String(c), xs[i] + 4, y + 3, { width: cols[i].w * W - 8 }));
      doc.y = y + rh; doc.moveTo(L, doc.y).lineTo(L + W, doc.y).strokeColor(C.line).lineWidth(.5).stroke();
    });
    p('Costs are estimates in Indian rupees, labour included, GST excluded.', { s: 8, c: C.mute });
  }

  // ---- reminders, services, symptoms
  const rem = r.reminders || [];
  if (rem.length) { h2('Reminders'); rem.forEach((x) => p(`•  ${x.label || String(x.type || '').replace(/_/g, ' ')}: ${x.dueDisplay || (x.due_date ? 'Due ' + x.due_date : 'Date not recorded')}`)); }
  h2('Recent services');
  (r.recentServices || []).length ? r.recentServices.forEach((s) => p(`•  ${s.date}  ${s.type}, ${km(s.mileage)}${s.cost ? ', ' + inr(s.cost) : ''}${s.notes ? '. ' + s.notes : ''}`)) : p('No service records yet.', { c: C.mute });
  h2('Reported symptoms');
  (r.recentSymptoms || []).length ? r.recentSymptoms.forEach((s) => p(`•  ${dateStr(s.created_at)}: “${String(s.raw_text || '').slice(0, 140)}”`)) : p('No symptoms reported.', { c: C.mute });
  need(50); doc.moveDown(1);
  p('This report gives guidance based on logged maintenance data and reported symptoms. Diagnoses are possible causes and costs are approximate. Always consult a qualified mechanic before repairs.', { s: 8, c: C.mute });
  return finish();

  function finish() {
    const n = doc.bufferedPageRange().count; doc.page.margins.bottom = 0;
    for (let i = 0; i < n; i++) { doc.switchToPage(i); doc.page.margins.bottom = 0; doc.font('R').fontSize(8).fillColor(C.mute);
      doc.text(`AutoPulse AI  ·  ${words(v.brand)} ${words(v.model)}`, L, doc.page.height - 36, { width: W / 2, lineBreak: false });
      doc.text(`Page ${i + 1} of ${n}`, L + W / 2, doc.page.height - 36, { width: W / 2, align: 'right', lineBreak: false }); }
    doc.end();
  }
}
module.exports = { buildReportPdf };
