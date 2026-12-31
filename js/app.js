/* CompApp boot. Local-array demo data is used only when no Supabase url+anonKey is configured. If
   CompApp.cloudEnabled() (js/config.js has a real Supabase url+anonKey), the demo seed is dropped
   and the live `vouchers` table content is loaded (a failed load shows an error screen, never the seed), shared config (approver/admin lists, catalog, presets) is
   loaded from the `meta` table, and a realtime subscription keeps every open browser in sync. */
window.CompApp = window.CompApp || {};
(function () {
  "use strict";

  // Wire the language toggle immediately (not inside boot()) so it's responsive even while cloud
  // data is still loading — it only needs the static DOM, not the record set.
  if (CompApp.i18n) CompApp.i18n.init();

  function boot() {
    CompApp.schema.applyCloudCatalog();
    CompApp.ui.wireDateBoxes(document);
    CompApp.router.wireNav();
    CompApp.operator.init();
    CompApp.router.setScope('ALL');
    CompApp.router.go('overview');

    if (CompApp.cloudEnabled && CompApp.cloudEnabled()) {
      var onRemoteChange = function () { CompApp.router.renderCounts(); CompApp.router.refresh(); };
      CompApp.dbCloud.subscribe(onRemoteChange);
      // 공유 설정(승인자·관리자 명단 등)이 다른 브라우저에서 바뀌면 내 모드도 자동 판정을 다시 돌린다.
      CompApp.metaStore.subscribe(function () { CompApp.operator.refreshRole(); onRemoteChange(); });
    }
  }

  // 서버에서 읽지 못하면 화면을 띄우지 않는다. 예전엔 예시 데이터 25건으로 그대로 부팅해서, 그걸
  // 실제 목록으로 알고 발행하면 증서번호가 예시 기준으로 매겨진 채 운영 DB에 저장될 수 있었다.
  function showBootError(e) {
    console.error('Cloud load failed.', e);
    CompApp.db.cache.records.length = 0;
    var t = function (s) { return CompApp.i18n ? CompApp.i18n.t(s) : s; };
    document.getElementById('bootErrTitle').textContent = t('서버에서 데이터를 불러오지 못했습니다');
    document.getElementById('bootErrDesc').textContent = t('네트워크 연결을 확인한 뒤 다시 시도하세요. 데이터를 불러오기 전에는 조회·발행·수정을 할 수 없습니다.');
    document.getElementById('bootErrDetail').textContent = (e && e.message) ? e.message : String(e || '');
    var btn = document.getElementById('bootErrRetry');
    btn.textContent = t('다시 시도');
    btn.onclick = function () { location.reload(); };
    document.getElementById('bootError').classList.add('show');
  }

  CompApp.schema.loadCatalog();

  if (CompApp.cloudEnabled && CompApp.cloudEnabled()) {
    CompApp.db.cache.records.length = 0;   // 예시 데이터는 클라우드 모드에서 한순간도 쓰지 않는다
    // Promise.resolve().then(...) — Supabase 라이브러리 자체가 안 불러와졌을 때 나는 동기 예외도 같이 잡는다.
    Promise.resolve().then(function () { return CompApp.metaStore.init(); })
      .then(function () { return CompApp.dbCloud.getAllVouchers(); })
      .then(function (rows) {
        var arr = CompApp.db.cache.records;
        arr.length = 0;
        Array.prototype.push.apply(arr, rows);
        return CompApp.dbCloud.getAuditLog();
      })
      .then(function (auditRows) {
        CompApp.state.auditLog = auditRows;
        CompApp.workflow.autoExpireStale();
        boot();
      })
      .catch(showBootError);
  } else {
    boot();
  }
})();
