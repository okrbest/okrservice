# Tasks: 위젯 "회사 티켓"은 지금 열린 사이트의 회사 티켓만

**Tests**: 포함(TDD).

## Phase 2: Foundational

- [X] T001 tickets 공통 함수 테스트(RED): companyIds 배열이면 그대로(빈 배열 포함, 고객 조회 안 함), 없으면 customer.companyIds, 그것도 없으면 savedConformity — packages/plugin-tickets-api/test/widgetCompanyTickets.test.ts
- [X] T002 공통 함수 구현(GREEN) `widgetCompanyTicketCompanyIds` — packages/plugin-tickets-api/src/widgetCompanyTickets.ts

## Phase 3: US1+US2 (P1/P2)

- [X] T003 [US1] tickets 위젯 목록 처리 3곳이 data.companyIds를 받아 공통 함수로 회사 결정 — packages/plugin-tickets-api/src/messageBroker.ts
- [X] T004 [P] [US1] `widgetsTicketList`에 `companyName: String` — packages/plugin-inbox-api/src/graphql/widgetTypeDefs.ts
- [X] T005 [US1] inbox 조회: includeCompanyTickets && companyName != null → resolveWidgetTicketCompanyIds → companyIds 전달 — packages/plugin-inbox-api/src/graphql/resolvers/widgetQueries.ts
- [X] T006 [P] [US1] 사이트 회사 함수 공유 파일로 이동, 접수 화면은 그것을 사용 — widgets/client/messenger/containers/ticket/siteCompany.ts, containers/ticket/TicketSubmitForm.tsx
- [X] T007 [US1] TICKET_LIST에 $companyName, 목록 컨테이너가 siteCompanyName() ?? '' 전달 — widgets/client/messenger/graphql/queries.ts, containers/ticket/TicketListContainer.tsx

## Phase 4: 검증

- [X] T008 테스트 전체·타입 확인(기존 오류와 비교)
- [X] T009 로컬 실동작 quickstart (a)(b)(c)
- [X] T010 코드 리뷰 후 CRITICAL/HIGH 반영
