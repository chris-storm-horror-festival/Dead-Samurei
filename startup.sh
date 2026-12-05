#!/bin/sh
if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8080/low-building-studio.html; then
  exit 0
fi
cd /workspace
node studio-server.mjs >/tmp/studio-server.log 2>&1 &
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf -o /dev/null --max-time 1 http://127.0.0.1:8080/low-building-studio.html; then
    exit 0
  fi
  sleep 0.3
done
exit 1
