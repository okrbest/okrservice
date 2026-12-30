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

// ─── 조직원 조회 (teamplgpt specs/025 홈 판정 + specs/026 메뉴 판정, 026 contracts/bridge-menu-decision.md) ───
// 사번 칸이 "$TEAM_MEMBER:이름|직위|소속|항목"이면 5240 세션 기준 조회로만 판정한다.
//  - 홈 판정: 5240 홈이 팀장에게 조직원을 보여 줄 때 쓰는 두 조회(팀장 여부·팀장 조직원 목록)를 값 없이.
//  - 메뉴 판정: "내 메뉴 목록"(세션 본인 권한그룹 메뉴)에서 부서장 그룹의 그 항목 메뉴를 확인한 뒤에만,
//    그 메뉴 코드로 5240 "볼 수 있는 직원 목록"(월별근무시간현황 조회 — 5240 권한 함수가 거름)을 받는다.
// 5240 서버는 메뉴 보유를 검사하지 않으므로 메뉴 확인이 범위 조회의 문지기다(026 D10, research R13).
// 페이지 DOM(#searchUserId)·요청 값·이전 판정은 쓰지 않는다. 불확실하면 항상 거절(fail-closed).
// teamplgpt 서버(_shared/teamMember.js)·브리지(teamplgpt-hr-bridge.js)와 같은 규칙 — 세 곳을 같이 고친다.
const TEAM_PREFIX = '$TEAM_MEMBER:';
const TEAM_DENIED = 'bridge: team member denied';
// 이 항목의 메뉴가 없음 — 대상을 보기 전에 메뉴 보유만으로 정해진다(대상 존재를 드러내지 않음)
const TEAM_ITEM_DENIED = 'bridge: team member item denied';
const TEAM_AMBIGUOUS = 'bridge: team member ambiguous ';
const TEAM_AMBIGUOUS_FINAL = 'bridge: team member ambiguous final';
// eslint-disable-next-line no-control-regex
const TEAM_FIELD_FORBIDDEN = /[$:|\u0000-\u001f\u007f]/;
const TEAM_ITEMS = [
  'annual_leave_balance',
  'leave_requests',
  'timesheet',
  'work_status',
  'work_hours',
  'work_calendar',
  'overtime',
  'overtime_limit',
];
interface TeamRoute {
  path: string;
  cmd: string | null;
  item: string;
  home: boolean; // 홈 판정으로도 대상 확인
  menus: string[]; // 필요한 5240 메뉴 프로그램(하나라도 보유)
}
// (경로, cmd, 항목) 표 — teamplgpt 브리지·서버와 같다(export는 동기화 테스트용)
export const TEAM_ROUTES: TeamRoute[] = [
  {
    path: '/TAADclzVcatnList.do',
    cmd: 'getTAADclzVcatnList1',
    item: 'annual_leave_balance',
    home: true,
    menus: ['TAA-0490'],
  },
  {
    path: '/TAADclzVcatnList.do',
    cmd: 'getTAADclzVcatnList2',
    item: 'leave_requests',
    home: false,
    menus: ['TAA-0490'],
  },
  {
    path: '/TAAWrkTimeStatusMgr.do',
    cmd: 'getTAAWrkTimeStatusMgrList',
    item: 'timesheet',
    home: false,
    menus: ['TAA-0340', 'TAA-1410', 'TAA-0090'],
  },
  {
    path: '/TAAWrkTimeStatusMgr.do',
    cmd: 'getTAAWrkTimeStatusMgrList',
    item: 'work_status',
    home: false,
    menus: ['TAA-1410', 'TAA-0090'],
  },
  {
    path: '/Home.do',
    cmd: 'getHomeWorkStatusBarWidgetMap',
    item: 'work_hours',
    home: false,
    menus: ['TAA-0810', 'TAA-0820'],
  },
  {
    path: '/Home.do',
    cmd: 'getHomeWorkStatusBarWidgetMap',
    item: 'work_status',
    home: false,
    menus: ['TAA-0810', 'TAA-0820'],
  },
  {
    path: '/TAADclzWorkSearchCldr.do',
    cmd: 'getTAADclzWorkSearchCldr',
    item: 'work_calendar',
    home: false,
    menus: ['TAA-0730'],
  },
  {
    path: '/getMBLDclzWorkOtSchdul.do',
    cmd: null,
    item: 'overtime',
    home: true,
    menus: ['TAA-0770'],
  },
  {
    path: '/getMBLDclzWorkOtSchdul.do',
    cmd: null,
    item: 'overtime_limit',
    home: true,
    menus: ['TAA-0770'],
  },
  {
    path: '/getMBLDclzWorkOtSchdulPerson.do',
    cmd: null,
    item: 'overtime',
    home: false,
    menus: ['TAA-0770'],
  },
];
// 부서장 권한그룹(부서장 Head Service). 인사·관리자 그룹 메뉴는 인정하지 않는다(teamplgpt specs/026 D12)
const MANAGER_GROUP_CODES = ['89'];
const MANAGER_CHECK_URL = '/Home.do?cmd=getHomeManagerChkMap';
const MANAGER_MEMBERS_URL = '/Home.do?cmd=getHomeManagerOrgMemberList';
const MENU_LIST_URL = '/getSubLowMenuList.do';
const SCOPE_URL = '/TAADclzWorkSchdulDay.do?cmd=getTAADclzWorkSchdulDayList';
const MENU_CD_RE = /^[0-9A-Za-z-]{1,30}$/;
// 메뉴 목록 조회 실패 표시(미보유와 구분 — teamplgpt 코드 리뷰 026 M-1). MENU_CD_RE를 통과할 수 없는 값
const MENU_LOOKUP_FAILED = '#menu-lookup-failed';
// 조직원 요청에 허용하는 form 키 — teamplgpt 서버 handler가 실제로 보내는 키만(보안 리뷰 026 M-2).
// 연장근무·/Home.do는 ALLOWED_PARAM_KEYS가 이미 제한한다
const TEAM_PARAM_KEYS: Record<string, string[]> = {
  '/TAADclzVcatnList.do': [
    'activeTab',
    'chkAppYn',
    'cmd',
    'cmmSearchStaffId',
    'gubun',
    'searchBaseYmd',
    'searchEymdFy',
    'searchEymdLv',
    'searchLeavCd',
    'searchSymdFy',
    'searchSymdLv',
    'staffId',
    'wkareaCd',
  ],
  '/TAAWrkTimeStatusMgr.do': [
    'cmd',
    'cmmSearchStaffId',
    'searchBaseEYmd',
    'searchBaseSYmd',
    'searchEYmd',
    'searchSYmd',
  ],
  '/TAADclzWorkSearchCldr.do': [
    'cmd',
    'cmmSearchStaffId',
    'searchBaseYmd',
    'searchEYmd',
    'searchId',
    'searchSYmd',
    'searchYm',
  ],
};

