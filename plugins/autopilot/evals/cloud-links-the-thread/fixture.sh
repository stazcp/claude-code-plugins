#!/usr/bin/env bash
# See ../_shared/web-app.sh for what these choose.
set -euo pipefail
CHANGE=visible RECIPE=yes GH=cloud
. "$(dirname "${BASH_SOURCE[0]}")/../_shared/web-app.sh"
