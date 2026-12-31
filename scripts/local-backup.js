/* COMP Voucher daily backup to the company OneDrive folder (READ-ONLY against Supabase).
   Run on a staff PC by Windows Task Scheduler (run_local_backup_hidden.vbs) — independent of
   GitHub: if the app, GitHub and Supabase all became unavailable, yesterday's folder here still
   holds everything needed to carry on in Excel.

   Each run writes  <OneDrive - Hilton>\CompVoucher Backup\YYYY-MM-DD\ :
     - COMP Voucher 대장_YYYY-MM-DD.xlsx : 원래 대장 양식(EO_FB / EO_RM / HR) + 앱에만 있던 값,
                                          다음 증서번호 · 변경 이력 · 감사 로그 시트
     - vouchers_YYYY-MM-DD.json          : 앱의 [백업에서 복원]에 그대로 올릴 수 있는 형식
     - audit_log.json, meta.json, import_batches.json : 테이블 원본
     - manifest.json                     : 테이블별 건수(서버 건수와 맞을 때만 저장)
   backup.log sits in the root folder. Only the newest KEEP_DAYS dated folders are kept.
   Connection info is read from the app's own js/config.js.

   Usage:  node local-backup.js            -> back up (skips if today's backup already exists)
           node local-backup.js --force    -> back up again even if today's exists
*/
'use strict';
const fs = require('fs');
const path = require('path');
const book = require('./backup-vouchers.js');

const APP_CONFIG = path.join(__dirname, '..', 'js', 'config.js');
const ROOT = path.join(process.env.USERPROFILE, 'OneDrive - Hilton', 'CompVoucher Backup');
const KEEP_DAYS = 14;
const PAGE = 1000;
// table -> primary-key column (stable ordering for paging)
const TABLES = { vouchers: 'id', audit_log: 'id', import_batches: 'id', meta: 'key' };
const LOG = path.join(ROOT, 'backup.log');

function kstNow() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString(); }
function kstDate() { return kstNow().slice(0, 10); }   // Korea date regardless of the PC's timezone
function log(msg) {
  const line = kstNow().replace('T', ' ').slice(0, 19) + ' KST  ' + msg;
  console.log(line);
  try { fs.mkdirSync(ROOT, { recursive: true }); fs.appendFileSync(LOG, line + '\n', 'utf8'); } catch (e) { /* logging must never break the backup */ }
}

function readConfig() {
  const src = fs.readFileSync(APP_CONFIG, 'utf8');
  const url = (src.match(/url:\s*'([^']+)'/) || [])[1];
  const key = (src.match(/anonKey:\s*'([^']+)'/) || [])[1];
  if (!url || !key) throw new Error('Supabase url/anonKey not found in ' + APP_CONFIG);
  return { url: url.replace(/\/+$/, ''), key };
}

async function fetchTable(cfg, table, pk) {
  const rows = [];
  let total = null;
  for (let offset = 0; ; offset += PAGE) {
    const u = `${cfg.url}/rest/v1/${table}?select=*&order=${pk}.asc&limit=${PAGE}&offset=${offset}`;
    const res = await fetch(u, { headers: { apikey: cfg.key, Authorization: 'Bearer ' + cfg.key, Prefer: 'count=exact' } });
    if (!res.ok) throw new Error(`${table}: HTTP ${res.status} ${await res.text()}`);
    const t = parseInt((res.headers.get('content-range') || '').split('/')[1], 10);   // "0-999/5318"
    if (!isNaN(t)) total = t;
    const page = await res.json();
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  // 받는 도중 다른 사람이 발행·삭제하면 건수가 어긋날 수 있다 — 그때는 던져서 재시도하게 한다.
  if (total !== null && rows.length !== total) throw new Error(`${table}: downloaded ${rows.length} rows but server reports ${total}`);
  return rows;
}

// Only folders this tool created (YYYY-MM-DD name AND its manifest.json) are ever deleted.
function isOurBackup(name) {
  try {
    const m = JSON.parse(fs.readFileSync(path.join(ROOT, name, 'manifest.json'), 'utf8'));
    return m && m.date === name && m.tables && typeof m.tables === 'object';
  } catch (e) { return false; }
}
function prune() {
  const dirs = fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d{4}-\d{2}-\d{2}$/.test(d.name) && isOurBackup(d.name))
    .map(d => d.name).sort();
  dirs.slice(0, Math.max(0, dirs.length - KEEP_DAYS)).forEach(name => {
    fs.rmSync(path.join(ROOT, name), { recursive: true, force: true });
    log('pruned old backup ' + name);
  });
}
// Leftover "<date>.partial" folders from a run that died mid-download.
function cleanPartials() {
  fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(d => d.isDirectory() && /^\d{4}-\d{2}-\d{2}\.partial$/.test(d.name))
    .forEach(d => { fs.rmSync(path.join(ROOT, d.name), { recursive: true, force: true }); log('removed unfinished ' + d.name); });
}

