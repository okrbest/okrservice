/**
 * hrBridge 조직원 판정 — teamplgpt specs/025 홈 판정 + specs/026 메뉴 판정 (026 contracts/bridge-menu-decision.md)
 * 케이스: ./team-decision-cases.json — teamplgpt extras/kiwibox-bridge/team-decision-cases.json 사본(같아야 함)
 * 같은 케이스를 teamplgpt 브리지 테스트(server/__tests__/extras/kiwibox-bridge-team.test.js)도 돌린다.
 */
import { initHrBridge } from '../hrBridge';

declare const window: any;

// eslint-disable-next-line @typescript-eslint/no-var-requires
const CASES = require('./team-decision-cases.json');

const WIDGET_ORIGIN = 'https://widgets.example.com';
const HR_BASE = 'https://kiwibox.example.com';
const STAFF_KEYS = [
  'staffId',
  'cmmSearchStaffId',
  'searchStaffId',
  'searchId',
  'staffIdNm',
];

function respond(name: string) {
  if (name === 'ERROR') return Promise.reject(new Error('network down'));
  const text =
    name === 'HTML'
      ? '<html><body>login</body></html>'
      : JSON.stringify(CASES.fixtures[name]);
  return Promise.resolve({
    ok: true,
    status: 200,
    text: () => Promise.resolve(text),
  });
}

function setPageStaffId(value: string) {
  document.body.innerHTML = '';
  const input = document.createElement('input');
  input.id = 'searchUserId';
  input.value = value;
  document.body.appendChild(input);
}

function setup(tc: any) {
  const decisionCalls: { kind: string; url: string; body: string }[] = [];
  const mainCalls: { url: string; body: string }[] = [];
  (global as any).fetch = jest.fn((url: string, init: any) => {
    if (url.includes('cmd=getHomeManagerChkMap')) {
      decisionCalls.push({ kind: 'manager', url, body: init.body });
      return respond(tc.manager);
    }
    if (url.includes('cmd=getHomeManagerOrgMemberList')) {
      decisionCalls.push({ kind: 'members', url, body: init.body });
      return respond(tc.members);
    }
    if (url === `${HR_BASE}/getSubLowMenuList.do`) {
      decisionCalls.push({ kind: 'menu', url, body: init.body });
      return respond(
        String(init.body) === 'menuKind=menu02'
          ? tc.menu02 || 'MENU_NONE'
          : tc.menu01 || 'MENU_NONE',
      );
    }
    if (
      url ===
      `${HR_BASE}/TAADclzWorkSchdulDay.do?cmd=getTAADclzWorkSchdulDayList`
    ) {
      decisionCalls.push({ kind: 'scope', url, body: init.body });
      const now = new Date();
      const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      return respond(
        String(init.body).startsWith(`searchYm=${ym}&`)
          ? tc.scope || 'SCOPE_NONE'
          : tc.scopePrev || 'SCOPE_NONE',
      );
    }
    mainCalls.push({ url, body: init.body });
    const named =
      tc.mainBody && CASES.mainBodies && CASES.mainBodies[tc.mainBody];
    const main = named
      ? JSON.stringify(named)
      : tc.mainBody !== undefined
        ? tc.mainBody
        : '{"DATA":[{"ok":1}]}';
    return Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(main),
    });
  });
  // 기능 스위치(teamplgpt 026 T040) — 케이스에 없으면 켜짐
  window.erxesSettings = {
    messenger: {
      hrBaseUrl: HR_BASE,
      teamLeaderLookup:
        tc.teamLeaderLookup === undefined ? true : tc.teamLeaderLookup,
    },
  };
  setPageStaffId(tc.pageStaffId || 'S-ME');

  const iframe = document.createElement('iframe');
  iframe.src = `${WIDGET_ORIGIN}/messenger`;
  const replies: any[] = [];
  Object.defineProperty(iframe, 'contentWindow', {
    value: { postMessage: (msg: any) => replies.push(msg) },
    configurable: true,
  });
  initHrBridge(iframe);

  const send = async (spec: any, callId: string) => {
    const before = replies.length;
    const event = new MessageEvent('message', {
      data: { type: 'teamplgpt:hr-tool-request', callId, spec },
      origin: WIDGET_ORIGIN,
    });
    Object.defineProperty(event, 'source', { value: iframe.contentWindow });
    window.dispatchEvent(event);
    for (let i = 0; i < 50 && replies.length === before; i++) {
      await new Promise((r) => setTimeout(r, 0));
    }
    return replies[replies.length - 1];
  };
  return { send, decisionCalls, mainCalls };
}

function executedStaffId(mainCalls: { body: string }[]) {
  if (mainCalls.length === 0) return null;
  const params = new URLSearchParams(mainCalls[mainCalls.length - 1].body);
  const values = STAFF_KEYS.filter((k) => params.has(k)).map((k) =>
    params.get(k),
  );
  expect(new Set(values).size).toBe(1);
  return values[0];
}

