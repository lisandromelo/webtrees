#!/usr/bin/env bash
# Atualiza o webtrees de familia.lisandromelo.com.br a partir de um commit.
# A pasta remota é a raiz inteira do webtrees. data/ e vendor/ permanecem no servidor.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REMOTE="${WT_SSH:-u857442812@212.85.9.177}"
PORT="${WT_SSH_PORT:-65002}"
REMOTE_DIR="${WT_REMOTE_DIR:-/home/u857442812/domains/lisandromelo.com.br/public_html/familia}"
REF="HEAD"
LIVE=0
PWA_ONLY=0
PWA_CONFIG=""
# Production was previously verified as nascimentomelo; Docker uses tree1.
PWA_TREE="${WT_PWA_TREE:-nascimentomelo}"

usage() {
  echo "Uso: $0 [--dry-run|--live] [--ref COMMIT] [--pwa-tree NOME] [--pwa-only [--pwa-config ARQUIVO]]"
  echo "O padrão é simular. --live envia os arquivos do commit e garante a tabela dos links temporários."
  echo "Arquivos não commitados não entram. data/, vendor/ e a mídia do servidor não são apagados."
  echo "--pwa-only atualiza apenas a PWA e seus três módulos, sem --delete nem alteração do banco."
  echo "--pwa-config ARQUIVO permite copiar a configuração privada apenas se ela ainda não existir no servidor."
  echo "--pwa-tree NOME (ou WT_PWA_TREE) define a árvore do servidor; padrão: nascimentomelo."
  echo "A configuração local não é alterada. O campo tree da configuração privada remota é ajustado após a validação da árvore."
  echo "Copie a configuração local somente se as duas referências também existirem no servidor."
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --live) LIVE=1 ;;
    --dry-run) LIVE=0 ;;
    --pwa-only) PWA_ONLY=1 ;;
    --pwa-tree)
      PWA_TREE="${2:?informe o identificador da árvore de produção}"
      shift
      ;;
    --pwa-config)
      PWA_CONFIG="${2:?informe o arquivo de configuração da PWA}"
      shift
      ;;
    --ref)
      REF="${2:?informe o commit}"
      shift
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Opção desconhecida: $1" >&2; usage >&2; exit 1 ;;
  esac
  shift
done

if [[ ! "$PWA_TREE" =~ ^[A-Za-z0-9_.-]+$ ]]; then
  echo "Identificador da árvore inválido." >&2; exit 1
