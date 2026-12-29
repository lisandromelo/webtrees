<?php

declare(strict_types=1);

namespace FamiliaTheme;

use DomainException;
use Fisharebest\Webtrees\Date;
use Fisharebest\Webtrees\Enums\AccessLevel;
use Fisharebest\Webtrees\Individual;

final class PersonEditor
{
    private const array MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
    private const array FIELDS = ['NAME' => ['GIVN', 'SURN'], 'BIRT' => ['DATE', 'PLAC'], 'DEAT' => ['DATE', 'PLAC']];

    public static function fields(Individual $person): array
    {
        $fields = [];
        foreach (self::FIELDS as $tag => $keys) {
            $fact = $person->facts([$tag], false, AccessLevel::Hidden, true)->first();
            if ($fact && (!$fact->canShow() || !$fact->canEdit())) continue;
            foreach ($keys as $key) {
                $fields[$tag][$key] = $fact?->attribute($key) ?? '';
            }
            if (isset($fields[$tag]['DATE']) && preg_match('/^(\d{1,2}) ([A-Z]{3}) (\d{4})$/', $fields[$tag]['DATE'], $parts)) {
                $month = array_search($parts[2], self::MONTHS, true);
                if ($month !== false) $fields[$tag]['DATE'] = sprintf('%02d/%02d/%s', $parts[1], $month + 1, $parts[3]);
            }
            if ($fact && $tag === 'NAME') {
                $parts = explode('/', $fact->value());
                foreach (['GIVN' => 'NPFX', 'SURN' => 'SPFX'] as $key => $prefix) {
                    if ($fields[$tag][$key] !== '') continue;
                    $value = trim($parts[$key === 'GIVN' ? 0 : 1] ?? '');
                    $start = $fact->attribute($prefix) . ' ';
                    $fields[$tag][$key] = str_starts_with($value, $start) ? substr($value, strlen($start)) : $value;
                }
            }
        }
        return ['fields' => $fields, 'version' => hash('sha256', $person->gedcom())];
    }

    private static function date(string $value): string
    {
        if (preg_match('~^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$~', $value, $m)) {
            if (!checkdate((int) $m[2], (int) $m[1], (int) $m[3])) throw new DomainException('Data inválida.');
            return (int) $m[1] . ' ' . self::MONTHS[(int) $m[2] - 1] . ' ' . $m[3];
        }
        $value = strtoupper($value);
        if ($value !== '' && !(new Date($value))->isOK()) throw new DomainException('Informe uma data como 25/12/1980 ou apenas o ano.');
        return $value;
    }

    public static function save(Individual $person, array $data): void
    {
        $current = self::fields($person);
        if (($data['version'] ?? '') !== $current['version']) throw new DomainException('O cadastro mudou. Reabra a edição.');
        $changes = [];
        $new = [];
        foreach ($current['fields'] as $tag => $values) {
            $fact = $person->facts([$tag], false, AccessLevel::Hidden, true)->first();
            $text = $fact?->gedcom() ?? '1 ' . $tag;
            foreach ($values as $key => $old) {
                $value = $data[$tag . '_' . $key] ?? $old;
                if ($value === $old) continue;
                if (!is_string($value) || preg_match('/[\r\n\x00]/', $value)) throw new DomainException('Campo inválido.');
                $value = trim($value);
                if ($value === $old) continue;
                if ($tag === 'NAME' && str_contains($value, '/')) throw new DomainException('Separe nome e sobrenome nos campos indicados.');
                if ($key === 'DATE') $value = self::date($value);
                $values[$key] = $value;
                $pattern = '/\n2 ' . $key . '(?: [^\n]*)?(?=\n|$)/';
                $line = $value === '' ? '' : "\n2 $key $value";
                if (preg_match($pattern, $text)) {
                    if (preg_match('/\n2 ' . $key . '[^\n]*\n3 /', $text)) {
                        throw new DomainException('Este campo tem detalhes adicionais. Edite-o no perfil completo.');
                    }
                    $text = preg_replace_callback($pattern, static fn () => $line, $text, 1);
                } else {
                    $text .= $line;
                }
            }
            if ($values === $current['fields'][$tag]) continue;
            if (!array_filter($values, 'strlen')) throw new DomainException('Para remover um registro inteiro, use o perfil completo.');
            if ($tag === 'NAME') {
                $given = trim($fact?->attribute('NPFX') . ' ' . $values['GIVN']);
                $surname = trim($fact?->attribute('SPFX') . ' ' . $values['SURN']);
                // Preserve the original spelling of the half the user did not edit.
                $parts = explode('/', $fact?->value() ?? '', 3);
                if (count($parts) === 3) {
                    if ($values['GIVN'] === $current['fields']['NAME']['GIVN']) $given = trim($parts[0]);
                    if ($values['SURN'] === $current['fields']['NAME']['SURN']) $surname = trim($parts[1]);
                }
                $suffix = $parts[2] ?? $fact?->attribute('NSFX');
                $text = trim("1 NAME $given /$surname/ " . trim((string) $suffix)) . strstr($text, "\n");
            } else {
                $text = preg_replace('/^1 ' . $tag . ' Y\n/', "1 $tag\n", $text);
            }
            if ($fact) $changes[$fact->id()] = $text;
            else $new[] = $text;
        }
        if (!$changes && !$new) return;
        $lines = [explode("\n", $person->gedcom(), 2)[0]];
        foreach ($person->facts([], false, AccessLevel::Hidden, true) as $fact) {
            $lines[] = $changes[$fact->id()] ?? $fact->gedcom();
            unset($changes[$fact->id()]);
        }
        $person->updateRecord(implode("\n", array_merge($lines, $new)), true);
    }
}