describe('hrBridge 조직원 판정 (teamplgpt specs/025·026)', () => {
  const table: [string, string, any][] = CASES.cases.map((c: any) => [
    c.id,
    c.title,
    c,
  ]);
  it.each(table)('%s %s', async (_id, _title, tc) => {
    const { send, decisionCalls, mainCalls } = setup(tc);
    let reply: any;
    for (let i = 0; i < (tc.repeat || 1); i++) {
      reply = await send(JSON.parse(JSON.stringify(tc.request)), `c${i}`);
    }
    expect(reply).toBeDefined();
    expect(reply.ok).toBe(tc.expect.ok);
    if (tc.expect.body !== undefined) expect(reply.body).toBe(tc.expect.body);
    expect(decisionCalls).toHaveLength(tc.expect.decisionCalls);
    // 판정 요청 본문은 브리지가 만든 값뿐(025 FR-016, 026 D10)
    for (const c of decisionCalls) {
      if (c.kind === 'manager' || c.kind === 'members') expect(c.body).toBe('');
      if (c.kind === 'menu')
        expect(['menuKind=menu01', 'menuKind=menu02']).toContain(
          String(c.body),
        );
      if (c.kind === 'scope') {
        expect(String(c.body)).toMatch(
          /^searchYm=\d{4}-\d{2}&ActiveMenuCd=[0-9A-Za-z-]+$/,
        );
        if (tc.expect.scopeMenuCd)
          expect(String(c.body)).toMatch(
            new RegExp(`&ActiveMenuCd=${tc.expect.scopeMenuCd}$`),
          );
      }
    }
    // 메뉴 보유 확인 전에는 범위 조회를 부르지 않는다(026 D10)
    const firstScope = decisionCalls.findIndex((c) => c.kind === 'scope');
    if (firstScope !== -1)
      expect(
        decisionCalls.slice(0, firstScope).filter((c) => c.kind === 'menu'),
      ).toHaveLength(2);
    expect(executedStaffId(mainCalls)).toBe(tc.expect.executedStaffId);
    if (!tc.expect.ok) expect(String(reply.body)).not.toMatch(/S-[A-Z]/);
    if (tc.expect.replyBody !== undefined)
      expect(JSON.parse(reply.body)).toEqual(tc.expect.replyBody);
  });

  // teamplgpt specs/025 보안 리뷰 M-1·L-2 — teamplgpt 브리지 테스트와 같은 규칙
  const td01 = () =>
    JSON.parse(JSON.stringify(CASES.cases.find((c: any) => c.id === 'TD-01')));

  it('조직원 응답에서 내부 ID·사번 칸을 지운다(값이 같은 대상일 때)', async () => {
    const tc = {
      ...td01(),
      mainBody: JSON.stringify({
        DATA: [
          {
            STAFF_ID: 'S-KIM',
            staffNo: '20070133',
            workStaffId: 'S-LEADER',
            remDd: '12',
            nested: { preStaffId: 'x' },
          },
        ],
      }),
    };
    const { send } = setup(tc);
    const reply = await send(tc.request, 'm1');
    expect(reply.ok).toBe(true);
    expect(reply.body).not.toMatch(/S-KIM|20070133|S-LEADER|staff/i);
    expect(JSON.parse(reply.body)).toEqual({
      DATA: [{ remDd: '12', nested: {} }],
    });
  });

  it('응답 행의 내부 ID가 판정한 대상과 다르면 거절한다', async () => {
    const tc = {
      ...td01(),
      mainBody: JSON.stringify({ DATA: [{ staffId: 'S-OTHER', remDd: '12' }] }),
    };
    const { send } = setup(tc);
    const reply = await send(tc.request, 'm2');
    expect(reply).toEqual(
      expect.objectContaining({
        ok: false,
        body: 'bridge: team member denied',
      }),
    );
  });

  it('JSON이 아닌 응답(세션 만료 HTML)은 그대로 돌려준다', async () => {
    const tc = { ...td01(), mainBody: '<html>login</html>' };
    const { send } = setup(tc);
    const reply = await send(tc.request, 'm3');
    expect(reply.body).toBe('<html>login</html>');
  });

  it('본인 조회 응답은 바꾸지 않는다(회귀 없음)', async () => {
    const base = CASES.cases.find((c: any) => c.id === 'TD-16');
    const tc = {
      ...base,
      mainBody: '{"DATA":[{"staffId":"S-ME","remDd":"9"}]}',
    };
    const { send } = setup(tc);
    const reply = await send(JSON.parse(JSON.stringify(tc.request)), 'm4');
    expect(reply.body).toBe('{"DATA":[{"staffId":"S-ME","remDd":"9"}]}');
  });
});

// teamplgpt 코드 리뷰 026 M-2 — 경로 표가 teamplgpt 서버(_shared/teamMember.js)와 같은지. teamplgpt가 옆에 없으면 건너뜀
describe('TEAM_ROUTES 세 곳 동기화 (teamplgpt specs/026)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const fs = require('fs');
  const SERVER =
    '/Users/shin-yeji/teamplgpt/server/storage/plugins/agent-skills/_shared/teamMember.js';
  const run = fs.existsSync(SERVER) ? it : it.skip;
  run('(경로, cmd, 항목) 쌍이 서버 표와 같다', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { TEAM_ROUTES } = require('../hrBridge');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { TEAM_MEMBER_ROUTES } = require(SERVER);
    const flat = (rs: any[]) =>
      rs
        .flatMap((r) =>
          (r.items || [r.item]).map((i: string) => `${r.path}|${r.cmd}|${i}`),
        )
        .sort();
    expect(flat(TEAM_ROUTES)).toEqual(flat(TEAM_MEMBER_ROUTES));
  });
});
