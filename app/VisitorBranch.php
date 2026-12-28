<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees;

/** The family boundaries of a focused visitor link, independent of chart depth. */
final class VisitorBranch
{
    public array $people = [];
    public array $families = [];
    public array $media = [];

    public static function active(Tree $tree): ?self
    {
        $branch = Session::get('family_visitor_branch');
        $link = Session::get('family_visitor_link_id');
        if (!$branch || !$link || Session::get('family_visitor_tree_id') !== $tree->id()) {
            return null;
        }
        static $scopes = [];
        return $scopes[$link] ??= new self($tree, Session::get('family_visitor_default_xref', ''), $branch);
    }

    private function __construct(Tree $tree, public readonly string $root, public readonly string $branch)
    {
        $person = Registry::individualFactory()->make($root, $tree);
        if (!$person instanceof Individual || !$person->canShow()) return;

        $this->people[$root] = $person;
        $ancestors = [$person];
        $descendants = [];
        foreach ($person->spouseFamilies() as $family) {
            if ($branch !== 'all' && $family->xref() !== $branch) continue;
            $this->families[$family->xref()] = $family;
            foreach ($family->spouses() as $partner) {
                if ($partner instanceof Individual && $partner->xref() !== $root) {
                    $ancestors[] = $partner;
                }
            }
            foreach ($family->children() as $child) $descendants[] = $child;
        }

        $visited = [];
        while ($ancestors !== []) {
            $ancestor = array_pop($ancestors);
            if (isset($visited[$ancestor->xref()])) continue;
            $visited[$ancestor->xref()] = true;
            $this->people[$ancestor->xref()] = $ancestor;
            foreach ($ancestor->childFamilies() as $family) {
                $this->families[$family->xref()] = $family;
                foreach ($family->spouses() as $parent) {
                    if ($parent instanceof Individual) $ancestors[] = $parent;
                }
            }
        }

        $visited = [$root => true];
        while ($descendants !== []) {
            $child = array_pop($descendants);
            if (isset($visited[$child->xref()])) continue;
            $visited[$child->xref()] = true;
            $this->people[$child->xref()] = $child;
            foreach ($child->spouseFamilies() as $family) {
                $this->families[$family->xref()] = $family;
                foreach ($family->spouses() as $partner) {
                    if ($partner instanceof Individual) $this->people[$partner->xref()] = $partner;
                }
                foreach ($family->children() as $next) $descendants[] = $next;
            }
        }

        foreach (array_merge($this->people, $this->families) as $record) {
            foreach ($record->facts(['OBJE']) as $fact) {
                $media = $fact->target();
                if ($media instanceof Media && $media->canShow()) $this->media[$media->xref()] = $media;
            }
        }
    }

    public function includes(GedcomRecord $record): bool
    {
        return isset($this->people[$record->xref()]) || isset($this->families[$record->xref()]) || isset($this->media[$record->xref()]);
    }
}
