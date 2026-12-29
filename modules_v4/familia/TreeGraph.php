<?php

declare(strict_types=1);

namespace FamiliaTheme;

use Fisharebest\Webtrees\VisitorBranch;
use Fisharebest\Webtrees\Family;
use Fisharebest\Webtrees\I18N;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Services\LinkedRecordService;

final class TreeGraph
{
    private const int LIMIT = 1500;
    private const int MAX_DEPTH = 16;

    /**
     * @return array{root:string,branch:string,people:list<array<string,mixed>>,truncated:bool}
     */
    public static function payload(Individual $root, string $mode, bool $spouses, string $branch = '', int $generations = 5): array
    {
        $people = [];
        $truncated = false;

        $scope = VisitorBranch::active($root->tree());
        if ($scope !== null) $branch = $root->xref() === $scope->root ? $scope->branch : '';
        $generations = max(1, min(self::MAX_DEPTH, $generations));
        if ($branch !== '' && $branch !== 'all' && !$root->spouseFamilies()->contains(
            static fn (Family $family) => $family->xref() === $branch
        )) {
            $branch = '';
        }
        self::collect($root, $mode, $spouses, $people, $truncated, $branch, $generations);

        return [
            'root' => $root->xref(),
            'branch' => $branch,
            'people' => array_values($people),
            'truncated' => $truncated,
        ];
    }

    /**
     * @param array<string,array<string,mixed>> $people
     */
    private static function collect(Individual $root, string $mode, bool $spouses, array &$people, bool &$truncated, string $branch, int $generations): void
    {
        $scope = VisitorBranch::active($root->tree());
        $queue = [[$root, 0, 'root']];
        $seen = [];

        while ($queue !== []) {
            [$person, $depth, $reason] = array_shift($queue);
            $xref = $person->xref();

            if (isset($seen[$xref]) || ($scope !== null && !isset($scope->people[$xref]))) {
                continue;
            }

            if (count($people) >= self::LIMIT || $depth > self::MAX_DEPTH) {
                $truncated = true;
                continue;
            }

            $seen[$xref] = true;
            $people[$xref] = self::person($person);

            if ($reason === 'root' && $branch !== '' && $branch !== 'all') {
                $units = array_values(array_filter($people[$xref]['familyUnits'], static fn ($unit) => $unit['id'] === $branch));
                $people[$xref]['familyUnits'] = $units;
                $people[$xref]['spouses'] = $units[0]['partners'] ?? [];
                $people[$xref]['children'] = $units[0]['children'] ?? [];
            }
            if ($reason === 'spouse' || $reason === 'sibling') {
                continue;
            }

            if ($depth + 1 < $generations && $reason !== 'child' && ($mode === 'asc' || $mode === 'both')) {
                foreach ($person->childFamilies() as $family) {
                    if ($scope !== null) continue;
                    foreach ($family->children() as $sibling) {
                        if ($sibling->canShowName() && !isset($seen[$sibling->xref()])) {
                            $queue[] = [$sibling, $depth, 'sibling'];
                        }
                    }
                }
                foreach (self::parents($person) as $parent) {
                    $queue[] = [$parent, $depth + 1, 'parent'];
                }
            }

            if ($depth + 1 < $generations && $reason !== 'parent' && ($mode === 'desc' || $mode === 'both')) {
                foreach (self::children($person) as $child) {
                    if ($reason === 'root' && $branch !== '' && $branch !== 'all' &&
                        !in_array($child->xref(), $units[0]['children'] ?? [], true)) continue;
                    $queue[] = [$child, $depth + 1, 'child'];
                }
            }

            if ($spouses) {
                foreach (self::spouses($person) as $spouse) {
                    if (!isset($seen[$spouse->xref()])) {
                        if ($reason === 'root' && !in_array($spouse->xref(), $people[$xref]['spouses'], true)) continue;
                        $queue[] = [$spouse, $depth, $reason === 'root' && $branch !== '' ? 'parent' : 'spouse'];
                    }
                }
            }
        }
    }

