#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PHP_INI_SCAN_DIR="${PHP_INI_SCAN_DIR:-}:$PWD/dev-php"
exec php artisan serve --no-reload --host=0.0.0.0 --port=8088 "$@"
