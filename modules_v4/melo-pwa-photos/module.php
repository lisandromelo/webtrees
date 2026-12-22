<?php
/**
 * Família Melo — photos for managers and authorized family visitor sessions.
 * Uses the existing private configuration and Scope, never exposes file paths,
 * and leaves tree records untouched.
 */
declare(strict_types=1);

namespace FamiliaMelo\PwaPhotos;

use FamiliaMelo\Pwa\Scope;
use FamiliaMelo\Pwa\Access;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Contracts\UserInterface;
use Fisharebest\Webtrees\Enums\AccessLevel;
use Fisharebest\Webtrees\Enums\ImageOperation;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Media;
use Fisharebest\Webtrees\MediaFile;
use Fisharebest\Webtrees\Module\AbstractModule;
use Fisharebest\Webtrees\Module\ModuleCustomInterface;
use Fisharebest\Webtrees\Module\ModuleCustomTrait;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Services\GedcomExportService;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\Tree;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\Webtrees;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Message\ResponseFactoryInterface;

return new class extends AbstractModule implements ModuleCustomInterface {
    use ModuleCustomTrait;

    private const SESSION_KEY = 'melo-pwa-photos-v2';
    private const MAX_FILES = 5000;
    private const MAX_PER_PERSON = 100;
    private const COVER_VARIANTS = 8;
    private const SIZES = [
        'avatar' => [120, 120, 'crop'],
        'thumb'  => [400, 300, 'contain'],
        'large'  => [1400, 1400, 'contain'],
    ];

    public function title(): string { return 'Família Melo — fotografias da PWA'; }
    public function description(): string { return 'Fotografias autorizadas do recorte genealógico para gestores e visitantes habilitados.'; }
    public function customModuleAuthorName(): string { return 'Família Melo'; }
    public function customModuleVersion(): string { return '1.4.0'; }
    public function customModuleLatestVersionUrl(): string { return ''; }
    public function customModuleSupportUrl(): string { return ''; }
    public function isEnabledByDefault(): bool { return true; }

    private function response(int $status, string $content, string $type = 'text/plain; charset=UTF-8'): ResponseInterface {
        $response = Registry::container()->get(ResponseFactoryInterface::class)->createResponse($status)
            ->withHeader('Content-Type', $type)
            ->withHeader('Cache-Control', 'private, no-store, max-age=0')
            ->withHeader('Pragma', 'no-cache')
            ->withHeader('Vary', 'Cookie')
            ->withHeader('X-Content-Type-Options', 'nosniff')
            ->withHeader('Referrer-Policy', 'no-referrer')
            ->withHeader('Content-Security-Policy', "default-src 'none'")
            ->withHeader('Cross-Origin-Resource-Policy', 'same-origin');
        $response->getBody()->write($content);
        return $response;
    }

    private function principal(Tree $tree, UserInterface $user): ?string {
        $accessFile = dirname(__DIR__) . '/melo-pwa/Access.php';
        if (!is_readable($accessFile)) return null;
        require_once $accessFile;
        return Access::principal($tree, $user);
    }

    private function config(Tree $tree): ?array {
        $path = Webtrees::DATA_DIR . 'melo-pwa-config.php';
        if (!is_readable($path)) return null;
        $config = require $path;
        return is_array($config) && ($config['tree'] ?? null) === $tree->name()
            && is_array($config['roots'] ?? null) && count($config['roots']) === 2 ? $config : null;
    }

    private function restricted(string $gedcom): bool {
        return (bool) preg_match('/(?:^|\n)\d+ RESN (?:privacy|confidential)(?:\s|$)/i', $gedcom);
    }

    private function restrictedRecord(string $gedcom): bool {
        return (bool) preg_match('/(?:^|\n)1 RESN (?:privacy|confidential)(?:\s|$)/i', $gedcom);
    }

    /**
     * The same direct OBJE links used for an individual's highlighted portrait.
     * Apply member-level record AND fact checks, including the linked media's
     * visibility and each individual FILE fact. Ignore pending additions/deletions,
     * explicit restrictions, non-images, and files hosted on external sites.
     */
    private function visibleFiles(Individual $person): iterable {
        $level = AccessLevel::Member;
        if (!$person->canShow($level) || !$person->canShowName($level) || $this->restrictedRecord($person->gedcom())) return;
        foreach ($person->facts(['OBJE'], false, $level, true) as $link) {
            if ($link->isPendingAddition() || $this->restricted($link->gedcom())) continue;
            $media = $link->target();
            if (!$media instanceof Media || !$media->canShow($level) || $this->restrictedRecord($media->gedcom())) continue;
            foreach ($media->facts(['FILE'], false, $level, true) as $fact) {
                if ($fact->isPendingAddition() || $this->restricted($fact->gedcom())) continue;
                $file = new MediaFile($fact->gedcom(), $media);
                if (!$file->isExternal() && $file->isImage()) yield $file;
            }
        }
    }

    public function getGedcomAction(ServerRequestInterface $request): ResponseInterface {
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();
        $principal = $this->principal($tree, $user);
        if ($principal === null) return $this->response(403, 'Acesso restrito. Abra um link de convite válido.');
        $config = $this->config($tree);
        if ($config === null) return $this->response(503, 'Configuração privada indisponível.');
        // Reuse the installed, tested scope helper. It may be gitignored locally.
        $scopeFile = dirname(__DIR__) . '/melo-pwa/Scope.php';
        if (!is_readable($scopeFile)) return $this->response(503, 'Módulo de genealogia indisponível.');
        require_once $scopeFile;
        $service = Registry::container()->get(GedcomExportService::class);
        $export = $service->downloadResponse($tree, true, 'UTF-8', 'user', 'LF', 'familia', 'gedcom');
        $raw = (string) $export->getBody();
        if (strlen($raw) > 20 * 1024 * 1024) return $this->response(413, 'Árvore grande demais para esta consulta.');
        try {
            $projected = Scope::project($raw, $config['roots']);
        } catch (\RuntimeException $e) {
            return $this->response(422, 'Confira as referências configuradas no WebTrees.');
        }
        $scopeKey = hash('sha256', serialize($config['roots']));
        $previous = Session::get(self::SESSION_KEY, []);
        $same = is_array($previous) && ($previous['tree'] ?? null) === $tree->name() && ($previous['principal'] ?? null) === $principal
            && ($previous['scope'] ?? null) === $scopeKey && is_string($previous['secret'] ?? null);
        $secret = $same ? $previous['secret'] : bin2hex(random_bytes(32));
        $allowed = [];
        $out = [];
        $personId = null;
        foreach (preg_split('/\r\n|\r|\n/', trim($projected)) ?: [] as $line) {
            // Flush the photo tokens after each person's projected record,
            // before the next level-zero line. No raw OBJE/File data is sent.
            if (str_starts_with($line, '0 ')) {
                if ($personId !== null && count($allowed) < self::MAX_FILES) {
                    // A damaged media record must not stop the rest of the tree.
                    try {
                        $person = Registry::individualFactory()->make($personId, $tree);
                        if ($person instanceof Individual) {
                            $seen = [];
                            foreach ($this->visibleFiles($person) as $file) {
                                $mediaId = $file->media()->xref();
                                $factId = $file->factId();
                                $dedup = $mediaId . ':' . $factId;
                                if (isset($seen[$dedup])) continue;
                                try {
                                    if (!$file->fileExists()) continue;
                                } catch (\Throwable) {
                                    continue;
                                }
                                $seen[$dedup] = true;
                                $token = hash_hmac('sha256', serialize([$personId, $mediaId, $factId]), $secret);
                                $allowed[$token] = [$personId, $mediaId, $factId];
                                $out[] = '1 _MELO_PHOTO ' . $token;
                                // A shared opaque group identifies the same local file,
                                // even if it is linked by different OBJE records.
                                // Only explicitly linked, visible people enter this list.
                                $group = hash_hmac('sha256', serialize(['photo-group', $file->filename()]), $secret);
                                $out[] = '2 _MELO_GROUP ' . $group;
                                if (count($seen) >= self::MAX_PER_PERSON || count($allowed) >= self::MAX_FILES) break;
                            }
                        }
                    } catch (\Throwable) {
                        // Fail closed for this person's photos and keep genealogy.
                    }
                }
                $personId = preg_match('/^0 @([^@\s]+)@ INDI$/D', $line, $m) ? $m[1] : null;
            }
            $out[] = $line;
        }
        Session::put(self::SESSION_KEY, [
            'tree' => $tree->name(), 'principal' => $principal, 'scope' => $scopeKey,
            'secret' => $secret, 'allowed' => $allowed,
        ]);
        return $this->response(200, implode("\n", $out) . "\n", 'text/x-gedcom; charset=UTF-8')
            ->withHeader('X-Melo-Photos', '1');
    }


    /**
     * Produce one small WebP or JPEG, independently of the genealogy response.
     * The server cache is private; verify the current session and every selected
     * photo before consulting it. No client-supplied media IDs are accepted.
     */
    public function getCoverAction(ServerRequestInterface $request): ResponseInterface {
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();
        $principal = $this->principal($tree, $user);
        $config = $this->config($tree);
        $session = Session::get(self::SESSION_KEY, []);
        if ($principal === null || $config === null || !is_array($session)
            || ($session['tree'] ?? null) !== $tree->name()
            || ($session['principal'] ?? null) !== $principal
            || ($session['scope'] ?? null) !== hash('sha256', serialize($config['roots']))
            || !is_array($session['allowed'] ?? null)) {
            return $this->response(403, 'Capa indisponível.');
        }
        // A small fixed set of variants prevents unbounded cache generation.
        // Only the order changes; every portrait is still authorized below.
        $variantParam = $request->getQueryParams()['variant'] ?? '0';
        if (!is_string($variantParam) || !preg_match('/^[0-7]$/D', $variantParam)) {
            return $this->response(400, 'Variação de capa inválida.');
        }
        $variant = (int) $variantParam;
        if (!function_exists('imagetypes')) return $this->response(503, 'GD indisponível.');
        $webp = function_exists('imagewebp') && (imagetypes() & IMG_WEBP);
        if (!$webp && !function_exists('imagejpeg')) return $this->response(503, 'Formato de imagem indisponível.');

        // Use the first portrait issued for each person, just like the PWA avatar.
        $portraits = [];
        foreach ($session['allowed'] as [$personId, $mediaId, $factId]) {
            $portraits[$personId] ??= [$mediaId, $factId];
        }
        $day = (new \DateTimeImmutable('now', new \DateTimeZone('America/Sao_Paulo')))->format('Y-m-d');
        uksort($portraits, static fn($a, $b): int => strcmp(
            hash('sha256', $day . ':' . $tree->name() . ':' . $a),
            hash('sha256', $day . ':' . $tree->name() . ':' . $b)
        ));
        // Rotate the day's deterministic order to start on different people.
        // With fewer than eight candidates the client cycles fewer variants.
        $population = count($portraits);
        $variants = min(self::COVER_VARIANTS, $population);
        if ($variants < 2) return $this->response(404, 'Capa indisponível.');
        $offset = intdiv(($variant % $variants) * $population, $variants);
        if ($offset > 0) {
            $portraits = array_slice($portraits, $offset, null, true) + array_slice($portraits, 0, $offset, true);
        }
        $selected = [];
        $fingerprints = [];
        $seen = [];
        // At most 12 portraits, from at most 48 candidate people.
        foreach (array_slice($portraits, 0, 48, true) as $personId => [$mediaId, $factId]) {
            try {
                $person = Registry::individualFactory()->make((string) $personId, $tree);
                if (!$person instanceof Individual) continue;
                foreach ($this->visibleFiles($person) as $file) {
                    if ($file->media()->xref() !== $mediaId || $file->factId() !== $factId) continue;
                    $filename = $file->filename();
                    if (isset($seen[$filename]) || !$file->fileExists()) break;
                    $modified = $tree->mediaFilesystem()->lastModified($filename);
                    $seen[$filename] = true;
                    $selected[] = $file;
                    $fingerprints[] = [$personId, $mediaId, $factId, $filename, $modified];
                    break;
                }
            } catch (\Throwable) {
                // A damaged or inaccessible portrait never prevents app access.
            }
            if (count($selected) === 12) break;
        }
        if (count($selected) < 2) return $this->response(404, 'Capa indisponível.');

        // Fill the entire grid; use a smaller grid when there are few portraits.
        [$cols, $rows] = match (true) {
            count($selected) >= 12 => [4, 3],
            count($selected) >= 9 => [3, 3],
            count($selected) >= 8 => [4, 2],
            count($selected) >= 6 => [3, 2],
            count($selected) >= 4 => [2, 2],
            default => [2, 1],
        };
        $count = $cols * $rows;
        $selected = array_slice($selected, 0, $count);
        $fingerprints = array_slice($fingerprints, 0, $count);
        $watermark = Auth::needsWatermark($tree, $user);
        $build = static function () use ($selected, $cols, $rows, $watermark, $webp): string {
            $width = 768;
            $height = 512;
            $gap = 3;
            $canvas = imagecreatetruecolor($width, $height);
            if ($canvas === false) return '';
            try {
                imagefill($canvas, 0, 0, imagecolorallocate($canvas, 37, 74, 60));
                $factory = Registry::imageFactory();
                foreach ($selected as $i => $file) {
                    // Thumbnail decoding is bounded; never decode original files in GD.
                    $blob = $factory->mediaFileThumbnail($file, 256, 256, ImageOperation::from('crop'), $watermark);
                    if ($blob === '' || strlen($blob) > 2 * 1024 * 1024) return '';
                    $info = @getimagesizefromstring($blob);
                    if (!$info || $info[0] > 512 || $info[1] > 512) return '';
                    $thumb = @imagecreatefromstring($blob);
                    if ($thumb === false) return '';
                    try {
                        $col = $i % $cols;
                        $row = intdiv($i, $cols);
                        $x = (int) floor($col * $width / $cols);
                        $y = (int) floor($row * $height / $rows);
                        $w = (int) floor(($col + 1) * $width / $cols) - $x - $gap;
                        $h = (int) floor(($row + 1) * $height / $rows) - $y - $gap;
                        $sw = imagesx($thumb);
                        $sh = imagesy($thumb);
                        // Fit to the tile without cropping WebTrees' watermark.
                        $scale = min($w / $sw, $h / $sh);
                        $dw = max(1, (int) floor($sw * $scale));
                        $dh = max(1, (int) floor($sh * $scale));
                        imagecopyresampled($canvas, $thumb, $x + intdiv($w - $dw, 2), $y + intdiv($h - $dh, 2),
                            0, 0, $dw, $dh, $sw, $sh);
                    } finally {
                        imagedestroy($thumb);
                    }
                }
                foreach ([78, 65, 52] as $quality) {
                    ob_start();
                    try {
                        $ok = $webp ? imagewebp($canvas, null, $quality) : imagejpeg($canvas, null, $quality);
                        $bytes = (string) ob_get_contents();
                    } finally {
                        ob_end_clean();
                    }
                    if ($ok && $bytes !== '' && strlen($bytes) <= 200 * 1024) return $bytes;
                }
                return '';
            } finally {
                imagedestroy($canvas);
            }
        };
        try {
            $key = 'melo-pwa-cover-v1:' . hash('sha256', serialize([
                $tree->name(), $session['scope'], $day, $watermark, $webp, $fingerprints,
            ]));
            $bytes = Registry::cache()->file()->remember($key, $build, 86400);
            if (is_string($bytes) && $bytes !== '') {
                return $this->response(200, $bytes, $webp ? 'image/webp' : 'image/jpeg')
                    ->withHeader('X-Melo-Cover-Variants', (string) $variants);
            }
        } catch (\Throwable) {
            // Nothing private is exposed if the cache or an image fails.
        }
        return $this->response(404, 'Capa indisponível.');
    }

    public function getPhotoAction(ServerRequestInterface $request): ResponseInterface {
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();
        $principal = $this->principal($tree, $user);
        if ($principal === null) return $this->response(403, 'Acesso restrito.');
        $config = $this->config($tree);
        if ($config === null) return $this->response(403, 'Acesso restrito.');
        $session = Session::get(self::SESSION_KEY, []);
        $params = $request->getQueryParams();
        $token = $params['token'] ?? null;
        $size = $params['size'] ?? null;
        if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token) ||
            !is_string($size) || !isset(self::SIZES[$size]) || !is_array($session)
            || ($session['tree'] ?? null) !== $tree->name() || ($session['principal'] ?? null) !== $principal
            || ($session['scope'] ?? null) !== hash('sha256', serialize($config['roots']))
            || !isset($session['allowed'][$token])) return $this->response(404, 'Fotografia indisponível.');

        [$personId, $mediaId, $factId] = $session['allowed'][$token];
        try {
            $person = Registry::individualFactory()->make($personId, $tree);
            if (!$person instanceof Individual) return $this->response(404, 'Fotografia indisponível.');
            // Revalidate the relationship and privacy on every request, even when
            // a previously issued token is used or a resized image is cached.
            foreach ($this->visibleFiles($person) as $file) {
                if ($file->media()->xref() !== $mediaId || $file->factId() !== $factId) continue;
                try {
                    if (!$file->fileExists()) break;
                    [$width, $height, $fit] = self::SIZES[$size];
                    $watermark = Auth::needsWatermark($tree, $user);
                    $factory = Registry::imageFactory();
                    $image = static fn(): string => $factory->mediaFileThumbnail(
                        $file, $width, $height, ImageOperation::from($fit), $watermark
                    );
                    // Only the existing private server-side cache is used. Never
                    // cache image responses in the browser or PWA service worker.
                    try {
                        $modified = $tree->mediaFilesystem()->lastModified($file->filename());
                    } catch (\Throwable) {
                        $modified = null;
                    }
                    $bytes = $modified === null ? $image() : Registry::cache()->file()->remember(
                        'melo-pwa-photo:' . hash('sha256', serialize([$tree->name(), $file->filename(), $modified, $size, $watermark])),
                        $image,
                        86400
                    );
                    if ($bytes !== '') return $this->response(200, $bytes, $file->mimeType());
                } catch (\Throwable) {
                    // Broken or unavailable files do not interrupt the family tree.
                }
                break;
            }
        } catch (\Throwable) {
            // Fail closed when a record cannot be read or checked.
        }
        return $this->response(404, 'Fotografia indisponível.');
    }
};