    /**
     * @return array<string,mixed>
     */
    private static function person(Individual $individual): array
    {
        $visible = $individual->canShowName();
        $name = strip_tags($individual->fullName());
        $photo = '';

        if ($visible) {
            $photo = Face::portraitUrl($individual, 86);
        }

        $birth = $visible ? $individual->getBirthDate()->yearOnly()->display() : '';
        $death = $visible ? $individual->getDeathDate()->yearOnly()->display() : '';
        $years = '';
        if ($birth !== '' || $death !== '') {
            $years = $birth . '–' . $death;
        } elseif ($visible && $individual->isDead()) {
            $years = '†';
        }

        $parents = [];
        foreach (self::parents($individual) as $parent) {
            $parents[] = $parent->xref();
        }

        $spouses = [];
        foreach (self::spouses($individual) as $spouse) {
            $spouses[] = $spouse->xref();
        }

        $units = [];
        $scope = VisitorBranch::active($individual->tree());
        foreach ($individual->spouseFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            if (!$family instanceof Family) {
                continue;
            }

            $partners = [];
            foreach ($family->spouses() as $spouse) {
                if ($spouse instanceof Individual && $spouse->xref() !== $individual->xref()) {
                    $partners[] = $spouse->xref();
                }
            }

            $children = [];
            foreach ($family->children() as $child) {
                if (!$child instanceof Individual) {
                    continue;
                }

                $child_parents = [];
                foreach (self::parents($child) as $parent) {
                    $child_parents[] = $parent->xref();
                }

                $linked = true;
                foreach ($partners as $partner) {
                    if (!in_array($partner, $child_parents, true)) {
                        $linked = false;
                        break;
                    }
                }

                if ($linked) {
                    if ($scope === null || isset($scope->people[$child->xref()])) $children[] = $child->xref();
                }
            }

            if ($partners !== [] || $children !== []) {
                $units[] = [
                    'id' => $family->xref(),
                    'partners' => $partners,
                    'children' => $children,
                ];
            }
        }

        if ($scope !== null) {
            $parents = array_values(array_intersect($parents, array_keys($scope->people)));
            $spouses = array_values(array_intersect($spouses, array_keys($scope->people)));
        }
        return [
            'id' => $individual->xref(),
            'name' => $name !== '' ? $name : I18N::translate('Private'),
            'initials' => self::initials($visible ? $name : ''),
            'sex' => $individual->sex()->value,
            'photo' => $photo,
            'years' => $years,
            'deceased' => $visible && $individual->isDead(),
            'url' => $visible ? $individual->url() : '',
            'children' => array_map(static fn (Individual $child): string => $child->xref(), self::children($individual)),
            'actions' => $visible && $individual->canEdit() ? self::actions($individual) : [],
            'parents' => $parents,
            'spouses' => $spouses,
            'familyUnits' => $units,
        ];
    }

    /**
     * @return list<Individual>
     */
    private static function parents(Individual $individual): array
    {
        $parents = [];
        $scope = VisitorBranch::active($individual->tree());
        foreach ($individual->childFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            if (!$family instanceof Family) {
                continue;
            }
            foreach ($family->spouses() as $parent) {
                if ($parent instanceof Individual) {
                    $parents[$parent->xref()] = $parent;
                }
            }
        }

        return array_values($parents);
    }

    /**
     * @return list<Individual>
     */
    private static function spouses(Individual $individual): array
    {
        $spouses = [];
        $scope = VisitorBranch::active($individual->tree());
        foreach ($individual->spouseFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            if (!$family instanceof Family) {
                continue;
            }
            foreach ($family->spouses() as $spouse) {
                if ($spouse instanceof Individual && $spouse->xref() !== $individual->xref()) {
                    $spouses[$spouse->xref()] = $spouse;
                }
            }
        }

        return array_values($spouses);
    }

    /**
     * @return list<Individual>
     */
    private static function children(Individual $individual): array
    {
        $children = [];
        $scope = VisitorBranch::active($individual->tree());
        foreach ($individual->spouseFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            if (!$family instanceof Family) {
                continue;
            }
            foreach ($family->children() as $child) {
                if ($child instanceof Individual && ($scope === null || isset($scope->people[$child->xref()]))) {
                    $children[$child->xref()] = $child;
                }
            }
        }

        return array_values($children);
    }

    private static function initials(string $name): string
    {
        $parts = preg_split('/\s+/', trim($name)) ?: [];
        $parts = array_values(array_filter($parts, static fn (string $part): bool => $part !== '' && $part !== '…'));

        if ($parts === []) {
            return '?';
        }

        $first = mb_substr($parts[0], 0, 1);
        $last = count($parts) > 1 ? mb_substr($parts[count($parts) - 1], 0, 1) : '';

        return mb_strtoupper($first . $last);
    }

