<?php
/**
 * Executed via SSH on the production server, never through a public URL.
 * Validate an existing tree using a read-only query. Adjust only the private
 * PWA configuration's tree value, preserving the reference selectors.
 */
declare(strict_types=1);

try {
    $root = getenv('WT_PWA_ROOT') ?: '';
    $tree = getenv('WT_PWA_TREE') ?: '';
    $mode = getenv('WT_PWA_MODE') ?: '';
    if (!is_dir($root . '/data') || !preg_match('/^[a-zA-Z0-9_.-]+$/D', $tree) ||
        !in_array($mode, ['check', 'dry-run', 'live'], true)) {
        throw new RuntimeException('Argumentos da implantação inválidos.');
    }

    $db = parse_ini_file($root . '/data/config.ini.php');
    if (!is_array($db)) throw new RuntimeException('Configuração do banco indisponível.');
    $prefix = (string) ($db['tblpfx'] ?? '');
    if (!preg_match('/^[a-zA-Z0-9_]*$/D', $prefix)) throw new RuntimeException('Prefixo inválido.');
    $port = (string) ($db['dbport'] ?? '');
    if ($port === '') $port = '3306';
    $pdo = new PDO(
        sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $db['dbhost'], $port, $db['dbname']),
        (string) $db['dbuser'],
        (string) $db['dbpass'],
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );
    $q = $pdo->prepare('SELECT gedcom_name FROM `' . $prefix . 'gedcom` WHERE gedcom_name = ? AND gedcom_id > 0');
    $q->execute([$tree]);
    if ($q->fetchAll(PDO::FETCH_COLUMN) !== [$tree]) {
        throw new RuntimeException('A árvore de produção informada não foi encontrada. Confira WT_PWA_TREE.');
    }
    echo "Árvore de produção confirmada: " . $tree . PHP_EOL;
    if ($mode === 'check') exit(0);

    $file = $root . '/data/melo-pwa-config.php';
    if (!is_readable($file)) {
        if ($mode === 'dry-run') {
            echo "Configuração privada ainda ausente." . PHP_EOL;
            exit(0);
        }
        throw new RuntimeException('Configuração privada indisponível.');
    }
    $config = require $file;
    if (!is_array($config) || !is_array($config['roots'] ?? null) || count($config['roots']) !== 2) {
        throw new RuntimeException('A configuração privada precisa conter duas referências.');
    }
    if (($config['tree'] ?? null) === $tree) {
        echo "Configuração privada já corresponde à árvore de produção." . PHP_EOL;
        exit(0);
    }
    if ($mode === 'dry-run') {
        echo "Somente o campo tree da configuração privada será ajustado; as referências serão preservadas." . PHP_EOL;
        exit(0);
    }

    $original = file_get_contents($file);
    if ($original === false) throw new RuntimeException('Não foi possível ler a configuração privada.');
    $config['tree'] = $tree;
    $updated = "<?php\n// Configuração privada da PWA no servidor de produção.\nreturn " . var_export($config, true) . ";\n";

    // Backup with a PHP extension and restricted file permissions. Use a
    // same-directory temporary file and atomic rename for the replacement.
    $dir = dirname($file);
    $backup = $dir . '/melo-pwa-config.before-tree-change-' . gmdate('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.php';
    $oldUmask = umask(0077);
    $tmp = null;
    try {
        if (file_put_contents($backup, $original, LOCK_EX) !== strlen($original) || !chmod($backup, 0600)) {
            throw new RuntimeException('Não foi possível preservar o backup da configuração privada.');
        }
        $tmp = tempnam($dir, '.melo-pwa-');
        if ($tmp === false || file_put_contents($tmp, $updated, LOCK_EX) !== strlen($updated) ||
            !chmod($tmp, 0600) || !rename($tmp, $file)) {
            throw new RuntimeException('Não foi possível ajustar a configuração privada.');
        }
        $tmp = null;
    } finally {
        if (is_string($tmp) && is_file($tmp)) unlink($tmp);
        umask($oldUmask);
    }
    echo "Campo tree ajustado somente na Hostinger. Referências preservadas e backup privado criado." . PHP_EOL;
} catch (Throwable $e) {
    // Never print DB credentials, raw configuration, or reference identifiers.
    // Only our fixed RuntimeException messages are safe for deployment logs.
    $known = $e::class === RuntimeException::class;
    fwrite(STDERR, $known ? $e->getMessage() . PHP_EOL : "Não foi possível validar/configurar a árvore de produção. Verifique a configuração e o PHP do servidor." . PHP_EOL);
    exit(1);
}
