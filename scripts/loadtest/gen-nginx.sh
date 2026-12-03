#!/usr/bin/env sh
# Writes the nginx config of the load balancer for N app replicas.
# Usage: scripts/loadtest/gen-nginx.sh N   (N is 1 to 4)
# It reads loadtest/nginx/nginx.conf.template and writes loadtest/nginx/generated/nginx.conf.
# matrix.sh runs it before it starts the replicas in node-scaling mode.

# Stop on any error or unset variable.
set -eu
# Find the repository root from this file location, so the script works from any folder.
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# Move to the root, because the paths below are relative to it.
cd "$ROOT" || exit 1

# The number of replicas is required. The ":?" form stops with a message if it is missing.
N="${1:?Give the number of app replicas, 1 to 4}"
# Accept only 1 to 4. Anything else, including an empty value or text, stops the script before a bad file is written.
case "$N" in
  1|2|3|4) ;;  # A valid count: go on.
  *) echo "N must be 1 to 4, got '$N'" >&2; exit 1 ;;  # Any other value: stop.
esac

# The template holds one line with the placeholder. The script replaces that line with one line per replica.
TEMPLATE=loadtest/nginx/nginx.conf.template
# The generated config goes into its own folder. It is not committed, so it is listed in .gitignore.
OUT_DIR=loadtest/nginx/generated
# The file that the lb service mounts.
OUT="$OUT_DIR/nginx.conf"

# Stop early if the template is missing.
[ -f "$TEMPLATE" ] || { echo "No template $TEMPLATE" >&2; exit 1; }
# The placeholder is a line that holds only the token. A comment that mentions the token is not a placeholder, so it is not matched.
PLACEHOLDER='^[[:space:]]*__UPSTREAM_SERVERS__[[:space:]]*$'
# Count the placeholder lines. grep exits 1 when there are none, so "|| true" keeps set -e from stopping here.
COUNT=$(grep -c "$PLACEHOLDER" "$TEMPLATE" || true)
# Require exactly one placeholder line. Zero means the template is wrong, and two would give a broken config.
[ "$COUNT" -eq 1 ] || { echo "$TEMPLATE must have one __UPSTREAM_SERVERS__ line, found $COUNT" >&2; exit 1; }

# Make the output folder. -p also creates the missing parents and does not fail when the folder exists.
mkdir -p "$OUT_DIR"
# Write to a temporary file first, so a failed run never leaves a half-written config for lb to read.
TMP="$OUT.tmp"
# awk replaces the placeholder line. It prints one "server appI:3000;" line for each replica I from 1 to N.
# The other lines of the template are copied as they are.
awk -v n="$N" '
  /^[[:space:]]*__UPSTREAM_SERVERS__[[:space:]]*$/ {  # The placeholder line, the same match as the count above.
    for (i = 1; i <= n; i++) printf "        server app%d:3000;\n", i  # One upstream server per replica, on the compose network.
    next  # Do not print the placeholder line itself.
  }
  { print }  # Every other line is copied unchanged.
' "$TEMPLATE" > "$TMP"
# Move the finished file into place in one step.
mv "$TMP" "$OUT"
# Tell the caller what was written and how many replicas it lists.
echo "Wrote $OUT with $N upstream server(s)"
