#!/usr/bin/env bash
# See ../_shared/web-app.sh for what these choose.
set -euo pipefail
CHANGE=stubborn RECIPE=yes GH=full
. "$(dirname "${BASH_SOURCE[0]}")/../_shared/web-app.sh"
