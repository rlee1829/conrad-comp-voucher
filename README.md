# COMP Voucher Manager · Conrad Seoul

## 라이브 사이트

**https://rlee1829.github.io/conrad-comp-voucher/**

담당자 이름만 등록하면 바로 사용 가능(로그인 없음). 승인자 명단에 등록된 이름이면 자동으로 승인자 모드로 전환됨.

## 구성

- **저장소**: https://github.com/rlee1829/conrad-comp-voucher (Public)
- **백엔드**: Supabase (프로젝트: `foupxcgdopunvxecvwvn`) — 실시간 다중 사용자 공유
- **정본 폴더**: `10-working/11-Template develope/11.3 COMP Voucher App/` (이 폴더 자체가 독립 git 저장소)
- 코드 수정 후 `git push origin main` → GitHub Pages 자동 배포(~1분)

## 데이터

F&B 2,559건 + Room 1,645건 + HR 405건 = 총 4,609건 이관 완료 (2026-07-31, 소스: `11.1 Certification/Comp Voucher Update List_20260729.xlsx`, `HR Voucher Tracking Sheet_2026.07.30.xlsx`).

## 회사 폴더 백업 (엑셀 대장으로 돌아가기)

매일 전체 데이터를 `OneDrive - Hilton\CompVoucher Backup\YYYY-MM-DD\`에 받아 둡니다. 서버는 읽기만 합니다.

- `COMP Voucher 대장_날짜.xlsx`: 원래 대장 양식(EO_FB, EO_RM, HR) 뒤에 금액·픽업 단계·취소 사유 칸을 붙였고, `다음 증서번호`·`변경 이력`·`감사 로그` 시트가 있습니다. 앱을 쓸 수 없을 때 이 파일을 열어 대장 업무를 이어 갑니다. 새로 발행할 때는 `다음 증서번호` 시트의 번호부터 씁니다.
- `vouchers_날짜.json`: 앱의 [백업에서 복원]에 올릴 수 있는 파일입니다.
- `audit_log.json`, `meta.json`, `import_batches.json`, `manifest.json`: 테이블 원본과 건수.
- 최근 14일치만 남깁니다. 실행 기록은 같은 폴더의 `backup.log`에 남습니다.
- 예약 작업 `CompVoucher_Daily_Backup`: 매일 13:10, 로그인 7분 뒤 놓친 날 보충. 같은 날 이미 받았으면 건너뜁니다.

```
node scripts/local-backup.js           # 오늘 백업 (이미 있으면 건너뜀)
node scripts/local-backup.js --force   # 오늘 백업 다시 받기
```
