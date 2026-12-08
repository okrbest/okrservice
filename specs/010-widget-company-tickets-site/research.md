# Research: 위젯 회사 티켓 사이트 회사

## R1. 어느 처리가 실제로 쓰이나

- tickets-api에 위젯 목록 처리가 3번 등록돼 있다(`tickets:widgets.ticketList.find` 2번, `widgets.ticketList.find` 1번). HTTP RPC는 같은 경로(`/rpc/widgets.ticketList.find`)라 먼저 등록된 처리가 응답한다.
- **Decision**: 3곳 모두 같은 공통 함수로 바꾼다. 어느 처리가 응답해도 같은 결과.

## R2. 예전 위젯 호환

- **Decision**: `companyName`이 undefined/null이면 inbox가 `companyIds`를 넘기지 않음 → tickets는 예전 동작. 새 위젯은 회사가 없으면 빈 문자열을 보내 `companyIds: []`(회사 티켓 없음).

## R3. 회사 찾기

- **Decision**: specs/009의 `resolveWidgetTicketCompanyIds` 재사용(이름 그대로 `companies.findOne`, 실패·없음 → `[]`).

## R4. 코드 리뷰 반영(2026-12-08)

- **HIGH 반영**: 사이트 회사 이름은 브라우저가 보내는 값이라, 고객에게 연결되지 않은 회사 이름을 넣어 그 회사 공개 티켓을 볼 수 있었다 → 사이트 회사 중 **고객에게 연결된 회사만** 쓴다(접속 때 사이트 회사는 연결되므로 정상 사용은 그대로).
- **후속(범위 밖)**: "새 탭에서 보기" 링크 권한(`ticketViewRpc.ts` `canCustomerViewTicket`)은 아직 고객에게 연결된 회사 전부를 본다. 티켓 번호를 아는 경우 잘못 연결된 회사 티켓을 새 탭으로 볼 수 있다 → 잘못 쌓인 고객↔회사 연결 정리로 줄이고, 필요하면 별도 작업.
- **의도된 호환**: 회사 이름 인자를 안 보내는 예전 위젯은 예전 동작 — 새 위젯 배포·캐시 만료 전까지는 예전처럼 보인다.
