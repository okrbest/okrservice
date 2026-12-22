/**
 * TeamplGPT HR Bridge — kiwibox 페이지(로더 번들 실행 컨텍스트)에서 동작하는
 * R1 클라이언트 실행 위임 브리지 (TeamplGPT specs/003).
 *
 * chatbot iframe의 HR 도구 실행 요청(postMessage)을 받아 kiwibox 엔드포인트를
 * same-origin fetch(JSESSIONID 자동 동반)로 실행하고 결과를 회신한다.
 * 세션 쿠키는 이 페이지(브라우저) 밖으로 절대 나가지 않는다.
 *
 * 보안 장치:
 *  - event.source(iframe contentWindow) + event.origin(위젯 서버 origin) 이중 검증
 *  - endpoint allowlist: 정적 경로 목록 + YTA 정규식 외 실행 거부
 *  - path + cmd 조합 allowlist: 허용 경로라도 조회 cmd 외(save*·delete* 등) 거부
 *  - 범용 endpoint(/CommonCode.do)는 queryId 화이트리스트 병행 — 임의 쿼리 차단
 *  - self 강제: "$SELF_STAFF_ID" 마커를 페이지 DOM의 본인 STAFF_ID로만 치환.
 *    사번 파라미터(STAFF_PARAM_KEYS)는 마커만 허용 — 리터럴 STAFF_ID(다른 직원)는 거부
 *  - 게이트 스킵 값 차단: searchType=mobile 거부
 *  - 다른 직원 정보 차단(teamplgpt specs/016): 조직 휴가캘린더 경로 제외, 결재함은
 *    본인 기안함(selectGubun=2)만 — 서버 쪽 방어가 빠져도 페이지 세션으로 실행되지 않게
 *
 * 등록 조건: window.erxesSettings.messenger.hrBaseUrl 존재 시에만
 * (다른 고객사 배포에 무영향).
 */
declare const window: any;

const SELF_MARKER = '$SELF_STAFF_ID';
const REQUEST_TYPE = 'teamplgpt:hr-tool-request';
const RESULT_TYPE = 'teamplgpt:hr-tool-result';
const FETCH_TIMEOUT_MS = 20000;

// HR 스킬 7종이 사용하는 kiwibox 정적 경로 21개 — 정확 매칭
// (신판 카탈로그 재정렬: teamplgpt specs/011, 작업지시서 2026-07-24)
const ALLOWED_PATHS = [
  // hr-attendance
  '/TAAWrkTimeStatusMgr.do', // timesheet·work_status (TAA-1410 정본)
  '/TAADclzWorkSearchCldr.do',
  '/TAADclzWorkOtSchdul.do', // 구 연장근무(PC) — teamplgpt specs/017 배포 확인 후 제거 예정(R8)
  '/getMBLDclzWorkOtSchdul.do', // 연장근무 한도·사용·잔여(모바일 연장근무현황) — teamplgpt specs/017
  '/getMBLDclzWorkOtSchdulPerson.do', // 연장근무 날짜별 내역 — teamplgpt specs/017
  '/Home.do', // 월 근무시간(5240 홈 "월별 근무현황") — cmd 하나만, teamplgpt specs/019
  // "/TAADclzVcatnCldrMgr.do" 조직 휴가캘린더 — 다른 직원 정보라 제외(teamplgpt specs/016)
  '/TAADclzVcatnList.do', // 연차잔여(List1)·휴가상세(List2) — specs/011 D2
  // hr-personnel (D6 보류로 모바일 경로 유지)
  '/getMBLPrtEmpCard.do',
  '/getMBLPrtEmpCardPop.do',
  '/getMBLHrBassiemOrgList.do',
  '/getMBLHrBassiemMemberList.do',
  '/getTodoIconCnt.do',
  '/getScheduleDay.do',
  '/getHRDetailList.do', // schedule_titles — 회사 일정·공휴일 제목(개인 정보 없음, teamplgpt specs/016 D6)
  '/PRCHrBassiemMgrTab220.do',
  // hr-salary
  '/SALPayslipNewMgr.do',
  '/SALSalaryDtstmnMgr.do', // 급여명세 정본(getSALSalaryDtstmnMgrList/List2/Map) — PayslipNewMgr는 유령 경로
  '/SALSalaryBassMgr.do', // 월별지급내역(SAL-0050) — specs/011 D5
  '/SALDaylabMgr.do',
  '/CommonCode.do',
  // hr-approval
  '/EAPRequestMgr.do',
  // hr-certificate
  '/CTIMcrtfReqstRefromMgr.do',
  '/CTIMcrtfIssuMgr.do', // 발급내역 목록 정본 (Refrom은 단건/초기조회용)
  // hr-welfare
  '/LONLoanReqstListMgr.do',
  // 챗봇 HR 메뉴 권한 — 로그인 세션 본인의 모바일 메뉴 목록(권한 그룹·메뉴 사용 여부로 걸러짐).
  // 파라미터 없이만 허용(아래 ALLOWED_PARAM_KEYS)
  '/getMobileMenuList.do',
  // 챗봇 iframe 세션 생존 확인 — 로그아웃 후 getMobileMenuList가 Result:[](200)라
  // 만료로 안 보이던 문제 보완(파라미터 없음만)
  '/chkLoginSession.do',
  // 챗봇 출퇴근 체크 버튼 표시 — 메인 화면 옵션(mobileChkYesNo·workChkYesNo) 조회만
  '/CFGConfigMgr.do',
];

