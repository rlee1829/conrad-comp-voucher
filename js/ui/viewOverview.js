/* CompApp.viewOverview — 개요: period-filtered summary chips + category/dept/product/usage
   breakdowns, each row clickable to drill through into the filtered list. */
window.CompApp = window.CompApp || {};
CompApp.viewOverview = (function () {
  "use strict";
  var $ = CompApp.ui.$, setDate = CompApp.ui.setDate;
  var t = function (s) { return CompApp.i18n ? CompApp.i18n.t(s) : s; };
  var schema = CompApp.schema;
  var esc = schema.esc, money = schema.money, normDate = schema.normDate, todayStr = schema.todayStr, effStatus = schema.effStatus;
  var CAT_LABEL = schema.CAT_LABEL;
  var state = CompApp.state;

  function records() { return CompApp.db.cache.records; }
  function famMatch(r) { return CompApp.router.famMatch(r); }

  // 요청자 칸에서 부서 이름을 돌려주는 함수를 만든다. 구분 기호 없이 한 단어만 적힌 칸("HR")은
  // 다른 건에서 부서로 쓰인 이름일 때만 부서로 보고, 사람 이름만 적힌 칸은 ''(집계에서 빠짐).
  function deptMatcher() {
    var known = {}; schema.DEFAULT_DEPTS.forEach(function (d) { known[schema.deptKey(d)] = 1; });
    records().forEach(function (r) { var k = schema.deptKey(schema.deptOf(r.req)); if (k) known[k] = 1; });
    return function (r) { var d = schema.deptOf(r.req); if (d) return d; var q = String(r.req || '').trim(); return known[schema.deptKey(q)] ? q : ''; };
  }
  function ovDefault() { var today = todayStr(); return { start: today.slice(0, 8) + '01', end: today }; }  // 둘 다 같은 기준(KST)에서
  function render() {
    if (!state.ovState.start) { var def = ovDefault(); state.ovState = def; setDate('ov-start', def.start); setDate('ov-end', def.end); }
    var rs = records().filter(function (r) { return famMatch(r) && r.issued >= state.ovState.start && r.issued <= state.ovState.end; });
    var by = { PENDING: 0, ACTIVE: 0, USED: 0, EXPIRED: 0, VOID: 0, REJECTED: 0 }; var amt = 0;
    rs.forEach(function (r) { by[r.status]++; amt += (r.amount || 0); });
    var expp = rs.filter(function (r) { return effStatus(r) === 'EXPIRED_PENDING'; }).length;
    var chips = [{ k: t('총 발행'), v: rs.length + t('건'), s: '' }, { k: t('금액권 합계'), v: money(amt), s: '' }, { k: t('ACTIVE'), v: (by.ACTIVE - expp) + t('건'), s: 'ACTIVE' }, { k: t('USED'), v: by.USED + t('건'), s: 'USED' }, { k: t('반려'), v: by.REJECTED + t('건'), s: '' }, { k: t('만료·미처리/취소'), v: (by.EXPIRED + by.VOID + expp) + t('건'), s: '' }];
    $('ov-chips').innerHTML = chips.map(function (d) { return '<div class="chip"><div class="k">' + d.k + '</div><div class="v" style="font-size:19px">' + d.v + '</div></div>'; }).join('');
    var cats = {}; Object.keys(CAT_LABEL).forEach(function (c) { cats[c] = { n: 0 }; });
    rs.forEach(function (r) { if (!cats[r.cat]) cats[r.cat] = { n: 0 }; cats[r.cat].n++; });
    $('ov-cat').innerHTML = '<table class="minitable"><thead><tr><th>' + t('카테고리') + '</th><th class="num">' + t('건수') + '</th></tr></thead><tbody>'
      + Object.keys(CAT_LABEL).map(function (c) { return '<tr class="clickable" data-drill="cat" data-val="' + c + '"><td><span class="link-btn">' + schema.catLabel(c) + '</span></td><td class="num">' + cats[c].n + '</td></tr>'; }).join('') + '</tbody></table>';
    var deptName = deptMatcher(), depts = {};
    rs.forEach(function (r) { var name = deptName(r); if (!name) return; var k = schema.deptKey(name); var g = depts[k] || (depts[k] = { n: 0, sp: {} }); g.n++; g.sp[name] = (g.sp[name] || 0) + 1; });
    // 표시 이름은 가장 많이 쓰인 표기.
    var arr = Object.keys(depts).map(function (k) { var sp = depts[k].sp; var d = Object.keys(sp).sort(function (a, b) { return sp[b] - sp[a]; })[0]; return { k: k, d: d, n: depts[k].n }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 5);
    $('ov-dept').innerHTML = arr.length ? '<table class="minitable"><thead><tr><th>' + t('부서') + '</th><th class="num">' + t('건수') + '</th></tr></thead><tbody>'
      + arr.map(function (x) { return '<tr class="clickable" data-drill="dept" data-val="' + esc(x.k) + '" data-label="' + esc(x.d) + '"><td><span class="link-btn">' + esc(x.d) + '</span></td><td class="num">' + x.n + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">' + t('데이터 없음') + '</div>';
    // 바우처 종류별 집계 — 가져온 레코드는 카탈로그 id(product)가 비어 있고 원문 텍스트(productText)만
    // 있을 수 있으므로, id가 아니라 화면에 실제 표시되는 라벨(recordProductLabel)로 묶는다. 그래야
    // Room 바우처처럼 원문 설명만 있는 항목이 빈 칸으로 뭉치지 않고 종류별로 정확히 집계된다.
    var prods = {}; rs.forEach(function (r) { var key = schema.recordProductLabel(r); if (!prods[key]) prods[key] = { iss: 0, used: 0 }; prods[key].iss++; if (r.status === 'USED') prods[key].used++; });
    var pkeys = Object.keys(prods);
    var parr = pkeys.map(function (p) { return { p: p, n: prods[p].iss }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 4);
    $('ov-prod').innerHTML = parr.length ? '<table class="minitable"><thead><tr><th>' + t('바우처 종류') + '</th><th class="num">' + t('발행') + '</th></tr></thead><tbody>'
      + parr.map(function (x) { return '<tr class="clickable" data-drill="text" data-val="' + esc(x.p) + '"><td><span class="link-btn">' + esc(x.p) + '</span></td><td class="num">' + x.n + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">' + t('데이터 없음') + '</div>';
    var uarr = pkeys.map(function (p) { return { p: p, used: prods[p].used, iss: prods[p].iss }; }).filter(function (x) { return x.used > 0; }).sort(function (a, b) { return b.used - a.used; }).slice(0, 4);
    $('ov-usage').innerHTML = uarr.length ? '<table class="minitable"><thead><tr><th>' + t('바우처 종류') + '</th><th class="num">' + t('USED') + '</th></tr></thead><tbody>'
      + uarr.map(function (x) { return '<tr class="clickable" data-drill="used" data-val="' + esc(x.p) + '"><td><span class="link-btn">' + esc(x.p) + '</span></td><td class="num">' + x.used + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">' + t('사용 내역 없음') + '</div>';
  }
  $('ov-apply').addEventListener('click', function () {
    state.ovState = { start: normDate($('ov-start').value) || state.ovState.start, end: normDate($('ov-end').value) || state.ovState.end };
    setDate('ov-start', state.ovState.start); setDate('ov-end', state.ovState.end); render();
  });
  $('view-overview').addEventListener('click', function (e) {
    var tr = e.target.closest('tr.clickable'); if (!tr) return;
    var kind = tr.dataset.drill, val = tr.dataset.val;
    if (kind === 'cat') CompApp.router.goListFiltered({ cat: val });
    else if (kind === 'used') CompApp.router.goListFiltered({ text: val, status: 'USED' });
    else if (kind === 'dept') CompApp.router.goListFiltered({ dept: val, deptLabel: tr.dataset.label });
    else if (kind === 'text') CompApp.router.goListFiltered({ text: val });
  });

  return { render: render, deptMatcher: deptMatcher };
})();
