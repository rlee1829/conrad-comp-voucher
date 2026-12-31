/* Fetches every row of the `vouchers` table and writes TWO dated snapshots under backups/:
     - vouchers_YYYY-MM-DD.json  — full record array (schema.js shape, `id` included). This is
       the real restore path: app → 가져오기/내보내기 → 백업에서 복원 (upserts by id, never
       creates duplicates, unlike 엑셀 가져오기 — see the 2026-08-25 incident notes).
     - vouchers_YYYY-MM-DD.xlsx  — the same data in the ORIGINAL ledger layout (EO_FB / EO_RM /
       HR sheets), so the ledger survives in a human-openable form even if the app itself
       becomes unusable. The leading columns mirror js/export/exportWorkbook.js
       exportOriginalFormat(); app-only values follow them, plus 다음 증서번호 / 변경 이력 sheets.
       ⚠️ Do NOT re-import this xlsx — 엑셀 가져오기 assigns fresh ids and would duplicate
       everything. It is a read-only fallback copy only.

   2026-12-31: the GitHub Actions daily run was removed — this repo is public, so the backups were
   downloadable by anyone. The daily backup is now scripts/local-backup.js (company OneDrive), which
   reuses buildWorkbook() from this file. Running this file directly still writes to backups/, which
   is git-ignored. */
const fs = require('fs');
const path = require('path');
const XLSX = require(path.join(__dirname, '..', 'js', 'lib', 'xlsx.full.min.js'));

const SUPA_URL = 'https://foupxcgdopunvxecvwvn.supabase.co';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZvdXB4Y2dkb3B1bnZ4ZWN2d3ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU0MzM4MTYsImV4cCI6MjEwMTAwOTgxNn0.lXAI3yO92AKynI_rNCZBEGVlfDsyrzmNB7mtbftW7z4';
const PAGE = 1000;
// git 히스토리는 파일을 지워도 줄지 않으므로(옛 커밋에 그대로 남음) 이 값은 "저장소 웹에서
// 몇 일치를 바로 볼 수 있나"만 정한다. JSON+xlsx 두 벌이라 하루 ~5MB씩 커지는 걸 감안해 14일.
const RETENTION_DAYS = 14;

// ---- schema helpers (js/schema.js에서 필요한 부분만 그대로 옮김 — 서버에는 i18n/localStorage 없음) ----
const BUILTIN_CATALOG = {
  FB: [
    { id: 'fb_buffet2', name: 'ZEST 뷔페 (평일/주말 런치·디너) 2인' }, { id: 'fb_buffet_l2', name: 'ZEST 평일 런치 뷔페 2인' },
    { id: 'fb_buffet1', name: 'ZEST 뷔페 1인' }, { id: 'fb_val_50', name: 'F&B 금액권 ₩50,000' },
    { id: 'fb_val_100', name: 'F&B 금액권 ₩100,000' }, { id: 'fb_val_150', name: 'F&B 금액권 ₩150,000' },
    { id: 'fb_10g_drinkbread', name: '10G 음료 1 + 베이커리 1' }, { id: 'fb_10g_americano', name: '10G 아이스 아메리카노 1잔' },
    { id: 'fb_10g_beverage', name: '10G 음료 1잔' }, { id: 'fb_10g_cake', name: '10G 홀케이크 (₩68,000)' },
    { id: 'fb_atrio_pizza', name: 'ATRIO 피자 1판' }, { id: 'fb_atrio_coppia', name: 'ATRIO Coppia Set 2인' },
    { id: 'fb_37_tea', name: '37 Bar & Lounge 애프터눈티 2인' }, { id: 'fb_zest_dolsang', name: 'ZEST 돌상 패키지 (comp item 포함)' }
  ],
  RM: [
    { id: 'rm_deluxe_1n', name: 'Deluxe Room 1박 (조식 포함)' }, { id: 'rm_deluxe_2n', name: 'Deluxe Room 2박 (조식 포함)' },
    { id: 'rm_exec_1n', name: 'Executive Corner Suite 1박 (조식 포함)' }, { id: 'rm_king_1n', name: 'King Deluxe Corner Suite 1박 (조식 포함)' },
    { id: 'rm_val_10', name: 'Room & F&B 금액권 ₩10,000' }, { id: 'rm_val_50', name: 'Room & F&B 금액권 ₩50,000' },
    { id: 'rm_val_100', name: 'Room & F&B 금액권 ₩100,000' },
    { id: 'rm_premium_river_1n', name: 'Premium River View 1박 (조식 포함)' }, { id: 'rm_exec_river_1n', name: 'Executive River View 1박 (라운지 포함)' },
    { id: 'rm_premium_corner_1n', name: 'Premium Corner Suite 1박 (라운지 포함)' }, { id: 'rm_conrad_suite_1n', name: 'Conrad Suite 1박 (라운지 포함)' }
  ],
  HR: [
    { id: 'hr_fb100', name: 'F&B 금액권 ₩100,000', prefix: 'HRF' }, { id: 'hr_cake', name: '홀케이크 (₩68,000) · 10G', prefix: 'HRC' },
    { id: 'hr_buffet', name: 'ZEST 뷔페 2인 (평일/주말)', prefix: 'HRZ' }, { id: 'hr_drink', name: '10G 음료 1 + 베이커리 1', prefix: 'HRB' }
  ]
};
const CAT_LABEL = { VIP: 'For VIP', COMPLAINT: '컴플레인 보상', STAFF: '직원 복리후생', PARTNER: '제휴/마케팅', WEDDING: '웨딩' };