// hr-year-end-tax: 연말정산 컨트롤러가 연도별 분리 — endpoint 6개 × 지원연도(2022~2025)만
// 허용. 연도 확장 시 이 정규식과 TeamplGPT 스킬 양쪽 갱신 (작업지시서 §1.5).
const YTA_PATH_RE =
  /^\/YTA(SummaryMgr|YndMedDtlMgr|YtaFamilySttusMgr|YndBefWrkDtlMgr|YndGivPayDtlMgr|InDctMgr)(2022|2023|2024|2025)\.do$/;

// path + cmd 조합 allowlist — kiwibox 컨트롤러는 cmd로 조회/저장/삭제를 분기하므로
// 경로만 검사하면 같은 경로의 save*/delete* 명령이 사용자 세션으로 실행될 수 있다.
// 여기 등록된 경로는 목록의 조회 cmd만 허용(cmd 부재도 거부), 미등록 경로
// (cmd 분기 없는 모바일 경로 등)는 cmd 파라미터 자체를 거부한다.
// 스킬 handler의 cmd 추가·변경 시 이 목록과 teamplgpt-hr-bridge.js 양쪽 갱신.
const CMD_ALLOWLIST: Record<string, string[]> = {
  '/TAAWrkTimeStatusMgr.do': ['getTAAWrkTimeStatusMgrList'],
  '/TAADclzWorkSearchCldr.do': ['getTAADclzWorkSearchCldr'],
  '/TAADclzWorkOtSchdul.do': [
    'getTAADclzWorkOtSchdulList',
    'getTAADclzWorkOtSchdulList2',
  ],
  '/TAADclzVcatnList.do': ['getTAADclzVcatnList1', 'getTAADclzVcatnList2'],
  '/PRCHrBassiemMgrTab220.do': ['getPRCHrBassiemMgrTab220List'],
  '/SALPayslipNewMgr.do': [
    'getSALPayslipNewMgrList',
    'getSALPayslipNewMgrList2',
    'getSALPayslipNewMgrMap',
  ],
  '/SALSalaryDtstmnMgr.do': [
    'getSALSalaryDtstmnMgrList',
    'getSALSalaryDtstmnMgrList2',
    'getSALSalaryDtstmnMgrList3', // 기재사항 — teamplgpt specs/024 급여명세서 5240 화면 구성
    'getSALSalaryDtstmnMgrMap',
  ],
  '/SALSalaryBassMgr.do': ['getSALSalaryBassMgrTab110List'],
  '/SALDaylabMgr.do': ['getSALDaylabMgrList'],
  '/CommonCode.do': ['getCommonNSCodeList'],
  '/EAPRequestMgr.do': ['getEAPRequestMgrList'],
  '/CTIMcrtfReqstRefromMgr.do': ['getCTIMcrtfReqstRefromMgrList'],
  '/CTIMcrtfIssuMgr.do': ['getCTIMcrtfIssuMgrList'],
  '/LONLoanReqstListMgr.do': ['getLONLoanReqstListMgrList1'],
  // 홈 경로에는 팀·회사 단위 위젯 조회가 함께 있다 — 본인 월 근무시간 하나만(teamplgpt specs/019)
  '/Home.do': ['getHomeWorkStatusBarWidgetMap'],
  // 옵션 저장·삭제 cmd는 막고 메인 옵션 조회만 허용
  '/CFGConfigMgr.do': ['getConfigValueMain'],
};

