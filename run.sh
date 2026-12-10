#!/bin/sh
# jalankan bot, auto-restart kalau crash (cocok untuk Termux / VPS)
cd "$(dirname "$0")" || exit 1
[ -d node_modules ] || npm install
while true; do
  node bot.js
  echo "bot berhenti (kode $?), restart 5 detik…"
  sleep 5
done
