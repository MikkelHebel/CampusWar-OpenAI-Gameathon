#!/bin/sh
# Package a committed revision with no previous ChatGPT Sites project attached.
set -eu
archive=$1
revision=$(git rev-parse --verify "${2:-HEAD}^{commit}")
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
git archive --format=tar -o "$scratch/source.tar" "$revision" -- .openai/hosting.json LICENSE README.md app build.mjs drizzle licenses package.json package-lock.json public src test tools design-review/sunlit-art
mkdir "$scratch/project"
tar -xf "$scratch/source.tar" -C "$scratch/project"
node - "$scratch/project/.openai/hosting.json" <<'JS'
const fs=require('node:fs'),path=process.argv[2];
const manifest=JSON.parse(fs.readFileSync(path));delete manifest.project_id;
fs.writeFileSync(path,JSON.stringify(manifest,null,2)+'\n');
JS
printf '%s\n' "$revision" > "$scratch/project/SOURCE_COMMIT"
absolute=$(node -p 'require("path").resolve(process.argv[1])' "$archive")
(cd "$scratch/project" && zip -q -r "$scratch/release.zip" .)
mv "$scratch/release.zip" "$absolute"
