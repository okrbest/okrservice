# Implementation Plan: 위젯 "회사 티켓"은 지금 열린 사이트의 회사 티켓만

**Branch**: `feature/skill-modify-hrchat-merge` (스펙 `010-widget-company-tickets-site`) | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)
**Design**: [docs/superpowers/specs/2026-12-08-widget-company-tickets-site-company-design.md](../../docs/superpowers/specs/2026-12-08-widget-company-tickets-site-company-design.md)

## Summary

위젯 회사 티켓 목록 요청(`widgetsTicketList`)에 `companyName`을 더한다. inbox-api는 `includeCompanyTickets`이고
`companyName`이 넘어왔으면(빈 문자열 포함) specs/009의 `resolveWidgetTicketCompanyIds`로 `companyIds`(0~1개)를 정해 tickets로 넘긴다.
tickets-api의 위젯 목록 처리 3곳은 새 공통 함수로 회사를 정한다: `companyIds` 배열이 오면 그것만, 아니면 예전처럼 고객 회사.

## Technical Context

**Language/Version**: TypeScript (widgets React + Apollo, inbox-api·tickets-api Node 18)
**Storage**: 변경 없음
**Testing**: widgets jest(ts-jest) — tickets-api·inbox-api 테스트도 같은 방식
**Constraints**: 예전 위젯(인자 없음) 호환, 회사 찾기 실패 시 내 티켓만, 위젯은 서버 뒤에 배포
**Scale/Scope**: 위젯 3파일(쿼리·목록 컨테이너·사이트 회사 함수 공유), inbox 2파일, tickets 2파일(+새 파일), 테스트 2개

## Constitution Check

| 원칙 | 판단 |
|---|---|
| I. 최소 범위 | 회사 결정만 교체. 디버그 로그·중복 처리 정리는 안 함. ✅ |
| II. 스펙 비례 | API 인자 추가·다중 파일 → spec-kit. ✅ |
| III. 실동작 검증 | 로컬 gateway로 목록 조회(회사 있음/빈 값/인자 없음) 비교. ✅ |
| IV. 성능 | 회사 티켓 모드에서 고객 조회 대신 회사 이름 조회 1회 — 같은 수준. 위젯 쿼리 추가 없음(변수만). ✅ |
| V. 커밋 | `fix(messenger): …` ✅ |

## Project Structure

```text
widgets/client/messenger/
├── containers/ticket/siteCompany.ts            # 새: siteCompanyName() 공유(접수·목록)
├── containers/ticket/TicketSubmitForm.tsx      # 로컬 함수 → 공유 함수 사용
├── containers/ticket/TicketListContainer.tsx   # 목록 변수에 companyName(없으면 '')
└── graphql/queries.ts                          # TICKET_LIST에 $companyName

packages/plugin-inbox-api/src/graphql/
├── widgetTypeDefs.ts                           # widgetsTicketList(companyName: String)
└── resolvers/widgetQueries.ts                  # companyIds 결정 후 전달

packages/plugin-tickets-api/
├── src/widgetCompanyTickets.ts                 # 새: 회사 티켓에 쓸 회사 결정
├── src/messageBroker.ts                        # 위젯 목록 처리 3곳에서 사용
└── test/widgetCompanyTickets.test.ts           # 새 테스트
```

## Complexity Tracking

없음.
