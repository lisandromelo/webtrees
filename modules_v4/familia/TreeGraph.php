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

            if ($reason === 'spouse') {
                continue;
            }

            if ($reason !== 'child' && ($mode === 'asc' || $mode === 'both')) {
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
}
