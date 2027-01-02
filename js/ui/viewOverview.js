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
    var prods = {}; rs.forEach(function (r) {
      var key = schema.recordProductLabel(r); var x = prods[key] || (prods[key] = { iss: 0, used: 0, exp: 0, act: 0 }); x.iss++;
      var es = effStatus(r);
      if (es === 'USED') x.used++; else if (es === 'EXPIRED' || es === 'EXPIRED_PENDING') x.exp++; else if (es === 'ACTIVE') x.act++;
    });
    var pkeys = Object.keys(prods);
    var parr = pkeys.map(function (p) { return { p: p, n: prods[p].iss }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 4);
    $('ov-prod').innerHTML = parr.length ? '<table class="minitable"><thead><tr><th>' + t('바우처 종류') + '</th><th class="num">' + t('발행') + '</th></tr></thead><tbody>'
      + parr.map(function (x) { return '<tr class="clickable" data-drill="text" data-val="' + esc(x.p) + '"><td><span class="link-btn">' + esc(x.p) + '</span></td><td class="num">' + x.n + '</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">' + t('데이터 없음') + '</div>';
    // 종류별 사용률 = 사용 ÷ (사용 + 만료 + 남음). 승인대기·반려·취소 건은 분모에서 뺀다.
    var uarr = pkeys.map(function (p) { var x = prods[p], base = x.used + x.exp + x.act; return { p: p, used: x.used, exp: x.exp, act: x.act, base: base }; })
      .filter(function (x) { return x.base > 0; }).sort(function (a, b) { return b.base - a.base; }).slice(0, 4);
    $('ov-usage').innerHTML = uarr.length ? '<table class="minitable"><thead><tr><th>' + t('바우처 종류') + '</th><th class="num">' + t('USED') + '</th><th class="num">' + t('만료') + '</th><th class="num">' + t('남음') + '</th><th class="num">' + t('사용률') + '</th></tr></thead><tbody>'
      + uarr.map(function (x) { return '<tr class="clickable" data-drill="used" data-val="' + esc(x.p) + '"><td><span class="link-btn">' + esc(x.p) + '</span></td><td class="num">' + x.used + '</td><td class="num">' + x.exp + '</td><td class="num">' + x.act + '</td><td class="num">' + Math.round(x.used / x.base * 100) + '%</td></tr>'; }).join('') + '</tbody></table>' : '<div class="empty">' + t('데이터 없음') + '</div>';
    renderTrend();
  }
  // 월별 추이 — 최근 12개월의 발행·사용 건수(위 기간 선택과 무관, 타입 탭은 반영).
  // 발행은 발행일의 달, 사용은 사용일의 달로 센다. 승인대기·반려·취소 건은 발행에서 뺀다.
  var trendData = null;
  function trendMonths() {
    var ym = todayStr().slice(0, 7), y = +ym.slice(0, 4), m = +ym.slice(5, 7), out = [];
    for (var i = 11; i >= 0; i--) { var d = new Date(Date.UTC(y, m - 1 - i, 1)); out.push(d.toISOString().slice(0, 7)); }
    return out;
  }
  function renderTrend() {
    var months = trendMonths(), iss = {}, used = {};
    records().forEach(function (r) {
      if (!famMatch(r)) return;
      if (r.issued && r.status !== 'PENDING' && r.status !== 'REJECTED' && r.status !== 'VOID') { var a = String(r.issued).slice(0, 7); iss[a] = (iss[a] || 0) + 1; }
      if (r.status === 'USED' && r.usedDate) { var b = String(r.usedDate).slice(0, 7); used[b] = (used[b] || 0) + 1; }
    });
    var I = months.map(function (k) { return iss[k] || 0; }), U = months.map(function (k) { return used[k] || 0; });
    trendData = { months: months, I: I, U: U };
    var W = 1000, H = 230, L = 44, R = 96, T = 14, B = 30, pw = W - L - R, ph = H - T - B;
    var max = Math.max.apply(null, I.concat(U).concat([1]));
    var pow = Math.pow(10, Math.floor(Math.log10(max / 4 || 1))), raw = (max / 4) / pow;
    var step = Math.max(1, (raw <= 1 ? 1 : raw <= 2 ? 2 : raw <= 5 ? 5 : 10) * pow), top = Math.ceil(max / step) * step;
    var X = function (i) { return L + pw * i / 11; }, Y = function (v) { return T + ph - ph * v / top; };
    var g = '';
    for (var v = 0; v <= top; v += step) g += '<line class="tr-grid" x1="' + L + '" x2="' + (L + pw) + '" y1="' + Y(v) + '" y2="' + Y(v) + '"/><text class="tr-ax" x="' + (L - 8) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    months.forEach(function (k, i) { g += '<text class="tr-ax" x="' + X(i) + '" y="' + (H - 9) + '" text-anchor="middle">' + k.slice(2, 4) + '.' + k.slice(5) + '</text>'; });
    function series(vals, cls) {
      return '<polyline class="tr-line ' + cls + '" points="' + vals.map(function (v, i) { return X(i) + ',' + Y(v); }).join(' ') + '"/>'
        + vals.map(function (v, i) { return '<circle class="tr-dot ' + cls + '" cx="' + X(i) + '" cy="' + Y(v) + '" r="4"/>'; }).join('');
    }
    // 끝 라벨: 두 선의 끝이 가까우면 위아래로 벌린다.
    var yi = Y(I[11]), yu = Y(U[11]);
    if (Math.abs(yi - yu) < 16) { var mid = (yi + yu) / 2, up = yi <= yu; yi = mid + (up ? -8 : 8); yu = mid + (up ? 8 : -8); }
    var lab = '<text class="tr-end" x="' + (L + pw + 10) + '" y="' + (yi + 4) + '">' + t('발행 건수') + ' ' + I[11] + '</text><text class="tr-end" x="' + (L + pw + 10) + '" y="' + (yu + 4) + '">' + t('사용 건수') + ' ' + U[11] + '</text>';
    var tbl = '<details class="tr-table"><summary>' + t('표로 보기') + '</summary><div class="tr-scroll"><table class="minitable"><thead><tr><th></th>' + months.map(function (k) { return '<th class="num">' + k.slice(2, 4) + '.' + k.slice(5) + '</th>'; }).join('') + '</tr></thead><tbody>'
      + '<tr><td>' + t('발행 건수') + '</td>' + I.map(function (v) { return '<td class="num">' + v + '</td>'; }).join('') + '</tr><tr><td>' + t('사용 건수') + '</td>' + U.map(function (v) { return '<td class="num">' + v + '</td>'; }).join('') + '</tr></tbody></table></div></details>';
    $('ov-trend').innerHTML = '<div class="tr-wrap" data-l="' + (L / W) + '" data-pw="' + (pw / W) + '"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + t('월별 추이 (최근 12개월)') + '">' + g
      + '<line class="tr-cross" id="trCross" x1="0" x2="0" y1="' + T + '" y2="' + (T + ph) + '" style="display:none"/>' + series(I, 's1') + series(U, 's2') + lab + '</svg><div class="tr-tip" id="trTip" style="display:none"></div></div>' + tbl;
  }
  function trendHover(e) {
    var wrap = e.target.closest('.tr-wrap'); if (!wrap || !trendData) return;
    var box = wrap.querySelector('svg').getBoundingClientRect(), l = +wrap.dataset.l, pw = +wrap.dataset.pw;
    var i = Math.round(((e.clientX - box.left) / box.width - l) / pw * 11);
    var tip = $('trTip'), cross = $('trCross');
    if (e.type === 'mouseleave' || i < 0 || i > 11) { tip.style.display = 'none'; cross.style.display = 'none'; return; }
    var x = (l + pw * i / 11) * 1000; cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.style.display = '';
    tip.innerHTML = '<b>' + trendData.months[i] + '</b><span><i class="tr-key s1"></i>' + t('발행 건수') + ' <b>' + trendData.I[i] + '</b></span><span><i class="tr-key s2"></i>' + t('사용 건수') + ' <b>' + trendData.U[i] + '</b></span>';
    tip.style.display = ''; var px = (l + pw * i / 11) * box.width;
    tip.style.left = Math.min(Math.max(px + 12, 0), box.width - tip.offsetWidth - 4) + 'px';
  }
  $('ov-trend').addEventListener('mousemove', trendHover);
  $('ov-trend').addEventListener('mouseleave', trendHover, true);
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
