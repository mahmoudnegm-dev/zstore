#!/usr/bin/env bash
# Runs the API test-suite against a throw-away database (DB_NAME=zstore_test) using the DB_* env vars.
set -e
export DB_NAME=zstore_test PORT=${PORT:-3199} ZSTORE_ADMIN_PASSWORD=Test12345
node -e "const m=require('mysql2/promise');(async()=>{const c=await m.createConnection({host:process.env.DB_HOST||'127.0.0.1',port:+(process.env.DB_PORT||3306),user:process.env.DB_USER||'root',password:process.env.DB_PASSWORD||''});await c.query('DROP DATABASE IF EXISTS zstore_test');await c.end()})()"
node server/server.js > /tmp/zstore-test.log 2>&1 & PID=$!
trap "kill $PID 2>/dev/null" EXIT
for i in $(seq 1 30); do curl -fs localhost:$PORT/api/public/categories >/dev/null && break; sleep 0.5; done
API=http://localhost:$PORT node --test tests/api.test.js
