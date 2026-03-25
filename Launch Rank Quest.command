#!/bin/zsh

cd "/Users/nfurnal/Documents/SEO apps"

PORT=4173
URL="http://localhost:${PORT}"

osascript -e "tell application \"Terminal\" to do script \"cd '/Users/nfurnal/Documents/SEO apps' && ./start_rank_quest.sh\""

sleep 1
open "${URL}"
