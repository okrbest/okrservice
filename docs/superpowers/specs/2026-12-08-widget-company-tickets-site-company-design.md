# 위젯 "회사 티켓"은 지금 열린 사이트의 회사 티켓만 — 설계 (짧은 설계)

## 왜

위젯의 "회사 티켓"(회사 동료 공개 티켓)은 **고객에게 연결된 회사 전부**의 공개 티켓을 보여 준다
(`plugin-tickets-api/src/messageBroker.ts` `widgets.ticketList.find` 처리, `includeCompanyTickets`).

고객↔회사 연결은 위젯을 열 때마다 쌓이기만 한다. 5240 관리자 화면 접속이 실제 고객 기록에 섞이거나(이규정↔심퍼티쿠시),
사이트가 회사 이름을 바꿔 넘기면(히타치↔OH채널) 엉뚱한 회사가 연결되고, 그 회사의 공개 티켓이 그 고객 위젯에 보인다.
**다른 고객사 티켓 내용이 보이는 정보 노출**이다.

## 목표

- "회사 티켓"은 **위젯이 열린 사이트가 넘긴 회사(`companyData.name`)** 의 공개 티켓만 보여 준다.
- 사이트가 회사 이름을 넘기지 않거나 그 회사를 찾지 못하면 회사 티켓은 보이지 않는다(내 티켓만).
- 회사 찾기는 티켓 접수 때와 같은 함수(`resolveWidgetTicketCompanyIds`, specs/009)를 쓴다.

## 하지 않는 것

- 고객↔회사 연결을 바꾸거나 지우지 않는다(정리는 별도 운영 작업).
- "내 티켓"(본인이 낸 티켓) 목록은 그대로.
- 공개/비공개 규칙, 새 탭 티켓 화면 권한 규칙은 그대로(목록에서 안 보이면 새 탭 링크도 생기지 않는다).
- 위젯이 아닌 경로(고객 포털 등)는 그대로.

## 방법 비교

| 방법 | 내용 | 판단 |
|---|---|---|
| **1. 위젯이 목록 요청에 회사 이름을 보냄 (선택)** | 티켓 접수와 같은 방식. inbox-api가 이름 → 회사 1개로 바꿔 `companyIds`로 tickets에 넘기고, tickets는 `companyIds`가 오면 고객 회사 대신 그것만 쓴다 | 접수 규칙과 일치. 탭·사이트별로 정확 |
| 2. 고객 회사 연결을 마지막 회사 하나로 덮어씀 | 접속 때 연결 교체 | 여러 사이트를 쓰는 사람은 마지막 사이트 회사만 남음. 데이터를 지움 — 제외 |

## 설계

1. **위젯**: `widgetsTicketList` 조회에 `companyName` 변수 추가(접수 때와 같은 `connection.setting.companyData.name`).
   사이트가 회사를 안 넘기면 **빈 문자열**을 보낸다 — "새 위젯인데 회사 없음"(회사 티켓 안 보임)과 "예전 위젯"(인자 없음)을 서버가 구분하게.
2. **inbox-api**: `widgetsTicketList(customerId, includeCompanyTickets, companyName)` — `includeCompanyTickets`이면 `resolveWidgetTicketCompanyIds`로 `companyIds`를 정해 tickets에 넘긴다.
3. **tickets-api**: 위젯 목록 처리 3곳(같은 이름으로 중복 등록된 처리 포함)이 공통 함수로 회사를 정한다 —
   `companyIds`가 넘어오면 그것만, 안 넘어오면 예전처럼 고객 회사(다른 호출 경로 호환).
4. 디버그 `console.log`는 건드리지 않는다(최소 범위).

## 배포 주의

- 위젯이 먼저 나가면 서버가 모르는 인자로 목록 조회가 실패한다 → inbox-api·tickets-api(gateway) 먼저, 위젯은 다음.
- 서버만 먼저 나가면 예전 위젯은 `companyName`을 안 보내 → `companyIds` 없음 → 예전 동작(고객 회사 전부) 유지.
  inbox-api는 `includeCompanyTickets`이고 `companyName`이 **아예 없으면**(undefined/null) companyIds를 넘기지 않고,
  빈 문자열이면 `companyIds: []`(회사 티켓 없음)를 넘긴다.

## 구현자에게 맡기는 것

- 공통 함수 이름·위치, 테스트 구성.
