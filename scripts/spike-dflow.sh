#!/usr/bin/env bash
# Go/no-go spike for Forecaster Passport. Run on a machine that can reach DFlow (WSL is fine).
# Read-only: makes GET requests and writes JSON to a temp dir. Spends nothing, signs nothing.
#
#   bash scripts/spike-dflow.sh
#
# Paste the full output back. Field names below come from DFlow docs and are UNVERIFIED
# until this runs; if a jq filter returns nothing, the script prints the raw keys to help.
set -uo pipefail

META="${DFLOW_META:-https://dev-prediction-markets-api.dflow.net}"
OUT="$(mktemp -d)"
NOW="$(date +%s)"
WINDOW=$((48 * 3600))

echo "== toolchain"
for c in solana anchor cargo rustc node pnpm jq curl; do
  if command -v "$c" >/dev/null 2>&1; then
    printf '%-8s %s\n' "$c" "$("$c" --version 2>&1 | head -1)"
  else
    printf '%-8s MISSING\n' "$c"
  fi
done

echo
echo "== DFlow reachable? ($META)"
if ! curl -fsS --max-time 30 "$META/api/v1/markets?status=active&limit=200" -o "$OUT/active.json"; then
  echo "FAILED to fetch active markets. Paste this line back."; exit 1
fi
echo "bytes: $(wc -c <"$OUT/active.json")"

# The list may be a bare array or wrapped in {"markets": [...]}.
ARR='(if type=="array" then . else (.markets // []) end)'

echo
echo "== top-level keys of one market (shape check)"
jq -r "$ARR | .[0] | keys | join(\", \")" "$OUT/active.json" 2>/dev/null || echo "could not parse"

echo
echo "== active markets: total / closing within 48h / closing within 48h with YES price 5-95%"
jq -r --argjson now "$NOW" --argjson w "$WINDOW" "
  $ARR
  | map(select((.closeTime|tonumber) > \$now and (.closeTime|tonumber) < (\$now + \$w)))
  as \$soon
  | (\$soon | map(select(
        ((.yesBid|tonumber) + (.yesAsk|tonumber)) / 2 >= 0.05 and
        ((.yesBid|tonumber) + (.yesAsk|tonumber)) / 2 <= 0.95)) | length) as \$usable
  | \"total=\(length)  closing48h=\(\$soon|length)  usable=\(\$usable)\"
" "$OUT/active.json" 2>/dev/null || echo "jq filter failed: price fields may be cents or named differently"

echo
echo "== five soonest-closing markets (ticker, yesBid, yesAsk, closeTime)"
jq -r --argjson now "$NOW" "
  $ARR | map(select((.closeTime|tonumber) > \$now)) | sort_by(.closeTime|tonumber) | .[:5][]
  | [.ticker // .title // \"?\", .yesBid, .yesAsk, .closeTime] | @tsv
" "$OUT/active.json" 2>/dev/null || true

echo
echo "== resolved markets: does 'result' show a clean yes/no?"
if curl -fsS --max-time 30 "$META/api/v1/markets?status=determined&limit=200" -o "$OUT/determined.json"; then
  jq -r "$ARR | group_by(.result) | map(\"result='\(.[0].result)' count=\(length)\") | .[]" \
    "$OUT/determined.json" 2>/dev/null || echo "could not parse determined markets"
else
  echo "FAILED to fetch determined markets"
fi

echo
echo "== fallback: Kalshi public data (no key). Same markets DFlow tokenizes"
KALSHI="${KALSHI_BASE:-https://external-api.kalshi.com/trade-api/v2}"
MAXTS=$((NOW + WINDOW))
if curl -fsS --max-time 30 "$KALSHI/markets?status=open&min_close_ts=$NOW&max_close_ts=$MAXTS&limit=1000" -o "$OUT/kalshi.json"; then
  echo "open markets closing within 48h: $(jq '.markets | length' "$OUT/kalshi.json" 2>/dev/null)"
  echo "keys of one market:"
  jq -r '.markets[0] | keys | join(", ")' "$OUT/kalshi.json" 2>/dev/null || echo "could not parse"
else
  echo "Kalshi fetch FAILED (try KALSHI_BASE=https://api.elections.kalshi.com/trade-api/v2)"
fi

echo
echo "GO if: closing48h with usable price >= 10, result is clearly yes/no, and anchor builds hello-world."
echo "Raw files kept in $OUT"
