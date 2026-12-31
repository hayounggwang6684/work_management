# MEMORY

## Features Added

### 2026-10: PDM — 공사현황 탭 + 서비스레포트/계측지 (v3.0.0 배포, 이후 v3.0.1 수정)

`PDM/` 폴더에서 독립 개발 → 본체에 연결. 상세 구조/체크리스트는 `PDM/INTEGRATION.md`.

- **계측지는 양식마다 `안 함/1장/2장…` 선택** (PORT/STBD 고정 구분 없음). 같은 표지에 1호기·2호기처럼 같은 양식을 여러 장 넣고,
  장마다 구분 라벨(예: PORT, 1호기)을 쓴다 → 표지 목차 `(라벨)`, MAKER/TYPE 에 반영. 예전 문서의 `side` 는 `label` 로 읽는다.
- **계측 양식 6종**: 크랭크핀·메인저널·콘로드(기존) + 실린더 라이너&피스톤(SJ-102)·피스톤 핀&부시(SJ-103)·캠샤프트(SJ-106, 신양식 엑셀 기준).
  양식 정의는 `measurement_forms.json`, 배치(mm)는 `mm_print.js` 의 `GEO[양식 id]`. 표 `split`(위/아래 라벨 분리), 양식 `specStyle:'stacked'`(STANDARD/LIMIT 두 줄), 규격 0행(피스톤 핀) 지원.
  클리어런스 표가 4행(F/A × TB/PS)이면 `calcClearance(..., perRow=true)` 로 행마다 계산.
  ※ 104/105/108 신양식 엑셀은 클리어런스 표가 4행·메인저널 11열로 바뀌었으나 **기존 3종은 아직 옛 구조** (저장된 문서 이전 문제로 보류).
- **계측 표준값(엔진별)**: `PDM/backend/standards.py` + `standards_api.py` + `standards_manager.js`(화면 `📐 계측 표준값`). 원본 `계측 STANDARD.xlsx` 의 표준 시트를
  `templates/engine_standards.json` 으로 번들 → **최초 1회만** `pdm_engine_standards` 에 시드(이후 수정/삭제는 DB 기준, 번들을 다시 덮어쓰지 않음). 값은 현장 표기 그대로 문자열.
  엔진명 매칭: 글자/숫자 토큰 연속 일치, 숫자만 있는 모델은 제조사도 일치해야 함, 동률이면 고르지 않음. 양식을 추가할 때 `pdm_new_measurement_form(form_id, label, engine)` 이 규격/Unit 기준값을 채우고,
  칸(12자)·숫자 조건에 안 맞는 값은 `notes` 로 안내만 한다. 변경·엑셀 붙여넣기 가져오기는 admin.
- **작성자 전용 임시 문서**: 새 문서는 `pdm_documents.is_private=1` 로 시작 → 작성자(`created_by` = 로그인 사용자 이름)에게만 목록/열기/사진/엑셀이 보인다(`get_document/list_documents/document_counts(viewer)`, 사진 API 는 `_visible_doc`).
  **본체에서는 편집기 바의 `저장`을 숨기고 상단 `💾 저장`(및 Ctrl+S)이 열려 있는 레포트를 저장**(`app.js saveOpenReport` → `PDM.saveCurrent` → `EditorBar.saveActive`, `window.PDM_EMBEDDED`는 projects_tab.js 가 설정). 단독 실행(pdm.html)에서는 바의 `저장`이 그대로 보인다.
  편집기 상단 `임시 저장`(계속 작성자 전용, `pdm_save_document(as_draft=True)`) / `저장 (공개)`(다른 사용자에게도 공개 — 이후엔 `저장`만). 인쇄/엑셀은 지금 상태 그대로 저장 후 실행.
  기존 문서는 마이그레이션(`ALTER TABLE … is_private DEFAULT 0`)으로 공개 유지. **구버전(3.0.3 이하) 앱은 이 열을 모르므로 임시 문서가 보이니 모든 PC 를 업데이트할 것.** 보안 경계가 아니라 업무 편의(내부 앱) 수준.
- **관리자 설정 접근**: 관리자 로그인은 별도 `adminApp`(관리자 페이지)로 가서 일반 화면(레포트관리 탭)에 못 들어간다 → 관리자 페이지 `레포트 설정` 탭(`showAdminTab('report')` → `openAdminReportTab` → `PDM.mountAdmin`)에서 ⚙ 출력 양식 설정 / 📋 양식 관리 / 📐 계측 표준값을 연다. (일반 화면 홈의 같은 버튼은 그대로, 관리자 아닌 사용자는 보기 전용)
- **엑셀 내보내기**: 편집기 상단 `엑셀` 버튼(저장 후 내보냄) → `PDM/backend/excel_export.py`(openpyxl, 순수 함수) + `export_api.pdm_export_excel`(guest, base64 로 돌려주고 화면이 Blob 다운로드).
  계측지=표지+양식별 시트(측정값은 숫자 셀), 서비스레포트=헤더/Summary/Remark 시트+사진 시트, 부품사진첩=(표지)+사진 시트. 인쇄 모양 재현이 아니라 엑셀에서 쓰기 좋은 형태.
  Excel 은 겹치는 병합 범위를 손상으로 보므로 `test_no_sheet_has_overlapping_merged_ranges…` 가 검사. 사진은 4:3 으로 잘라/여백 맞춰 720×540 JPEG 로 삽입.
- **사진 편집기 회전**: `↺ 왼쪽 / ↻ 오른쪽 회전`(90°). ops 에 `{type:'rotate', d}` 로 쌓여 되돌리기(Ctrl+Z) 가능. 작업 좌표(그림/자르기)는 항상 회전 전 원본 기준이고 화면에 그릴 때만 돌린다(`photo_editor.js` work 캔버스 → canvas, 포인터는 `unrotatePoint`). 자르기 4:3 은 돌린 뒤 모양 기준.
- **소제목 구간(섹션)**: 사진 페이지에 제목이 입력되면 새 항목(구간) 시작, 제목 없는 페이지는 앞 구간의 이어지는 페이지(`PrintLogic.sectionOf`). 한 구간에 사진을 넣거나 끼우거나 빼도 뒤 구간이 밀리지 않는다 —
  구간이 가득 차면 구간 끝에 페이지를 추가해 뒤 구간을 통째로 한 페이지 뒤로(`pdm_insert_photo_page`: 사진 slot + 저장된 `header.pageTitles` 를 함께 이동), 당기기/밀기는 구간 끝(`end_slot`) 앞까지만.
  부품사진첩 표지 INDEX 도 구간 단위("1. 1호기 (8매)").
