<?php

declare(strict_types=1);

namespace FamiliaTheme;

use DomainException;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Enums\AccessLevel;
use Fisharebest\Webtrees\Family;
use Fisharebest\Webtrees\Individual;

final class ParentLink
{
    public static function slots(Individual $child): array
    {
        $links = $child->facts(['FAMC'], false, AccessLevel::Hidden, true);
        if ($links->isEmpty()) return ['HUSB' => null, 'WIFE' => null];
        $slots = [];
        foreach ($links as $link) {
            $family = $link->target();
            if (!$family instanceof Family || !$link->canShow() || !$family->canShow() || !$family->canEdit()) continue;
            foreach (['HUSB', 'WIFE'] as $role) {
                if ($family->facts([$role], false, AccessLevel::Hidden, true)->isEmpty()) {
                    $slots[$role . ':' . $family->xref()] = $family;
                }
            }
        }
        return $slots;
    }

    public static function choices(Individual $child, Individual $parent, string $slot): array
    {
        $slots = self::slots($child);
        if (!array_key_exists($slot, $slots)) throw new DomainException('Esse vínculo já foi preenchido ou mudou.');
        $family = $slots[$slot];
        $role = explode(':', $slot)[0];
        if ($parent->sex()->value === ($role === 'HUSB' ? 'F' : 'M')) {
            throw new DomainException('Confira se escolheu pai ou mãe corretamente.');
        }
        self::checkAncestry($child, $parent);
        if ($family) {
            $partners = $family->spouses(AccessLevel::Hidden);
            if ($partners->contains($parent)) throw new DomainException('Esta pessoa já é um dos pais.');
            foreach ($parent->spouseFamilies(AccessLevel::Hidden) as $other) {
                if ($other->spouses(AccessLevel::Hidden)->intersect($partners)->isNotEmpty()) {
                    throw new DomainException('Este casal já tem uma família. Confira os vínculos no perfil completo antes de unir as famílias.');
                }
            }
            foreach ($family->children(AccessLevel::Hidden) as $sibling) self::checkAncestry($sibling, $parent);
            return ['complete' => 'Completar a família ' . $family->xref() . ' para todos os filhos (' . $family->children(AccessLevel::Hidden)->count() . ')'];
        }
        $choices = [];
        foreach ($parent->spouseFamilies() as $other) {
            if (!$other->canEdit() || !$other->canShow() || $other->facts([$role])->first()?->target() !== $parent) continue;
            if ($other->spouses(AccessLevel::Hidden)->contains(static fn ($p) => !$p->canShowName())) continue;
            $choices[$other->xref()] = 'Família ' . $other->xref() . ' · ' . html_entity_decode(strip_tags($other->fullName()));
        }
        $choices['new'] = 'Criar família só com este genitor';
        return $choices;
    }

    private static function checkAncestry(Individual $child, Individual $parent): void
    {
        $queue = [$parent];
        $seen = [];
        while ($queue) {
            $ancestor = array_pop($queue);
            if ($ancestor->xref() === $child->xref()) throw new DomainException('Esse vínculo criaria um ciclo na árvore.');
            if (isset($seen[$ancestor->xref()])) continue;
            $seen[$ancestor->xref()] = true;
            foreach ($ancestor->childFamilies(AccessLevel::Hidden) as $family) {
                foreach ($family->spouses(AccessLevel::Hidden) as $person) $queue[] = $person;
            }
        }
    }

    public static function save(Individual $child, Individual $parent, string $slot, string $choice): void
    {
        if (!isset(self::choices($child, $parent, $slot)[$choice])) throw new DomainException('Confira a família escolhida.');
        $role = explode(':', $slot)[0];
        $line = "1 $role @" . $parent->xref() . '@';
        if ($choice === 'complete') {
            $family = Auth::checkFamilyAccess(self::slots($child)[$slot], true);
            $family->createFact($line, true);
        } else {
            $childLine = '1 CHIL @' . $child->xref() . '@';
            if ($choice === 'new') {
                $family = $child->tree()->createFamily("0 @@ FAM\n$line\n$childLine");
            } else {
                $family = Auth::checkFamilyAccess($parent->spouseFamilies()->first(fn ($f) => $f->xref() === $choice), true);
                foreach ($family->spouses(AccessLevel::Hidden) as $other) self::checkAncestry($child, $other);
                if (!$family->children(AccessLevel::Hidden)->contains($child)) $family->createFact($childLine, true);
            }
            $child->createFact('1 FAMC @' . $family->xref() . '@', true);
        }
        if ($choice === 'complete' || $choice === 'new') $parent->createFact('1 FAMS @' . $family->xref() . '@', true);
    }
}