fi
if [[ -n "$PWA_CONFIG" ]]; then
  [[ $PWA_ONLY -eq 1 ]] || { echo "--pwa-config exige --pwa-only." >&2; exit 1; }
  [[ "$PWA_CONFIG" = /* ]] || PWA_CONFIG="$ROOT_DIR/$PWA_CONFIG"
  [[ -f "$PWA_CONFIG" && -r "$PWA_CONFIG" ]] || { echo "Configuração local da PWA não encontrada." >&2; exit 1; }
fi

git -C "$ROOT_DIR" rev-parse --verify "${REF}^{commit}" >/dev/null
COMMIT="$(git -C "$ROOT_DIR" rev-parse --short "${REF}^{commit}")"

if [[ -n "$(git -C "$ROOT_DIR" status --porcelain)" ]]; then
  echo "Aviso: há alterações locais. Esta atualização usa o commit ${COMMIT}, sem arquivos não commitados."
fi

TMP="$(mktemp -d)"
cleanup() { rm -rf "$TMP"; }
trap cleanup EXIT
mkdir -p "$TMP/src"
# checkout-index exporta o commit inteiro. git archive obedeceria ao export-ignore
# e deixaria de fora composer.lock, testes e outros arquivos que já estão no ar.
GIT_INDEX_FILE="$TMP/index" git -C "$ROOT_DIR" read-tree "$REF"
GIT_INDEX_FILE="$TMP/index" git -C "$ROOT_DIR" checkout-index -a -f --prefix="$TMP/src/"

for path in index.php app public composer.lock; do
  [[ -e "$TMP/src/$path" ]] || { echo "Commit sem $path; atualização interrompida." >&2; exit 1; }
done
grep -q "vendor/autoload.php" "$TMP/src/index.php" || {
  echo "index.php do commit não é a raiz do webtrees; atualização interrompida." >&2
  exit 1
}

# Export a production-specific connection into the temporary deployment
# snapshot only. Even a later full deployment must not restore Docker's tree1.
if [[ -f "$TMP/src/pwa/connection.js" ]]; then
  printf "window.MELO_WEBTREES_ENDPOINT = '../index.php?route=%%2Fmodule%%2F_melo-pwa_%%2Fgedcom%%2F%s';\n" "$PWA_TREE" > "$TMP/src/pwa/connection.js"
  # Change the asset URL in both the page and service worker so an old
  # connection.js cannot be reused by the browser's static-file cache.
  for file in "$TMP/src/pwa/index.html" "$TMP/src/pwa/sw.js"; do
    [[ -f "$file" ]] || continue
    sed -Ei "s|connection\.js(\?v=[A-Za-z0-9_.-]+)?|connection.js?v=hostinger-$PWA_TREE|g" "$file"
  done
fi

SSH=(ssh -p "$PORT" -o BatchMode=yes -o StrictHostKeyChecking=accept-new)
RSYNC_SSH="ssh -p $PORT -o BatchMode=yes -o StrictHostKeyChecking=accept-new"

echo "Commit: ${COMMIT}"
echo "Destino: ${REMOTE}:${REMOTE_DIR}"
echo "Modo: $([[ $LIVE -eq 1 ]] && echo aplicar || echo simulação)"

# The PWA shares the webtrees origin/session. A selective deployment avoids
# the full-tree rsync --delete, Composer and database operations.
if [[ $PWA_ONLY -eq 1 ]]; then
  for path in pwa/index.html pwa/app.js pwa/connection.js \
    scripts/pwa-integration/melo-pwa/module.php scripts/pwa-integration/melo-pwa/Scope.php \
    scripts/pwa-integration/melo-pwa/Access.php modules_v4/melo-pwa-photos/module.php \
    modules_v4/family-visitor-links/module.php modules_v4/family-visitor-links/resources/views/created.phtml; do
    [[ -f "$TMP/src/$path" ]] || { echo "Commit sem $path; implantação PWA interrompida." >&2; exit 1; }
  done
  echo "Escopo: PWA e módulos melo-pwa / melo-pwa-photos / family-visitor-links."
  TREE_HELPER="$TMP/src/scripts/pwa-integration/configure-production-tree.php"
  [[ -f "$TREE_HELPER" ]] || { echo "Commit sem verificador da árvore de produção." >&2; exit 1; }
  [[ "$REMOTE_DIR" =~ ^/[A-Za-z0-9_./-]+$ ]] || { echo "Caminho remoto inválido." >&2; exit 1; }
  configure_tree() {
    "${SSH[@]}" "$REMOTE" "WT_PWA_ROOT='$REMOTE_DIR' WT_PWA_TREE='$PWA_TREE' WT_PWA_MODE='$1' php" < "$TREE_HELPER"
  }
  "${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && test -f index.php && test -d modules_v4 && test -d data" || {
    echo "Raiz remota do WebTrees não encontrada." >&2; exit 1;
  }
  # The temporary-link feature must already exist in the deployed webtrees core.
  "${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && grep -q 'function hasActiveVisitorLink' app/Auth.php" || {
    echo "O WebTrees remoto ainda não possui o suporte aos links temporários. Atualize a instalação antes da PWA." >&2; exit 1
  }
  # Verify the remote database's actual tree before sending any files.
  configure_tree check
  CONFIG_PRESENT=0
  if "${SSH[@]}" "$REMOTE" "test -r '$REMOTE_DIR/data/melo-pwa-config.php'"; then
    CONFIG_PRESENT=1
    echo "Configuração privada existente: as referências serão preservadas."
  elif [[ -n "$PWA_CONFIG" ]]; then
    echo "Configuração privada ausente: será copiada somente se não existir."
  else
    echo "Configuração privada ausente. Informe --pwa-config data/melo-pwa-config.php caso as referências também existam no servidor." >&2
    if [[ $LIVE -eq 1 ]]; then
      echo "Nenhum arquivo foi enviado. Prepare a configuração antes da implantação." >&2; exit 1
    fi
  fi

  if [[ $LIVE -eq 0 ]]; then configure_tree dry-run; fi

  # Lint the exact new PHP files using the hosting runtime before overwriting
  # anything. This catches version/syntax incompatibilities before transfer.
  if [[ $LIVE -eq 1 ]]; then
    for path in scripts/pwa-integration/melo-pwa/{module,Scope,Access}.php \
      modules_v4/melo-pwa-photos/module.php modules_v4/family-visitor-links/module.php \
      modules_v4/family-visitor-links/resources/views/created.phtml; do
      "${SSH[@]}" "$REMOTE" "php -l" < "$TMP/src/$path" || {
        echo "Sintaxe inválida em $path. Nenhum arquivo foi enviado." >&2; exit 1
      }
    done
  fi

  pwa_rsync=(-rlptz --checksum --itemize-changes -e "$RSYNC_SSH")
  if [[ $LIVE -eq 0 ]]; then pwa_rsync+=(-n); fi

  # Update the two PWA connectors, including the shared authorization helper.
  # No --delete: files installed separately on the server stay in place.
  rsync "${pwa_rsync[@]}" -- \
    "$TMP/src/scripts/pwa-integration/melo-pwa/" "$REMOTE:$REMOTE_DIR/modules_v4/melo-pwa/"
  rsync "${pwa_rsync[@]}" -- \
    "$TMP/src/modules_v4/melo-pwa-photos/" "$REMOTE:$REMOTE_DIR/modules_v4/melo-pwa-photos/"
  rsync "${pwa_rsync[@]}" -- \
    "$TMP/src/modules_v4/family-visitor-links/" "$REMOTE:$REMOTE_DIR/modules_v4/family-visitor-links/"

  if [[ $CONFIG_PRESENT -eq 0 && -n "$PWA_CONFIG" ]]; then
    rsync "${pwa_rsync[@]}" --ignore-existing --chmod=F600 -- \
      "$PWA_CONFIG" "$REMOTE:$REMOTE_DIR/data/melo-pwa-config.php"
  fi

  if [[ $LIVE -eq 1 ]]; then
    # Stop before updating the browser app if either connector cannot be
    # parsed by the remote PHP runtime. No configuration contents are printed.
    "${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && php -l modules_v4/melo-pwa/module.php && php -l modules_v4/melo-pwa/Scope.php && php -l modules_v4/melo-pwa/Access.php && php -l modules_v4/melo-pwa-photos/module.php && php -l modules_v4/family-visitor-links/module.php && php -l modules_v4/family-visitor-links/resources/views/created.phtml && php -l data/melo-pwa-config.php"
    configure_tree live
  fi
  rsync "${pwa_rsync[@]}" --exclude=/tests/ -- \
    "$TMP/src/pwa/" "$REMOTE:$REMOTE_DIR/pwa/"

  if [[ $LIVE -eq 0 ]]; then
    echo "Simulação apenas. Nada foi alterado no servidor."
    echo "Confira a configuração privada e execute novamente com --live."
  else
    echo "PWA atualizada a partir do commit ${COMMIT}. Instalação do WebTrees, banco e mídia preservados."
    echo "Acesse https://familia.lisandromelo.com.br/pwa/ com uma sessão autorizada ou crie um convite no módulo Links temporários."
    echo "Se a conexão não funcionar, confira a ativação dos três módulos, a árvore e os XREFs configurados."
  fi
  exit 0
fi

mapfile -t BEFORE < <("${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && stat -c '%n %s' data/config.ini.php && readlink data/media || true")

rsync_common=(
  -rlptz
  --checksum
  --delete
  --itemize-changes
  --exclude=/data/
  --exclude=/vendor/
  --exclude=/docker/
  --exclude=/scripts/
  --exclude=/modules_v4/melo-pwa/
  --exclude=/node_modules/
  --exclude=/AGENTS.md
  --exclude=/deploy.sh
  --exclude=/deploy-config
  --exclude=/deploy-config.example
  --exclude=/DEPLOY-HOSTINGER.md
  --exclude=/.git/
  --exclude=/default.php
  --exclude=/resources/lang/*/messages.php
  -e "$RSYNC_SSH"
)

show_changes() {
  grep -E '^(\*|[<>c.])' "$1" || true
}

if [[ $LIVE -eq 0 ]]; then
  rsync -n "${rsync_common[@]}" "$TMP/src/" "$REMOTE:$REMOTE_DIR/" >"$TMP/rsync.txt"
  show_changes "$TMP/rsync.txt"
  echo
  echo "Simulação apenas. Nada foi alterado no servidor."
  echo "Para aplicar: $0 --live"
  exit 0
fi

rsync "${rsync_common[@]}" "$TMP/src/" "$REMOTE:$REMOTE_DIR/" >"$TMP/rsync.txt"
show_changes "$TMP/rsync.txt"

LOCAL_LOCK="$(sha256sum "$TMP/src/composer.lock" | awk '{print $1}')"
REMOTE_LOCK="$("${SSH[@]}" "$REMOTE" "sha256sum '$REMOTE_DIR/composer.lock'" | awk '{print $1}')"
if [[ "$LOCAL_LOCK" != "$REMOTE_LOCK" ]]; then
  echo "composer.lock mudou. Instalando dependências no servidor."
  "${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && composer install --no-dev --no-interaction --no-progress"
else
  echo "composer.lock igual. vendor/ do servidor foi mantido."
fi

echo "Garantindo a tabela dos links temporários."
"${SSH[@]}" "$REMOTE" "php" <<'PHP'
<?php

declare(strict_types=1);

$root = '/home/u857442812/domains/lisandromelo.com.br/public_html/familia';
$config = parse_ini_file($root . '/data/config.ini.php');
if (!is_array($config)) {
    fwrite(STDERR, "config\n");
    exit(1);
}

$prefix = (string) ($config['tblpfx'] ?? '');
if (!preg_match('/^[A-Za-z0-9_]*$/', $prefix)) {
    fwrite(STDERR, "prefix\n");
    exit(1);
}

$port = (string) ($config['dbport'] ?? '');
if ($port === '') {
    $port = '3306';
}

$pdo = new PDO(
    sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $config['dbhost'], $port, $config['dbname']),
    (string) $config['dbuser'],
    (string) $config['dbpass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$table = '`' . $prefix . 'family_visitor_links`';
$pdo->exec(
    "CREATE TABLE IF NOT EXISTS {$table} (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        tree_id INT NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        created_at DATETIME NOT NULL,
        expires_at DATETIME NULL,
        revoked_at DATETIME NULL,
        label VARCHAR(120) NOT NULL DEFAULT '',
        default_xref VARCHAR(20) NULL,
        branch VARCHAR(32) NULL,
        INDEX visitor_tree_idx (tree_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
);

$columns = $pdo->query('SHOW COLUMNS FROM ' . $table)->fetchAll(PDO::FETCH_COLUMN);
if (!in_array('default_xref', $columns, true)) {
    $pdo->exec('ALTER TABLE ' . $table . ' ADD COLUMN default_xref VARCHAR(20) NULL');
    $columns[] = 'default_xref';
}

if (!in_array('branch', $columns, true)) {
    $pdo->exec('ALTER TABLE ' . $table . ' ADD COLUMN branch VARCHAR(32) NULL');
    $columns[] = 'branch';
}

$expected = ['id', 'tree_id', 'token_hash', 'created_at', 'expires_at', 'revoked_at', 'label', 'default_xref', 'branch'];
$actual = $columns;
sort($actual);
sort($expected);
if ($actual !== $expected) {
    fwrite(STDERR, 'columns ' . implode(',', $columns) . "\n");
    exit(1);
}

echo "table-ok\n";
PHP

mapfile -t AFTER < <("${SSH[@]}" "$REMOTE" "cd '$REMOTE_DIR' && stat -c '%n %s' data/config.ini.php && readlink data/media || true")
if [[ "${BEFORE[*]}" != "${AFTER[*]}" ]]; then
  echo "A configuração ou o atalho de mídia mudou durante a atualização." >&2
  printf 'antes: %s\n' "${BEFORE[@]}" >&2
  printf 'depois: %s\n' "${AFTER[@]}" >&2
  exit 1
fi

echo "Configuração e mídia preservadas."
CODE="$(curl -fsS -o /tmp/wt-familia-home.html -w '%{http_code}' https://familia.lisandromelo.com.br/ || true)"
echo "Site: HTTP ${CODE}"
if [[ "$CODE" != "200" && "$CODE" != "302" ]]; then
  echo "A página inicial não respondeu como esperado." >&2
  exit 1
fi
echo "Atualização aplicada a partir do commit ${COMMIT}."
