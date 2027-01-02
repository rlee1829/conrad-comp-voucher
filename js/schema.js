/* CompApp.schema — catalog, status/category enums, and core format/date utils shared by every file */
window.CompApp = window.CompApp || {};
CompApp.schema = (function () {
  "use strict";

  var CATALOG = {
    FB: [
      { id: 'fb_buffet2', name: 'ZEST 뷔페 (평일/주말 런치·디너) 2인', amount: 0, defMonths: 12 },
      { id: 'fb_buffet_l2', name: 'ZEST 평일 런치 뷔페 2인', amount: 0, defMonths: 12 },
      { id: 'fb_buffet1', name: 'ZEST 뷔페 1인', amount: 0, defMonths: 12 },
      { id: 'fb_val_50', name: 'F&B 금액권 ₩50,000', amount: 50000, defMonths: 12 },
      { id: 'fb_val_100', name: 'F&B 금액권 ₩100,000', amount: 100000, defMonths: 12 },
      { id: 'fb_val_150', name: 'F&B 금액권 ₩150,000', amount: 150000, defMonths: 12 },
      { id: 'fb_10g_drinkbread', name: '10G 음료 1 + 베이커리 1', amount: 0, defMonths: 6 },
      { id: 'fb_10g_americano', name: '10G 아이스 아메리카노 1잔', amount: 0, defMonths: 6 },
      { id: 'fb_10g_beverage', name: '10G 음료 1잔', amount: 0, defMonths: 6 },
      { id: 'fb_10g_cake', name: '10G 홀케이크 (₩68,000)', amount: 68000, defMonths: 6 },
      { id: 'fb_atrio_pizza', name: 'ATRIO 피자 1판', amount: 0, defMonths: 6 },
      { id: 'fb_atrio_coppia', name: 'ATRIO Coppia Set 2인', amount: 0, defMonths: 6 },
      { id: 'fb_37_tea', name: '37 Bar & Lounge 애프터눈티 2인', amount: 0, defMonths: 6 },
      { id: 'fb_zest_dolsang', name: 'ZEST 돌상 패키지 (comp item 포함)', amount: 0, defMonths: 12 }
    ],
    RM: [
      { id: 'rm_deluxe_1n', name: 'Deluxe Room 1박 (조식 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_deluxe_2n', name: 'Deluxe Room 2박 (조식 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_exec_1n', name: 'Executive Corner Suite 1박 (조식 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_king_1n', name: 'King Deluxe Corner Suite 1박 (조식 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_val_10', name: 'Room & F&B 금액권 ₩10,000', amount: 10000, defMonths: 12 },
      { id: 'rm_val_50', name: 'Room & F&B 금액권 ₩50,000', amount: 50000, defMonths: 12 },
      { id: 'rm_val_100', name: 'Room & F&B 금액권 ₩100,000', amount: 100000, defMonths: 12 },
      { id: 'rm_premium_river_1n', name: 'Premium River View 1박 (조식 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_exec_river_1n', name: 'Executive River View 1박 (라운지 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_premium_corner_1n', name: 'Premium Corner Suite 1박 (라운지 포함)', amount: 0, defMonths: 12 },
      { id: 'rm_conrad_suite_1n', name: 'Conrad Suite 1박 (라운지 포함)', amount: 0, defMonths: 12 }
    ],
    HR: [
      { id: 'hr_fb100', name: 'F&B 금액권 ₩100,000', amount: 100000, defMonths: 6, prefix: 'HRF' },
      { id: 'hr_cake', name: '홀케이크 (₩68,000) · 10G', amount: 68000, defMonths: 6, prefix: 'HRC' },
      { id: 'hr_buffet', name: 'ZEST 뷔페 2인 (평일/주말)', amount: 0, defMonths: 6, prefix: 'HRZ' },
      { id: 'hr_drink', name: '10G 음료 1 + 베이커리 1', amount: 0, defMonths: 6, prefix: 'HRB' }
    ]
  };

  var CAT_LABEL = { VIP: 'For VIP', COMPLAINT: '컴플레인 보상', STAFF: '직원 복리후생', PARTNER: '제휴/마케팅', WEDDING: '웨딩' };
  var STATUS_LABEL = { PENDING: '승인대기', ACTIVE: 'ACTIVE', USED: 'USED', EXPIRED: 'EXPIRED', VOID: 'VOID', EXPIRED_PENDING: '만료(미처리)', REJECTED: '반려' };
  var STATUS_CLASS = { PENDING: 'b-pending', ACTIVE: 'b-active', USED: 'b-used', EXPIRED: 'b-expired', VOID: 'b-void', EXPIRED_PENDING: 'b-expired', REJECTED: 'b-rejected' };
  var DEFAULT_DEPTS = ['FO', 'FB', 'Finance', 'RSVN', 'Sales', 'HR', 'MarComm', 'BD', 'HK', 'Event Sales', 'Concierge', 'GM'];
  // 픽업 흐름 — status(승인/사용/만료)와 별개의 축이다. 승인된 바우처를 실물로 인쇄해서 요청자에게
  // 건네주기까지의 단계만 다룬다. 실제 인쇄는 CompApp.voucherPrint가 담당한다.
  var PICKUP_LABEL = { TOPRINT: '인쇄대기', TOPICKUP: '픽업대기', PICKED: '픽업완료' };
  var PICKUP_CLASS = { TOPRINT: 'pk-toprint', TOPICKUP: 'pk-topickup', PICKED: 'pk-picked' };
  function catLabel(c) { var l = CAT_LABEL[c]; return l == null ? c : (CompApp.i18n ? CompApp.i18n.t(l) : l); }
  function statusLabel(s) { var l = STATUS_LABEL[s]; return l == null ? s : (CompApp.i18n ? CompApp.i18n.t(l) : l); }
  function pickupLabel(p) { var l = PICKUP_LABEL[p]; return l == null ? p : (CompApp.i18n ? CompApp.i18n.t(l) : l); }

  var retired = {}; // deleted products still referenced by past records — keep their names resolvable
  function saveRetired() { try { localStorage.setItem('compVoucherRetired', JSON.stringify(retired)); } catch (e) {} }
  function prodById(id) {
    var ks = Object.keys(CATALOG);
    for (var i = 0; i < ks.length; i++) {
      var p = CATALOG[ks[i]].find(function (x) { return x.id === id; });
      if (p) return p;
    }
    return retired[id] || null;
  }
  function prod(fam, id) { var p = CATALOG[fam] && CATALOG[fam].find(function (x) { return x.id === id; }); return p || prodById(id); }
  // Catalog names are fixed vocabulary for the built-in items — translatable via the i18n dict.
  // Custom/imported products (no dict entry) just fall through to their Korean name unchanged.
  function prodName(fam, id) { var p = prod(fam, id); return p ? (CompApp.i18n ? CompApp.i18n.t(p.name) : p.name) : id; }
  function productFam(id) { if (id.indexOf('rm_') === 0) return 'RM'; if (id.indexOf('fb_') === 0) return 'FB'; if (id.indexOf('hr_') === 0) return 'HR'; var p = prodById(id); return (p && p.fam) || 'FB'; }
  // E: imported FB/RM rows have no fixed catalog id (free-text source descriptions) — they carry
  // `productText` instead. Every place that displays a record's product name should use this
  // instead of prodName(r.fam, r.product) directly, so imported rows don't render blank.
  function recordProductLabel(r) {
    if (r.product) { var n = prodName(r.fam, r.product); if (n) return n; }
    return r.productText || (CompApp.i18n ? CompApp.i18n.t('(원본 미기재)') : '(원본 미기재)');
  }

  // E: appendReviewNote() (importMapper.js) writes just "[가져오기 검토 필요: ...]" into remark
  // when the source had no real remark to begin with (no leading "실제내용 · " prefix). That
  // internal housekeeping marker isn't meaningful to someone reading 비고, so hide it when it's
  // the only thing there — the underlying needsReview flag/정합성 tracking is unaffected.
  var REVIEW_MARKER_ONLY_RE = /^\[가져오기 검토 필요:[^\]]*\]$/;
  function displayRemark(remark) {
    if (!remark) return '';
    return REVIEW_MARKER_ONLY_RE.test(remark) ? '' : remark;
  }

  // Removes one specific reason from the "[가져오기 검토 필요: r1; r2; ...]" bracket appended by
  // appendReviewNote() (importMapper.js) — used when a reviewer confirms just that one concern
  // (e.g. 정합성 점검's "사유 카테고리 자동추정 불확실" queue) without disturbing the rest of the
  // remark or any other still-open reasons in the same bracket. No-op if the reason isn't present.
  var REVIEW_MARKER_RE = /\[가져오기 검토 필요: ([^\]]*)\]/;
  function removeReviewReason(remark, reasonText) {
    if (!remark) return remark;
    var m = REVIEW_MARKER_RE.exec(remark);
    if (!m) return remark;
    var reasons = m[1].split('; ').map(function (s) { return s.trim(); }).filter(Boolean);
    var idx = reasons.indexOf(reasonText);
    if (idx === -1) return remark;
    reasons.splice(idx, 1);
    var before = remark.slice(0, m.index), after = remark.slice(m.index + m[0].length);
    if (reasons.length) return (before + '[가져오기 검토 필요: ' + reasons.join('; ') + ']' + after).trim();
    return (before.replace(/\s*·\s*$/, '') + after).trim();
  }

  // 저장된 카탈로그가 코드의 기본값을 통째로 덮어쓰므로, 인쇄 시안이 있는 객실 상품은 여기서 다시 넣어준다.
  var TEMPLATE_PRODUCT_IDS = ['rm_premium_river_1n', 'rm_exec_river_1n', 'rm_premium_corner_1n', 'rm_conrad_suite_1n'];
  var TEMPLATE_PRODUCTS = CATALOG.RM.filter(function (p) { return TEMPLATE_PRODUCT_IDS.indexOf(p.id) !== -1; });
  function mergeTemplateProducts() {
    TEMPLATE_PRODUCTS.forEach(function (p) { if (!CATALOG.RM.some(function (x) { return x.id === p.id; })) CATALOG.RM.push(p); });
  }

  var CATALOG_KEY = 'compVoucherCatalog';
  function saveCatalog() {
    try { localStorage.setItem(CATALOG_KEY, JSON.stringify(CATALOG)); } catch (e) {}
    // Also push to the shared Supabase config so every operator sees catalog edits (no-op locally).
    if (CompApp.metaStore) CompApp.metaStore.set(CATALOG_KEY, CATALOG);
  }
  function loadCatalog() {
    // Local-only fallback (also the source of truth until a cloud value arrives — see applyCloudCatalog).
    try {
      var leg = JSON.parse(localStorage.getItem('compVoucherCustomProducts') || '[]');
      leg.forEach(function (p) { if (CATALOG[p.fam] && !CATALOG[p.fam].some(function (x) { return x.id === p.id; })) CATALOG[p.fam].push(p); });
    } catch (e) {}
    try {
      var s = JSON.parse(localStorage.getItem(CATALOG_KEY));
      if (s && s.FB && s.RM) { CATALOG.FB = s.FB; CATALOG.RM = s.RM; if (s.HR) CATALOG.HR = s.HR; mergeTemplateProducts(); }
    } catch (e) {}
    try {
      var rr = JSON.parse(localStorage.getItem('compVoucherRetired'));
      if (rr && typeof rr === 'object') retired = rr;
    } catch (e) {}
  }
  // Called once during boot after CompApp.metaStore.init() resolves — overlays the shared cloud
  // catalog (if one exists) on top of the local fallback CATALOG loaded above. No-op if cloud is off
  // or no shared catalog has been saved yet (schema.js's own CATALOG / the local one wins either way).
  function applyCloudCatalog() {
    if (!(CompApp.cloudEnabled && CompApp.cloudEnabled()) || !CompApp.metaStore) return;
    var s = CompApp.metaStore.get(CATALOG_KEY, null);
    if (s && s.FB && s.RM) { CATALOG.FB = s.FB; CATALOG.RM = s.RM; if (s.HR) CATALOG.HR = s.HR; mergeTemplateProducts(); }
  }

  // Real UUID (not a counter) — required once records may be upserted into Supabase's uuid pk column.
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0, v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }
  // 요청자 칸에서 부서만 뽑는다 — "이름 (부서)", "이름/부서", "이름, 부서". 구분 기호가 없으면 ''.
  function deptOf(req) { var q = String(req || '').trim(); var m = /\(([^)]+)\)\s*$/.exec(q); if (m) return m[1].trim(); var i = Math.max(q.lastIndexOf('/'), q.lastIndexOf(',')); return i >= 0 ? q.slice(i + 1).trim() : ''; }
  // 같은 부서를 다르게 적은 것(대소문자·띄어쓰기)을 한 줄로 묶는 키.
  // 이름이 달라도 같은 부서인 것(F&B = FB, Housekeeping = HK)도 여기서 한 키로 모은다.
  var DEPT_ALIAS = { 'f&b': 'fb', 'housekeeping': 'hk' };
  function deptKey(s) { var k = String(s || '').toLowerCase().replace(/\s+/g, ''); return DEPT_ALIAS[k] || k; }
  function money(n) { return n ? ('₩' + Number(n).toLocaleString()) : '—'; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // 오늘 날짜는 항상 한국 시간(KST, UTC+9) 기준. toISOString()은 UTC라서 그대로 쓰면 오전 9시 전에는
  // 어제 날짜가 나온다 — 발행일 기본값·이력 날짜·자동 만료 판정이 모두 하루 어긋났었다.
  function todayStr() { return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10); }
  function normDate(s) {
    if (!s) return '';
    s = String(s).trim();
    var digits = s.replace(/[^\d]/g, '');
    if (digits.length === 8) return digits.slice(0, 4) + '-' + digits.slice(4, 6) + '-' + digits.slice(6, 8);
    var m = /^(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})$/.exec(s);
    if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    return s;
  }
  function validDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + 'T00:00:00').getTime()); }
  // m개월 뒤 같은 날짜(그 달에 없는 날이면 말일). 문자열과 UTC 산술만 쓴다 — 예전엔 로컬 자정을
  // toISOString()으로 바꾸면서 한국 시간대에서 하루 앞 날짜가 나왔다.
  function addMonths(ds, m) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); if (!p) return '';
    var y = parseInt(p[1], 10), mo = parseInt(p[2], 10) - 1 + m, day = parseInt(p[3], 10);
    var last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
    var d = new Date(Date.UTC(y, mo, Math.min(day, last)));
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }
  // 발행 화면의 기본 만료일: 발행일에서 m개월 뒤 그 달의 말일. (예: 2026-07-28 + 12개월 → 2027-07-31)
  // 문자열과 UTC 산술만 쓴다 — PC 시간대에 따라 하루씩 밀리지 않도록.
  function monthEndAfter(ds, m) {
    var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ds || ''); if (!p) return '';
    var d = new Date(Date.UTC(parseInt(p[1], 10), parseInt(p[2], 10) - 1 + m + 1, 0));
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }
  function daysUntil(ds) { if (!ds) return 99999; return Math.round((new Date(ds + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 86400000); }
  function effStatus(r) { if (r.status === 'ACTIVE' && r.valid && r.valid < todayStr()) return 'EXPIRED_PENDING'; return r.status; }
  function wasImported(r) { return (r.history || []).some(function (h) { return h.action === '가져오기'; }); }
  // 픽업 단계. 이관된 과거 이력은 인쇄·전달이 이미 끝난 건이므로 '인쇄대기'로 잡지 않는다 —
  // 그렇지 않으면 대기함에 수천 건이 쌓인다. 앱에서 발행/승인한 건만 흐름을 탄다.
  function pickupState(r) {
    if (r.pickedUpAt) return 'PICKED';
    if (r.printedAt) return 'TOPICKUP';
    if (r.status === 'ACTIVE' && !wasImported(r)) return 'TOPRINT';
    return '';
  }

  // ---- black-out tags (G: structured input) ----
  // A tag is {type:'preset'|'range'|'text', label?, from?, to?}. Records may still carry the old
  // single free-text `blackout` string (seed data, or anything imported in Phase 4) — normalize
  // treats that as a single {type:'text'} tag so every reader can just use these two helpers.
  function normalizeBlackoutTags(r) {
    if (Array.isArray(r)) return r.slice();
    if (r && Array.isArray(r.blackoutTags)) return r.blackoutTags.slice();
    if (r && r.blackout) return [{ type: 'text', label: r.blackout }];
    return [];
  }
  function blackoutTagLabel(t) { if (!t) return ''; if (t.type === 'range') return (t.from || '?') + ' ~ ' + (t.to || '?'); return t.label || ''; }
  function blackoutSummary(r) { return normalizeBlackoutTags(r).map(blackoutTagLabel).join('; '); }

  return {
    CATALOG: CATALOG, CAT_LABEL: CAT_LABEL, STATUS_LABEL: STATUS_LABEL, STATUS_CLASS: STATUS_CLASS, DEFAULT_DEPTS: DEFAULT_DEPTS, deptOf: deptOf, deptKey: deptKey,
    catLabel: catLabel, statusLabel: statusLabel, pickupLabel: pickupLabel,
    PICKUP_LABEL: PICKUP_LABEL, PICKUP_CLASS: PICKUP_CLASS, pickupState: pickupState, wasImported: wasImported,
    prodById: prodById, prod: prod, prodName: prodName, productFam: productFam, recordProductLabel: recordProductLabel, displayRemark: displayRemark,
    removeReviewReason: removeReviewReason,
    saveCatalog: saveCatalog, loadCatalog: loadCatalog, applyCloudCatalog: applyCloudCatalog, saveRetired: saveRetired,
    getRetired: function () { return retired; },
    uid: uid, money: money, esc: esc, todayStr: todayStr, normDate: normDate, validDate: validDate,
    addMonths: addMonths, monthEndAfter: monthEndAfter, daysUntil: daysUntil, effStatus: effStatus,
    normalizeBlackoutTags: normalizeBlackoutTags, blackoutTagLabel: blackoutTagLabel, blackoutSummary: blackoutSummary
  };
})();