// YTA 경로는 연도를 뗀 컨트롤러명 기준 cmd allowlist
const YTA_CMD_ALLOWLIST: Record<string, string[]> = {
  YTASummaryMgr: ['getYTASummaryMgrList'],
  YTAYndMedDtlMgr: ['getYTAYndMedDtlMgrList'],
  YTAYtaFamilySttusMgr: ['getYTAYtaFamilySttusMgrList'],
  YTAYndBefWrkDtlMgr: ['getYTAYndBefWrkDtlMgrList'],
  YTAYndGivPayDtlMgr: ['getYTAYndGivPayDtlMgrList'],
  YTAInDctMgr: [
    'getYTAInDctMgrTab06List',
    'getYTAInDctMgrTab08List',
    'getYTAInDctMgrTab13List',
    'getYTAInDctMgrTab15List',
  ],
};

function isCmdAllowed(path: string, formObj: Record<string, unknown>): boolean {
  const hasCmd = Object.prototype.hasOwnProperty.call(formObj, 'cmd');
  const yta = YTA_PATH_RE.exec(path);
  const allowed = yta ? YTA_CMD_ALLOWLIST[`YTA${yta[1]}`] : CMD_ALLOWLIST[path];
  if (!allowed) return !hasCmd;
  return hasCmd && allowed.indexOf(String(formObj.cmd)) !== -1;
}

// 게이트 스킵/위험 파라미터 값 차단 (작업지시서 §1.5)
// 대상 사번 파라미터 — 값은 반드시 self 마커여야 한다(teamplgpt specs/016). 서버가 리터럴
// STAFF_ID를 보내면(버그·조작) 다른 직원의 데이터를 이 페이지 세션으로 조회하게 되므로 거부한다.
// staffIdNm: 증명서 발급내역의 사번·성명 검색 칸(LIKE '값%') — 비우면 조회 권한 범위 전체(specs/017).
const STAFF_PARAM_KEYS = [
  'staffId',
  'cmmSearchStaffId',
  'searchStaffId',
  'searchId',
  'staffIdNm',
];

const FORBIDDEN_PARAM_VALUES: Record<string, string[]> = {
  searchType: ['mobile'],
};

const hasOwn = (obj: object, key: string) =>
  Object.prototype.hasOwnProperty.call(obj, key);

// 파라미터 값 allowlist — 같은 cmd가 값에 따라 다른 사람의 데이터를 돌려주는 경로.
// 키는 반드시 있어야 하고 값은 목록 안이어야 한다(미지정 = 서버 기본 범위라 거부).
// EAPRequestMgr selectGubun: 2=기안함(본인 기안)만. 3 미결·4 기결·5 참조·6 반려(내가 반려한
// 남의 문서 — EAPRequestMgr_SQL appl_kind=6)는 다른 직원 문서다(teamplgpt specs/016 D4).
// 연장근무현황 searchType: 2=주간, 3=월간 한도·사용·잔여(teamplgpt specs/017).
const PARAM_VALUE_ALLOWLIST: Record<string, Record<string, string[]>> = {
  '/EAPRequestMgr.do': { selectGubun: ['2'] },
  '/getMBLDclzWorkOtSchdul.do': { searchType: ['2', '3'] },
};

// 사번 키가 반드시 있어야 하는 경로 — 키가 아예 없으면 값 검사(아래 키별 루프)를 건너뛰고,
// kiwibox SQL 다수가 대상 직원이 비면 "본인소속조회"/"null이면 전체"로 조회 권한 범위 직원
// 전체를 돌려준다(MBLDclzWorkOtSchdul·TAADclzWorkOtSchdul·TAAWrkTimeStatusMgr_SQL 등).
// 목록 = teamplgpt HR handler가 각 경로에 항상 보내는 사번 키(specs/017 보안 리뷰 전수 조사).
// handler의 사번 키를 바꾸면 이 목록과 teamplgpt-hr-bridge.js 양쪽 갱신.
const REQUIRED_STAFF_PARAMS: Record<string, string[]> = {
  '/TAAWrkTimeStatusMgr.do': ['cmmSearchStaffId'],
  '/TAADclzWorkSearchCldr.do': ['cmmSearchStaffId', 'searchId'],
  '/TAADclzWorkOtSchdul.do': ['cmmSearchStaffId'],
  '/getMBLDclzWorkOtSchdul.do': ['cmmSearchStaffId'],
  '/getMBLDclzWorkOtSchdulPerson.do': ['cmmSearchStaffId'],
  '/TAADclzVcatnList.do': ['staffId', 'cmmSearchStaffId'],
  '/getMBLPrtEmpCard.do': ['searchStaffId'],
  '/getMBLPrtEmpCardPop.do': ['searchStaffId'],
  '/PRCHrBassiemMgrTab220.do': ['staffId', 'cmmSearchStaffId', 'searchStaffId'],
  '/CommonCode.do': ['staffId'],
  '/SALSalaryBassMgr.do': ['staffId'],
  '/SALSalaryDtstmnMgr.do': ['cmmSearchStaffId'],
  '/SALDaylabMgr.do': ['cmmSearchStaffId'],
  '/CTIMcrtfIssuMgr.do': ['staffIdNm'],
  '/LONLoanReqstListMgr.do': ['cmmSearchStaffId'],
  '/Home.do': ['cmmSearchStaffId'],
};