    public static function profile(Individual $person, Individual|null $reference): array
    {
        $scope = VisitorBranch::active($person->tree());
        $profile = self::person($person);
        $profile['photos'] = [];
        $profile['facts'] = [];
        $profile['notes'] = [];
        $profile['family'] = [];
        if (!$person->canShowName()) {
            return $profile;
        }
        $profile['relationship'] = $reference === null ? '' : ($reference->xref() === $person->xref()
            ? 'Você'
            : \Fisharebest\Webtrees\Registry::container()->get(\Fisharebest\Webtrees\Services\RelationshipService::class)->getCloseRelationshipName($reference, $person));
        $birth = $person->getBirthDate();
        $end = $person->isDead() ? $person->getDeathDate() : new \Fisharebest\Webtrees\Date(strtoupper(date('d M Y')));
        $profile['birth'] = strip_tags($birth->display());
        $profile['age'] = (new \Fisharebest\Webtrees\Age($birth, $end))->toString();
        $profile['place'] = $person->getBirthPlace()->gedcomName();
        foreach ($person->facts(['OBJE'], false, null, true) as $fact) {
            $media = $fact->target();
            if ($media instanceof \Fisharebest\Webtrees\Media && $media->canShow()) {
                $file = $media->firstImageFile();
                if ($file !== null && $file->isImage()) {
                    $profile['photos'][] = ['src' => $file->imageUrl(140, 140, 'crop'), 'url' => $media->url()];
                }
            }
        }
        foreach ($person->facts(['NOTE']) as $fact) {
            $note = $fact->target();
            if ($note instanceof \Fisharebest\Webtrees\Note && $note->canShow()) {
                $profile['notes'][] = $note->getNote();
            } elseif (!str_starts_with($fact->value(), '@')) {
                $profile['notes'][] = $fact->value();
            }
        }
        $timeline = $person->facts(['EVEN', 'BIRT', 'BAPM', 'CHR', 'EDUC', 'OCCU', 'RESI', 'EMIG', 'IMMI', 'DEAT', 'BURI']);
        foreach ($person->spouseFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            $timeline = $timeline->merge($family->facts(['MARR', 'DIV', 'ENGA', '_NMR']));
            foreach ($family->children() as $child) {
                if ($child->canShowName() && ($scope === null || isset($scope->people[$child->xref()]))) {
                    $timeline = $timeline->merge($child->facts(['BIRT']));
                }
            }
        }
        // Keep the original fact ID and TYPE so both panels edit the same event.
        $links = Registry::container()->get(LinkedRecordService::class);
        $pattern = '/\n2 _?ASSO @' . preg_quote($person->xref(), '/') . '@(?=\n|$)/';
        foreach (['ASSO', '_ASSO'] as $tag) {
            $owners = $links->linkedIndividuals($person, $tag)->concat($links->linkedFamilies($person, $tag));
            foreach ($owners as $owner) {
                if (!$owner->canShow() || !$owner->canShowName() || ($scope !== null && !$scope->includes($owner))) continue;
                foreach ($owner->facts([], false, null, true) as $event) {
                    if (preg_match($pattern, $event->gedcom())) $timeline->push($event);
                }
            }
        }
        $timeline = $timeline->unique(static fn ($event) => $event->record()->xref() . ':' . $event->id())->values();
        foreach (\Fisharebest\Webtrees\Registry::container()->get(\Fisharebest\Webtrees\Services\FactSortService::class)->sort($timeline) as $fact) {
            $owner = $fact->record();
            $label = strip_tags($fact->label());
            if ($owner instanceof Family) {
                $label .= ' · ' . strip_tags($owner->fullName());
            } elseif ($owner->xref() !== $person->xref()) {
                $label .= ' · ' . strip_tags($owner->fullName());
            }
            $profile['facts'][] = [
                'edit' => $scope === null && $owner->canEdit() && $fact->canEdit()
                    ? route(\Fisharebest\Webtrees\Http\Controllers\EditFact::class, [
                        'tree' => $person->tree()->name(), 'xref' => $owner->xref(), 'fact_id' => $fact->id(),
                    ]) : null,
                'label' => $label,
                'date' => strip_tags($fact->date()->display()),
                'value' => $fact->value(),
                'place' => $fact->place()->gedcomName(),
            ];
        }
        $siblings = [];
        foreach ($person->childFamilies() as $family) {
            if ($scope !== null && !isset($scope->families[$family->xref()])) continue;
            foreach ($family->children() as $child) {
                if ($child->xref() !== $person->xref()) {
                    $siblings[] = $child;
                }
            }
        }
        foreach (['Pai ou mãe' => self::parents($person), 'Irmão ou irmã' => $siblings, 'Cônjuge' => self::spouses($person), 'Filho ou filha' => self::children($person)] as $role => $members) {
            foreach ($members as $member) {
                if (($scope !== null && !isset($scope->people[$member->xref()])) || !$member->canShowName() || isset($profile['family'][$member->xref()])) {
                    continue;
                }
                $profile['family'][$member->xref()] = [
                    'id' => $member->xref(), 'role' => $role, 'name' => strip_tags($member->fullName()),
                    'years' => strip_tags($member->lifespan()),
                    'photo' => Face::portraitUrl($member, 80),
                    'initials' => self::initials(strip_tags($member->fullName())),
                ];
            }
        }
        if ($scope === null && \Fisharebest\Webtrees\Auth::isEditor($person->tree())) {
            $profile['actions']['factSaved'] = route(\Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction::class, [
                'module' => '_familia_', 'action' => 'FactSaved', 'tree' => $person->tree()->name(),
            ]);
        }
        if ($scope === null && $person->canEdit()) {
            $params = ['tree' => $person->tree()->name(), 'xref' => $person->xref(), 'url' => $person->url()];
            foreach (['EVEN' => 'Outro evento', 'RESI' => 'Residência', 'OCCU' => 'Ocupação', 'EDUC' => 'Educação',
                'BIRT' => 'Nascimento', 'BAPM' => 'Batismo', 'CHR' => 'Batizado', 'EMIG' => 'Emigração',
                'IMMI' => 'Imigração', 'DEAT' => 'Falecimento', 'BURI' => 'Sepultamento'] as $tag => $title) {
                if (in_array($tag, ['BIRT', 'DEAT', 'BURI'], true) && $person->facts([$tag])->isNotEmpty()) continue;
                $profile['actions']['facts'][$title] = route(\Fisharebest\Webtrees\Http\Controllers\AddNewFact::class, $params + ['fact' => $tag]);
            }
            foreach (['NOTE', 'OBJE'] as $tag) {
                if ($tag !== 'OBJE' || \Fisharebest\Webtrees\Auth::canUploadMedia($person->tree(), \Fisharebest\Webtrees\Auth::user())) {
                    $profile['actions'][$tag] = $tag === 'OBJE'
                        ? route(\Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction::class, [
                            'module' => '_familia_', 'action' => 'Photo', 'tree' => $person->tree()->name(), 'xref' => $person->xref(),
                        ])
                        : route(\Fisharebest\Webtrees\Http\Controllers\AddNewFact::class, $params + ['fact' => $tag]);
                }
            }
        }
        return $profile;
    }

