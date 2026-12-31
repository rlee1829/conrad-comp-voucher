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
      // 서버에서 전체를 다시 읽어 화면을 맞춘다: [새로고침] 버튼, 네트워크 복귀, 오래 가려져 있던 탭으로
      // 돌아왔을 때. 명단이 실제로 바뀐 경우에만 모드 자동 판정을 다시 돌린다(수동으로 고른 모드를 지키려고).
      var listsKey = function () { return JSON.stringify([CompApp.operator.getApprovers(), CompApp.operator.getAdmins()]); };
      CompApp.resync = function () {
        var before = listsKey();
        return Promise.all([CompApp.dbCloud.resync(), CompApp.metaStore.init()]).then(function () {
          CompApp.schema.applyCloudCatalog();
          if (listsKey() !== before) CompApp.operator.refreshRole();
          CompApp.viewAuditLog.reload();
          onRemoteChange();
        });
      };
      var quiet = function () { CompApp.resync().catch(function (e) { console.warn('resync failed', e); }); };
      window.addEventListener('online', quiet);
      var hiddenAt = 0;
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) { hiddenAt = Date.now(); return; }
        if (hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) quiet();
        hiddenAt = 0;
      });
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

  // 서버 저장이 실패한 변경이 있으면 화면 위에 알림 띠를 띄우고, 그 상태로 창을 닫으려 하면 한 번 묻는다.
  function wireSyncBanner() {
    var t = function (s) { return CompApp.i18n ? CompApp.i18n.t(s) : s; };
    var bar = document.getElementById('syncBanner'), msg = document.getElementById('syncMsg'), btn = document.getElementById('syncRetry');
    var busy = false;
    var liveNote = document.getElementById('liveNote');
    function paint(s) {
      liveNote.hidden = s.live;
      if (!s.live) liveNote.textContent = t('실시간 연결 끊김 · 다시 연결되면 최신 내용을 읽습니다');
      bar.hidden = !(s.unsaved || s.unsavedAudit);
      if (bar.hidden) return;
      // 바우처 변경이 남아 있으면 그 건수를, 바우처는 저장됐고 작업 이력만 남았으면 이력 건수를 보여 준다.
      msg.textContent = s.unsaved
        ? t('서버에 저장되지 않은 변경이 ') + s.unsaved + t('건 있습니다. 이 창을 닫거나 새로 고치면 사라집니다.')
        : t('서버에 저장되지 않은 작업 이력이 ') + s.unsavedAudit + t('건 있습니다. 이 창을 닫거나 새로 고치면 사라집니다.');
      btn.textContent = busy ? t('저장 중…') : t('다시 저장');
      btn.disabled = busy;
    }
    CompApp.dbCloud.onStatus(paint);
    btn.addEventListener('click', function () {
      busy = true; paint(CompApp.dbCloud.status());
      CompApp.dbCloud.retryUnsaved().then(function (ok) {
        busy = false; paint(CompApp.dbCloud.status());
        CompApp.ui.toast(ok ? t('저장되지 않았던 변경을 모두 저장했습니다.') : t('아직 저장되지 않았습니다. 네트워크 연결을 확인하세요.'));
      });
    });
    window.addEventListener('beforeunload', function (e) {
      var s = CompApp.dbCloud.status();
      if (s.unsaved || s.unsavedAudit || s.inflight) { e.preventDefault(); e.returnValue = ''; }
    });
  }

  CompApp.schema.loadCatalog();

  if (CompApp.cloudEnabled && CompApp.cloudEnabled()) {
    wireSyncBanner();
    CompApp.db.cache.records.length = 0;   // 예시 데이터는 클라우드 모드에서 한순간도 쓰지 않는다
    // Promise.resolve().then(...) — Supabase 라이브러리 자체가 안 불러와졌을 때 나는 동기 예외도 같이 잡는다.
    // 공유 설정과 바우처는 서로 기다리지 않고 동시에 읽는다.
    Promise.resolve().then(function () { return Promise.all([CompApp.metaStore.init(), CompApp.dbCloud.loadVouchers()]); })
      .then(function (res) {
        var rows = res[1];
        var arr = CompApp.db.cache.records;
        arr.length = 0;
        Array.prototype.push.apply(arr, rows);
        // 감사 로그는 여기서 읽지 않는다 — 그 화면을 처음 열 때 viewAuditLog가 읽는다.
        CompApp.workflow.autoExpireStale();
        boot();
        if (CompApp.dbCloud.needsFullCheck()) CompApp.resync().catch(function (e) { console.warn('background full check failed', e); });
      })
      .catch(showBootError);
  } else {
    boot();
  }
})();
