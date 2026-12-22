<?php
/**
 * Família Melo — conector webtrees de leitura, somente para validação por gestor.
 * Não modifica registros, não usa credenciais próprias e não habilita CORS.
 * Instalação e teste no ambiente Docker são necessários antes de uso em produção.
 */
declare(strict_types=1);

namespace FamiliaMelo\Pwa;

use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Module\AbstractModule;
use Fisharebest\Webtrees\Module\ModuleCustomInterface;
use Fisharebest\Webtrees\Module\ModuleCustomTrait;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Services\GedcomExportService;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\Webtrees;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;
use Psr\Http\Message\ResponseFactoryInterface;
require_once __DIR__ . '/Scope.php';

return new class extends AbstractModule implements ModuleCustomInterface {
    use ModuleCustomTrait;

    public function title(): string { return 'Família Melo — PWA (teste)'; }
    public function description(): string { return 'Consulta resumida da genealogia, restrita a gestores da árvore.'; }
    public function customModuleAuthorName(): string { return 'Família Melo'; }
    public function customModuleVersion(): string { return '0.2.0'; }
    public function customModuleLatestVersionUrl(): string { return ''; }
    public function customModuleSupportUrl(): string { return ''; }

    private function response(int $status, string $content, string $type): ResponseInterface {
        $response = Registry::container()->get(ResponseFactoryInterface::class)->createResponse($status)
            ->withHeader('Content-Type', $type)
            ->withHeader('Cache-Control', 'private, no-store, max-age=0')
            ->withHeader('Pragma', 'no-cache')
            ->withHeader('Vary', 'Cookie')
            ->withHeader('X-Content-Type-Options', 'nosniff')
            ->withHeader('Referrer-Policy', 'no-referrer');
        $response->getBody()->write($content);
        return $response;
    }

    public function getGedcomAction(ServerRequestInterface $request): ResponseInterface {
        // No cross-origin requests or public access; the webtrees session is authoritative.
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();
        if (!Auth::check() || !Auth::isManager($tree, $user)) {
            return $this->response(403, 'Acesso restrito a gestores da árvore.', 'text/plain; charset=UTF-8');
        }
        // Configuration lives under webtrees data/, never in source control.
        $path = Webtrees::DATA_DIR . 'melo-pwa-config.php';
        if (!is_readable($path)) {
            return $this->response(503, 'Configuração privada ausente.', 'text/plain; charset=UTF-8');
        }
        $config = require $path;
        if (!is_array($config) || ($config['tree'] ?? null) !== $tree->name()
            || !is_array($config['roots'] ?? null)) {
            return $this->response(403, 'Árvore não autorizada.', 'text/plain; charset=UTF-8');
        }
        // Even managers get the regular member's privacy projection, not an admin backup.
        $service = Registry::container()->get(GedcomExportService::class);
        $export = $service->downloadResponse($tree, true, 'UTF-8', 'user', 'LF', 'familia', 'gedcom');
        $raw = (string) $export->getBody();
        if (strlen($raw) > 20 * 1024 * 1024) {
            return $this->response(413, 'Árvore grande demais para este teste.', 'text/plain; charset=UTF-8');
        }
        try {
            $projected = Scope::project($raw, $config['roots']);
        } catch (\RuntimeException $e) {
            return $this->response(422, $e->getMessage(), 'text/plain; charset=UTF-8');
        }
        return $this->response(200, $projected, 'text/x-gedcom; charset=UTF-8');
    }
};