function areTeamParamKeysAllowed(
  path: string,
  formObj: Record<string, unknown>,
): boolean {
  if (!hasOwn(TEAM_PARAM_KEYS, path)) return true;
  const allowed = TEAM_PARAM_KEYS[path];
  return Object.keys(formObj).every((key) => allowed.indexOf(key) !== -1);
}

interface TeamTarget {
  name: string;
  position: string;
  org: string;
  item: string;
}

type TeamDecision = { staffId: string } | { body: string };

function normalizeName(v: unknown): string {
  let s = String(v);
  if (typeof (s as any).normalize === 'function')
    s = (s as any).normalize('NFC'); // 자모 분리 입력(헌장 VII)
  return s.replace(/^\s+|\s+$/g, '').replace(/\s+/g, ' ');
}

// 마커 → 대상. 형식이 틀리거나 정규화 결과가 원문과 다르면 null
function parseTeamMarker(value: unknown): TeamTarget | null {
  if (typeof value !== 'string' || value.indexOf(TEAM_PREFIX) !== 0)
    return null;
  const parts = value.slice(TEAM_PREFIX.length).split('|');
  if (parts.length !== 4) return null; // 025 3칸 마커(항목 없음)는 받지 않는다
  if (TEAM_ITEMS.indexOf(parts[3]) === -1) return null;
  for (const p of parts.slice(0, 3)) {
    if (TEAM_FIELD_FORBIDDEN.test(p) || p.length > 30) return null;
    if (normalizeName(p) !== p) return null;
  }
  if (parts[0] === '') return null;
  return { name: parts[0], position: parts[1], org: parts[2], item: parts[3] };
}

