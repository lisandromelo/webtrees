<?php

declare(strict_types=1);

namespace FamiliaTheme;

use Fisharebest\Webtrees\Family;
use Fisharebest\Webtrees\I18N;
use Fisharebest\Webtrees\Individual;

final class TreeGraph
{
    private const int LIMIT = 1500;
    private const int MAX_DEPTH = 16;

    /**
     * @return array{root:string,people:list<array<string,mixed>>,truncated:bool}
     */
    public static function payload(Individual $root, string $mode, bool $spouses): array
    {
        $people = [];
        $truncated = false;

        self::collect($root, $mode, $spouses, $people, $truncated);

        return [
            'root' => $root->xref(),
            'people' => array_values($people),
            'truncated' => $truncated,
        ];
    }

    /**
     * @param array<string,array<string,mixed>> $people
     */
    private static function collect(Individual $root, string $mode, bool $spouses, array &$people, bool &$truncated): void
    {
        $queue = [[$root, 0, 'root']];
        $seen = [];

        while ($queue !== []) {
            [$person, $depth, $reason] = array_shift($queue);
            $xref = $person->xref();

            if (isset($seen[$xref])) {
                continue;
            }

            if (count($people) >= self::LIMIT || $depth > self::MAX_DEPTH) {
                $truncated = true;
                continue;
            }

            $seen[$xref] = true;
            $people[$xref] = self::person($person);

            if ($reason === 'spouse' || $reason === 'sibling') {
                continue;
            }

            if ($reason !== 'child' && ($mode === 'asc' || $mode === 'both')) {
                foreach ($person->childFamilies() as $family) {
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

            if ($reason !== 'parent' && ($mode === 'desc' || $mode === 'both')) {
                foreach (self::children($person) as $child) {
                    $queue[] = [$child, $depth + 1, 'child'];
                }
            }

            if ($spouses) {
                foreach (self::spouses($person) as $spouse) {
                    if (!isset($seen[$spouse->xref()])) {
                        $queue[] = [$spouse, $depth, 'spouse'];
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
            $file = $individual->findHighlightedMediaFile();
            if ($file !== null && $file->isImage()) {
                $photo = $file->imageUrl(86, 86, 'crop');
            }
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
        foreach ($individual->spouseFamilies() as $family) {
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
                    $children[] = $child->xref();
                }
            }

            if ($partners !== [] || $children !== []) {
                $units[] = [
                    'partners' => $partners,
                    'children' => $children,
                ];
            }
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
        foreach ($individual->childFamilies() as $family) {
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
        foreach ($individual->spouseFamilies() as $family) {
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
        foreach ($individual->spouseFamilies() as $family) {
            if (!$family instanceof Family) {
                continue;
            }
            foreach ($family->children() as $child) {
                if ($child instanceof Individual) {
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
        foreach ($person->facts(['OBJE']) as $fact) {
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
        $timeline = $person->facts(['BIRT', 'BAPM', 'CHR', 'EDUC', 'OCCU', 'RESI', 'EMIG', 'IMMI', 'DEAT', 'BURI']);
        foreach ($person->spouseFamilies() as $family) {
            $timeline = $timeline->merge($family->facts(['MARR', 'DIV', 'ENGA', '_NMR']));
            foreach ($family->children() as $child) {
                if ($child->canShowName()) {
                    $timeline = $timeline->merge($child->facts(['BIRT']));
                }
            }
        }
        foreach (\Fisharebest\Webtrees\Registry::container()->get(\Fisharebest\Webtrees\Services\FactSortService::class)->sort($timeline) as $fact) {
            $owner = $fact->record();
            $label = strip_tags($fact->label());
            if ($owner instanceof Family) {
                $label .= ' · ' . strip_tags($owner->fullName());
            } elseif ($owner->xref() !== $person->xref()) {
                $label .= ' · ' . strip_tags($owner->fullName());
            }
            $profile['facts'][] = [
                'label' => $label,
                'date' => strip_tags($fact->date()->display()),
                'value' => $fact->value(),
                'place' => $fact->place()->gedcomName(),
            ];
        }
        $siblings = [];
        foreach ($person->childFamilies() as $family) {
            foreach ($family->children() as $child) {
                if ($child->xref() !== $person->xref()) {
                    $siblings[] = $child;
                }
            }
        }
        foreach (['Pai ou mãe' => self::parents($person), 'Irmão ou irmã' => $siblings, 'Cônjuge' => self::spouses($person), 'Filho ou filha' => self::children($person)] as $role => $members) {
            foreach ($members as $member) {
                if (!$member->canShowName() || isset($profile['family'][$member->xref()])) {
                    continue;
                }
                $file = $member->findHighlightedMediaFile();
                $profile['family'][$member->xref()] = [
                    'id' => $member->xref(), 'role' => $role, 'name' => strip_tags($member->fullName()),
                    'years' => strip_tags($member->lifespan()),
                    'photo' => $file?->isImage() ? $file->imageUrl(80, 80, 'crop') : '',
                    'initials' => self::initials(strip_tags($member->fullName())),
                ];
            }
        }
        if ($person->canEdit()) {
            $params = ['tree' => $person->tree()->name(), 'xref' => $person->xref(), 'url' => $person->url()];
            foreach (['NOTE', 'OBJE', 'EVEN'] as $tag) {
                if ($tag !== 'OBJE' || \Fisharebest\Webtrees\Auth::canUploadMedia($person->tree(), \Fisharebest\Webtrees\Auth::user())) {
                    $profile['actions'][$tag] = route(\Fisharebest\Webtrees\Http\Controllers\AddNewFact::class, $params + ['fact' => $tag]);
                }
            }
        }
        return $profile;
    }

    private static function actions(Individual $person): array
    {
        $params = ['tree' => $person->tree()->name(), 'xref' => $person->xref(), 'url' => $person->url()];
        $edit = [];
        foreach (['NAME' => 'Nome', 'BIRT' => 'Nascimento', 'DEAT' => 'Falecimento'] as $tag => $label) {
            $fact = $person->facts([$tag])->first();
            if ($fact?->canEdit()) {
                $edit[$label] = route(\Fisharebest\Webtrees\Http\Controllers\EditFact::class, $params + ['fact_id' => $fact->id()]);
            } elseif ($fact === null && $tag !== 'NAME') {
                $edit[$label] = route(\Fisharebest\Webtrees\Http\Controllers\AddNewFact::class, $params + ['fact' => $tag]);
            }
        }
        $add = ['Cônjuge' => route(\Fisharebest\Webtrees\Http\Controllers\AddSpouseToIndividual::class, $params)];
        if ($person->childFamilies()->isEmpty()) {
            foreach (['M' => 'Pai', 'F' => 'Mãe'] as $sex => $label) {
                $add[$label] = route(\Fisharebest\Webtrees\Http\Controllers\AddParentToIndividual::class, $params + ['sex' => $sex]);
            }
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
        return ['edit' => $edit, 'add' => $add];
    }
}
