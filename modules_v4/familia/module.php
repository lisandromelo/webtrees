<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Module;

use FamiliaTheme\TreeGraph;
use FamiliaTheme\Face;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\VisitorBranch;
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
require_once __DIR__ . '/Face.php';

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
        View::registerCustomView('::login-page', 'familia::login-page');
        View::registerCustomView('::individual-page', 'familia::individual-page');
        View::registerCustomView('::media-page', 'familia::media-page');
        View::registerCustomView('::edit/reorder-media', 'familia::reorder-media');
        View::registerCustomView('::edit/new-individual', 'familia::new-individual');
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
        $scope = VisitorBranch::active($tree);
        if ($scope !== null) return $scope->people[$scope->root] ?? null;
        $xref = Auth::id() === null
            ? Session::get('familia_person_' . $tree->id(), '')
            : $tree->getUserPreference(Auth::user(), \Fisharebest\Webtrees\Contracts\UserInterface::PREF_TREE_ACCOUNT_XREF);
        $person = Registry::individualFactory()->make((string) $xref, $tree);

        return $person?->canShowName() ? $person : null;
    }

    public function simpleView(): bool
    {
        if (Session::get('family_visitor_branch')) return true;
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
            'branch'     => Validator::queryParams($request)->string('branch', ''),
            'title'      => I18N::translate('Family tree') . ' · ' . strip_tags($individual->fullName()),
            'tree'       => $tree,
        ]);
    }

    public function getMemoryAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $previous = Validator::queryParams($request)->isXref()->string('other_memory');
        $scope = VisitorBranch::active($tree);
        $media = \Fisharebest\Webtrees\DB::table('media')->where('m_file', $tree->id())->where('m_id', '<>', $previous)
            ->when($scope, static fn ($query) => $query->whereIn('m_id', array_keys($scope->media)))->get()
            ->map(Registry::mediaFactory()->mapper($tree))
            ->filter(static fn ($item) => $item?->canShow() && $item->firstImageFile() !== null);
        if ($media->isEmpty()) return response('');
        $featured = $media->random();
        return response(view('familia::memory', compact('tree', 'featured', 'media')));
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

    public function getFaceReferencesAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        if (!Auth::isEditor($tree)) return response([]);
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $records = \Fisharebest\Webtrees\DB::table('individuals')->where('i_file', $tree->id())
            ->where('i_gedcom', 'like', '%2 _FM_FACE %')->get()
            ->map(Registry::individualFactory()->mapper($tree));
        $references = [];
        foreach ($records as $person) {
            if (!$person->canShowName() || !$person->canEdit()) continue;
            foreach ($person->facts(['OBJE'], false, null, true) as $fact) {
                if ($fact->isPendingAddition() || $fact->attribute('_FM_FACE') === '') continue;
                $media = $fact->target();
                if (!$media instanceof \Fisharebest\Webtrees\Media || $media->xref() === $xref || !$media->canShow()) continue;
                $file = $media->firstImageFile();
                if (!$file || !($rect = Face::mark($person, $file))) continue;
                $references[] = [
                    'id' => $person->xref(), 'name' => strip_tags($person->fullName()),
                    'rect' => $rect, 'src' => $file->imageUrl(1000, 1000, 'contain'),
                ];
            }
        }
        return response($references, headers: ['cache-control' => 'private, no-store']);
    }

    public function getFaceSearchAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $query = trim(Validator::queryParams($request)->string('query'));
        if (!Auth::isEditor($tree) || mb_strlen($query) < 2) return response([]);
        $people = Registry::container()->get(\Fisharebest\Webtrees\Services\SearchService::class)
            ->searchIndividualNames([$tree], preg_split('/\s+/', $query), 0, 15);
        return response($people->filter(static fn ($person) => $person->canShowName() && $person->canEdit())
            ->map(static fn ($person) => ['id' => $person->xref(), 'name' => strip_tags($person->fullName() . ' ' . $person->lifespan())])
            ->values()->all(), headers: ['cache-control' => 'private, no-store']);
    }

    public function postFaceAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $body = Validator::parsedBody($request);
        $ids = Validator::parsedBody($request)->isXref();
        $media = Auth::checkMediaAccess(Registry::mediaFactory()->make($ids->string('xref'), $tree), true);
        $person = Auth::checkIndividualAccess(Registry::individualFactory()->make($ids->string('person'), $tree), true);
        $file = $media->firstImageFile();
        $rect = Face::rectangle($body->string('rectangle'));
        $remove = $body->boolean('remove', false);
        if (!$person->canShowName() || !$file || $file->factId() !== $body->string('fact_id') ||
            !($remove ? Face::remove($person, $file) : ($rect !== null && Face::save($person, $file, $rect, $body->boolean('portrait', false))))) {
            return response(['error' => 'Não foi possível salvar a marcação. Confira a foto e a pessoa selecionada.']);
        }
        return response(['pending' => $person->isPendingAddition(), 'name' => strip_tags($person->fullName()),
            'portrait' => Face::portraitUrl($person)]);
    }

    public function getPortraitAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $person = Auth::checkIndividualAccess(Registry::individualFactory()->make(Validator::queryParams($request)->isXref()->string('xref'), $tree));
        $file = Face::preferred($person);
        if (!$person->canShowName() || !$file || !$file->media()->canShow() || !($rect = Face::mark($person, $file))) {
            throw new \Fisharebest\Webtrees\Http\Exceptions\HttpNotFoundException('Retrato indisponível');
        }
        if (Auth::needsWatermark($tree)) {
            return redirect($file->imageUrl(320, 320, 'crop'));
        }
        return response(Face::crop($file, $rect), headers: ['content-type' => 'image/jpeg', 'cache-control' => 'private, no-store']);
    }

    public function postCaptionAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $body = Validator::parsedBody($request);
        $media = Auth::checkMediaAccess(Registry::mediaFactory()->make(Validator::parsedBody($request)->isXref()->string('xref'), $tree), true);
        $id = $body->string('fact_id');
        $title = trim($body->string('caption'));
        $fact = $media->facts(['FILE'])->first(static fn ($fact) => $fact->id() === $id && $fact->canEdit());
        if ($fact === null || $media->firstImageFile()?->factId() !== $id) {
            return response(['error' => 'A foto mudou. Recarregue a página antes de editar.']);
        }
        if ($title === '' || mb_strlen($title) > 255 || preg_match('/[\x00-\x1f\x7f]/', $title)) {
            return response(['error' => 'Informe uma legenda de até 255 caracteres em uma linha.']);
        }
        $title = Registry::elementFactory()->make('OBJE:FILE:TITL')->canonical($title);
        $original = $fact->gedcom();
        $updated = preg_replace_callback('/^2 TITL(?: [^\n]*)?(?:\n3 (?:CONT|CONC)(?: [^\n]*)?)*/m',
            static fn () => '2 TITL ' . $title, $original, 1, $count);
        if ($count === 0) {
            $updated .= "\n2 TITL " . $title;
        }
        if ($updated !== $original) {
            $media->updateFact($id, $updated, true);
        }
        return response(['caption' => $title, 'fact_id' => md5($updated), 'pending' => $media->isPendingAddition()]);
    }

    public function getProfileAction(ServerRequestInterface $request): ResponseInterface
    {
        $tree = Validator::attributes($request)->tree();
        $xref = Validator::queryParams($request)->isXref()->string('xref');
        $person = Auth::checkIndividualAccess(Registry::individualFactory()->make($xref, $tree), false, true);

        $profile = TreeGraph::profile($person, $this->personalProfile($tree));
        $profile['deleteButton'] = view('familia::delete-person', ['record' => $person, 'tree' => $tree, 'theme' => $this]);
        return response($profile, headers: ['cache-control' => 'private, no-store']);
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

        return response(TreeGraph::payload($individual, $mode, $spouses,
            Validator::queryParams($request)->string('branch', ''),
            Validator::queryParams($request)->integer('generations', 5)), headers: [
            'cache-control' => 'private, no-store, max-age=0',
        ]);
    }
};