function findTeamRoute(
  path: string,
  formObj: Record<string, unknown>,
  item: string,
): TeamRoute | null {
  const hasCmd = hasOwn(formObj, 'cmd');
  for (const r of TEAM_ROUTES) {
    if (r.path !== path || r.item !== item) continue;
    if (r.cmd === null ? !hasCmd : hasCmd && String(formObj.cmd) === r.cmd)
      return r;
  }
  return null;
}

// 범위 조회 기준 연-월(브라우저 현재 날짜 기준, offset 개월 전)
function yearMonth(offset: number): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - offset);
  const m = d.getMonth() + 1;
  return `${d.getFullYear()}-${m < 10 ? `0${m}` : String(m)}`;
}

// STAFF_ID 기준 합치기(같은 사람은 한 명)
function unionMembers(a: any[], b: any[]): any[] {
  const seen: Record<string, boolean> = {};
  const out: any[] = [];
  for (const r of a.concat(b)) {
    const id = String(pick(r, 'staffId'));
    if (hasOwn(seen, id)) continue;
    seen[id] = true;
    out.push(r);
  }
  return out;
}

// 응답 객체에서 키를 대소문자·밑줄 무관하게 찾는다(managerYn|MANAGER_YN …)
function pick(obj: unknown, name: string): any {
  if (!obj || typeof obj !== 'object') return undefined;
  const want = name.toLowerCase();
  for (const k of Object.keys(obj as object)) {
    if (k.replace(/_/g, '').toLowerCase() === want) return (obj as any)[k];
  }
  return undefined;
}

// 이름(+직위·소속) 완전 일치. 같은 사람이 두 번 오면 한 명으로 센다. staffId 빈 행은 무효
function matchMembers(rows: unknown[], target: TeamTarget): any[] {
  const seen: Record<string, boolean> = {};
  const out: any[] = [];
  for (const r of rows) {
    const id = pick(r, 'staffId');
    if (id === undefined || id === null || String(id).replace(/\s/g, '') === '')
      continue;
    if (normalizeName(pick(r, 'staffNm') || '') !== target.name) continue;
    if (
      target.position &&
      normalizeName(pick(r, 'posNm') || '') !== target.position
    )
      continue;
    if (target.org && normalizeName(pick(r, 'orgNm') || '') !== target.org)
      continue;
    if (hasOwn(seen, String(id))) continue;
    seen[String(id)] = true;
    out.push(r);
  }
  return out;
}

// 내부 ID·사번 칸(staffId·STAFF_NO·workStaffId·preStaffId …) — 키 끝이 staffid/staffno
function isIdKey(key: string): boolean {
  const k = key.replace(/_/g, '').toLowerCase();
  return k.slice(-7) === 'staffid' || k.slice(-7) === 'staffno'; // es5 타깃 — endsWith 대신
}

// 조직원 응답 정리(teamplgpt specs/025 보안 리뷰 M-1·L-2): 대상 행의 내부 ID가 판정한 ID와 다르면
// null(거절), 같으면 내부 ID·사번 칸을 모두 지운 새 값. 원본은 바꾸지 않는다
function scrubTeamValue(value: unknown, staffId: string): unknown {
  if (Array.isArray(value)) {
    const arr: unknown[] = [];
    for (const item of value) {
      const scrubbed = scrubTeamValue(item, staffId);
      if (scrubbed === null && item !== null) return null; // 원래 null 원소는 그대로 둔다
      arr.push(scrubbed);
    }
    return arr;
  }
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value as object)) {
    const v = (value as any)[k];
    if (isIdKey(k)) {
      const isTargetKey = k.replace(/_/g, '').toLowerCase() === 'staffid';
      if (
        isTargetKey &&
        v !== null &&
        v !== undefined &&
        String(v) !== '' &&
        String(v) !== staffId
      ) {
        return null;
      }
      continue;
    }
    const child = scrubTeamValue(v, staffId);
    if (child === null && v !== null) return null;
    out[k] = child;
  }
  return out;
}

// 판정용 조회 — 본문은 브리지가 만든 값뿐(빈 본문·menuKind·searchYm+보유 메뉴코드). 실패·JSON 아님은 null
function postDecision(
  hrBase: string,
  url: string,
  body: string,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  return fetch(hrBase + url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: controller.signal,
  })
    .then((response) =>
      response.text().then((text) => {
        if (!response.ok) return null;
        try {
          return JSON.parse(text);
        } catch {
          return null;
        }
      }),
    )
    .catch(() => null)
    .then((result) => {
      clearTimeout(timer);
      return result;
    });
}