function makeProdLookup(catalog) {
  const byId = {};
  Object.keys(catalog).forEach(function (fam) {
    (catalog[fam] || []).forEach(function (p) { if (p && p.id) byId[p.id] = p; });
  });
  return byId;
}
function recordProductLabel(r, byId) {
  if (r.product) { const p = byId[r.product]; if (p && p.name) return p.name; if (r.product) return r.product; }
  return r.productText || '(원본 미기재)';
}
function normalizeBlackoutTags(r) {
  if (r && Array.isArray(r.blackoutTags)) return r.blackoutTags.slice();
  if (r && r.blackout) return [{ type: 'text', label: r.blackout }];
  return [];
}
function blackoutTagLabel(tag) {
  if (!tag) return '';
  if (tag.type === 'range') return (tag.from || '?') + ' ~ ' + (tag.to || '?');
  return tag.label || '';
}
function blackoutSummary(r) { return normalizeBlackoutTags(r).map(blackoutTagLabel).join('; '); }

// ---- fetch ----
async function page(from) {
  const to = from + PAGE - 1;
  const res = await fetch(SUPA_URL + '/rest/v1/vouchers?select=data&order=created_at.asc,id.asc', {
    headers: { apikey: ANON, Authorization: 'Bearer ' + ANON, Range: from + '-' + to, 'Range-Unit': 'items' }
  });
  if (!res.ok && res.status !== 206) throw new Error('fetch failed ' + res.status + ' ' + await res.text());
  return res.json();
}
async function fetchAll() {
  let all = [], from = 0;
  while (true) {
    const rows = await page(from);
    all = all.concat(rows.map(function (r) { return r.data; }));
    if (rows.length < PAGE) break;
    from += PAGE;
  }
  return all;
}
// 공유 카탈로그(관리자가 앱에서 추가/편집한 바우처 종류)도 가져와 상품명이 정확히 풀리도록 한다.
async function fetchCatalog() {
  try {
    const res = await fetch(SUPA_URL + '/rest/v1/meta?key=eq.compVoucherCatalog&select=data', {
      headers: { apikey: ANON, Authorization: 'Bearer ' + ANON }
    });
    if (!res.ok) return BUILTIN_CATALOG;
    const rows = await res.json();
    const s = rows[0] && rows[0].data;
    if (s && s.FB && s.RM) return { FB: s.FB, RM: s.RM, HR: s.HR || BUILTIN_CATALOG.HR };
  } catch (e) { console.warn('catalog fetch failed, using built-in:', e.message); }
  return BUILTIN_CATALOG;
}

