# 위젯 티켓에는 접수한 사이트의 회사 1개만 붙이기 — 설계 (짧은 설계)

## 왜

위젯으로 접수한 티켓에 그 고객에게 연결된 회사가 **전부** 붙는다
(`plugin-tickets-api/src/graphql/resolvers/mutations/utils.ts` 93–127, `companyIds`가 없으면 고객의 회사 연결을 모두 모아 붙임).

5240은 여러 고객사의 "어드민" 계정이 같은 이메일(예: kty@5240.cloud)을 쓰는 경우가 있고, 위젯은 이메일로 고객을 찾는다.
그래서 다른 사람이 다른 고객사 화면에서 위젯을 열 때마다 그 회사가 한 고객에게 쌓이고, 그 뒤 접수한 티켓에 엉뚱한 회사가 줄줄이 붙었다
(운영 2026-12-08 티켓 20261208-0003: 회사 8개).

## 목표

- 위젯 티켓에는 **접수한 그 순간 위젯이 열린 5240 사이트가 넘겨준 회사(`companyData.name`) 1개만** 붙인다.
- 사이트가 회사 이름을 넘기지 않았거나, 그 이름의 회사를 찾지 못하면 **회사를 붙이지 않는다**(사용자 결정 A).

## 하지 않는 것

- 고객↔회사 연결(위젯 접속 때 쌓이는 것)은 그대로 둔다.
- 이미 만들어진 티켓의 회사는 고치지 않는다.
- 직원이 관리자 화면에서 만드는 티켓, 위젯이 아닌 경로의 자동 채우기는 바꾸지 않는다.
- 접수 때 회사를 새로 만들지 않는다(없는 이름이면 붙이지 않음 — 접속 때 이미 만들어진다).

## 방법 비교

| 방법 | 내용 | 판단 |
|---|---|---|
| **1. 위젯이 접수 요청에 회사 이름을 함께 보냄 (선택)** | 위젯이 `connection.setting.companyData.name`을 `widgetTicketCreated`에 넣고, 서버가 접속 때와 같은 `companies.findOne`으로 찾아 `companyIds`를 `[그 회사]` 또는 `[]`로 정한다 | 접수한 사이트가 정확함. 탭 여러 개여도 안 섞임. 위젯·서버 같이 배포 필요 |
| 2. 서버가 마지막 접속 회사를 기억 | 접속 때 고객별 마지막 회사를 저장, 접수 때 사용 | 위젯 수정 없음. 하지만 마지막에 연 사이트가 붙고, 계정 공유 시 여전히 틀림. 저장소 추가 필요 — 제외 |

사용자가 1번을 골랐다.

## 설계

1. **위젯** (`widgets/client/messenger/graphql/mutations.ts`, `containers/ticket/TicketSubmitForm.tsx`)
   - `widgetTicketCreated`에 `companyName: String` 변수 추가.
   - 접수할 때 `connection.setting?.companyData?.name`(앞뒤 공백 제거, 없으면 보내지 않음)을 넣는다.
2. **서버 입력 정의** (`plugin-inbox-api/src/graphql/widgetTypeDefs.ts`)
   - `widgetTicketCreated(... companyName: String)` 추가(선택 값 — 예전 위젯과 호환).
3. **서버 접수 처리** (`plugin-inbox-api/src/graphql/resolvers/widgetMutations.ts` `widgetTicketCreated`)
   - `companyName`을 doc에서 빼고, 작은 함수(새 파일)로 회사 1개를 찾는다:
     이름이 있으면 core `companies.findOne`({ name })으로 찾고, 있으면 `companyIds: [id]`, 없거나 실패하면 `companyIds: []`.
   - `companyIds`를 **항상** 넣어 보낸다(빈 배열이어도) → tickets의 "고객 회사 전부 자동 채우기"가 돌지 않는다.
   - 회사 찾기 실패로 접수 자체가 막히지 않는다(오류는 로그만 남기고 `[]`).

## 배포 주의

- 위젯과 inbox-api를 **같이** 배포한다. 서버만 먼저 나가면 예전 위젯(회사 이름 안 보냄)의 접수는 모두 회사 없음이 된다.
- 위젯만 먼저 나가면 서버가 모르는 변수라 접수가 실패할 수 있다 → 서버 먼저 또는 동시에.

## 구현자에게 맡기는 것

- 회사 찾기 함수 이름·파일 위치, 테스트 방식(inbox-api 테스트는 widgets jest로 실행하는 기존 방식).