    private static function actions(Individual $person): array
    {
        $params = ['tree' => $person->tree()->name(), 'xref' => $person->xref(), 'url' => $person->url()];
        $module = ['module' => '_familia_', 'tree' => $person->tree()->name()];
        $edit = route(\Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction::class, $module + ['action' => 'PersonEdit', 'xref' => $person->xref()]);
        $add = ['Cônjuge' => route(\Fisharebest\Webtrees\Http\Controllers\AddSpouseToIndividual::class, $params)];
        $parents = [];
        foreach (ParentLink::slots($person) as $slot => $family) {
            $father = str_starts_with($slot, 'HUSB');
            $label = ($father ? 'Pai' : 'Mãe') . ($family ? ' · ' . strip_tags($family->fullName()) : '');
            $create = route($family ? \Fisharebest\Webtrees\Http\Controllers\AddSpouseToFamily::class : \Fisharebest\Webtrees\Http\Controllers\AddParentToIndividual::class,
                ['xref' => $family?->xref() ?? $person->xref(), 'sex' => $father ? 'M' : 'F'] + $params);
            $parents[$slot] = ['label' => $label, 'create' => $create];
        }
        foreach (['Filho ou filha' => $person->spouseFamilies(), 'Irmão ou irmã' => $person->childFamilies()] as $label => $families) {
            foreach ($families as $family) {
                if ($family->canEdit()) {
                    $add[$label . ' · ' . strip_tags($family->fullName())] = route(
                        \Fisharebest\Webtrees\Http\Controllers\AddChildToFamily::class,
                        ['xref' => $family->xref(), 'sex' => 'U'] + $params
                    );
                }
            }
        }
        $add['Filho com outro genitor desconhecido'] = route(\Fisharebest\Webtrees\Http\Controllers\AddChildToIndividual::class, $params + ['sex' => 'U']);
        return ['edit' => $edit, 'add' => $add, 'parents' => $parents,
            'search' => route(\Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction::class, $module + ['action' => 'FaceSearch'])];
    }
}
