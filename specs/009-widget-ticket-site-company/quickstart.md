# Quickstart: 위젯 티켓 사이트 회사 1개 검증

## 준비

- 로컬 pm2: core, gateway, inbox-api, tickets-api, widgets 실행 중.
- 회사가 2개 이상 연결된 테스트 고객이 있는 메신저 연동(로컬 DB).

## 자동 테스트

```bash
cd widgets
# inbox-api 회사 결정 함수
npx jest --config '{"rootDir":"../packages/plugin-inbox-api","testEnvironment":"node","transform":{"^.+\\.tsx?$":["<rootDir>/../../widgets/node_modules/ts-jest",{"tsconfig":{"esModuleInterop":true,"target":"es2019"},"diagnostics":false}]},"testMatch":["<rootDir>/test/*.test.ts"]}'
# 위젯 티켓 테스트
npx jest client/messenger/components/ticket
```

기대: 모두 통과.

## 실동작 (로컬 API 호출)

1. 위젯 접수와 같은 `widgetTicketCreated` 요청을 로컬 gateway(127.0.0.1:4000)로 보낸다.
   - (a) `companyName` = 고객에 연결된 회사 중 하나 → 티켓 회사 = 그 1개
   - (b) `companyName` 없음 → 티켓 회사 0개 (고객 회사가 여러 개여도)
   - (c) `companyName` = 없는 이름 → 티켓 회사 0개, 회사 수 변화 없음
2. 각 티켓의 회사 연결을 DB(conformities ticket↔company)로 확인한다.
3. 위젯 화면에서 실제로 접수해 (a)와 같은 결과인지 확인한다(가능하면).

## 정리

- 로컬 테스트로 만든 티켓은 사용자 테스트 데이터와 구분해 기록만 남긴다(되돌리지 않음).
