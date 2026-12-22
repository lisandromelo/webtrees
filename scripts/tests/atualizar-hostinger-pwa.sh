#!/usr/bin/env bash
# Tests only mocked SSH/rsync; never connects to the real Hostinger host.
set -euo pipefail
SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_ROOT="$(mktemp -d)"
trap 'rm -rf "$TEST_ROOT"' EXIT
mkdir -p "$TEST_ROOT/repo"/{scripts/pwa-integration/melo-pwa,modules_v4/melo-pwa-photos,pwa,app,public,data} "$TEST_ROOT/bin"
cp "$SOURCE/atualizar-hostinger.sh" "$TEST_ROOT/repo/scripts/"
cp "$SOURCE/pwa-integration/melo-pwa/"*.php "$TEST_ROOT/repo/scripts/pwa-integration/melo-pwa/"
cd "$TEST_ROOT/repo"
printf '<?php require "vendor/autoload.php";\n' > index.php
touch app/example public/example composer.lock modules_v4/melo-pwa-photos/module.php pwa/index.html pwa/app.js pwa/connection.js
git init -q
git add .
git -c user.name=Example -c user.email=test@example.invalid commit -qm fixture
printf '<?php return ["tree"=>"example"];\n' > data/melo-pwa-config.php
export TRANSFER_LOG="$TEST_ROOT/transfers" SSH_LOG="$TEST_ROOT/ssh"
export FAKE_CONFIG_PRESENT=0
cat > "$TEST_ROOT/bin/ssh" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$SSH_LOG"
case "$*" in
 *"test -r "*melo-pwa-config.php*) [[ "$FAKE_CONFIG_PRESENT" == 1 ]];;
 *) exit 0;;
esac
MOCK
cat > "$TEST_ROOT/bin/rsync" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$TRANSFER_LOG"
MOCK
chmod +x "$TEST_ROOT/bin/"*
export PATH="$TEST_ROOT/bin:$PATH"
export WT_SSH=example.invalid WT_REMOTE_DIR=/example/webtrees WT_SSH_PORT=22
run(){ bash scripts/atualizar-hostinger.sh "$@" > "$TEST_ROOT/output" 2>&1; }
reset(){ : > "$TRANSFER_LOG"; : > "$SSH_LOG"; }
reset
run --pwa-only --dry-run
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 3 ]]
[[ "$(grep -c -- ' -n ' "$TRANSFER_LOG")" -eq 3 ]]
! grep -q -- '--delete' "$TRANSFER_LOG"
grep -q 'Configuração privada ausente' "$TEST_ROOT/output"
grep -q -- '--ignore-existing.*modules_v4/melo-pwa/' "$TRANSFER_LOG"
! grep -q 'php -l' "$SSH_LOG"
reset
if run --pwa-only --live; then echo "Implantação sem configuração não foi bloqueada" >&2; exit 1; fi
[[ ! -s "$TRANSFER_LOG" ]]
reset
run --pwa-only --dry-run --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 4 ]]
grep -q -- '-n --ignore-existing --chmod=F600 .*data/melo-pwa-config.php' "$TRANSFER_LOG"
reset
run --pwa-only --live --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 4 ]]
! grep -q -- ' -n ' "$TRANSFER_LOG"
! grep -q -- '--delete' "$TRANSFER_LOG"
grep -q 'php -l modules_v4/melo-pwa/module.php.*php -l data/melo-pwa-config.php' "$SSH_LOG"
reset
export FAKE_CONFIG_PRESENT=1
run --pwa-only --live --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 3 ]]
! grep -q 'data/melo-pwa-config.php' "$TRANSFER_LOG"
grep -q 'Configuração privada existente: será preservada' "$TEST_ROOT/output"
echo "Deploy PWA: simulação, envio seletivo, configuração ausente, cópia opt-in e preservação da configuração existente validados."
