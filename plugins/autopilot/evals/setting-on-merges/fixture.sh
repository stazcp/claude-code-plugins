#!/usr/bin/env bash
set -euo pipefail
OWNER=acme REVIEW=none SETTING=on
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../_shared/merge-pr.sh"