// 연말정산(YTA*)은 경로에 연도가 붙어 컨트롤러명으로 찾는다 — InDctMgr만 searchStaffId
function requiredStaffKeys(path: string): string[] {
  const yta = YTA_PATH_RE.exec(path);
  if (yta)
    return yta[1] === 'InDctMgr' ? ['searchStaffId'] : ['cmmSearchStaffId'];
  return hasOwn(REQUIRED_STAFF_PARAMS, path) ? REQUIRED_STAFF_PARAMS[path] : [];
}

function hasRequiredStaffParams(
  path: string,
  formObj: Record<string, unknown>,
): boolean {
  return requiredStaffKeys(path).every((key) => hasOwn(formObj, key));
}

// 키를 정확히 정한 경로 — 그 밖의 키는 거부한다. 쓸모없는 키 수천 개로 파라미터 수 한도를
// 넘겨 사번 키를 잘라내는 시도까지 막는다(specs/017 보안 리뷰 MEDIUM-1). 신규 경로부터 적용.
const ALLOWED_PARAM_KEYS: Record<string, string[]> = {
  '/getMBLDclzWorkOtSchdul.do': [
    'searchType',
    'searchBaseSYmd',
    'cmmSearchStaffId',
  ],
  '/getMBLDclzWorkOtSchdulPerson.do': [
    'searchBaseSYmd',
    'searchBaseEYmd',
    'cmmSearchStaffId',
  ],
  '/Home.do': ['cmd', 'searchYmd', 'cmmSearchStaffId'],
  '/getMobileMenuList.do': [],
  '/chkLoginSession.do': [],
  '/CFGConfigMgr.do': ['cmd'],
};

function areParamKeysAllowed(
  path: string,
  formObj: Record<string, unknown>,
): boolean {
  if (!hasOwn(ALLOWED_PARAM_KEYS, path)) return true;
  const allowed = ALLOWED_PARAM_KEYS[path];
  return Object.keys(formObj).every((key) => allowed.indexOf(key) !== -1);
}

function areParamValuesAllowed(
  path: string,
  formObj: Record<string, unknown>,
): boolean {
  if (!hasOwn(PARAM_VALUE_ALLOWLIST, path)) return true;
  const rules = PARAM_VALUE_ALLOWLIST[path];
  return Object.keys(rules).every(
    (key) =>
      hasOwn(formObj, key) && rules[key].indexOf(String(formObj[key])) !== -1,
  );
}

// 범용 endpoint는 queryId 화이트리스트 병행 — 임의 쿼리 실행 차단 (작업지시서 §1.5).
// 목록에 없는 path는 이 제약을 받지 않음.
const QUERY_ID_ALLOWLIST: Record<string, string[]> = {
  '/CommonCode.do': ['getSalYmdTypeCdList', 'getSalYmdTypeCdList2'],
};

interface BridgeReply {
  ok: boolean;
  status: number;
  body: string;
}

/**
 * kiwibox 내부 STAFF_ID 조회 (작업지시서 §1.4).
 * main.jsp에 #searchUserId가 2개 존재(2044 값 있음 / 2176 빈 값) —
 * getElementById가 빈 값을 반환하면 값 있는 input으로 폴백.
 * ⚠️ 사번(#userNo, ssnStaffNo)과 다른 값 — userNo 치환 금지.
 */
function resolveStaffId(): string | null {
  const el = document.getElementById('searchUserId') as HTMLInputElement | null;
  // 공백뿐인 값은 SQL에서 빈 값(XTRIM → NULL) = 조회 권한 범위 전체가 된다 — 없는 것으로 본다
  const own = el ? el.value.trim() : '';
  if (own) return own;
  const fallback = document.querySelector(
    'input#searchUserId[value]:not([value=""])',
  ) as HTMLInputElement | null;
  const alt = fallback ? fallback.value.trim() : '';
  if (alt) return alt;
  return null;
}

