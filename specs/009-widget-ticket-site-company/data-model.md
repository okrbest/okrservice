# Data Model: 위젯 티켓 사이트 회사 1개

저장 구조 변경 없음.

| 대상 | 변경 |
|---|---|
| 위젯 접수 요청(`widgetTicketCreated` 입력) | `companyName?: string` 추가(저장하지 않음, 회사 찾기에만 사용) |
| 티켓의 회사 연결(conformity ticket↔company) | 기존 생성 경로 그대로. 위젯 티켓은 0개 또는 1개 |
| 고객↔회사 연결 | 변경 없음 |

규칙
- `companyName`이 비어 있거나 공백뿐 → 회사 없음.
- 이름으로 찾은 회사가 있으면 `companyIds = [그 회사 _id]`, 아니면 `[]`.
- 접수 중 회사 생성 없음.