// ---- xlsx (원본 형식 + 앱에만 있는 값) ----
// 앞쪽 열은 원래 대장 양식 그대로다(js/export/exportWorkbook.js의 exportOriginalFormat()와 같은 순서).
// 그 뒤에 앱에서만 관리하던 값(금액·픽업 단계·취소 사유 등)을 덧붙이고, 변경 이력과 다음 증서번호를
// 별도 시트로 둔다 — 앱 없이 이 파일만으로 대장 업무를 이어갈 수 있게 하려는 것.
function bySerial(a, b) { const x = a.serial || '', y = b.serial || ''; return x < y ? -1 : x > y ? 1 : 0; }
const EXTRA_HEAD = ['금액', '요청자 이메일', '취소·반려 사유', '인쇄일', '픽업 알림일', '수령일', '수령자'];
function extraCols(r) {
  return [r.amount || '', r.reqEmail || '', r.voidReason || r.rejectReason || '', r.printedAt || '', r.notifiedAt || '', r.pickedUpAt || '', r.pickedUpBy || ''];
}
// 접두어별 마지막 번호 — 엑셀에서 이어서 발행할 때 번호가 겹치지 않도록(앱의 nextSerial과 같은 규칙).
function nextSerialRows(records) {
  const max = {};
  let odd = 0;
  records.forEach(function (r) {
    const m = /^([A-Za-z]+)0*(\d+)$/.exec(String(r.serial || '').replace(/\s/g, ''));
    if (!m) { odd++; return; }
    max[m[1]] = Math.max(max[m[1]] || 0, parseInt(m[2], 10));
  });
  const rows = Object.keys(max).sort().map(function (pre) {
    return [pre, pre + String(max[pre]).padStart(6, '0'), pre + String(max[pre] + 1).padStart(6, '0')];
  });
  if (odd) rows.push(['(형식이 다른 번호)', odd + '건', '']);
  return rows;
}
function buildWorkbook(records, byId, opts) {
  opts = opts || {};
  const fb = records.filter(function (r) { return r.fam === 'FB'; }).sort(bySerial);
  const rm = records.filter(function (r) { return r.fam === 'RM'; }).sort(bySerial);
  const hr = records.filter(function (r) { return r.fam === 'HR'; }).sort(bySerial);
  const wb = XLSX.utils.book_new();
  const cat = function (r) { return CAT_LABEL[r.cat] || r.cat || ''; };

  const fbHead = ['Serial No', 'Issued Date', 'Valid Date', 'Black-out Date', 'Status', 'Used Date', 'Contents benefit', 'Requested By', 'Remark', 'Remark1', 'Remark2', 'E-approval Doc. No.', '사유 카테고리', '세부 목적'].concat(EXTRA_HEAD);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([fbHead].concat(fb.map(function (r) {
    return [r.serial, r.issued, r.valid, blackoutSummary(r), r.status, r.usedDate || '', recordProductLabel(r, byId), r.req || '', r.remark || '', '', '', r.mate || '', cat(r), r.purpose || ''].concat(extraCols(r));
  }))), 'EO_FB');

  const rmHead = ['Serial number', 'Issued Date', 'Expire date', 'Black-out Date', 'Status', 'Used Date', 'Service included', 'Requested By', 'Purpose', 'Remark1', 'Remark2', 'E-approval Doc. No.', 'NOTES', 'Note2', '사유 카테고리'].concat(EXTRA_HEAD);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([rmHead].concat(rm.map(function (r) {
    return [r.serial, r.issued, r.valid, blackoutSummary(r), r.status, r.usedDate || '', recordProductLabel(r, byId), r.req || '', r.purpose || '', r.remark || '', '', r.mate || '', '', '', cat(r)].concat(extraCols(r));
  }))), 'EO_RM');

  const hrHead = ['Serial No', 'Issued Date', 'Valid Date', 'Status', 'Used Date', 'Contents benefit', 'Voucher Type', 'Emp No', 'Name', 'Dept', 'Remark', '요청자', 'E-approval Doc. No.', '사유 카테고리'].concat(EXTRA_HEAD);
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([hrHead].concat(hr.map(function (r) {
    return [r.serial, r.issued, r.valid, r.status, r.usedDate || '', recordProductLabel(r, byId), r.purpose || '', '', '', '', r.remark || '', r.req || '', r.mate || '', cat(r)].concat(extraCols(r));
  }))), 'HR');

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['접두어', '마지막 번호', '다음 번호']].concat(nextSerialRows(records))), '다음 증서번호');

  const hist = [];
  fb.concat(rm, hr).forEach(function (r) {
    (r.history || []).forEach(function (h) { hist.push([r.serial || '', r.fam || '', h.ts || '', h.action || '', h.detail || '', h.actor || '']); });
  });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['증서번호', '타입', '날짜', '작업', '내용', '담당자']].concat(hist)), '변경 이력');

  // 감사 로그는 넘겨받았을 때만(회사 폴더용 로컬 백업). 공개 저장소에 올라가는 일일 백업에는 넣지 않는다.
  if (opts.audit) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['날짜', '담당자', '작업', '증서번호', '내용']].concat(opts.audit.map(function (e) {
      return [e.ts || '', e.actor || '', e.action || '', e.serial || '', e.detail || ''];
    }))), '감사 로그');
  }

  return { wb: wb, counts: { FB: fb.length, RM: rm.length, HR: hr.length, history: hist.length } };
}
// 코드에 있는 기본 종류 위에 공유 카탈로그를 덮는다 — 카탈로그에서 지워진 종류도 이름이 풀리도록.
function prodLookup(catalog) { return Object.assign(makeProdLookup(BUILTIN_CATALOG), makeProdLookup(catalog || {})); }
function writeWorkbook(wb, file) { fs.writeFileSync(file, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' })); }

// ---- prune ----
function pruneOld(dir, ext) {
  const re = new RegExp('^vouchers_\\d{4}-\\d{2}-\\d{2}\\.' + ext + '$');
  const files = fs.readdirSync(dir).filter(function (f) { return re.test(f); }).sort();
  const excess = files.length - RETENTION_DAYS;
  for (let i = 0; i < excess; i++) {
    fs.unlinkSync(path.join(dir, files[i]));
    console.log('pruned old backup:', files[i]);
  }
}

async function main() {
  const records = await fetchAll();
  const catalog = await fetchCatalog();
  const byId = prodLookup(catalog);

  const dir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(dir, { recursive: true });
  const today = new Date().toISOString().slice(0, 10);

  const jsonPath = path.join(dir, 'vouchers_' + today + '.json');
  fs.writeFileSync(jsonPath, JSON.stringify(records));
  console.log('wrote', jsonPath, records.length, 'records');

  const built = buildWorkbook(records, byId);
  const xlsxPath = path.join(dir, 'vouchers_' + today + '.xlsx');
  writeWorkbook(built.wb, xlsxPath);
  console.log('wrote', xlsxPath, JSON.stringify(built.counts));

  pruneOld(dir, 'json');
  pruneOld(dir, 'xlsx');
}

// scripts/local-backup.js(회사 폴더용)가 같은 엑셀 양식을 쓰도록 내보낸다. 직접 실행할 때만 main().
module.exports = { buildWorkbook: buildWorkbook, prodLookup: prodLookup, writeWorkbook: writeWorkbook };
if (require.main === module) main().catch(function (e) { console.error('BACKUP FAILED', e); process.exit(1); });
