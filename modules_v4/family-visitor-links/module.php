<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Module;

use Fisharebest\Webtrees\DB;
use Fisharebest\Webtrees\VisitorBranch;
use Fisharebest\Webtrees\Http\Controllers\IndividualPage;
use Fisharebest\Webtrees\Http\Controllers\Login;
use Fisharebest\Webtrees\Http\Controllers\MediaPage;
use Fisharebest\Webtrees\Http\Controllers\MediaFileThumbnail;
use Fisharebest\Webtrees\Http\Controllers\MediaFileDownload;
use Fisharebest\Webtrees\Http\Controllers\TomSelectIndividual;
use Psr\Http\Server\MiddlewareInterface;
use Psr\Http\Server\RequestHandlerInterface;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Http\Exceptions\HttpForbiddenException;
use Fisharebest\Webtrees\Http\Exceptions\HttpNotFoundException;
use Fisharebest\Webtrees\I18N;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Tree;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\View;
use Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction;
use Fisharebest\Webtrees\Http\Controllers\TreePage;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\Webtrees;
use Illuminate\Support\Collection;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

use function route;
use function redirect;
use function random_bytes;
use function hash;
use function bin2hex;
use function time;

return new class extends AbstractModule implements ModuleConfigInterface, ModuleCustomInterface, MiddlewareInterface
{
    use ModuleConfigTrait;
    use ModuleCustomTrait;

    private const TABLE = 'family_visitor_links';

    public function title(): string
    {
        return 'Links temporários';
    }

    public function description(): string
    {
        return 'Cria e revoga endereços temporários de acesso somente leitura.';
    }

    public function customModuleAuthorName(): string { return 'Lisandro Melo'; }
    public function customModuleVersion(): string { return '0.2.0'; }
    public function customModuleSupportUrl(): string { return 'https://github.com/lisandromelo/webtrees'; }
    public function resourcesFolder(): string { return __DIR__ . '/resources/'; }

    public function boot(): void
    {
        View::registerNamespace('family-visitor-links', $this->resourcesFolder() . 'views/');
    }

    public function process(ServerRequestInterface $request, RequestHandlerInterface $handler): ResponseInterface
    {
        $tree = $request->getAttribute('tree');
        if ($tree instanceof Tree && Session::get('family_visitor_branch') && Session::get('family_visitor_tree_id') !== $tree->id()) {
            throw new HttpForbiddenException();
        }
        $scope = $tree instanceof Tree ? VisitorBranch::active($tree) : null;
        if ($scope !== null) {
            $controller = $request->getAttribute('route')->controller;
            $xref = $request->getAttribute('xref') ?? $request->getQueryParams()['xref'] ?? '';
            if (!is_string($xref)) throw new HttpForbiddenException();
            $allowed = match ($controller) {
                Login::class, TreePage::class, MediaListModule::class, TomSelectIndividual::class => true,
                IndividualPage::class => isset($scope->people[$xref]),
                MediaPage::class, MediaFileThumbnail::class, MediaFileDownload::class => isset($scope->media[$xref]),
                ModuleAction::class => $request->getAttribute('module') === '_familia_' && match ($request->getAttribute('action')) {
                    'People', 'Memory' => true,
                    'Chart', 'TreeData', 'Profile', 'Portrait' => isset($scope->people[$xref]),
                    default => false,
                },
                default => false,
            };
            if (!$allowed) throw new HttpForbiddenException();
        }
        return $handler->handle($request);
    }

    public function getAdminAction(ServerRequestInterface $request): ResponseInterface
    {
        $this->layout = 'layouts/administration';

        $trees = $this->trees();
        $tree = $this->layoutTree($request, $trees);
        $trees_by_id = $trees->keyBy(static fn (Tree $candidate): int => $candidate->id());
        $links = [];

        foreach (DB::table(self::TABLE)->orderByDesc('id')->get() as $row) {
            $row_tree = $trees_by_id->get((int) $row->tree_id);
            $expired = $row->expires_at !== null && strtotime((string) $row->expires_at) < time();

            if ($row->revoked_at !== null) {
                $status = 'Revogado';
                $badge = 'text-bg-secondary';
            } elseif ($expired) {
                $status = 'Expirado';
                $badge = 'text-bg-warning';
            } else {
                $status = 'Ativo';
                $badge = 'text-bg-success';
            }

            $links[] = [
                'id'          => (int) $row->id,
                'tree_title'  => $row_tree?->title() ?? 'Árvore removida',
                'label'       => $row->label !== '' ? (string) $row->label : '—',
                'person'      => $this->personLabel($row_tree, $this->storedXref($row)),
                'created_at'  => $this->formatWhen((string) $row->created_at),
                'expires_at'  => $row->expires_at === null ? 'Sem expiração' : $this->formatWhen((string) $row->expires_at),
                'status'      => $status,
                'badge'       => $badge,
                'can_revoke'  => $status === 'Ativo',
            ];
        }

        return $this->viewResponse('family-visitor-links::page', [
            'title'      => $this->title(),
            'tree'       => $tree,
            'trees'      => $trees,
            'links'      => $links,
            'create_url' => $this->actionUrl('Create', $tree),
            'unions_url' => $this->actionUrl('Unions', $tree),
            'revoke_url' => $this->actionUrl('Revoke', $tree),
            'delete_url' => $this->actionUrl('Delete', $tree),
        ]);
    }

    private function unions(Individual $person): array
    {
        $unions = [];
        foreach ($person->spouseFamilies() as $family) {
            if (!$family->canShow()) continue;
            $names = [];
            foreach ($family->spouses() as $partner) {
                if ($partner instanceof Individual && $partner->xref() !== $person->xref() && $partner->canShowName()) {
                    $names[] = strip_tags($partner->fullName());
                }
            }
            if ($names !== []) $unions[$family->xref()] = implode(' / ', $names);
        }
        return $unions;
    }

    public function getUnionsAction(ServerRequestInterface $request): ResponseInterface
    {
        if (!Auth::isAdmin()) throw new HttpForbiddenException();
        $tree = $this->findTree(Validator::queryParams($request)->integer('tree_id'));
        if (!$tree) throw new HttpNotFoundException();
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $person = Registry::individualFactory()->make($xref, $tree);
        if (!$person instanceof Individual) throw new HttpNotFoundException();
        return response($this->unions($person), headers: ['cache-control' => 'private, no-store']);
    }

    public function postCreateAction(ServerRequestInterface $request): ResponseInterface
    {
        if (!Auth::isAdmin()) { throw new HttpForbiddenException(); }
        $tree_id = Validator::parsedBody($request)->integer('tree_id');
        $label = Validator::parsedBody($request)->string('label', '');
        $days = Validator::parsedBody($request)->integer('days', 0);
        $tree = $this->findTree($tree_id);
        if ($tree === null) { throw new HttpNotFoundException(); }
        $default_xref = $this->defaultXref($request, $tree);
        $branch = Validator::parsedBody($request)->string('branch', '');
        if ($branch !== '') {
            $person = $default_xref === '' ? null : Registry::individualFactory()->make($default_xref, $tree);
            if (!$person instanceof Individual || ($branch !== 'all' && !isset($this->unions($person)[$branch]))) {
                throw new HttpNotFoundException();
            }
        }
        $token = bin2hex(random_bytes(32));
        $expires_at = $days > 0 ? date('Y-m-d H:i:s', time() + min($days, 3650) * 86400) : null;
        DB::table(self::TABLE)->insert([
            'tree_id' => $tree->id(),
            'token_hash' => hash('sha256', $token),
            'created_at' => date('Y-m-d H:i:s'),
            'expires_at' => $expires_at,
            'label' => $label,
            'branch' => $branch ?: null,
            'default_xref' => $default_xref !== '' ? $default_xref : null,
        ]);
        // Token is shown once so the administrator can copy it. Only the hash is stored.
        $url = route(ModuleAction::class, ['module' => $this->name(), 'action' => 'Visitor', 'token' => $token]);
        $pwa_url = $this->pwaEnabled($tree)
            ? route(ModuleAction::class, ['module' => $this->name(), 'action' => 'Pwa', 'token' => $token])
            : null;

        $this->layout = 'layouts/administration';

        return $this->viewResponse('family-visitor-links::created', [
            'title'       => 'Link criado',
            'links_title' => $this->title(),
            'tree'        => $tree,
            'url'         => $url,
            'pwa_url'     => $pwa_url,
            'admin_url'   => $this->adminUrl($tree),
            'label'       => $label,
            'expires_at'  => $expires_at === null ? 'Sem expiração' : $this->formatWhen($expires_at),
            'tree_title'  => $tree->title(),
            'person'      => $this->personLabel($tree, $default_xref),
        ]);
    }

    public function postRevokeAction(ServerRequestInterface $request): ResponseInterface
    {
        if (!Auth::isAdmin(Validator::attributes($request)->user())) { throw new HttpForbiddenException(); }
        $id = Validator::parsedBody($request)->integer('id');
        DB::table(self::TABLE)->where('id','=',$id)->whereNull('revoked_at')->update(['revoked_at'=>date('Y-m-d H:i:s')]);
        $tree = Validator::attributes($request)->treeOptional();
        return redirect($this->adminUrl($tree));
    }

    public function postDeleteAction(ServerRequestInterface $request): ResponseInterface
    {
        if (!Auth::isAdmin(Validator::attributes($request)->user())) {
            throw new HttpForbiddenException();
        }

        $id = Validator::parsedBody($request)->integer('id');
        DB::table(self::TABLE)
            ->where('id', $id)
            ->where(static fn ($query) => $query->whereNotNull('revoked_at')
                ->orWhere('expires_at', '<', date('Y-m-d H:i:s')))
            ->delete();

        return redirect($this->adminUrl(Validator::attributes($request)->treeOptional()));
    }

    public function getVisitorAction(ServerRequestInterface $request): ResponseInterface
    {
        return $this->openVisitor($request, false);
    }

    public function getPwaAction(ServerRequestInterface $request): ResponseInterface
    {
        return $this->openVisitor($request, true);
    }

    private function pwaEnabled(Tree $tree): bool
    {
        $path = Webtrees::DATA_DIR . 'melo-pwa-config.php';
        if (!is_readable($path)) return false;
        try {
            $config = require $path;
        } catch (\Throwable) {
            return false;
        }
        return is_array($config) && ($config['tree'] ?? null) === $tree->name()
            && is_array($config['roots'] ?? null) && count($config['roots']) === 2;
    }

    private function openVisitor(ServerRequestInterface $request, bool $pwa): ResponseInterface
    {
        $token = Validator::queryParams($request)->string('token');
        if ($token === '') {
            throw new HttpNotFoundException();
        }

        $link = DB::table(self::TABLE)
            ->where('token_hash', '=', hash('sha256', $token))
            ->whereNull('revoked_at')
            ->first();

        if ($link === null || ($link->expires_at !== null && strtotime($link->expires_at) < time())) {
            throw new HttpForbiddenException('This visitor link is invalid, revoked, or expired.');
        }

        $tree = $this->findTree((int) $link->tree_id);
        if ($tree === null || ($pwa && !$this->pwaEnabled($tree))) {
            throw new HttpNotFoundException();
        }

        // Replace any signed-in account. The same browser must not keep administrator rights.
        $language = Session::get('language');
        $theme = Session::get('theme');
        Session::regenerate(true);
        Session::put('initiated', true);
        if (is_string($language) && $language !== '') {
            Session::put('language', $language);
        }
        if (is_string($theme) && $theme !== '') {
            Session::put('theme', $theme);
        }
        Session::put('family_visitor_link_id', (int) $link->id);
        Session::put('family_visitor_tree_id', (int) $link->tree_id);
        if (!$pwa && !empty($link->branch)) {
            Session::put('family_visitor_branch', $link->branch);
            Session::put('familia_view', 'simple');
            Session::put('theme', '_familia_');
        }

        $default_xref = $this->storedXref($link);
        $individual = $default_xref === '' ? null : Registry::individualFactory()->make($default_xref, $tree);

        if ($individual instanceof Individual && $individual->canShow()) {
            Session::put('family_visitor_default_xref', $individual->xref());
        }

        // The token never reaches the PWA document, its history fragment,
        // local storage or service worker. Only the established cookie is used.
        $destination = $pwa
            ? rtrim(Validator::attributes($request)->string('base_url'), '/') . '/pwa/'
            : route(TreePage::class, ['tree' => $tree->name()]);
        if (!$pwa && !empty($link->branch) && $individual instanceof Individual && $individual->canShow()) {
            $destination = route(ModuleAction::class, [
                'module' => '_familia_', 'action' => 'Chart', 'tree' => $tree->name(),
                'xref' => $individual->xref(), 'mode' => 'both', 'spouses' => '1', 'branch' => $link->branch,
            ]);
        }
        return redirect($destination)
            ->withHeader('Cache-Control', 'private, no-store')
            ->withHeader('Referrer-Policy', 'no-referrer');
    }

    private function storedXref(object $row): string
    {
        if (!property_exists($row, 'default_xref') || !is_string($row->default_xref)) {
            return '';
        }

        return $row->default_xref;
    }

    private function defaultXref(ServerRequestInterface $request, Tree $tree): string
    {
        $xref = Validator::parsedBody($request)->string('default_xref', '');

        if ($xref === '') {
            return '';
        }

        $xref = Validator::parsedBody($request)->isXref()->string('default_xref');
        $individual = Registry::individualFactory()->make($xref, $tree);

        if (!$individual instanceof Individual) {
            throw new HttpNotFoundException();
        }

        return $individual->xref();
    }

    /**
     * HTML for the person this link opens on. Empty means the tree default.
     */
    private function personLabel(Tree|null $tree, string $xref): string
    {
        if ($xref === '' || !$tree instanceof Tree) {
            return 'Padrão da árvore';
        }

        $individual = Registry::individualFactory()->make($xref, $tree);

        return $individual instanceof Individual ? $individual->fullName() : e($xref);
    }

    private function findTree(int $tree_id): Tree|null
    {
        if ($tree_id <= 0) {
            return null;
        }

        $row = DB::table('gedcom')->where('gedcom_id', '=', $tree_id)->first();

        return $row === null ? null : Tree::fromDB($row);
    }

    /**
     * @return Collection<int,Tree>
     */
    private function trees(): Collection
    {
        return DB::table('gedcom')
            ->where('gedcom_id', '>', 0)
            ->orderBy('sort_order')
            ->orderBy('title')
            ->get()
            ->map(static fn (object $row): Tree => Tree::fromDB($row))
            ->values();
    }

    /**
     * @param Collection<int,Tree> $trees
     */
    private function layoutTree(ServerRequestInterface $request, Collection $trees): Tree|null
    {
        $attribute = $request->getAttribute('tree');

        if ($attribute instanceof Tree) {
            $match = $trees->first(static fn (Tree $tree): bool => $tree->id() === $attribute->id());

            if ($match instanceof Tree) {
                return $match;
            }
        }

        $first = $trees->first();

        return $first instanceof Tree ? $first : null;
    }

    private function adminUrl(Tree|null $tree): string
    {
        return $this->actionUrl('Admin', $tree);
    }

    private function actionUrl(string $action, Tree|null $tree): string
    {
        $parameters = [
            'module' => $this->name(),
            'action' => $action,
        ];

        if ($tree instanceof Tree) {
            $parameters['tree'] = $tree->name();
        }

        return route(ModuleAction::class, $parameters);
    }

    private function formatWhen(string $value): string
    {
        $format = trim(strtr(I18N::dateFormat(), ['%' => ''])) . ' H:i';

        return Registry::timestampFactory()->fromString($value)->translatedFormat($format);
    }
};
