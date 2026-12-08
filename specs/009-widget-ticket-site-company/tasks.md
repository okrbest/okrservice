# Tasks: 위젯 티켓에는 접수한 사이트의 회사 1개만 붙이기

**Input**: `specs/009-widget-ticket-site-company/` (spec.md, plan.md, research.md, data-model.md, contracts/, quickstart.md)
**Tests**: 포함 — 사용자 규칙상 TDD(테스트 먼저).

## Phase 1: Setup

- 없음(기존 테스트 실행 방식 사용: quickstart.md).

## Phase 2: Foundational

- [X] T001 inbox-api 회사 결정 함수 테스트 작성(RED): 이름 있음+회사 있음 → `[id]`, 회사 없음 → `[]`, 이름 없음/공백 → RPC 호출 없이 `[]`, RPC 실패 → `[]`, 이름은 그대로(`{ name }`) 조회 — packages/plugin-inbox-api/test/widgetTicketCompany.test.ts
- [X] T002 회사 결정 함수 구현(GREEN) `resolveWidgetTicketCompanyIds(sendCoreMessage, subdomain, companyName)` — packages/plugin-inbox-api/src/widgetTicketCompany.ts

## Phase 3: User Story 1 + 2 — 접수한 사이트 회사만(없으면 안 붙임) (P1/P2)

**Goal**: 위젯 티켓에 사이트 회사 0~1개만 붙는다. 두 스토리는 같은 경로(회사 결정 함수 결과)라 함께 구현한다.
**Independent Test**: quickstart.md 실동작 (a)(b)(c).

- [X] T003 [US1] `widgetTicketCreated`에 `companyName: String` 인자 추가 — packages/plugin-inbox-api/src/graphql/widgetTypeDefs.ts
- [X] T004 [US1] `ITicketWidget.companyName` 추가, `widgetTicketCreated`에서 companyName을 doc에서 빼고 `companyIds`를 회사 결정 함수 결과로 항상 넣어 tickets로 전달 — packages/plugin-inbox-api/src/graphql/resolvers/widgetMutations.ts
- [X] T005 [P] [US1] `TICKET_ADD`에 `$companyName: String` 변수·인자 추가 — widgets/client/messenger/graphql/mutations.ts
- [X] T006 [US1] 접수할 때 `connection.setting?.companyData?.name`을 `companyName`으로 전달(문자열이 아니면 보내지 않음) — widgets/client/messenger/containers/ticket/TicketSubmitForm.tsx

## Phase 4: Polish & 검증

- [X] T007 inbox-api·위젯 티켓 테스트 전체 실행, 타입 오류 새로 생기지 않았는지 확인(기존 오류와 비교)
- [X] T008 로컬 실동작: quickstart (a)(b)(c) 요청 → 티켓 회사 연결을 DB로 확인
- [X] T009 코드 리뷰(code-reviewer) 후 CRITICAL/HIGH 반영

## Dependencies

- T001 → T002 → T004. T003·T005는 독립. T006은 T005 뒤. T007~T009는 전부 뒤.
- MVP = 전체(작은 기능, 스토리 1·2가 같은 경로).

## Parallel

- T003, T005는 서로 다른 파일 — 동시에 가능.
