#!/usr/bin/env bash
set -euo pipefail
OWNER=octocat REVIEW=none SETTING=none
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/../_shared/merge-pr.sh"
