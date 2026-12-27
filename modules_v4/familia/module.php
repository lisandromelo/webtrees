<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Module;

use FamiliaTheme\TreeGraph;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Http\Controllers\HomePage;
use Fisharebest\Webtrees\Http\Controllers\SearchGeneral;
use Fisharebest\Webtrees\Http\Controllers\TreePage;
use Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction;
use Fisharebest\Webtrees\I18N;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\Services\ModuleService;
use Fisharebest\Webtrees\Tree;
use Fisharebest\Webtrees\Validator;
use Fisharebest\Webtrees\View;
use Psr\Http\Message\ResponseInterface;
use Psr\Http\Message\ServerRequestInterface;

use function asset;
use function response;
use function route;

require_once __DIR__ . '/TreeGraph.php';

return new class extends AbstractModule implements ModuleThemeInterface, ModuleCustomInterface {
    use ModuleThemeTrait;
    use ModuleCustomTrait;

    public function title(): string
    {
        return I18N::translate('Family');
    }

    public function description(): string
    {
        return I18N::translate('A modern family-app theme for this genealogy site.');
    }

    public function customModuleAuthorName(): string
    {
        return 'Família Melo';
    }

    public function customModuleVersion(): string
    {
        return '1.0.0';
    }

    public function customModuleLatestVersionUrl(): string
    {
        return '';
    }

    public function customModuleSupportUrl(): string
    {
        return '';
    }

    public function resourcesFolder(): string
    {
        return __DIR__ . '/resources/';
    }

    public function boot(): void
    {
        View::registerNamespace('familia', $this->resourcesFolder() . 'views/');
        View::registerCustomView('::layouts/default', 'familia::layouts/default');
        View::registerCustomView('::tree-page', 'familia::tree-page');
        View::registerCustomView('::individual-page', 'familia::individual-page');
        View::registerCustomView('::media-page', 'familia::media-page');
        View::registerCustomView('::modules/media-list/page', 'familia::gallery');
        View::registerCustomView('::modules/hourglass-chart/page', 'familia::hourglass-page');
    }

    /**
     * @return array<string>
     */
    public function stylesheets(): array
    {
        return [
            asset('css/webtrees.min.css'),
            $this->assetUrl('css/theme.css'),
        ];
    }

    public function customTranslations(string $language): array
    {
        if ($language !== 'pt-BR' && $language !== 'pt') {
            return [];
        }

        return [
            'Family' => 'Família',
            'A modern family-app theme for this genealogy site.' => 'Tema moderno, no estilo de aplicativo, para este site de genealogia.',
            'Home' => 'Início',
            'More' => 'Mais',
            'Our roots, our history.' => 'Nossas raízes, nossa história.',
            'Welcome to our family' => 'Bem-vindo à nossa família',
            'Meet the generations, discover the relationships and keep the stories that bring us together.' => 'Conheça as gerações, descubra os parentescos e preserve as histórias que nos unem.',
            'Explore the tree' => 'Explorar a árvore',
            'Discover the family' => 'Descubra a família',
            'Explore origins, ancestors and descendants.' => 'Explore as origens, os antepassados e os descendentes.',
            'Find relatives by name and browse the family lists.' => 'Encontre familiares pelo nome e percorra as listas da família.',
            'See ancestors, descendants and other family charts.' => 'Veja ascendentes, descendentes e outros gráficos da família.',
            'Search people, families and places.' => 'Pesquise pessoas, famílias e lugares.',
            'Main navigation' => 'Navegação principal',
            'Close menu' => 'Fechar menu',
            'Select a person, explore the branches and tap a card to open that relative.' => 'Selecione uma pessoa, explore os ramos e toque nos cartões para conhecer cada familiar.',
            'Descendants' => 'Descendentes',
            'Ancestors' => 'Ascendentes',
            'Both' => 'Ambos',
            'Show spouses' => 'Mostrar cônjuges',
            'Hourglass · Reference' => 'Ampulheta · Referência',
            'Reference' => 'Referência',
            'Tree zoom' => 'Zoom da árvore',
            'Zoom out' => 'Diminuir zoom',
            'Zoom in' => 'Aumentar zoom',
            'Fit' => 'Ajustar',
            'Center' => 'Centralizar',
            'Full screen' => 'Tela cheia',
        ];
    }

    public function coverUrl(): string
    {
        return $this->assetUrl('img/family.jpg');
    }

    public function scriptUrl(): string
    {
        return $this->assetUrl('js/theme.js');
    }

    public function treeScriptUrl(): string
    {
        return $this->assetUrl('js/tree.js');
    }

    public function treeChartUrl(Individual $individual, string $mode = 'desc', bool $spouses = true): string
    {
        return route(ModuleAction::class, [
            'module'  => $this->name(),
            'action'  => 'Chart',
            'tree'    => $individual->tree()->name(),
            'xref'    => $individual->xref(),
            'mode'    => $mode,
            'spouses' => $spouses ? '1' : '0',
        ]);
    }

    public function treeDataUrl(Tree $tree): string
    {
        return route(ModuleAction::class, [
            'module' => $this->name(),
            'action' => 'TreeData',
            'tree'   => $tree->name(),
        ]);
    }

    public function homeUrl(Tree|null $tree): string
    {
        return $tree instanceof Tree
            ? route(TreePage::class, ['tree' => $tree->name()])
            : route(HomePage::class);
    }

    public function personalProfile(Tree $tree): Individual|null
    {
        $xref = Auth::id() === null
            ? Session::get('familia_person_' . $tree->id(), '')
            : $tree->getUserPreference(Auth::user(), \Fisharebest\Webtrees\Contracts\UserInterface::PREF_TREE_ACCOUNT_XREF);
        $person = Registry::individualFactory()->make((string) $xref, $tree);

        return $person?->canShowName() ? $person : null;
    }

    public function simpleView(): bool
    {
        $mode = Registry::container()->get(ServerRequestInterface::class)->getQueryParams()['familia_view'] ?? null;
        if (in_array($mode, ['simple', 'professional'], true)) {
            Session::put('familia_view', $mode);
        }
        return Session::get('familia_view') !== 'professional';
    }

    public function memoriesUrl(Tree $tree): string
    {
        return Registry::container()->get(MediaListModule::class)->listUrl($tree, $this->simpleView() ? ['go' => 1, 'subdirs' => 1, 'max' => 40] : []);
    }

    public function relationshipUrl(Individual $person, Individual|null $reference = null): string
    {
        return Registry::container()->get(RelationshipsChartModule::class)->chartUrl(
            $person,
            $reference === null ? [] : ['xref2' => $reference->xref()]
        );
    }

    public function treeUrl(Tree|null $tree): string
    {
        if (!$tree instanceof Tree) {
            return $this->homeUrl($tree);
        }

        $individual = $tree->significantIndividual(Auth::user());

        return $this->treeChartUrl($this->visibleChartIndividual($individual), 'both');
    }

    public function peopleUrl(Tree|null $tree): string
    {
        if (!$tree instanceof Tree) {
            return $this->homeUrl($tree);
        }

        if ($this->simpleView()) {
            return route(ModuleAction::class, ['module' => $this->name(), 'action' => 'People', 'tree' => $tree->name()]);
        }
        $list = Registry::container()->get(IndividualListModule::class);

        return $list instanceof IndividualListModule
            ? $list->listUrl($tree)
            : $this->homeUrl($tree);
    }

    public function searchUrl(Tree|null $tree): string
    {
        return $tree instanceof Tree
            ? route(SearchGeneral::class, ['tree' => $tree->name()])
            : $this->homeUrl($tree);
    }

    private function visibleChartIndividual(Individual $individual): Individual
    {
        if ($individual->canShowName()) {
            return $individual;
        }

        $queue = [$individual];
        $seen = [];

        while ($queue !== []) {
            $person = array_shift($queue);
            $xref = $person->xref();
            if (isset($seen[$xref])) {
                continue;
            }
            $seen[$xref] = true;

            foreach ($person->childFamilies() as $family) {
                foreach ($family->spouses() as $parent) {
                    if (!$parent instanceof Individual) {
                        continue;
                    }
                    if ($parent->canShowName()) {
                        return $parent;
                    }
                    $queue[] = $parent;
                }
            }
        }

        return $individual;
    }

    public function currentSection(): string
    {
        $request = Registry::container()->get(ServerRequestInterface::class);
        $controller = (string) $request->getAttribute('route')?->controller;
        $base = basename(strtr($controller, ['\\' => '/']));
        $action = (string) $request->getAttribute('action');

        return match (true) {
            $base === 'TreePage' => 'home',
            $base === 'IndividualListModule' || ($base === 'ModuleAction' && $action === 'People') => 'people',
            str_contains($base, 'Search') => 'search',
            str_contains($base, 'Chart') => 'tree',
            $base === 'ModuleAction' && $action === 'Chart' => 'tree',
            default => '',
        };
    }

    public function icon(string $name): string
    {
        $icons = [
            'home' => '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
            'tree' => '<rect x="9" y="2" width="6" height="6" rx="1.5"/><rect x="2" y="16" width="6" height="6" rx="1.5"/><rect x="16" y="16" width="6" height="6" rx="1.5"/><path d="M12 8v4M5 16v-4h14v4"/>',
            'people' => '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-4"/><circle cx="9" cy="7" r="4"/><path d="M16 3a4 4 0 0 1 0 8"/>',
            'chart' => '<path d="M4 19V5M4 19h16"/><path d="m8 15 3-4 3 2 5-7"/>',
            'list' => '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
            'report' => '<path d="M12 7C8 4 5 4 2 5v14c4-1 7 0 10 2 3-2 6-3 10-2V5c-3-1-6-1-10 2v14"/>',
            'search' => '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
            'more' => '<path d="M4 6h16M4 12h16M4 18h16"/>',
            'close' => '<path d="M6 6l12 12M18 6 6 18"/>',
            'user' => '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
        ];

        return '<svg class="fm-icon" viewBox="0 0 24 24" aria-hidden="true">' . ($icons[$name] ?? $icons['more']) . '</svg>';
    }

    public function menuIcon(string $class): string
    {
        return match (true) {
            str_contains($class, 'menu-tree') => 'home',
            str_contains($class, 'menu-chart') => 'chart',
            str_contains($class, 'menu-list') => 'list',
            str_contains($class, 'menu-report') => 'report',
            str_contains($class, 'menu-search') => 'search',
            str_contains($class, 'menu-login') || str_contains($class, 'menu-logout') || str_contains($class, 'menu-my') => 'user',
            default => 'more',
        };
    }

    public function getChartAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $user = Validator::attributes($request)->user();
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $mode = Validator::queryParams($request)->string('mode', 'desc');
        $spouses = Validator::queryParams($request)->boolean('spouses', true);

        if (!in_array($mode, ['asc', 'desc', 'both'], true)) {
            $mode = 'desc';
        }

        $individual = Registry::individualFactory()->make($xref, $tree);
        $individual = Auth::checkIndividualAccess($individual, false, true);

        return $this->viewResponse('familia::hourglass-page', [
            'individual' => $individual,
            'mode'       => $mode,
            'spouses'    => $spouses,
            'title'      => I18N::translate('Family tree') . ' · ' . strip_tags($individual->fullName()),
            'tree'       => $tree,
        ]);
    }

    public function getPeopleAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $list = Registry::container()->get(IndividualListModule::class);
        Auth::checkComponentAccess($list, ModuleListInterface::class, $tree, Auth::user());
        if (!$this->simpleView()) {
            return redirect($list->listUrl($tree));
        }
        return $this->viewResponse('familia::people', [
            'title' => 'Pessoas',
            'tree' => $tree,
            'theme' => $this,
            'reference' => $this->personalProfile($tree),
        ]);
    }

    public function getProfileAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $person = Auth::checkIndividualAccess(Registry::individualFactory()->make($xref, $tree), false, true);

        return response(TreeGraph::profile($person, $this->personalProfile($tree)), headers: ['cache-control' => 'private, no-store']);
    }

    public function getTreeDataAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $mode = Validator::queryParams($request)->string('mode', 'desc');
        $spouses = Validator::queryParams($request)->boolean('spouses', true);

        if (!in_array($mode, ['asc', 'desc', 'both'], true)) {
            $mode = 'desc';
        }

        $individual = Registry::individualFactory()->make($xref, $tree);
        $individual = Auth::checkIndividualAccess($individual, false, true);

        return response(TreeGraph::payload($individual, $mode, $spouses), headers: [
            'cache-control' => 'private, no-store, max-age=0',
        ]);
    }
};