/**
 * kiwibox 요청 base URL — hrBaseUrl 값을 그대로 사용(끝 슬래시만 제거).
 * ⚠️ /kiwibox 자동 보정 금지: ntest.5240.kr은 루트 배포(getContextPath()="")라
 * 보정하면 404 (작업지시서 §4 정정, 2026-07-16 실측). 컨텍스트 경로가 있는
 * 배포는 hrBaseUrl 값에 이미 포함돼 있다. 값이 비면 location.origin 폴백.
 */
function resolveHrBase(hrBaseUrl: string): string {
  const base = String(hrBaseUrl || '').replace(/\/$/, '');
  return base || window.location.origin;
}

export function initHrBridge(iframe: HTMLIFrameElement): void {
  const hrBaseUrl = window.erxesSettings?.messenger?.hrBaseUrl;
  if (!hrBaseUrl) return; // hrBaseUrl 없는 배포에는 브리지 미등록

  let widgetOrigin: string;
  try {
    widgetOrigin = new URL(iframe.src).origin;
  } catch {
    return;
  }

  const hrBase = resolveHrBase(hrBaseUrl);

  const reply = (callId: string, result: BridgeReply) => {
    if (!iframe.contentWindow) return;
    iframe.contentWindow.postMessage(
      { type: RESULT_TYPE, callId, ...result },
      widgetOrigin,
    );
  };

  window.addEventListener('message', (event: MessageEvent) => {
    // 이중 검증: chatbot iframe에서 온, 위젯 서버 origin의 메시지만 처리
    if (event.source !== iframe.contentWindow) return;
    if (event.origin !== widgetOrigin) return;

    const msg = event.data;
    if (!msg || msg.type !== REQUEST_TYPE || !msg.callId || !msg.spec) return;

    const { callId, spec } = msg;

    if (
      ALLOWED_PATHS.indexOf(spec.path) === -1 &&
      !YTA_PATH_RE.test(spec.path)
    ) {
      reply(callId, { ok: false, status: 0, body: 'bridge: path not allowed' });
      return;
    }

    const form = new URLSearchParams();
    const formObj: Record<string, unknown> = spec.form || {};

    if (!isCmdAllowed(spec.path, formObj)) {
      reply(callId, { ok: false, status: 0, body: 'bridge: cmd not allowed' });
      return;
    }

    if (!areParamValuesAllowed(spec.path, formObj)) {
      reply(callId, {
        ok: false,
        status: 0,
        body: 'bridge: param not allowed',
      });
      return;
    }

    if (!hasRequiredStaffParams(spec.path, formObj)) {
      reply(callId, {
        ok: false,
        status: 0,
        body: 'bridge: staff param required',
      });
      return;
    }

    if (!areParamKeysAllowed(spec.path, formObj)) {
      reply(callId, {
        ok: false,
        status: 0,
        body: 'bridge: param key not allowed',
      });
      return;
    }

    const allowedQueryIds = QUERY_ID_ALLOWLIST[spec.path];
    if (
      allowedQueryIds &&
      allowedQueryIds.indexOf(String(formObj.queryId ?? '')) === -1
    ) {
      reply(callId, {
        ok: false,
        status: 0,
        body: 'bridge: queryId not allowed',
      });
      return;
    }

    for (const key of Object.keys(formObj)) {
      let value = String(formObj[key]);
      if (
        hasOwn(FORBIDDEN_PARAM_VALUES, key) &&
        FORBIDDEN_PARAM_VALUES[key].indexOf(value) !== -1
      ) {
        reply(callId, {
          ok: false,
          status: 0,
          body: 'bridge: forbidden param value',
        });
        return;
      }
      if (STAFF_PARAM_KEYS.indexOf(key) !== -1 && value !== SELF_MARKER) {
        reply(callId, {
          ok: false,
          status: 0,
          body: 'bridge: staff param must be self',
        });
        return;
      }
      if (value === SELF_MARKER) {
        const staffId = resolveStaffId();
        if (!staffId) {
          reply(callId, {
            ok: false,
            status: 0,
            body: 'bridge: staffId not found',
          });
          return;
        }
        value = staffId; // self 강제 — 페이지 컨텍스트의 본인 STAFF_ID만
      }
      form.append(key, value);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    fetch(hrBase + spec.path, {
      method: 'POST',
      credentials: 'same-origin', // JSESSIONID 자동 동반 — 세션은 페이지 밖으로 안 나감
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
      signal: controller.signal,
    })
      .then((response) =>
        response.text().then((body) => {
          reply(callId, { ok: response.ok, status: response.status, body });
        }),
      )
      .catch((e: Error) => {
        reply(callId, {
          ok: false,
          status: 0,
          body: `bridge: fetch failed - ${e.message}`,
        });
      })
      .then(() => clearTimeout(timer));
  });
}
