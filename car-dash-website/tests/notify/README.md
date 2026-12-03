# Notification routing tests

Runs the real `src/lib/notify` code against a throwaway local Postgres, with Twilio, Gmail and booking chat stubbed (no messages leave the machine).

```bash
# 1. Start a scratch Postgres on port 5433 with a database named ntest
initdb -D /tmp/pgdata -A trust && pg_ctl -D /tmp/pgdata -o "-p 5433 -k /tmp" start && createdb -h /tmp -p 5433 -U postgres ntest
# 2. Bundle and run (from car-dash-website/)
npx esbuild tests/notify/routing.test.ts --bundle --platform=node --format=cjs --outfile=/tmp/notify-test.js \
  --alias:@/lib/prisma=./tests/notify/stubs/prisma.ts --alias:server-only=./tests/notify/stubs/empty.ts \
  --alias:@/lib/customer-sms-history=./tests/notify/stubs/sms.ts --alias:@/lib/owner-email=./tests/notify/stubs/owneremail.ts \
  --alias:@/lib/twilio-sms=./tests/notify/stubs/twilio.ts --alias:@/lib/booking-chat=./tests/notify/stubs/chat.ts \
  --alias:@/lib/booking-reference=./tests/notify/stubs/ref.ts --alias:@/lib/booking-owner-details=./tests/notify/stubs/owner-details.ts \
  --alias:@=./src && node /tmp/notify-test.js
```
