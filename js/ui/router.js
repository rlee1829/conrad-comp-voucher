/* CompApp.router — shared cross-view mutable state (scope/sort/paging/filters) + the static-section
   view switcher (index.html already contains all view markup; this just toggles .active + calls
   each view module's render()). Deliberately NOT the certledger inject-into-container pattern —
   kept identical to the original prototype's go()/setScope() to minimize Phase-1 behavioral risk. */
window.CompApp = window.CompApp || {};
CompApp.state = {
  fam: 'ALL', issueFam: 'FB', view: 'list', selectedCat: '',
  sortKey: 'serial', sortDir: 'desc', page: 1,
  perPage: (function () { try { var n = parseInt(localStorage.getItem('compVoucherPerPage'), 10); return [20, 50, 100, 200].indexOf(n) >= 0 ? n : 20; } catch (e) { return 20; } })(),
  filterProductVal: '', selected: {}, ovState: { start: '', end: '' },
  filterMate: '',   // '' | has | none — 승인 대기함에서 Mate 승인번호가 적힌 건/없는 건만 보기
  filterDept: '', filterDeptLabel: '',   // 개요의 요청 부서별에서 넘어온 부서(키·표시 이름)
  filterMine: false, // 내 요청만 보기(요청자 칸에 내 이름이 있거나 내가 등록한 건)
  filterPickup: '', // '' | TOPRINT | TOPICKUP | PICKED — 픽업 흐름 필터(상태 필터와 별개 축)
  listOpts: null,   // 지금 목록 화면이 어느 대기함으로 열린 것인지(goListFiltered 인자). 평범한 목록이면 null

  auditLog: [] // F: global audit log, newest first — populated by voucherWorkflow.js mutations
};