// 홈 판정 — 팀장이면 홈 팀장 조직원 목록 행 배열, 아니거나 실패면 null
function homeMembers(hrBase: string): Promise<any[] | null> {
  return postDecision(hrBase, MANAGER_CHECK_URL, '').then((chk) => {
    const map = chk ? pick(chk, 'map') : null;
    if (pick(map, 'managerYn') !== 'Y') return null;
    return postDecision(hrBase, MANAGER_MEMBERS_URL, '').then((list) => {
      const rows = list ? pick(list, 'DATA') : null;
      return Array.isArray(rows) ? rows : null;
    });
  });
}

// 세션 기준 내 메뉴 목록(직원용·업무담당자용)에서 부서장 그룹의 허용 프로그램 메뉴 코드.
// 메뉴코드 / 없음 null / 두 목록 모두 조회 실패 MENU_LOOKUP_FAILED
function ownedMenuCd(hrBase: string, progs: string[]): Promise<string | null> {
  return Promise.all([
    postDecision(hrBase, MENU_LIST_URL, 'menuKind=menu01'),
    postDecision(hrBase, MENU_LIST_URL, 'menuKind=menu02'),
  ]).then((lists) => {
    if (!lists.some((l) => l && Array.isArray(pick(l, 'result'))))
      return MENU_LOOKUP_FAILED;
    for (const prog of progs) {
      for (const list of lists) {
        const rows = list ? pick(list, 'result') : null;
        if (!Array.isArray(rows)) continue;
        for (const r of rows) {
          const menuCd = pick(r, 'menuCd');
          if (MANAGER_GROUP_CODES.indexOf(String(pick(r, 'grpCd'))) === -1)
            continue;
          if (String(pick(r, 'progCd')) !== prog) continue;
          if (typeof menuCd === 'string' && MENU_CD_RE.test(menuCd))
            return menuCd;
        }
      }
    }
    return null;
  });
}

// 그 메뉴로 5240이 보여 주는 직원 목록(offset 개월 전) — 실패·형식 이상이면 null(빈 목록 []과 구분 — 보안 리뷰 026 M-1)
function scopeMembers(
  hrBase: string,
  menuCd: string,
  offset: number,
): Promise<any[] | null> {
  const body = `searchYm=${yearMonth(offset)}&ActiveMenuCd=${encodeURIComponent(menuCd)}`;
  return postDecision(hrBase, SCOPE_URL, body).then((res) => {
    const rows = res ? pick(res, 'DATA') : null;
    return Array.isArray(rows) ? rows : null;
  });
}

// 이번 달 → 지난달 범위에서 대상 찾기. 범위 조회가 한 번이라도 실패하면 null(fail-closed)
function scopeMatch(
  hrBase: string,
  menuCd: string,
  target: TeamTarget,
): Promise<any[] | null> {
  return scopeMembers(hrBase, menuCd, 0).then((rows) => {
    if (rows === null) return null;
    const found = matchMembers(rows, target);
    if (found.length) return found;
    return scopeMembers(hrBase, menuCd, 1).then((prev) =>
      prev === null ? null : matchMembers(prev, target),
    );
  });
}

function verdict(found: any[], target: TeamTarget): TeamDecision {
  if (found.length === 1) return { staffId: String(pick(found[0], 'staffId')) };
  if (found.length === 0) return { body: TEAM_DENIED };
  if (target.position || target.org) return { body: TEAM_AMBIGUOUS_FINAL };
  const brief = found.map((r) => ({
    posNm: String(pick(r, 'posNm') || ''),
    orgNm: String(pick(r, 'orgNm') || ''),
  }));
  return { body: TEAM_AMBIGUOUS + JSON.stringify(brief) };
}

