# Quickstart: 위젯 회사 티켓 사이트 회사 검증

## 자동 테스트

```bash
cd widgets
npx jest --config '{"rootDir":"../packages/plugin-tickets-api","testEnvironment":"node","transform":{"^.+\\.tsx?$":["<rootDir>/../../widgets/node_modules/ts-jest",{"tsconfig":{"esModuleInterop":true,"target":"es2019"},"diagnostics":false}]},"testMatch":["<rootDir>/test/widgetCompanyTickets.test.ts"]}'
npx jest client/messenger/components/ticket
```

## 실동작 (로컬 gateway 127.0.0.1:4000)

회사 A·B가 연결된 고객, A·B 각각의 공개 티켓이 있는 상태에서 `widgetsTicketList(includeCompanyTickets: true)`:

- (a) `companyName: "A"` → A 티켓 + 내 티켓, B 티켓 없음
- (b) `companyName: ""` → 내 티켓만
- (c) `companyName` 없음 → 예전처럼 A·B 모두