- **사진 대치 / 챕터 복사**: 사진 우클릭 `대치`(파일을 골라 같은 칸·캡션에 다른 사진으로 교체, 편집 이력/원본 복원은 비움 — `pdm_replace_photo`/`swap_image`). `Photos` 옆 `⧉ 챕터 복사`(소제목 구간 하나를 사진·캡션·제목째 문서 끝에 새 챕터로 복사 — `pdm_copy_photo_chapter`/`copy_pages`, 첫 페이지 제목이 비면 '복사본'으로 표시해 앞 챕터에 붙지 않게). 챕터가 여럿이면 고르는 창. 1호기→2호기처럼 내용이 같고 사진만 다를 때 복사 후 대치.
- **부품사진첩 표지 INDEX 직접 입력**: `header.indexLines`(최대 6줄, 줄당 100자)가 있으면 표지/엑셀 표지에 그대로, 비면 챕터 제목+사진 수로 자동(`PrintLogic.albumIndexFor` / `excel_export.album_index_lines` 같은 규칙). 편집기 표지 박스에 INDEX 입력칸 + `챕터 제목으로 채우기`/`자동으로` 버튼.
- **출력 경고 오탐(v3.0.6~3.0.7)**: 한 줄 칸의 세로 넘침까지 보던 경고가 제목 띠에서 항상 "일부가 잘립니다"로 떴다 → 한 줄 칸은 가로만, 두 줄로 줄인 칸만 세로도 본다.
- **내장 계측 양식 핫리로드**: `measurement._builtin_forms` 가 양식 JSON 수정 시각이 바뀌면 다시 읽는다(앱 재시작 전 패치 적용 시 새 양식이 안 보이던 문제).
- **계측 양식 7종**: 위 6종 + 실린더 블록(SJ-101, `cylblock`: F/A × D1~D3, 표 `groupSize:3` — 그룹 라벨이 3줄에 걸침, 규격 표 없음, 표준값 `block_bore`→Unit 기준값).
- **서비스레포트 첫 페이지**: Remark 는 항상 Summary 뒤(`PrintLogic.planServiceReport` — Summary 가 첫 페이지를 넘으면 마지막 Summary 줄 아래, 자리가 없으면 Remark 만 있는 새 페이지). 한 줄 칸은 `[data-shrink]` 로 글자를 줄이고(60%까지) 그래도 넘치면 두 줄로 줄여 맞춘다(print_view `shrinkToFit`). 엔진 제조사 약어(CUM'/CAT/MHI)는 생성 시와 출력 시 풀네임(`expand_engine`/`expandEngine`, 두 맵 동기화).
- **새 페이지 버튼**: 서비스레포트/부품사진첩 `Photos` 옆 `＋ 새 페이지` — 앞 페이지를 다 채우지 않고 다음 사진 페이지를 시작(`PhotoGrid.addPage`, 슬롯 번호에 빈 구간이 생겨도 출력은 사진 있는 페이지만).
- **서비스레포트 사진**: `Photos` 옆에서 한 페이지 6장(세로 2×3) / 4장(가로 2×2) 선택(`header.photosPerPage`), 제목을 비운 사진 페이지는 제목 띠를 그리지 않는다.
- **진입점**: 메뉴 `레포트관리`(구 공사현황). **[조회] 버튼(또는 검색창 Enter)을 눌러야 조회** — 기간 프리셋/날짜/검색어를 바꿔도 자동 조회 안 함(편집 화면에서 돌아오면 같은 조건으로 재조회).
  행 우클릭 → `서비스레포트 ▸ / 계측지 ▸ / 부품사진첩 ▸`(새 문서 + 작성된 파일), 더블클릭 → 서비스레포트.
- **부품사진첩(`photo_album`)** = 서비스레포트의 사진 페이지만 + 선택적 표지(`header.withCover`). 표지 INDEX 는 사진 페이지 제목+장 수로 자동 생성(`PrintLogic.albumIndexLines`),
  배치는 `사진첩 커버.xlsx` 행 높이 기준(`album_print.js`, 위/아래 띠·회사 정보는 계측지 표지와 공용 `MmPrint.coverFrame`). 공사 연계 문서는 표지 없음, 판매용은 표지 포함(편집기에서 토글).
- **[신규] = 판매용 주문**: 작업현황에 공사가 없는 건(부품 판매 등). 계약번호·선사·선박·엔진 입력 → `pdm_orders`(pdm.db)에 등록 + 표지 포함 부품사진첩 생성.
  **판매 주문만** 우클릭 `판매 주문 수정… / 삭제…` 가능 (공사 주문은 불가). 수정 시 계약번호를 바꾸면 문서도 옮기고 문서 헤더의 같은 값(계약번호/업체/선박/엔진)만 새 값으로 바꾼다(사용자가 고친 값은 유지).
  삭제는 그 주문의 모든 문서+사진까지 지움(확인 창에 건수 표시, 되돌릴 수 없음).
  목록에는 공사와 같이(등록일 기준, `판매` 배지) 나오고, 우클릭으로 서비스레포트/계측지도 만들 수 있다 (`api._order_info`: 작업현황 우선 → 판매 주문). 작업현황에 이미 있는 계약번호는 등록 불가.
- **본체 접점은 `PDM/backend/adapters.py` 훅 4개** (현재 사용자, 권한 판정, 작업현황 DB, pdm.db 경로).
  `src/web/pdm_bridge.py` 가 서버 세션(`permissions.access_denial`)으로 주입. 모든 `pdm_*` API 에 `@guarded` 등급.
- **`web/pdm/` 은 `PDM/web/` 의 복사본** (Eel 은 `web/` 의 .js/.html 만 서빙). PDM/web 을 고치면
  `python scripts/sync_pdm_web.py` 후 함께 커밋 (`tests/test_pdm_sync.py` 가 검사).
- 데이터는 별도 `pdm.db` (본체 DB 와 같은 폴더). **클라우드 동기화·자동 백업 대상 아님** — 공유 방식 결정 필요.
- 메뉴가 한 탭 늘어 버튼 글자가 줄바꿈되던 문제: 메뉴 컨테이너에 `[&_button]:whitespace-nowrap`.
  (`showView` 가 버튼 className 을 통째로 덮어쓰므로 **버튼 개별 클래스로 넣으면 첫 클릭 뒤 사라진다**)

## Features Added (최근)

### 통합업무관리 개편 1단계 (v3.0.13 이후, 미배포 — feat/tier-redesign)

- 제목 "금일작업현황 관리" → "통합업무관리" (index.html 로그인 화면·헤더·창 제목만. 트레이/설치파일/config app.name 은 그대로)
- 상단: 대시보드 / 작업현황 / 문서관리 / 직원관리 / 사용자이름 / 설정 / 저장 … 로그아웃. 작업현황·문서관리는 `showGroup()` 으로 마지막에 보던 하위 화면에 진입
- 좌측 사이드바(`#sideNav`): 작업현황 = 일일 작업·보고서·조회, 문서관리 = 통합조회(기존 레포트관리). 대시보드·직원관리·설정에서는 숨김, md 미만 폭에서는 가로 탭
- `showView(view)` 는 view 키(daily/report/search/projects/…)와 버튼 id(btnDaily 등)를 그대로 유지. 매핑은 app.js 의 VIEW_GROUP/VIEW_BUTTON/VIEW_PANEL
- 2~3단계: 문서관리 사이드바 = 통합조회/서비스레포트/계측지/부품사진첩/세관서류/소견서. 앞 4개는 같은 #projectsView 목록(해당 문서가 1건 이상인 공사만 필터, `PDM.show(docType)`·`ProjectsView.create({docType})`), 세관서류·소견서는 `#docsPlaceholderView` "준비 중". 작성 중 문서가 있으면 다른 종류로 옮길 때 `pdmConfirmFilterChange` 확인
- 세관서류 백엔드(1~2단계 완료): `PDM/backend/customs.py`(저장소: PDF를 `<pdm.db 폴더>\customs\<연도>\<계약번호>\` 파일로 저장, 메타는 `pdm_customs_files`), `customs_api.py`(@guarded: 목록·다운로드 login / 올리기·삭제 write, 삭제는 올린 사람·관리자만 — `pdm_customs_*`), `customs_pdf.py`(pypdf 로 승선신고서 "승선기간 … ~ 끝날짜" → 만료일 자동 입력, 실패 시 빈 값). 종류 4개: boarding/loading/unloading/ship_supplies. 공사(작업현황 계약번호) 없는 서류는 거부. **pypdf 를 설치파일 build_embedded 에도 포함해야 함 (requirements.txt 에 추가됨)**
- 3단계 완료: 문서관리 > 세관서류 = 통합조회와 같은 목록(`filter==="customs"`, 필터 없음)에서 행 더블클릭/우클릭 "세관서류…" → `PDM/web/customs_view.js`(종류별 올리기·보기·인쇄·다운로드·삭제, 승선신고서는 올릴 때 만료일 확인 창). 통합조회 열 추가: 승선 만료일(`boardingExpiry`), 세관서류 건수(`customs`) — `pdm_list_projects` 가 `customs`/`boardingExpiry` 를 돌려줌. 목록 머리글 경계선 드래그 너비 조정 = `PDM/web/col_widths.js` (localStorage `pdmProjectsColWidths`, 더블클릭 초기화, 표 min-w 1250px)
- 4단계 완료: 승선신고서 만료 알림 — 로그인 직후(`showMainApp`) 쓰기 권한자(게스트 제외)에게 팝업 `web/js/boarding_alert.js`. 대상 = 승선신고서의 공사별 가장 늦은 만료일이 오늘+3일 이내(지난 것 포함)이고 준공 전. 서버 `src/web/boarding_alert_api.py` `get_boarding_expiry_alerts`(@require write) + 순수 로직 `src/business/boarding_alerts.py`. 준공 판정은 대시보드 보드와 같은 규칙 `src/business/project_status.py resolve_status`(수동 project_status > board_projects > 자동: 마지막 작업일이 7일 넘으면 준공) — api.py 보드 코드도 이 함수를 쓰도록 바꿈. "오늘 그만 보기" = localStorage `boardingAlertSnooze:<user_id>`=오늘 날짜. 관리자 페이지(showAdminApp)에는 뜨지 않음
- UI 재구성(구동 테스트 피드백 반영): 통합조회에서 주문을 고르면(클릭=선택 강조, 우클릭 메뉴, 더블클릭=서비스레포트) 우클릭 메뉴 선택이 사이드바 해당 종류 화면으로 이동해 그 주문의 문서를 편집(`PDM.goToType`, pending 동작). 종류 화면(서비스레포트/계측지/부품사진첩/세관서류/소견서)은 고른 주문이 없으면 "통합조회에서 주문을 선택해 주세요" 안내만 표시. 편집 후 돌아오면 그 종류 화면의 문서 목록. 소견서 = 준비 중 화면(통합조회 헤더에는 소견서 열 없음). 통합조회 헤더: Service/report, 계측지, 부품/사진첩, 승선, 승선/만료일, 하선, 적재, 선용품 (세관서류 4열). 레이아웃 전체 너비(container 제거), 사이드바 좌측 끝
- 5단계 완료: DB 저장 위치 변경 버그 수정 — `settings_manager.normalize_db_path`: 폴더(이미 있는 폴더 / .db 확장자 없음)를 입력하면 `폴더\work_management.db` 로 보고 그 폴더를 `database.local_path` 로 저장(예전엔 폴더의 parent 가 저장되어 작업 DB·pdm.db 가 한 단계 위에 생김). 관리자 > 저장 위치 설정에 pdm.db 위치·세관서류 폴더 표시 추가. 이미 잘못 잡힌 PC 는 자동 이전하지 않음(DB 이동은 수동)
- 소견서 = 엑셀에서 작성해 PDF 로 업로드(국문/영문 구분 `lang`, 세관서류와 같은 customs 저장소·`CustomsView.OPINION`). 입력폼/공문 양식은 만들지 않음(사진이 들어가면 양식이 달라져서). 샘플 3개(SJJH-0827/소견/1118 ANIVA)는 공문 형식: 문서번호 SJJH-MMDD(발행일), 수신/참조/발신/제목 ↔ Date/Doc.No/To/CC/From/Title
- 불러오기(📥, 편집기 상단): `PDM/backend/import_doc.py`/`import_api.py`(`pdm_search_import_sources`, `pdm_import_document`) + `PDM/web/import_dialog.js`. 서비스레포트: subject/summary/remark/pageTitles/photosPerPage + 사진(원본·축소본·캡션·칸) 복사, 주문 정보(선박·IMO·엔진·S/N·주문번호·고객사·요청자·장소·기간·작성일·작성자)는 현재 문서 유지. 부품사진첩: pageTitles/photosPerPage/indexLines+사진. 계측지: forms 만. 충돌은 낙관적 잠금(expected_updated_at)
- PDF 업로드(📤, 서비스레포트/부품사진첩 종류 화면): `PDM/backend/pdf_import.py`(pypdf 좌표로 헤더 칸·요약·비고·사진 칸 번호·캡션 복원 — 이 앱이 만든 PDF 만) + `import_api.pdm_import_pdf`(작성자 전용 임시 문서로 생성, 주문번호는 올린 주문 것, 실패 시 문서 삭제·recognitionError) + `PDM/web/pdf_upload.js`. 계측지 PDF 읽기는 미지원(2차). 읽기 실패 팝업에서 사용자가 [관리자에게 보내기]를 눌러야만 `adapters.send_error_report` → `telegram_notifier.send_document_to_admins`(텔레그램이 연결된 role=admin 계정 전원)로 오류+PDF 전송
- 설치파일 pypdf: pypdf 는 pip 가 아니라 `vendor\pypdf`(순수 파이썬)를 `build_embedded\app\vendor` 로 복사해 배포한다(`build_embedded.bat` 7단계에 복사 추가, `build_installer.iss` 가 `{app}\app\vendor` 로 설치, `pypdf_loader.py` 가 로드). 이전엔 복사 단계가 빠져 있었다. **다음 설치파일 빌드 후 `build_embedded\app\vendor\pypdf` 존재 확인 필요(이 PC 에서 아직 빌드하지 않음)**
- 남은 일: 소견서(샘플 후), 연도별 pdm.db 저장 설계, 회사 PC pdm.db 위치 확인 결과 반영

### 계측지 편집 화면 개편 + 계측지 직인 (v3.1.0 이후, 미배포)

- 편집 화면(`PDM/web/mm_editor.js`): 공통 정보 카드(표지 엔진/선박명 2항목 제거) 아래에 **인쇄되는 표지를 종이 그대로** 보여 준다(`MmPrint.coverStatic` 을 출력과 공유). 엔진·선박명은 표지 위에서 바로 고치고(`header.coverEngine/coverShip`), 예전의 "양식별 장 수 선택" 카드는 없앴다.
- **표지 INDEX 가 항목 조작 창구**: 줄 우클릭 → `계측 항목 추가(이 항목 아래) ▸ 양식 선택 / 위로·아래로 이동 / 삭제`, INDEX 영역의 빈 곳 우클릭 → 맨 끝에 추가, 줄 클릭 → 해당 입력 카드로 스크롤. 항목 순서 = `header.forms` 배열 순서 그대로(예전의 양식 정의 순 자동 정렬 `sortForms` 는 삭제). 같은 양식 최대 6장(`MmLogic.MAX_PER_FORM` = 서버 `measurement.MAX_PER_FORM`), 입력값이 있는 항목 삭제는 확인.
- INDEX 는 줄 사이를 비우지 않고 1. 2. 3. … 이어 쓴다. 9줄까지 간격 7.97mm, 그보다 많으면 로고 위 75mm 안에 다 들어가게 내림 계산(`MmLogic.indexSpacing`) — 11줄 확인.
- **계측지 직인**: `layout.seal.mm = {enabled, x, y, w}`(기본 켜짐, x 147.3 / y 244.3(2026-12-31 원래 259.3 에서 15mm 올림) / 폭 39.4mm = 엑셀 도장 파일 3.94cm 각, 중심은 라벨 위)를 추가. **이미지는 서비스레포트 직인과 같은 파일**(`seal.image`)을 공용. 계측 각 장(표지 제외) 우측 하단 `SUNJIN JONGHAP CO., LTD.` 라벨 위에 `mm_print.js companySeal()` 이 찍는다. 설정은 출력 양식 설정 화면의 "직인 (계측지)" 카드(표시 체크, 이미지 선택, X/Y/폭, 미리보기에서 끌기). 예전에 저장된 설정에는 mm 이 없으므로 `layout.effective` 가 기본값을 채운다.
- **호기 탭(1·2·3호기를 한 항목으로)**: 항목(INDEX 한 줄) 안에 같은 양식의 호기를 탭으로 붙인다. 저장 구조는 `header.forms` 평평한 배열 그대로(호기마다 인쇄 1쪽)이고, 앞 장에 붙은 탭은 인스턴스의 `join: true` 로 표시한다(예전 문서는 join 이 없어 전부 별도 항목). 서버 `normalize_header` 는 join 이 앞 장과 같은 양식일 때만 남긴다. INDEX 줄은 라벨을 합쳐 "NO.1,2,3 G/E"(번호만 다를 때) / "PORT, STBD" 로 표기 — 규칙이 화면(`MmLogic.itemsOf/mergeLabels`)과 서버(`measurement.item_groups/merge_labels`, 엑셀 표지에 사용)에 같은 모양으로 두 벌 있으니 고치면 둘 다 고칠 것. INDEX 우클릭: 호기 탭 추가(라벨 번호 +1 추천) / 아래 항목과 묶기(기존 문서용) / 항목째 이동·삭제, 카드의 탭에서 "별도 항목으로 분리"·"이 호기 삭제". 엑셀은 표지 INDEX 가 항목당 1줄이고 시트는 호기마다 1개.
- **도면 추가**: 실린더 라이너&피스톤(SJ-102), 피스톤 핀&부시(SJ-103) 양식에 도면이 없던 것을 원본 `.xls`(D:\102-…, D:\103-…)의 그룹 도형에서 엑셀 COM 으로 PNG 로 내보내 `mm_assets.js`(diagram_linerpiston / diagram_pistonpin)에 넣었다. 배치는 `mm_print.js GEO`(라이너: x23.4 y62.1 w96.4, 피스톤핀: x74.2 y59.2 w73 — 피스톤핀은 도면 자리를 위해 표를 91.5/173mm 로 내리고 행 7.3mm, 틀 아래를 275.9mm 로 늘림). 변환 기준: 엑셀 pt → 인쇄 mm 는 y = 17.5 + pt×0.3528, x = 12.6 + pt×0.3528.
- **서비스레포트 4장(가로) 사진 16:9**: `PrintLogic.PHOTO_GEOMETRY[4]` 사진칸을 80×60(4:3) → 94×52.9mm(16:9)로, 칸 위치는 cols [53.5,149.5] / rows [40,112]. 기존 사진은 데이터 변경 없이 출력·미리보기에서 `photoFit=cover`(칸 채우기)로 확대·크롭된다(출력 양식 설정이 "전체 보이기"면 여백이 생김). 화면 격자 칸은 4장일 때 `aspect-video`, 사진 편집창 자르기 비율은 `frameAspect`(6장 4:3 / 4장 16:9)로 전달.
- 테스트: `PDM/tests/mm_logic.test.js`(항목/탭 로직·mergeLabels·indexSpacing), `test_layout.py`(seal.mm), `test_measurement.py`(join·item_groups), `test_excel_export.py`(INDEX 묶음). 이 PC 에는 node 가 없어 JS 테스트(mm_logic 24개, print_logic 29개)는 브라우저에서 `node:test`/`assert` 를 흉내 내 실행해 통과를 확인했다.

### 비밀번호 초기화·변경 / 일일작업 열 너비 (v3.0.11 이후, 미배포)
- 비밀번호는 PBKDF2 해시라 조회 불가. 관리자 화면 사용자 행 `비번초기화` → `auth_manager.reset_password()` 가 임시 비밀번호(8자, 헷갈리는 글자 제외) 발급 + `must_change_password=1`. 알림창에 한 번만 보여 준다.
- 임시 비밀번호로 로그인하면 `authenticate` 응답의 `must_change_password` 로 `openPasswordChange({forced:true})` 가 새 비밀번호를 받을 때까지 앱 진입을 막는다(클라이언트 강제). 본인 변경은 헤더 🔑 → `change_my_password`(대상은 서버 세션 사용자, 클라이언트가 준 아이디 쓰지 않음).
- 관리자(admin) 계정 행에는 초기화 버튼이 없다(ha_admin 은 설정의 초기 비밀번호). 자동 로그인 토큰은 PC별 파일이라 다른 PC 의 토큰은 초기화로 무효화되지 않는다. 퇴사 처리는 soft delete 라 같은 아이디로 재가입 불가.
- 일일작업 표 머리글 경계선 드래그로 열 너비 조정(`web/js/col_resize.js`), 더블클릭 = 원래대로, 너비는 PC별 localStorage(`colWidths:<구역id>`).

### 프로그램 종료 확인
- 창 닫기(X)/새로고침 때 브라우저 기본 확인창(`beforeunload`, `web/js/app.js`)으로 한 번 더 묻는다. 의도한 새로고침(`auth.js` 클라우드 연결 후 등)은 `allowPageUnload()` 로 건너뜀.
- 트레이 `종료` 메뉴는 Windows 메시지 상자(`main.py _confirm_exit`, 예/아니오)로 확인. 상자를 띄우지 못하면 종료를 막지 않는다. `main.py` 변경이라 앱 재시작 후 적용.
- 확인창 문구는 브라우저가 정해서 바꿀 수 없다 (Chrome 은 사용자가 화면을 한 번이라도 조작한 뒤에만 띄움).

### 코드 리뷰 개선 반영 (v3.0.8 이후)
- **제조사 약어 맵 단일 원본**: `PDM/backend/templates/engine_names.json` → `header_utils.engine_names()`; 화면은 `pdm_get_layout` 응답의 `engineNames` 를 `PrintLogic.setEngineNames` 로 받아 `expandEngine` 에 사용 (맵을 받기 전에는 확장 안 함). 제조사 추가는 JSON 한 곳만.
- **`PDM/backend/header_utils.py`**: 헤더 정규화 공용 도구(`text/page_titles/photos_per_page/expand_engine`) — 서비스레포트·부품사진첩·DB 가 서로의 비공개 함수에 기대지 않는다.
- **서비스레포트 긴 칸**: 작업명/장소/업체/선박/요청자/기간은 300자까지 저장(기존 100자에서 조용히 잘리던 것), 출력은 칸에 맞춰 글자 축소.
- **`shrinkToFit`**: 읽기를 먼저 몰아서 하고 넘치는 칸만 고친다. **`measurement.normalize_header`**: 양식 목록을 저장 한 번에 한 번만 구한다.
- **종료 확인**: F5/Ctrl+R 은 의도한 새로고침으로 보고 확인창 건너뜀(`allowPageUnload` 는 3초 뒤 자동 해제). 트레이 확인은 `src/utils/exit_confirm.py`(+`tests/test_exit_confirm.py`).
- **사진 넣을 칸 계산**: `PrintLogic.planPhotoAdd` 순수 함수로 분리해 테스트(구간 가득 참 → 페이지 끼우기 / 마지막 구간은 계속).

> 2026-12-31: 4장(가로) 사진칸을 16:9 그대로 94×52.9 → 113.6×63.9mm 로 확대 (`PHOTO_GEOMETRY[4]`, `pdf_import.GEOMETRY[4]` 도 같이).

> v3.1.2 (2026-12-31): 계측지 직인 위치 15mm 올림(y 244.3), 서비스레포트 4장 사진칸 확대. 참고: `PDM/tests/test_service_report.py` 의 layout API 테스트는 `adapters.py` 기본 DB 경로(옛 PC)가 없으면 실패한다 — `PDM_DB_DIR` 로 임시 폴더를 주면 통과.

> 2026-12-31: 계측지 Unit 부호 `+ / - / ±` 선택(`inst.unitOp`, 바꾼 것만 저장). 새 호기 탭은 1번 탭의 기준값을 복사(`MmLogic.copyStandards`, 측정값 제외).

> 2026-12-31: 표준값 등록 요청/승인 — 계측지를 직접 [저장]하면 표준값에 없는 기준값을 요청할지 묻고(`pdm_standard_proposal`/`pdm_request_standard`, write), 관리자가 계측 표준값 화면에서 승인·반려(`pdm_decide_standard_request`, admin). 테이블 `pdm_standard_requests`. 값은 서버가 저장된 문서에서 읽는다.

## Bug Fixes Applied

### 2026-12-30: 설치본 3.1.0 이 깨끗한 PC 에서 아무 메시지 없이 안 뜸 (VC++ 런타임 누락)

- 증상: 설치 후 바로가기를 눌러도 창이 안 뜸. `pythonw.exe` 로 실행하고 로그도 안 남아 원인이 안 보인다. (참고: `main.py` 는 일반 권한이면 UAC 로 관리자 재실행 후 조용히 종료하므로, 일반 권한 콘솔 실행은 출력 없이 끝난다 — 진단하려면 관리자 검사만 우회해서 실행.)
- 원인: 임베디드 Python 은 `vcruntime140*.dll` 만 들고 있고 `msvcp140.dll` 이 없다. VC++ 2015-2022 x64 런타임이 없는 PC 에서 `eel → gevent → greenlet` 이 `ImportError: DLL load failed while importing _greenlet`.
- 수정: 설치파일이 런타임이 없을 때만 `vc_redist.x64.exe` 를 설치(`build_installer.iss` [Files]/[Run]/[Code], 레지스트리 `VisualStudio\14.0\VC\Runtimes\X64 Installed=1` 로 판별, 설치 프로그램이 일반 권한이라 `shellexec` 로 UAC). `build_embedded.bat` 가 마이크로소프트 공식 주소에서 받아 `build_embedded\redist` 에 둔다(프로젝트 루트에 캐시). **패치(ZIP)로는 못 고치므로 설치파일을 다시 빌드해야 한다**(2026-12-30 이 PC 의 ISCC 6 로 컴파일해 릴리스 v3.1.1 에 업로드, 런타임 없는 PC 에서의 설치 시험은 아직).
- 함께 고친 빌드 버그: `build_embedded.bat` PDM 대상 경로에 BEL 문자, `build_pdm_exclude.txt` `\tests\` 에 탭 문자(PDM 복사 실패/테스트 포함), pip 목록에 Pillow·pystray·xlrd 누락, 버전 조건 `>=` 따옴표 없음(cmd 가 리다이렉션으로 해석). 빌드는 `git clone` 한 깨끗한 폴더에서 하면 미추적 파일이 안 섞인다.
- 이미 설치된 PC: `winget install Microsoft.VCRedist.2015+.x64` 로 런타임만 설치하면 된다.

### 2026-10-13: PDM 인쇄가 본체에서 백지로 나옴

- 원인: 본체 `web/index.html` 의 `@media print { body * { visibility: hidden } … }`(연차 보고서용)가 PDM 출력 영역까지 숨김. 단독 실행/헤드리스 PDF 에서는 이 CSS 가 없어 재현되지 않았다.
- 수정: `print_view.js` 인쇄 CSS 에 `#pdmPrint, #pdmPrint * { visibility: visible !important }`. 회귀 테스트 `PDM/tests/test_print_css.py`.
- 교훈: 본체 전역 인쇄 CSS 와 충돌할 수 있으니 PDM 출력은 본체 CSS 가 얹힌 상태(`MAIN_CSS` 재현 스크립트)로도 확인할 것.

### 2026-10-13 (v3.0.1): 공사현황 목록이 네트워크 공유 DB 경로에서 안 열림

- 원인: `PDM/backend/adapters.py` 가 작업현황 DB 를 `file:경로?mode=ro` URI 로 열었는데, 경로가 UNC(`\서버\폴더`)이거나 `#` 를 포함하면 열리지 않음
  (`invalid uri authority` / `unable to open database file`). 개발 PC 의 로컬 경로에서는 재현되지 않았다.
- 수정: 일반 경로로 연결 + `PRAGMA query_only = ON`. 회귀 테스트 `test_work_db_opens_when_path_has_uri_special_chars`.
- 교훈: DB 경로는 로컬이 아니라 공유 폴더일 수 있다 — 경로를 URI 로 조립하지 말 것.

### 2026-09-02: 게스트 휴가자 현황 + 읽기전용 누락

- `load_vacation_data` 를 login → guest 등급으로. 휴가자 현황은 일일 작업 탭에서
  작업 현황과 같이 보이는 화면이라 게스트도 조회해야 한다.
  `save_vacation_data` 는 write 유지. 연락처·주소는 `get_employee_directory`(login) 로 분리돼 있음.
- **`_applyWritePermissionUI()` 가 `#workRecordsTable` / `#nightRecordsTable` 만
  readOnly 처리하고 휴가 입력칸(`#vacation_*`)은 빠져 있었다.** 서버가 저장을 막아도
  입력은 되니 저장 시점에야 실패를 알게 된다. 게스트뿐 아니라 쓰기 권한 없는
  일반 사용자에게도 있던 문제.
  → **화면에 입력 항목을 추가하면 이 셀렉터에도 넣을 것.**


### 2026-08-28: 계약번호–선사/선명 불일치 경고 (미배포)

같은 계약번호로 다른 선박 작업을 실수 입력하면 계약 이력이 섞이는 문제를 막는 가드.
예: SH-2026-136-T 가 영광해운/영광호로 등록돼 있는데 같은 번호로 다른 작업 입력.

- 원인: `autoExpandContractNumber()` 는 **빈 필드만** 자동완성하고 이미 값이 든
  필드는 조용히 건너뛴다. 그래서 계약번호를 잘못 적어도 아무 신호가 없었다.
- `_findContractIdentityConflicts()` 신규: `get_latest_record_by_contract()` 로
  기존 선사/선명을 조회해 입력값과 대조 (기존 API 재사용, 신규 API 없음)
- 게이트는 `_validateContractNumbersForSave()` 한 곳에 넣었다.
  주간/야간/자동저장이 모두 이 함수를 지나므로 한 번만 막으면 된다.
- **자동저장(alertMode='toast')에서는 confirm() 금지** — 입력 중에 모달이 뜨면
  작업이 끊긴다. 대신 저장을 막고 토스트로 수동 저장을 유도 (기존 충돌감지와 같은 패턴)
- 입력 시점 경고는 자동완성이 이미 받아 온 result 를 재사용 → 추가 조회 없음
- 빈 값·신규 계약번호·계약번호 미입력은 경고하지 않는다 (빈 행에서 잔소리 방지)


### 2026-08-28: 서버측 권한 게이트 + 게스트(조회 전용) 접속

**신규 파일 `src/web/permissions.py`** — 패치 배포 시 절대 누락 금지 (v2.1.11 재발 방지)

- **문제**: `@eel.expose` 145개 중 권한 검사가 있는 함수는 30개뿐이었고, 그 30개마저
  `admin_id` 를 JS 인자로 받아 검사해서 브라우저 콘솔에서
  `eel.admin_delete_user('피해자', 'admin')` 으로 우회 가능했다. 로그인 게이트도
  `loginScreen`/`mainApp` 의 `hidden` 클래스 토글이 전부라 실질적 경계가 아니었다.
- **해결**: 로그인 시 파이썬 쪽에 세션을 기록하고, 권한 판정을 서버 세션만 근거로 하도록 변경.
  `@require('public'|'guest'|'login'|'write'|'admin'|'erp')` 데코레이터를 145개 전부에 적용.
  `@eel.expose` 가 반드시 바깥(위)에 있어야 감싼 함수가 Eel 에 등록된다.
- **거부 응답 타입 주의**: 145개 중 32개가 dict 가 아니라 list/str/bool 을 반환한다.
  거부에 무조건 dict 를 주면 JS 의 `.map()`/`.trim()` 이 터지므로 반환 타입 주석을 보고
  타입에 맞는 빈 값(`[]`/`''`/`False`)을 돌려준다.
- **같이 고친 불일치**: `authenticate()` 는 admin 예외가 없는데
  `validate_remember_token()` 은 `can_write or role=='admin'` 을 적용하고 있었다.
  서버 게이트가 생기면 `can_write=0` 인 관리자가 일반 로그인 시 저장이 막히므로
  게이트에서 admin 예외를 맞춰 줬다.
- **게스트 접속**: `login_as_guest()` / `logout()` / `get_guest_mode_enabled()` 추가.
  게스트는 `can_write=false` 라 기존 `_applyWritePermissionUI()` 경로가 그대로 적용된다.
  `config/settings.json` 의 `app.allow_guest_readonly` 로 켜고 끈다.
- **UI 순서 버그**: `_applyWritePermissionUI()` 가 레코드 로드 시점에만 호출돼서
  게스트 진입 직후 저장 버튼이 잠깐 노출됐다. `_applyGuestUI()` 에서 즉시 호출하도록 수정.
- **공개 범위**: guest=작업현황·보드·차트·월보 조회 / login=직원명부·휴가·내보내기 /
  write=저장 계열 / admin=44개 / erp=12개. 직원명부는 전화번호·주소를 반환하므로 게스트 차단.
- **검증**: 앱 실기동 후 게스트 진입 → 조회 10행 정상, `save_work_records`·
  `admin_delete_user`·`get_employee_directory` 모두 `GUEST_FORBIDDEN`, 로그아웃 시 0행.


- 2026-07-08: Added dismissible duplicate-suspicion controls to 관리자 > DB 관리 > 선사 목록 so false-positive 선사/선박 merge suggestions can be marked as "중복 의심 해제", persisted in `app_settings`, filtered out of future suggestion lists, and restored later with per-section reset buttons.
- 2026-06-09: Fixed a read-only daily work refresh freeze by making users without write permission opt out of dirty-state tracking, unsaved-change refresh prompts, and autosave state; applying read-only UI now also clears any stale day/night dirty flags.
- 2026-05-24: Added save-before-commit previews for day/night work changes, detailed employee leave change history backed by activity logs, ERP dry-run input previews, a strict DB `select_rows()` helper for new failure-visible queries, and a release verifier to catch version/patch ZIP packaging drift before upload.
- 2026-05-24: Hardened the v2.3.28 daily-work controls by moving the contract-list sticky header behavior onto each table header cell, making contract-list SQL errors surface as API failures instead of empty successful lists, and consolidating repeated current-tab reload logic.
- 2026-05-23: Added daily work input convenience controls: a pictogram-only today navigation button between the next-day and previous-work buttons, plus a contract-number list popup before refresh with sticky headers and scrollable contract/company/ship/engine/work-content rows.
- 2026-05-12: Increased only the post-paste settle delay for the ERP worker field from `0.15s` to `0.4s` so the final worker cell has more time to commit pasted names before focus changes, without slowing the navigation steps themselves.
- 2026-05-12: Added `tools/erp_worker_gap_diagnostic.py` to separate ERP worker-field blank issues into formatter/data problems versus ERP focus/paste problems by scanning `work_records`, running the ERP worker formatter offline, and exporting representative Mock/real-ERP test bundles and checklists.
- 2026-04-23: Fixed three audit findings for v2.3.26 by validating `contractNumber`/`contract_number` before both day and night saves, normalizing compact OT end times such as `2100` in backend calculations, and summing same-day leave usage entries so work-hours regular time matches annual leave totals.
- 2026-04-22: Added `반반차` to the daily vacation status flow and wired it through automatic leave usage, work-hours regular-time reduction, leave summaries, and monthly leave reports as a 0.25-day deduction instead of a half-day deduction.
- 2026-04-22: Released a new v2.3.24 patch to unblock PCs stuck on v2.3.21 with stale downloaded/applied patch history, and added an explicit post-update restart API/UI path so manual patch application no longer leaves the running UI showing the old version until the user restarts by hand.
- 2026-04-22: Hardened patch version self-repair so PCs that successfully applied a patch but kept an old `settings.json` version now reconcile `app.version` and `update.current_version` from `applied_patches.json` during startup, app-info lookup, and update checks; patch application now writes the new version before recording the applied patch.
- 2026-04-22: Broadened permission/Telegram recipient checks from only `active` users to all valid `active`/`approved` users, and routed write-user reminders through shared recipient helpers so a single background-running PC can send scheduled Telegram reminders to every linked user instead of only the locally active operator.
- 2026-04-22: Corrected the 연차 관리 employee picker UX by removing the extra side dropdown and attaching an always-visible-on-focus employee list to the original name input, so other names remain selectable even after a name has already been typed or searched.
- 2026-04-22: Updated 직원 관리 > 연차/근로시간 flows so the 연차 직원명 picker now has an always-open selectable list beside the typed input, annual configuration stores both generation month and day, leave grant history accepts negative day adjustments, and the work-hours calendar hides future work-hour values while supporting right-click OT start/end overrides persisted in `work_hours_ot_overrides`.
- 2026-04-16: Fixed automatic patch restart on installed PCs so the relaunched process now waits for `localhost:8686` to be released by the previous instance before starting Eel, preventing the post-patch `[WinError 10048]` port collision that made updates look like they had not applied.
- 2026-04-16: Expanded 직원 관리 > `직원 명부` so 외부 계정 columns are no longer fixed to `외부계정1/2`; headers can now be renamed inline, new account columns can be appended on demand, and the extra header/value data is persisted through the employee directory API/DB using dynamic external account arrays.
- 2026-04-15: Fixed stale update detection by refreshing `UpdateManager` runtime version/token on every check and effectively disabling long-lived cache for `최신 버전` results, so a release published the same day is no longer hidden for up to 24 hours by old cache data.
- 2026-04-15: Added 직원 관리 > `직원 명부` tab with editable rows for 부서/이름/직책/전화번호/주소/외부계정/건강검진, backed by a new `employee_directory` table that now seeds from the 야간 보고 기본 명단 first and then appends any extra known names, while also feeding the employee name pickers used in 연차/근로 시간 관리.
- 2026-04-15: Fixed 야간 보고 본사/외주 분류 so `허종회` no longer falls into `외주` because of the old `허종희` roster spelling, added `전윤호` to the in-house night roster, and changed unmatched plain-text teammates to be appended as `본사` fallback rows instead of being misclassified as outsourced workers.
- 2026-04-14: Expanded the 휴일 보고 layout so `작업내용` is much wider, `편집` is about twice as wide, and the capture container itself is larger, making long holiday work descriptions and edit controls fit more comfortably.
- 2026-04-14: Widened the 야간 보고 `작업내용` column to roughly double the previous width and slightly tightened the `선명` column so long work descriptions have more room without changing the table structure.
- 2026-04-14: Unified the 야간 보고 horizontal alignment by centering the 작업내용 cell text and centering both footer summary labels (`총 인원`, `야간 근무 인원`) instead of mixing left and right alignment.
- 2026-04-14: Added a separate `야간 근무 인원` label to the 야간 보고 footer so the screen now shows both the full roster count and the count of entries that actually have night-work data entered.
- 2026-04-14: Fixed 야간 작업 계약번호 자동완성 to scope field lookup to the active row instead of global document IDs, preventing hidden 주간 rows with duplicate input IDs from swallowing ship/engine autofill targets.
- 2026-04-14: Changed 야간 종료 시간 auto-format timing to match the UI request: values now stay as typed while editing and only normalize to forms like `2100 -> 21:00` when the field loses focus or when 저장 is executed.
- 2026-04-13: Hardened 야간 종료 시간 formatting by handling keyup/change/paste in addition to input/blur, so four-digit values like `2100` now normalize immediately to `21:00` in the desktop field instead of waiting for a later save cycle.
- 2026-04-13: Updated 야간 보고 to keep a dedicated `선명` column without shifting row content, and changed 야간 종료 시간 input so `2100` / `930` are reformatted immediately while typing to `21:00` / `9:30`.
- 2026-04-13: Adjusted 야간 작업 종료 시간 handling so digits are kept stable while typing, then normalized on blur/save to formats like `2100 -> 21:00`; existing unformatted 야간 종료 시간 values now render in normalized form when the tab reloads.
- 2026-04-13: Reverted the 야간 보고 `선명` dedicated-column experiment and now render 선명 + 작업내용 together in the original 작업내용 cell so report rows no longer shift against the header layout.
- 2026-04-13: Widened the 야간 작업 종료 시간 column/header and added forgiving time formatting so values like `2100` or `930` are normalized to `21:00` / `9:30` while typing or on blur.
- 2026-04-13: Reworked 야간/휴일 보고 layouts so 선명이 no longer stacks above 작업내용 in the same cell; 야간 보고 now has a dedicated 선명 column and 휴일 보고 shows only 선명 plus concise 엔진/작업 내용 without the extra contract/owner/vendor metadata editor block.
- 2026-04-13: Fixed 야간 작업 계약번호 자동완성이 `workRecordsTable`만 보던 문제를 공용 탭 기준으로 바꿔, 야간 작업 탭에서도 숫자 축약 입력 후 최근 계약 정보가 주간 작업과 동일하게 자동 채워지도록 수정했습니다.
- 2026-04-13: Fixed 야간/휴일 보고의 선명 표시가 외주 이름 파싱과 캡처 숨김 처리 때문에 빠지던 문제를 수정해, 외주 작업자도 선명이 연결되고 보고서 화면 및 캡처 결과에 선명이 함께 표시되도록 보강했습니다.
- 2026-04-11: Excluded live `config/settings.json` from the installer and now seed first-run installs from `config/settings.example.json`, preventing GitHub/Telegram tokens from being packaged into setup builds while keeping default app versions aligned with the current release.
- 2026-04-11: Fixed 선사 목록 ship merges so the visible placeholder `(선박 미입력)` now maps back to blank `ship_name` rows and can be merged into a real ship name across `work_records`, `board_projects`, and `holiday_work_entries`.
- 2026-04-11: Hardened login patch-note display so downgrade or same-version logins no longer show a misleading “updated” modal when the stored client version is already newer than or equal to the running app version.
- 2026-04-11: Added merge preview/undo flow to 관리자 > DB 관리 so owner, ship, and vendor-name merges now show affected row counts before applying and support one-step rollback of the most recent merge.
- 2026-04-11: Added duplicate-candidate suggestions to 선사/선박/외주 직원 catalogs, surfacing likely typo pairs as clickable merge recommendations based on normalized/fuzzy name matching.
- 2026-04-10: Split holiday OT metadata into `ownerCompany` and `vendorCompany` so holiday entries no longer overload a single `company` field with both 선사 and 외주 업체 meanings; holiday company searches now match the vendor company while search results continue to show the owner company in the 선사 column.
- 2026-04-10: Tightened holiday OT metadata inference so in-house workers no longer inherit owner-company names as vendor companies, ambiguous duplicate-name matches are left unresolved instead of auto-filling the first project, and morning reminders are marked as shown only after the popup is actually rendered.
- 2026-04-10: Corrected legacy holiday vendor inference so old rows that stored the owner-company alias in `company` now recover the real `vendorCompany`, and the morning reminder is only suppressed for the day when the user explicitly clicks `오늘은 닫기`.
- 2026-04-10: Added 관리자 > DB 관리 subtabs for `엑셀`, `선사 목록`, and `외주 목록`; the owner catalog now combines recorded work with registered `board_projects`, and the vendor catalog supports multi-select right-click name merges across stored DB records.
- 2026-04-10: Added owner-company merge support to 관리자 > DB 관리 > `선사 목록`, allowing Ctrl multi-select + right-click merge to rewrite duplicated shipowner names across `work_records.company`, `board_projects.company`, and `holiday_work_entries.owner_company`.
- 2026-04-10: Added a login-time patch-notes modal for non-admin users. When the app version changes, it now fetches release notes for skipped versions, removes duplicate lines, and shows a short combined summary before other post-login prompts.
- 2026-04-10: Hardened the login-time patch-notes flow so non-admin users can still see version-change notes even when local browser storage is empty by falling back to the server-side `client_version`, and compact release-note extraction now strips markdown bullets/headings before deduplicating concise note lines.
- 2026-04-10: Added ship-name merge support inside 관리자 > DB 관리 > `선사 목록`, so users can Ctrl-select duplicate ships under the same owner and merge them with a right-click action that rewrites `work_records.ship_name`, `board_projects.ship_name`, and `holiday_work_entries.ship_name` together.
- 2026-04-09: Extended search-tab aggregation to include both night OT from `work_records` and holiday OT from `holiday_work_entries`, added OT summaries/columns to contract, ship, and company search results, and rendered holiday OT as synthetic rows without affecting outsource manpower totals.
- 2026-04-09: Added persistent `contractNumber`, `company`, and `shipName` metadata to holiday work entries so holiday OT can round-trip through save/load and be matched correctly by contract, ship, and company searches.
- 2026-04-09: Added a morning write-user reminder popup after login that appears once per day between 06:00 and 12:00 and jumps directly to yesterday's day work, night report, or holiday OT input screens.
- 2026-04-09: Changed the employee work-hours name picker to a real combo box with automatic reload on employee/month changes, so users can switch to another name even when one is already selected and no longer need a separate search button.
- 2026-04-09: Expanded work-hours weekly calendar rows to include adjacent-month days at the start/end of the week, and changed the `주합계` label to `주 계` while keeping monthly totals limited to the selected month.
- 2026-03-31: Fixed half-manpower (`0.5공`) regression on the daily work page by making both frontend instant calculation and backend manpower calculation accept italic markers in both `*이름*` and `<i>이름</i>` forms. This prevents loaded/imported day-work records from reverting to `1.0공` during recalculation.
- 2026-03-31: Unified the day/night work action area so the save button stays in the same place across tabs, added a `리프레쉬` button for reloading the current tab's records, and mapped `F5` to the same refresh action with overwrite confirmation when there are unsaved edits.
- 2026-04-01: Split unsaved-change tracking between day and night work tabs so refreshing or loading one tab does not clear the other tab's pending edits, and added a tab-switch warning when moving between day/night with unsaved changes.