CompApp.router = (function () {
  "use strict";
  var $ = CompApp.ui.$, toast = CompApp.ui.toast;
  var t = function (s) { return CompApp.i18n ? CompApp.i18n.t(s) : s; };
  var state = CompApp.state;

  function famMatch(r) { return state.fam === 'ALL' || r.fam === state.fam; }
  function famLabel(f) { return f === 'ALL' ? t('전체') : (f === 'FB' ? 'F&B' : (f === 'RM' ? 'Room' : 'HR')); }
  function famBadge(f) {
    var cls = f === 'FB' ? 'tb-fb' : (f === 'RM' ? 'tb-rm' : 'tb-hr');
    var lab = f === 'FB' ? 'F&B' : (f === 'RM' ? 'Room' : 'HR');
    return '<span class="tbadge ' + cls + '">' + lab + '</span>';
  }

  // Title/desc are also recomputed standalone (no navigation) when the language toggles, so the
  // current screen's header updates without re-navigating or losing form state.
  function renderTitle() {
    var famN = famLabel(state.fam), v = state.view;
    if (v === 'list' && state.listOpts && state.listOpts.title) {
      $('viewTitle').textContent = famN + ' ' + t(state.listOpts.title);
      $('viewDesc').textContent = t(state.listOpts.desc || '');
      return;
    }
    if (v === 'overview') { $('viewTitle').textContent = famN + ' ' + t('개요'); $('viewDesc').textContent = t('발행일 기간 기준 집계'); }
    else if (v === 'list') { $('viewTitle').textContent = famN + ' ' + t('바우처 목록'); $('viewDesc').textContent = t('정렬·다중선택·기간·종류 필터 지원'); }
    else if (v === 'issue') { $('viewTitle').textContent = t('새 바우처 발행'); $('viewDesc').textContent = t('타입 선택 후 발행 · GM 승인 시 즉시 활성'); }
    else if (v === 'integrity') { $('viewTitle').textContent = famN + ' ' + t('정합성 점검'); $('viewDesc').textContent = t('데이터 이상 여부 자동 점검'); }
    else if (v === 'importexport') { $('viewTitle').textContent = t('가져오기 / 내보내기'); $('viewDesc').textContent = t('엑셀 대장 일괄 등록 · 현재 필터 내보내기'); }
    else if (v === 'auditlog') { $('viewTitle').textContent = t('감사 로그'); $('viewDesc').textContent = t('전체 바우처에 걸친 작업 이력'); }
    else if (v === 'guide') { $('viewTitle').textContent = t('사용자 가이드'); $('viewDesc').textContent = t('요청자 · 승인자 · 관리자 모드별 기능 안내'); }
  }
  function go(v, listOpts) {
    if (v === 'importexport' && CompApp.operator && !CompApp.operator.isAdmin()) {
      toast(t('가져오기/내보내기는 관리자만 사용할 수 있습니다.'));
      v = 'list';
    }
    // 목록 화면에 "그냥" 들어오면 대기함 맥락은 사라진다. 대기함으로 들어오는 goListFiltered는
    // go('list') 이후에 다시 맥락을 세우므로, 여기서 지우는 게 모든 경로에 일관되게 먹는다.
    if (v === 'list') state.listOpts = listOpts || null;
    state.view = v; state.selected = {};
    renderCounts();
    document.querySelectorAll('.navitem').forEach(function (n) { n.setAttribute('aria-current', n.dataset.view === v ? 'true' : 'false'); });
    ['overview', 'list', 'issue', 'integrity', 'importexport', 'auditlog', 'guide'].forEach(function (k) { $('view-' + k).classList.toggle('active', k === v); });
    $('scopeSeg').style.display = (v === 'issue' || v === 'guide') ? 'none' : '';
    if (v === 'issue' && state.fam !== 'ALL') state.issueFam = state.fam;
    renderTitle();
    if (v === 'overview') CompApp.viewOverview.render();
    else if (v === 'list') CompApp.viewList.render();
    else if (v === 'issue') CompApp.viewIssue.render();
    else if (v === 'integrity') CompApp.viewIntegrity.render();
    else if (v === 'importexport') CompApp.viewImportExport.render();
    else if (v === 'auditlog') CompApp.viewAuditLog.render();
  }

  function setScope(f) {
    state.fam = f;
    document.querySelectorAll('#scopeSeg button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.fam === f ? 'true' : 'false'); });
    renderCounts();
  }

  // 발행이 끝난 건(승인대기·반려 제외). 바우처 목록과 "총 발행" 숫자가 세는 범위와 같다.
  function isIssued(r) { return r.status !== 'PENDING' && r.status !== 'REJECTED'; }
  // 타입 탭(전체/F&B/Room/HR) 옆 숫자는 지금 보고 있는 화면이 세는 범위를 따른다 — 목록에서는 발행된 건,
  // 대기함에서는 그 대기함의 건. 예전엔 어디서나 전체 건수라 목록의 "총 발행"과 달라 보였다.
  function ctxMatch(r) {
    var nav = (state.view === 'list' && state.listOpts) ? state.listOpts.nav : '';
    if (nav === 'approvals') return r.status === 'PENDING';
    if (nav === 'rejected') return r.status === 'REJECTED';
    if (nav === 'pickup') { var p = CompApp.schema.pickupState(r); return p === 'TOPRINT' || p === 'TOPICKUP'; }
    return isIssued(r);
  }
  function renderCounts() {
    var records = CompApp.db.cache.records, ctx = records.filter(ctxMatch);
    $('sc-all').textContent = ctx.length;
    $('sc-fb').textContent = ctx.filter(function (r) { return r.fam === 'FB'; }).length;
    $('sc-rm').textContent = ctx.filter(function (r) { return r.fam === 'RM'; }).length;
    $('sc-hr').textContent = ctx.filter(function (r) { return r.fam === 'HR'; }).length;
    $('nav-list-n').textContent = records.filter(function (r) { return famMatch(r) && isIssued(r); }).length;
    $('nav-appr-n').textContent = records.filter(function (r) { return famMatch(r) && r.status === 'PENDING'; }).length;
    $('nav-rejected-n').textContent = records.filter(function (r) { return famMatch(r) && r.status === 'REJECTED'; }).length;
    $('nav-pickup-n').textContent = records.filter(function (r) {
      if (!famMatch(r)) return false;
      var p = CompApp.schema.pickupState(r);
      return p === 'TOPRINT' || p === 'TOPICKUP';
    }).length;
    $('nav-integ-n').textContent = CompApp.viewIntegrity.count(famMatch);
  }

  function refresh() {
    if (state.view === 'list') CompApp.viewList.render();
    else if (state.view === 'overview') CompApp.viewOverview.render();
    else if (state.view === 'integrity') CompApp.viewIntegrity.render();
    else if (state.view === 'auditlog') CompApp.viewAuditLog.render();
  }

  // drill-through from overview: set filters then open list
  function resetFilterInputs() { $('filterStatus').value = ''; $('filterCat').value = ''; state.filterProductVal = ''; $('filterText').value = ''; $('filterDateField').value = 'issued'; $('fDateFrom').value = ''; $('fDateTo').value = ''; state.filterPickup = ''; $('filterPickup').value = ''; state.filterMine = false; state.filterMate = ''; state.filterDept = ''; state.filterDeptLabel = ''; }
  function goListFiltered(opts) {
    if (opts.fam) setScope(opts.fam);
    resetFilterInputs();
    state.filterMine = !!opts.mine;
    state.filterDept = opts.dept || ''; state.filterDeptLabel = opts.deptLabel || '';
    // 승인 대기함은 오래 기다린 요청이 위로 오게(발행일 오름차순), 그 밖의 목록은 최근 증서번호가 위로.
    state.sortKey = opts.sortKey || 'serial'; state.sortDir = opts.sortDir || 'desc';
    state.filterPickup = opts.pickup || '';
    $('filterPickup').value = state.filterPickup;
    $('filterStatus').value = opts.status || '';
    $('filterCat').value = opts.cat || '';
    $('filterText').value = opts.text || '';
    // 대기함 맥락(listOpts)은 목록을 그리기 전에 세운다 — 위쪽 숫자와 타입 탭 숫자가 그 대기함 기준으로 나오도록.
    state.page = 1; go('list', opts.nav ? opts : null);
    // 목록으로 열되 사이드바에서는 눌린 메뉴(예: 승인 대기함)를 현재 위치로 표시하고,
    // 제목도 그 대기함 이름으로 바꾼다 — 같은 목록 화면이지만 어디에 있는지 헷갈리지 않도록.
    if (opts.nav) document.querySelectorAll('.navitem').forEach(function (x) { x.setAttribute('aria-current', x.dataset.view === opts.nav ? 'true' : 'false'); });
    if (opts.title) { $('viewTitle').textContent = famLabel(state.fam) + ' ' + t(opts.title); $('viewDesc').textContent = t(opts.desc || ''); }
    if (!opts.silent) toast(t('목록 필터 적용'));
  }

  function wireNav() {
    document.querySelectorAll('.navitem').forEach(function (n) {
      n.addEventListener('click', function () {
        // 세 메뉴가 같은 목록 화면을 쓰되 각자의 필터를 갖는다 — 대기함에 걸린 필터가 목록으로
        // 따라오지 않도록, 어느 쪽으로 이동하든 진입 시점에 필터를 자기 것으로 다시 세팅한다.
        // 요청자에게는 대기함·반려함이 "내 요청만"으로 먼저 열린다 — 전 직원의 대기 건 사이에서 내 건을
        // 찾지 않아도 되게. [내 요청만] 버튼을 끄면 전체가 보인다. 승인자·관리자는 전체가 기본.
        var mine = !!(CompApp.operator.getOp() && !CompApp.operator.canApprove());
        if (n.dataset.view === 'approvals') { goListFiltered({ mine: mine, status: 'PENDING', sortKey: 'issued', sortDir: 'asc', nav: 'approvals', silent: true, title: '승인 대기함', desc: 'Mate 승인번호 확인 후 승인 · 번호가 없으면 대기 유지' }); return; }
        // 픽업 대기함 = 인쇄대기 + 픽업대기(아직 요청자 손에 안 넘어간 건). title/desc는 goListFiltered
        // 안에서 t()로 번역되므로, 여기 리터럴은 원문 그대로 두고 그 자체를 사전 키로 쓴다.
        if (n.dataset.view === 'pickup') { goListFiltered({ pickup: 'OPEN', nav: 'pickup', silent: true, title: '픽업 대기함', desc: '인쇄완료 표시 → 요청자 알림 → 픽업완료' }); return; }
        // 반려함 — 반려된 요청은 평소 목록/미니칩에서 빠져 있어(viewList.filtered 참고) 이 메뉴가
        // 유일한 접근로다. 실물 바우처(증서번호 찍힌 용지)가 승인자 손에 그대로 남아있는 경우,
        // [수정]에서 증서번호를 정리(비우기/변경)한 뒤 재발행하면 그 번호를 다시 쓸 수 있다.
        if (n.dataset.view === 'rejected') { goListFiltered({ mine: mine, status: 'REJECTED', nav: 'rejected', silent: true, title: '반려함', desc: '실물 바우처가 남아있다면 [수정]에서 증서번호를 정리한 뒤 재발행하세요' }); return; }
        if (n.dataset.view === 'list') { resetFilterInputs(); state.sortKey = 'serial'; state.sortDir = 'desc'; state.page = 1; go('list'); return; }
        go(n.dataset.view);
      });
    });
    $('btnGoIssue').addEventListener('click', function () { go('issue'); });
    $('btnCancelIssue').addEventListener('click', function () { go('list'); });
    $('brandHome').addEventListener('click', function () { setScope('ALL'); go('overview'); toast(t('새로고침 · 개요')); });
    $('btnRefresh').addEventListener('click', function () {
      var b = $('btnRefresh'); b.classList.add('spin'); setTimeout(function () { b.classList.remove('spin'); }, 520);
      // 개요 화면에서는 기간(ovState)도 "이번 달" 기본값으로 되돌려 진짜 새로고침처럼 동작하게 함 —
      // 그냥 refresh()만 하면 이전에 직접 지정한 기간이 그대로 남아 오래된 조회로 보일 수 있음.
      if (state.view === 'overview') state.ovState = { start: '', end: '' };
      // 클라우드 모드에서는 서버에서 실제로 다시 읽는다(예전엔 화면만 다시 그려서, 실시간 연결이 끊긴
      // 탭에서는 눌러도 옛 내용 그대로였다).
      if (CompApp.resync) {
        CompApp.resync().then(function () { renderCounts(); refresh(); toast(t('새로고침됨')); },
          function () { renderCounts(); refresh(); toast(t('서버에서 다시 읽지 못했습니다. 네트워크 연결을 확인하세요.')); });
        return;
      }
      renderCounts(); refresh(); toast(t('새로고침됨'));
    });
    $('scopeSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-fam]'); if (!b) return;
      var keep = (state.view === 'list') ? state.listOpts : null;   // 대기함에 있었다면 타입만 바꾸고 그대로 머문다
      setScope(b.dataset.fam);
      if (keep) goListFiltered(keep); else go(state.view);
    });
  }

  return {
    famMatch: famMatch, famLabel: famLabel, famBadge: famBadge,
    go: go, setScope: setScope, renderCounts: renderCounts, refresh: refresh, renderTitle: renderTitle,
    resetFilterInputs: resetFilterInputs, goListFiltered: goListFiltered, wireNav: wireNav
  };
})();
