# Research: 위젯 티켓 사이트 회사 1개

## R1. 회사를 어떻게 찾나

- **Decision**: core `companies.findOne` RPC에 `{ name }`만 넘긴다(core `findCompany`: `names`/`primaryName`에 이름이 있는 삭제 안 된 회사).
- **Rationale**: 위젯 접속(`widgetsMessengerConnect`)도 같은 RPC로 회사를 찾고 없으면 만든다. 같은 기준이어야 접속 때 연결된 회사와 접수 때 회사가 일치한다.
- **확인(코드 리뷰 지적 반영)**: 접속은 `companyData` 전체로 찾아 `companyPrimaryName`·email·phone도 본다. 운영(2026-12-08) 확인 결과 5240 사이트들이 만든 회사에는 이름만 있고 이메일·추가 필드가 없다 → 사이트는 `name`만 넘긴다. 그래서 이름만으로 찾아도 접속 때와 같은 회사가 나온다. 사이트가 다른 필드를 넘기기 시작하면 `companyData` 전체를 보내도록 바꿔야 한다.
- **Alternatives**: 접속 응답에 companyId를 돌려받아 위젯이 보관 → 접속 API·위젯 상태까지 바꿔야 해서 범위가 커짐. 제외.

## R2. "고객 회사 전부 자동 채우기"를 어떻게 끄나

- **Decision**: inbox-api가 `companyIds`를 항상 넣어 보낸다(못 찾으면 `[]`).
- **Rationale**: tickets `itemsAdd`는 `!doc.companyIds`일 때만 자동 채우기를 한다. 빈 배열은 truthy라 자동 채우기가 돌지 않고, 회사 연결도 만들지 않는다. tickets-api는 고치지 않아도 된다.
- **Alternatives**: tickets-api의 `widgets.createTicket`에서 자동 채우기를 끔 → 서비스 하나 더 배포해야 함. 제외.

## R3. 회사 이름 정리

- **Decision**: 이름은 사이트가 넘긴 그대로 쓰고, 공백뿐이거나 비어 있으면 "이름 없음".
- **Rationale**: 접속 때도 그대로 찾고(만들고) 있어서, 다듬으면 오히려 다른 이름이 된다.

## R4. 실패 처리

- **Decision**: 회사 찾기 RPC 실패는 로그만 남기고 `companyIds: []`로 접수 진행.
- **Rationale**: FR-005(접수가 막히지 않음), 사용자 결정 A(모르면 안 붙임).

## R5. 배포 순서

- **Decision**: 위젯·inbox-api 동시 배포. 새 인자는 선택 값이라 서버가 먼저 나가도 예전 위젯 접수는 성공(회사만 비어 있음). 위젯이 먼저 나가면 서버가 모르는 인자로 접수 실패 → 서버가 먼저이거나 동시여야 한다.
