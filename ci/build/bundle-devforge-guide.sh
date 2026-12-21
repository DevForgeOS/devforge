#!/usr/bin/env bash
set -euo pipefail

# Bundle the first-party Guide with its compiled code and lesson data.
# The extension has no runtime package dependencies.
cd "$(dirname "$0")/../.."
destination=${1:?Expected the extension destination}
pnpm exec tsc -p extensions/devforge-guide
mkdir -p "$destination"
rsync extensions/devforge-guide/package.json extensions/devforge-guide/README.md "$destination/"
rsync -a extensions/devforge-guide/out extensions/devforge-guide/templates "$destination/"
