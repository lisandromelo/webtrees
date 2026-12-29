<?php

declare(strict_types=1);

namespace FamiliaTheme;

use Com\Tecnick\Barcode\Barcode;
use Fisharebest\Webtrees\Family;
use Fisharebest\Webtrees\Individual;
use DomainException;

final class Banner
{
    private int $remaining = 1500;

    public static function qr(string $link): array
    {
        if (strlen($link) > 500 || !filter_var($link, FILTER_VALIDATE_URL)
            || !in_array(parse_url($link, PHP_URL_SCHEME), ['https', 'http'], true)) {
            throw new DomainException('Informe um link http ou https válido com até 500 caracteres.');
        }
        $grid = (new Barcode())->getBarcodeObj('QRCODE,H', $link)->getGrid();
        return explode("\n", trim($grid));
    }

    public function build(Family $family, bool $partners): array
    {
        $couple = $family->spouses()->values();
        if ($couple->count() !== 2) {
            throw new DomainException('Selecione uma união com as duas pessoas visíveis.');
        }
        return [
            'couple' => $couple->map(fn (Individual $person) => $this->branch($person, true, false, []))->all(),
            'marriage' => $family->getMarriageDate()->display(),
            'branches' => $family->children()->values()->map(fn (Individual $child) =>
                $this->branch($child, false, $partners, []))->all(),
        ];
    }

    private function card(Individual $person, int $size = 240): array
    {
        if (--$this->remaining < 0) {
            throw new DomainException('A árvore excede 1.500 cartões. Selecione um ramo menor.');
        }
        $clean = static fn (string $value): string => html_entity_decode(strip_tags($value), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        return [
            'name' => $clean($person->fullName()),
            'years' => $person->canShow() ? $clean($person->lifespan()) : '',
            'photo' => $person->canShow() ? Face::portraitUrl($person, $size) : '',
        ];
    }

    private function branch(Individual $person, bool $up, bool $partners, array $path): array
    {
        if (isset($path[$person->xref()]) || count($path) >= 32) {
            throw new DomainException('Confira os vínculos da árvore. Há um ciclo ou mais de 32 gerações.');
        }
        $card = $this->card($person, $up && !$path ? 640 : 240);
        $path[$person->xref()] = true;
        $card['groups'] = [];
        $families = $up ? $person->childFamilies() : $person->spouseFamilies();
        foreach ($families as $family) {
            $partner = $partners ? $family->spouse($person) : null;
            $group = ['partner' => $partner ? $this->card($partner) : null, 'nodes' => []];
            foreach ($up ? $family->spouses() : $family->children() as $relative) {
                $group['nodes'][] = $this->branch($relative, $up, $partners, $path);
            }
            $card['groups'][] = $group;
        }
        return $card;
    }
}