// → {staffId} 허용 / {body} 거부. 요청마다 새로 판정하고 결과를 저장하지 않는다(contracts §3)
// 한 갈래(메뉴 목록·범위 조회)가 실패하면 그 갈래는 후보 없음 — 홈 항목은 홈 판정 결과만, 그 밖은 거절
function decideTeamMember(
  hrBase: string,
  target: TeamTarget,
  route: TeamRoute,
): Promise<TeamDecision> {
  let homeFound: any[] = [];
  const start: Promise<void> = route.home
    ? homeMembers(hrBase).then((rows) => {
        if (rows) homeFound = matchMembers(rows, target);
      })
    : Promise.resolve();
  const homeOnly = (): TeamDecision =>
    route.home ? verdict(homeFound, target) : { body: TEAM_DENIED };
  return start
    .then(() => ownedMenuCd(hrBase, route.menus))
    .then((menuCd): TeamDecision | Promise<TeamDecision> => {
      if (menuCd === MENU_LOOKUP_FAILED) return homeOnly();
      if (!menuCd)
        return route.home
          ? verdict(homeFound, target)
          : { body: TEAM_ITEM_DENIED };
      return scopeMatch(hrBase, menuCd, target).then(
        (menuFound): TeamDecision | Promise<TeamDecision> => {
          if (menuFound === null) return homeOnly();
          if (menuFound.length || route.home)
            return verdict(unionMembers(homeFound, menuFound), target);
          // 그 달·지난달 근무 기록이 없는 직원 — 메뉴를 가진 조직장이면 홈 팀장 목록으로 보완(plan P2)
          return homeMembers(hrBase).then((rows) =>
            verdict(rows ? matchMembers(rows, target) : [], target),
          );
        },
      );
    })
    .catch((): TeamDecision => ({ body: TEAM_DENIED }));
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

    // 값 검사 — 금지 값, 사번 칸은 본인 표시 또는 (같은 하나의) 조직원 표시만
    let staffValue: string | null = null;
    for (const key of Object.keys(formObj)) {
      const value = String(formObj[key]);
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
      if (STAFF_PARAM_KEYS.indexOf(key) === -1) continue;
      const validMarker =
        value === SELF_MARKER || parseTeamMarker(value) !== null;
      if (!validMarker || (staffValue !== null && value !== staffValue)) {
        reply(callId, {
          ok: false,
          status: 0,
          body: 'bridge: staff param must be self',
        });
        return;
      }
      staffValue = value;
    }

    // 조직원 조회 — 근태·휴가 경로에서만, 5240 세션 기준 판정을 통과해야 실행한다
    const target = staffValue === null ? null : parseTeamMarker(staffValue);
    if (target) {
      const route = findTeamRoute(spec.path, formObj, target.item);
      // 팀장 조직원 조회 기능 스위치(teamplgpt specs/026 T040) — erxesSettings.messenger.teamLeaderLookup이
      // 정확히 true일 때만. 켜도 판정은 5240 세션 기준이라 스위치로 권한이 늘지 않는다
      const teamLeaderLookup =
        window.erxesSettings?.messenger?.teamLeaderLookup === true;
      if (
        !teamLeaderLookup ||
        !route ||
        !areTeamParamKeysAllowed(spec.path, formObj)
      ) {
        reply(callId, { ok: false, status: 0, body: TEAM_DENIED });
        return;
      }
      decideTeamMember(hrBase, target, route).then((decision) => {
        if ('staffId' in decision) {
          send(decision.staffId, true);
          return;
        }
        reply(callId, { ok: false, status: 0, body: decision.body });
      });
      return;
    }

    let selfId: string | null = null;
    if (staffValue === SELF_MARKER) {
      selfId = resolveStaffId();
      if (!selfId) {
        reply(callId, {
          ok: false,
          status: 0,
          body: 'bridge: staffId not found',
        });
        return;
      }
    }
    send(selfId); // self 강제 — 페이지 컨텍스트의 본인 STAFF_ID만

    // 사번 칸의 표시(본인·조직원)를 staffId로 바꿔 원래 요청을 실행하고 회신한다.
    // 조직원 조회(team)면 응답이 그 사람 것인지 확인하고 내부 ID·사번 칸을 지운다(JSON이 아니면 그대로)
    function send(staffId: string | null, team = false): void {
      const form = new URLSearchParams();
      for (const key of Object.keys(formObj)) {
        const value =
          STAFF_PARAM_KEYS.indexOf(key) !== -1
            ? String(staffId)
            : String(formObj[key]);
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
          response.text().then((text) => {
            let body = text;
            if (team) {
              let parsed: unknown = null;
              try {
                parsed = JSON.parse(text);
              } catch {
                parsed = null;
              }
              if (parsed !== null) {
                const scrubbed = scrubTeamValue(parsed, String(staffId));
                if (scrubbed === null) {
                  reply(callId, { ok: false, status: 0, body: TEAM_DENIED });
                  return;
                }
                body = JSON.stringify(scrubbed);
              }
            }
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
    }
  });
}
