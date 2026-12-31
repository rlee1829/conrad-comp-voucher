/* CompApp.dbCloud — Supabase-backed persistence for the `vouchers` table. Unlike CompApp.db (a bare
   in-memory array that voucherWorkflow.js mutates directly), this is an async CRUD layer: the
   in-memory array (CompApp.db.cache.records) stays the single source every view/workflow function
   reads and mutates synchronously exactly as in Phase 1 — dbCloud just mirrors each mutation to
   Supabase in the background (see voucherWorkflow.js's persist() calls) and merges remote changes
   back in via realtime. Only active when CompApp.cloudEnabled() is true; otherwise unused. */
window.CompApp = window.CompApp || {};
CompApp.dbCloud = (function () {
  "use strict";
  var PAGE = 1000;   // Supabase caps a select at 1000 rows/request (db-max-rows) — page through
  var CHUNK = 500;   // rows per bulk upsert request

  function client() { return CompApp.supabaseClient(); }
  function chk(res) { if (res && res.error) throw new Error(res.error.message || 'Supabase error'); return res; }
  function toRow(record) { return { id: record.id, data: record }; }
  function fromRow(row) { var d = row.data; d.id = row.id; return d; }

  // 한 테이블 전체를 읽는다. 첫 쪽을 받으면서 총 건수를 같이 받고, 나머지 쪽은 동시에 요청한다
  // (예전엔 한 쪽씩 차례로 기다렸다). 정렬은 created_at + id — created_at만으로는 같은 시각에 들어간
  // 행들(일괄 등록 한 묶음)의 순서가 요청마다 달라져, 쪽 경계에서 일부는 두 번 오고 일부는 빠진다.
  // 읽는 도중 새 행이 끼어들어 쪽이 밀릴 수 있으므로 마지막에 id로 한 번 더 중복을 걸러낸다.
  function fetchAll(table, cols) {
    function q(from, withCount) {
      return client().from(table).select(cols, withCount ? { count: 'exact' } : undefined)
        .order('created_at', { ascending: false }).order('id', { ascending: true }).range(from, from + PAGE - 1).then(chk);
    }
    function dedupe(rows) { var seen = {}; return rows.filter(function (r) { if (seen[r.id]) return false; seen[r.id] = true; return true; }); }
    return q(0, true).then(function (first) {
      var rows = first.data || [];
      if (typeof first.count !== 'number') {   // 총 건수를 못 받으면 예전처럼 차례로
        var seq = function (from) { return q(from).then(function (res) { var d = res.data || []; rows = rows.concat(d); return d.length === PAGE ? seq(from + PAGE) : dedupe(rows); }); };
        return rows.length === PAGE ? seq(PAGE) : dedupe(rows);
      }
      var rest = [];
      for (var from = PAGE; from < first.count; from += PAGE) rest.push(q(from));
      return Promise.all(rest).then(function (pages) {
        pages.forEach(function (res) { rows = rows.concat(res.data || []); });
        return dedupe(rows);
      });
    });
  }

  function getAllVouchers() { return fetchAll('vouchers', 'id,data').then(function (rows) { return rows.map(fromRow); }); }

  function put(record) {
    return client().from('vouchers').upsert(toRow(record)).then(chk).then(function () { return record; });
  }

  function putMany(records) {
    if (!records || !records.length) return Promise.resolve();
    var rows = records.map(toRow), chain = Promise.resolve();
    for (var i = 0; i < rows.length; i += CHUNK) {
      (function (batch) { chain = chain.then(function () { return client().from('vouchers').upsert(batch).then(chk); }); })(rows.slice(i, i + CHUNK));
    }
    return chain;
  }

  function remove(id) { return client().from('vouchers').delete().eq('id', id).then(chk); }

  // Realtime: mirror remote row changes into CompApp.db.cache.records, then call onChanged()
  // (the caller debounces this into a re-render — see app.js).
  function subscribe(onChanged) {
    var timer = null;
    function debounced() { clearTimeout(timer); timer = setTimeout(onChanged, 300); }
    function upsertInto(arr, rec) { var i = arr.findIndex(function (x) { return x.id === rec.id; }); if (i === -1) arr.unshift(rec); else arr[i] = rec; }
    function removeFrom(arr, id) { var i = arr.findIndex(function (x) { return x.id === id; }); if (i !== -1) arr.splice(i, 1); }
    client().channel('comp-voucher-vouchers')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vouchers' }, function (payload) {
        var arr = CompApp.db.cache.records;
        if (payload.eventType === 'DELETE') { if (payload.old) removeFrom(arr, payload.old.id); }
        else if (payload.new && payload.new.data) upsertInto(arr, fromRow(payload.new));
        debounced();
      })
      .subscribe();
  }

  // Global audit log (F) — one row per workflow action.
  function logAudit(entry) {
    var row = { id: entry.id || CompApp.schema.uid(), data: entry };
    return client().from('audit_log').insert(row).then(chk);
  }
  // 감사 로그 전체(최신순). 감사 로그 화면을 처음 열 때 읽는다 — 부팅 때는 읽지 않는다.
  // 건수 상한을 두지 않는다: 예전엔 최근 10,000건만 읽어서 그보다 오래된 기록이 화면에서 사라졌다.
  function getAuditLog() {
    return fetchAll('audit_log', 'id,data').then(function (rows) {
      return rows.map(function (row) { var d = row.data; d.id = d.id || row.id; return d; });
    });
  }

  // Import batch summaries (E, used in a later phase).
  function logImportBatch(entry) {
    var row = { id: CompApp.schema.uid(), data: entry };
    return client().from('import_batches').insert(row).then(chk);
  }

  return {
    getAllVouchers: getAllVouchers, put: put, putMany: putMany, remove: remove, subscribe: subscribe,
    logAudit: logAudit, getAuditLog: getAuditLog, logImportBatch: logImportBatch
  };
})();
