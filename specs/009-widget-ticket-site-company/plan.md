# Implementation Plan: 위젯 티켓에는 접수한 사이트의 회사 1개만 붙이기

**Branch**: `feature/skill-modify-hrchat-merge` (스펙 디렉터리 `009-widget-ticket-site-company`) | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)
**Input**: Feature specification from `specs/009-widget-ticket-site-company/spec.md`
**Design**: [docs/superpowers/specs/2026-12-08-widget-ticket-site-company-design.md](../../docs/superpowers/specs/2026-12-08-widget-ticket-site-company-design.md)

## Summary

위젯 티켓 접수 요청(`widgetTicketCreated`)에 사이트가 넘겨준 회사 이름(`companyName`)을 더하고,
inbox-api가 그 이름으로 회사 1개를 찾아 `companyIds`를 `[회사]` 또는 `[]`로 **항상** 정해 tickets로 넘긴다.
`companyIds`가 있으면 tickets `itemsAdd`의 "고객 회사 전부 자동 채우기"(`!doc.companyIds` 조건)가 돌지 않는다.

## Technical Context

**Language/Version**: TypeScript (widgets: React 18 + Apollo Client, inbox-api: Node 18 + Apollo subgraph)
**Primary Dependencies**: @apollo/client(위젯), erxes 메시지 브로커 `sendCoreMessage`(inbox-api)
**Storage**: MongoDB — 변경 없음(티켓의 회사 연결은 기존 conformity 생성 경로 그대로)
**Testing**: widgets jest(ts-jest). inbox-api 테스트도 widgets jest로 실행(기존 `widgetCompanyLink.test.ts` 방식)
**Target Platform**: 위젯(브라우저 iframe), inbox-api(도커 서비스)
**Project Type**: 모노레포 웹 서비스(위젯 프론트 + 플러그인 API)
**Performance Goals**: 접수 1건당 core RPC 1회(회사 찾기) 추가 — 접속 때와 같은 조회, 회사명 인덱스 조회 수준
**Constraints**: 회사 찾기 실패가 접수를 막으면 안 됨. 접수 중 회사 생성 금지. 위젯·inbox-api 동시 배포
**Scale/Scope**: 파일 4개 수정 + 새 파일 1개(회사 찾기 함수) + 테스트 1개

## Constitution Check

| 원칙 | 판단 |
|---|---|
| I. 최소 범위 | 위젯 티켓 회사만 바꿈. 고객↔회사 연결·직원 티켓·기존 티켓 불변. ✅ |
| II. 스펙 비례 | API 입력값 변경·다중 파일 → spec-kit 경로. ✅ |
| III. 실동작 검증 | 로컬에서 위젯 접수 → 티켓 회사 확인(quickstart). ✅ 계획 |
| IV. 성능 회귀 금지 | 새 쿼리/리스너 없음. 서버 RPC 1회 추가뿐, 위젯 fetch 추가 없음. ✅ |
| V. 커밋 규칙 | `fix(messenger): …` 한국어. ✅ |
| 백엔드 gateway 영향 | 서브그래프 인자 추가만(선택 값). gateway는 기동 시 합성 — pathRewrite 무관. ✅ |

게이트 위반 없음.

## Project Structure

### Documentation (this feature)

```text
specs/009-widget-ticket-site-company/
├── spec.md
├── plan.md              # 이 파일
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── widgetTicketCreated.md
└── checklists/requirements.md
```

### Source Code (repository root)

```text
widgets/client/messenger/
├── graphql/mutations.ts                       # TICKET_ADD에 $companyName 추가
└── containers/ticket/TicketSubmitForm.tsx     # connection.setting.companyData.name 전달

packages/plugin-inbox-api/
├── src/graphql/widgetTypeDefs.ts              # widgetTicketCreated(companyName: String)
├── src/graphql/resolvers/widgetMutations.ts   # ITicketWidget.companyName, companyIds 결정
├── src/widgetTicketCompany.ts                 # 새 파일: 이름 → companyIds([id] | [])
└── test/widgetTicketCompany.test.ts           # 새 테스트
```

**Structure Decision**: 회사 결정 로직은 `widgetCompanyLink.ts`처럼 작은 파일로 빼서 `sendCoreMessage`를 주입받아 테스트한다.

## Complexity Tracking

해당 없음.
