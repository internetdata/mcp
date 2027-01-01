#!/bin/bash

set -euo pipefail

dest="${1:?usage: install-mcp-publisher.sh <directory>}"
version=v1.8.1
sha256=a06c9096dcb9727c13555b6be26c7effa707b01f06a4c561ba7a3635443cf2cc
url="https://github.com/modelcontextprotocol/registry/releases/download/$version"
archive="$(mktemp)"
trap 'rm -f "$archive"' EXIT

curl -fsSL "$url/mcp-publisher_linux_amd64.tar.gz" > "$archive"
printf '%s  %s\n' "$sha256" "$archive" | sha256sum --check
tar -xzf "$archive" -C "$dest" mcp-publisher
