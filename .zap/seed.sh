#!/usr/bin/env bash
# Gives the DAST scan something to look at: an account with a public
# recipe and a shopping list item. Prints the account's cookies as one
# Cookie header value, which ZAP sends with every request so the scan
# covers the signed-in app (ZAP_AUTH_HEADER_VALUE).
#
# Usage: .zap/seed.sh http://localhost:3000
set -euo pipefail
base="${1:-http://localhost:3000}"
jar="$(mktemp)"
trap 'rm -f "$jar"' EXIT

call() {
  local method="$1" path="$2" body="$3"
  curl -fsS -X "$method" "$base$path" \
    -H 'content-type: application/json' -H "origin: $base" \
    -b "$jar" -c "$jar" --data "$body" >/dev/null
}

call POST /api/auth/sign-up/email \
  '{"name":"Scan","email":"scan@example.com","password":"correct horse battery"}'
call POST /api/recipes '{
  "title": "Weeknight dal",
  "servings": 2,
  "visibility": "public",
  "ingredients": ["200 g red lentils", "1 onion, chopped", "2 cloves garlic"],
  "steps": ["Fry the onion and garlic.", "Add the lentils and 600 ml water; simmer for 25 minutes."]
}'
call POST /api/lists/ongoing/items '{"items":["2 x milk"]}'

# Netscape cookie jar: name and value are the last two columns.
awk -F'\t' 'NF >= 7 { printf "%s%s=%s", sep, $6, $7; sep = "; " }' "$jar"
