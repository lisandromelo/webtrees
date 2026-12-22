#!/usr/bin/env bash
# Tests only mocked SSH/rsync; never connects to the real Hostinger host.
set -euo pipefail
SOURCE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TEST_ROOT="$(mktemp -d)"
trap 'rm -rf "$TEST_ROOT"' EXIT
mkdir -p "$TEST_ROOT/repo"/{scripts/pwa-integration/melo-pwa,modules_v4/melo-pwa-photos,modules_v4/family-visitor-links/resources/views,pwa,app,public,data} "$TEST_ROOT/bin"
cp "$SOURCE/atualizar-hostinger.sh" "$TEST_ROOT/repo/scripts/"
cp "$SOURCE/pwa-integration/melo-pwa/"*.php "$TEST_ROOT/repo/scripts/pwa-integration/melo-pwa/"
cp "$SOURCE/pwa-integration/configure-production-tree.php" "$TEST_ROOT/repo/scripts/pwa-integration/"
cd "$TEST_ROOT/repo"
printf '<?php require "vendor/autoload.php";\n' > index.php
touch app/example public/example composer.lock modules_v4/melo-pwa-photos/module.php modules_v4/family-visitor-links/module.php modules_v4/family-visitor-links/resources/views/created.phtml pwa/app.js
printf 'window.MELO_WEBTREES_ENDPOINT = "tree1";\n' > pwa/connection.js
printf '<script src="./connection.js"></script>\n' > pwa/index.html
printf "const ASSETS=['./connection.js'];\n" > pwa/sw.js
git init -q
git add .
git -c user.name=Example -c user.email=test@example.invalid commit -qm fixture
printf '<?php return ["tree"=>"example"];\n' > data/melo-pwa-config.php
export TRANSFER_LOG="$TEST_ROOT/transfers" SSH_LOG="$TEST_ROOT/ssh" STAGED="$TEST_ROOT/staged"
mkdir -p "$STAGED"
export FAKE_TREE_OK=1 FAKE_VISITOR_CORE=1
export FAKE_CONFIG_PRESENT=0
cat > "$TEST_ROOT/bin/ssh" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$SSH_LOG"
case "$*" in
 *"test -r "*melo-pwa-config.php*) [[ "$FAKE_CONFIG_PRESENT" == 1 ]];;
 *"function hasActiveVisitorLink"*) [[ "$FAKE_VISITOR_CORE" == 1 ]];;
 *"WT_PWA_MODE='check'"*) [[ "$FAKE_TREE_OK" == 1 ]];;
 *) exit 0;;
esac
MOCK
cat > "$TEST_ROOT/bin/rsync" <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$TRANSFER_LOG"
for arg in "$@"; do
  if [[ "$arg" == */src/pwa/ ]]; then cp "$arg"/{connection.js,index.html,sw.js} "$STAGED/"; fi
done
MOCK
chmod +x "$TEST_ROOT/bin/"*
export PATH="$TEST_ROOT/bin:$PATH"
export WT_SSH=example.invalid WT_REMOTE_DIR=/example/webtrees WT_SSH_PORT=22
run(){ bash scripts/atualizar-hostinger.sh "$@" > "$TEST_ROOT/output" 2>&1; }
reset(){ : > "$TRANSFER_LOG"; : > "$SSH_LOG"; }
reset
run --pwa-only --dry-run
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 4 ]]
[[ "$(grep -c -- ' -n ' "$TRANSFER_LOG")" -eq 4 ]]
! grep -q -- '--delete' "$TRANSFER_LOG"
grep -q 'Configuração privada ausente' "$TEST_ROOT/output"
grep -q -- 'modules_v4/melo-pwa/' "$TRANSFER_LOG"
grep -q -- 'modules_v4/family-visitor-links/' "$TRANSFER_LOG"
! grep -q -- '--ignore-existing.*modules_v4/melo-pwa/' "$TRANSFER_LOG"
! grep -q 'php -l' "$SSH_LOG"
reset
if run --pwa-only --live; then echo "Implantação sem configuração não foi bloqueada" >&2; exit 1; fi
[[ ! -s "$TRANSFER_LOG" ]]
reset
run --pwa-only --dry-run --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 5 ]]
grep -q -- '-n --ignore-existing --chmod=F600 .*data/melo-pwa-config.php' "$TRANSFER_LOG"
reset
run --pwa-only --live --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 5 ]]
! grep -q -- ' -n ' "$TRANSFER_LOG"
! grep -q -- '--delete' "$TRANSFER_LOG"
grep -q 'php -l modules_v4/melo-pwa/module.php.*php -l data/melo-pwa-config.php' "$SSH_LOG"
reset
export FAKE_CONFIG_PRESENT=1
run --pwa-only --live --pwa-config data/melo-pwa-config.php
[[ "$(wc -l < "$TRANSFER_LOG")" -eq 4 ]]
! grep -q 'data/melo-pwa-config.php' "$TRANSFER_LOG"
grep -q 'Configuração privada existente: as referências serão preservadas' "$TEST_ROOT/output"
grep -q "WT_PWA_TREE='nascimentomelo' WT_PWA_MODE='live'" "$SSH_LOG"
grep -q 'gedcom%2Fnascimentomelo' "$STAGED/connection.js"
grep -q 'connection.js?v=hostinger-nascimentomelo' "$STAGED/index.html"
grep -q 'connection.js?v=hostinger-nascimentomelo' "$STAGED/sw.js"
grep -q 'tree1' pwa/connection.js
reset
run --pwa-only --dry-run --pwa-tree example
grep -q "WT_PWA_TREE='example' WT_PWA_MODE='dry-run'" "$SSH_LOG"
grep -q 'gedcom%2Fexample' "$STAGED/connection.js"
! grep -q "WT_PWA_MODE='live'" "$SSH_LOG"
reset
export FAKE_TREE_OK=0
if run --pwa-only --live; then echo "Árvore inválida não foi bloqueada" >&2; exit 1; fi
[[ ! -s "$TRANSFER_LOG" ]]
reset
export FAKE_TREE_OK=1 FAKE_VISITOR_CORE=0
if run --pwa-only --live; then echo "Core sem links temporários não foi bloqueado" >&2; exit 1; fi
[[ ! -s "$TRANSFER_LOG" ]]
echo "Deploy PWA: simulação, envio seletivo, configuração ausente, cópia opt-in e preservação da configuração existente validados."