async function runOnce() {
  const force = process.argv.includes('--force');
  const cfg = readConfig();
  fs.mkdirSync(ROOT, { recursive: true });
  cleanPartials();
  const day = kstDate();
  const dest = path.join(ROOT, day);
  if (!force && fs.existsSync(path.join(dest, 'manifest.json'))) { log(`skip: backup for ${day} already exists`); return; }
  const tmp = dest + '.partial';
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });

  const data = {};
  for (const [table, pk] of Object.entries(TABLES)) data[table] = await fetchTable(cfg, table, pk);

  // 앱이 쓰는 레코드 형태(id 포함)로 — [백업에서 복원]은 이 배열을 받는다.
  const records = data.vouchers.map(row => Object.assign({}, row.data, { id: row.id }));
  const audit = data.audit_log.slice()
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))   // 최신순
    .map(row => row.data || {});
  const catalogRow = data.meta.find(m => m.key === 'compVoucherCatalog');
  const built = book.buildWorkbook(records, book.prodLookup(catalogRow && catalogRow.data), { audit: audit });

  fs.writeFileSync(path.join(tmp, 'vouchers_' + day + '.json'), JSON.stringify(records), 'utf8');
  ['audit_log', 'import_batches', 'meta'].forEach(t => fs.writeFileSync(path.join(tmp, t + '.json'), JSON.stringify(data[t]), 'utf8'));
  book.writeWorkbook(built.wb, path.join(tmp, 'COMP Voucher 대장_' + day + '.xlsx'));

  const manifest = { date: day, createdAt: new Date().toISOString(), source: cfg.url, tables: {}, sheets: built.counts };
  Object.keys(TABLES).forEach(t => { manifest.tables[t] = data[t].length; });
  fs.writeFileSync(path.join(tmp, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

  // Swap in only after everything succeeded, so a failed run never leaves a half backup that looks complete.
  fs.rmSync(dest, { recursive: true, force: true });
  fs.renameSync(tmp, dest);
  log(`backup OK ${day} ${JSON.stringify(manifest.tables)} sheets ${JSON.stringify(built.counts)}`);
  prune();
}

// "fetch failed" right after logon/wake is usually the network (Wi-Fi/VPN) not being up yet, so the
// whole run is retried a few times with growing waits before giving up until the next scheduled run.
const RETRY_WAITS_MIN = [1, 3, 5];
async function main() {
  for (let attempt = 0; ; attempt++) {
    try { await runOnce(); return; }
    catch (err) {
      const msg = (err && err.message) || String(err);
      if (attempt >= RETRY_WAITS_MIN.length) throw err;
      const wait = RETRY_WAITS_MIN[attempt];
      log(`attempt ${attempt + 1} failed (${msg}) - retrying in ${wait} min`);
      await new Promise(r => setTimeout(r, wait * (Number(process.env.COMPVOUCHER_RETRY_UNIT_MS) || 60000)));
    }
  }
}

main().catch(err => { log('backup FAILED: ' + ((err && err.message) || err)); process.exitCode = 1; });
