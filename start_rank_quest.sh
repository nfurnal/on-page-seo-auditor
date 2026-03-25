#!/bin/zsh

set -e

cd "/Users/nfurnal/Documents/SEO apps"

PORT=4173
URL="http://localhost:${PORT}"

echo "Starting AEO Tracker at ${URL}"
echo "Press Control+C in this window when you want to stop the server."
echo "Tip: set OPENAI_API_KEY before launching if you want backend-powered AI generation."

python3 ./server.py
