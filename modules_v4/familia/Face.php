<?php

declare(strict_types=1);

namespace FamiliaTheme;

use Fisharebest\Webtrees\Enums\ImageOperation;
use Fisharebest\Webtrees\Fact;
use Fisharebest\Webtrees\Http\RequestHandlers\ModuleAction;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\MediaFile;
use Fisharebest\Webtrees\Registry;

final class Face
{
    public const int SCALE = 10000;

    public static function rectangle(string $value): array|null
    {
        if (!preg_match('/^(\d{1,5}) (\d{1,5}) (\d{1,5}) (\d{1,5})$/D', $value, $match)) {
            return null;
        }
        [$x, $y, $width, $height] = array_map('intval', array_slice($match, 1));
        if ($width < 100 || $height < 100 || $x + $width > self::SCALE || $y + $height > self::SCALE) {
            return null;
        }
        return [$x, $y, $width, $height];
    }

    public static function link(Individual $person, MediaFile $file): Fact|null
    {
        return $person->facts(['OBJE'], false, null, true)->first(static fn (Fact $fact) => $fact->value() === '@' . $file->media()->xref() . '@');
    }

    public static function mark(Individual $person, MediaFile $file): array|null
    {
        $fact = self::link($person, $file);
        if ($fact === null || $fact->attribute('_FM_FILE') !== hash('sha256', $file->filename())) {
            return null;
        }
        return self::rectangle($fact->attribute('_FM_FACE'));
    }

    public static function remove(Individual $person, MediaFile $file): bool
    {
        $fact = self::link($person, $file);
        if (!$fact?->canEdit() || self::mark($person, $file) === null) return false;
        $link = preg_replace('/\n2 _FM_(?:FACE|FILE|PROFILE) [^\n]*/', '', $fact->gedcom());
        $raw = $person->gedcom();
        $offset = strpos($raw . "\n", "\n" . $fact->gedcom() . "\n");
        if ($offset === false) return false;
        $person->updateRecord(substr_replace($raw, $link, $offset + 1, strlen($fact->gedcom())), true);
        return true;
    }

    public static function save(Individual $person, MediaFile $file, array $rect, bool $portrait): bool
    {
        $fact = self::link($person, $file);
        $reference = '@' . $file->media()->xref() . '@';
        $raw = $person->gedcom();
        if ($fact === null && preg_match('/^1 OBJE ' . preg_quote($reference, '/') . '$/m', $raw)) {
            return false;
        }
        if ($fact !== null && !$fact->canEdit()) {
            return false;
        }
        $original = $fact?->gedcom() ?? '1 OBJE ' . $reference;
        $link = preg_replace('/\n2 _FM_(?:FACE|FILE|PROFILE) [^\n]*/', '', $original)
            . "\n2 _FM_FACE " . implode(' ', $rect) . "\n2 _FM_FILE " . hash('sha256', $file->filename());
        if ($portrait) {
            $link .= "\n2 _FM_PROFILE 1";
            if ($fact !== null) {
                $offset = strpos($raw . "\n", "\n" . $original . "\n");
                if ($offset === false) return false;
                $raw = substr_replace($raw, '', $offset, strlen($original) + 1);
            }
            $position = strpos($raw, "\n1 OBJE ");
            $position = $position === false ? strlen($raw) : $position;
            $updated = substr_replace($raw, "\n" . $link, $position, 0);
            if ($updated !== $person->gedcom()) $person->updateRecord($updated, true);
        } elseif ($fact === null) {
            $person->createFact($link, true);
        } elseif ($link !== $original) {
            $person->updateFact($fact->id(), $link, true);
        }
        return true;
    }

    public static function preferred(Individual $person): MediaFile|null
    {
        if (!$person->isPendingAddition()) {
            return $person->findHighlightedMediaFile();
        }
        // Pending facts are appended after the original facts by webtrees.
        $raw = $person->gedcom() . "\n";
        $first = null;
        $position = PHP_INT_MAX;
        foreach ($person->facts(['OBJE'], false, null, true) as $fact) {
            $offset = strpos($raw, "\n" . $fact->gedcom() . "\n");
            if ($offset === false || $offset >= $position) continue;
            $media = $fact->target();
            if ($media instanceof \Fisharebest\Webtrees\Media && $media->canShow() && $media->firstImageFile() !== null) {
                $first = $media->firstImageFile();
                $position = $offset;
            }
        }
        return $first;
    }

    public static function portraitUrl(Individual $person, int $size = 88): string
    {
        $file = self::preferred($person);
        if ($file === null || !$file->media()->canShow()) return '';
        $rect = self::mark($person, $file);
        if ($rect === null || self::link($person, $file)?->attribute('_FM_PROFILE') !== '1') return $file->imageUrl($size, $size, 'crop');
        return route(ModuleAction::class, [
            'module' => '_familia_', 'action' => 'Portrait', 'tree' => $person->tree()->name(),
            'xref' => $person->xref(), 'v' => sha1(implode(' ', $rect) . $file->factId()),
        ]);
    }

    public static function crop(MediaFile $file, array $rect): string
    {
        $bytes = Registry::imageFactory()->mediaFileThumbnail($file, 1600, 1600, ImageOperation::Contain, false);
        return self::cropImage($bytes, $rect);
    }

    public static function cropImage(string $bytes, array $rect): string
    {
        $image = imagecreatefromstring($bytes);
        if (!$image) throw new \RuntimeException('Imagem indisponível');
        [$x, $y, $w, $h] = $rect;
        $width = imagesx($image);
        $height = imagesy($image);
        $left = (int) round($x * $width / self::SCALE);
        $top = (int) round($y * $height / self::SCALE);
        $side = max(1, min($width - $left, $height - $top, (int) round(min($w * $width, $h * $height) / self::SCALE)));
        $target = imagecreatetruecolor(320, 320);
        imagecopyresampled($target, $image, 0, 0, $left, $top, 320, 320, $side, $side);
        ob_start();
        imagejpeg($target, null, 90);
        return ob_get_clean();
    }
}
