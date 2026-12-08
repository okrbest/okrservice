# Contract: `widgetsTicketList` (inbox-api 위젯 서브그래프)

```graphql
widgetsTicketList(
  customerId: String!
  includeCompanyTickets: Boolean
  companyName: String   # 추가 — 위젯이 열린 사이트의 회사 이름. 회사 없으면 "" (선택 인자)
): [Ticket]
```

| includeCompanyTickets | companyName | tickets로 넘기는 companyIds | 회사 티켓 |
|---|---|---|---|
| false | — | 없음 | 내 티켓만(변경 없음) |
| true | 없음(undefined/null) | 없음 | 예전처럼 고객 회사 전부(예전 위젯 호환) |
| true | "" | `[]` | 없음(내 티켓만) |
| true | 있는 회사 이름 | `[그 회사]` | 그 회사 공개 티켓만 |
| true | 없는 이름·찾기 실패 | `[]` | 없음 |

tickets RPC `widgets.ticketList.find` data에 `companyIds?: string[]` 추가 — 배열이면 그것만 사용.
