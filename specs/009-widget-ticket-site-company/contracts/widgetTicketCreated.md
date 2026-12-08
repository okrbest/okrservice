# Contract: `widgetTicketCreated` (inbox-api 위젯 서브그래프)

## 입력 (변경)

```graphql
widgetTicketCreated(
  name: String!
  description: String
  attachments: [AttachmentInput]
  stageId: String!
  type: String!
  customerIds: [String!]!
  visibility: String
  companyName: String   # 추가 — 위젯이 열린 사이트가 넘긴 회사 이름(선택)
): Ticket
```

## 동작

| companyName | 그 이름의 회사 | tickets로 넘기는 companyIds | 결과 |
|---|---|---|---|
| 있음 | 있음 | `[회사 _id]` | 티켓에 그 회사 1개 |
| 있음 | 없음 | `[]` | 회사 없음, 회사 생성 안 함 |
| 없음/빈 값/공백 | — | `[]` | 회사 없음 |
| 있음 | 찾기 실패(RPC 오류) | `[]` | 회사 없음, 접수는 성공 |

- `companyName`은 tickets로 넘기는 doc에서 뺀다(티켓에 저장하지 않음).
- 응답 형식 변경 없음.

## 호환

- 선택 인자라 예전 위젯(인자 없음)도 접수 성공 — 단 회사는 붙지 않는다.
