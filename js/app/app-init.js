// ── Initial setup ─────────────────────────────────────────────────────────────
loadSpecialEvents();

const today   = new Date();
const weekOut = new Date(today);
weekOut.setDate(today.getDate() + 6);
// Use local date string to avoid UTC offset shifting the date
const localDate = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
document.getElementById('start-date').value = localDate(today);
document.getElementById('end-date').value   = localDate(weekOut);

recalcTotals();
