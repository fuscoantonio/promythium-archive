#!/bin/sh
# The volume at .next/static keeps every build's hashed chunks, so a tab opened
# before a deploy can still load its own; this merges the image's in, deleting nothing.
# tar, not `cp -rn`: BusyBox cp skips an existing destination directory instead of descending.
set -eu
cd /app
mkdir -p .next/static
(cd .next/static-image && tar cf - .) | (cd .next/static && tar xf -)
exec node server.js
