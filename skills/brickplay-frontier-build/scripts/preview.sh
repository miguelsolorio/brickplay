#!/bin/sh
# Exercise the reviewed catalog in isolation, including the real offline player.
set -eu
stage=$(cd "$1" && pwd)
id=$2
work=$(cd "$3" && pwd)
root=$PWD
preview=$(mktemp -d "$work/preview-XXXXXXXX")
echo "Private preview: $preview"
cp -R scripts src tests public data index.html package.json vite.config.js "$preview/"
ln -s "$root/node_modules" "$preview/node_modules"
cd "$preview"
node "$root/skills/brickplay-frontier-build/scripts/catalog.mjs" install "$stage" "$id" ${4:+"$4"}
npm test
npm run offline
node "$root/skills/brickplay-import/scripts/verify.mjs" "$id"
node "$root/skills/local-model-build/scripts/finished.mjs" "$id" "$preview"
