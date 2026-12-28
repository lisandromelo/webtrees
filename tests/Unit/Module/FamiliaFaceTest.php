<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Tests\Unit\Module;

use FamiliaTheme\Face;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Clock\SystemClock;
use Fisharebest\Webtrees\Contracts\UserInterface;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Services\GedcomImportService;
use Fisharebest\Webtrees\Services\UserService;
use Fisharebest\Webtrees\Tests\TestCase;
use PHPUnit\Framework\Attributes\CoversNothing;

require_once __DIR__ . '/../../../modules_v4/familia/Face.php';

#[CoversNothing]
final class FamiliaFaceTest extends TestCase
{
    public function testCropUsesSelectedArea(): void
    {
        $image = imagecreatetruecolor(400, 200);
        imagefilledrectangle($image, 200, 0, 399, 199, 0xff0000);
        ob_start();
        imagepng($image);
        $portrait = imagecreatefromstring(Face::cropImage(ob_get_clean(), [5000, 0, 5000, 10000]));
        self::assertSame(320, imagesx($portrait));
        self::assertSame(320, imagesy($portrait));
        self::assertGreaterThan(240, imagecolorat($portrait, 160, 160) >> 16);
    }

    public function testMarkAndChoosePortrait(): void
    {
        self::createDatabase();
        $user = (new UserService(new SystemClock()))->create('user', 'User', 'user@example.com', 'secret');
        $user->setPreference(UserInterface::PREF_IS_ADMINISTRATOR, '1');
        $user->setPreference(UserInterface::PREF_AUTO_ACCEPT_EDITS, '1');
        Auth::login($user);
        $tree = $this->importTree('demo.ged');
        $import = new GedcomImportService();
        foreach ([
            "0 @MFACE1@ OBJE\n1 FILE a.jpg\n2 FORM jpeg",
            "0 @MFACE2@ OBJE\n1 FILE b.jpg\n2 FORM jpeg",
            "0 @IFACE@ INDI\n1 NAME Test /Face/\n1 OBJE @MFACE1@\n1 OBJE @MFACE2@\n2 NOTE Keep",
        ] as $gedcom) {
            $import->importRecord($gedcom, $tree, false);
        }
        $person = Registry::individualFactory()->make('IFACE', $tree);
        $file = Registry::mediaFactory()->make('MFACE2', $tree)->firstImageFile();
        $rect = [1000, 2000, 3000, 4000];
        $module = require __DIR__ . '/../../../modules_v4/familia/module.php';
        $request = self::createRequest('POST', [], [
            'xref' => 'MFACE2',
            'person' => 'IFACE',
            'rectangle' => implode(' ', $rect),
            'fact_id' => $file->factId(),
        ], [], ['tree' => $tree, 'user' => $user]);
        $result = json_decode((string) $module->postFaceAction($request)->getBody(), true, 512, JSON_THROW_ON_ERROR);
        self::assertFalse($result['pending']);
        self::assertSame('a.jpg', $person->findHighlightedMediaFile()->filename());
        self::assertSame($rect, Face::mark($person, $file));
        Auth::user()->setPreference(UserInterface::PREF_AUTO_ACCEPT_EDITS, '0');
        $request = $request->withParsedBody($request->getParsedBody() + ['portrait' => '1']);
        $result = json_decode((string) $module->postFaceAction($request)->getBody(), true, 512, JSON_THROW_ON_ERROR);
        self::assertTrue($result['pending']);
        self::assertSame('b.jpg', Face::preferred($person)->filename());
        self::assertStringContainsString('Portrait', $result['portrait']);
        Auth::user()->setPreference(UserInterface::PREF_AUTO_ACCEPT_EDITS, '1');
        self::assertSame($rect, Face::mark($person, $file));
        self::assertCount(2, $person->facts(['OBJE'], false, null, true));
        self::assertStringContainsString('2 NOTE Keep', $person->gedcom());
        self::assertNull(Face::rectangle('9900 0 500 500'));
        $caption = $request->withParsedBody([
            'xref' => 'MFACE2', 'fact_id' => $file->factId(), 'caption' => 'Foto da família',
        ]);
        $result = json_decode((string) $module->postCaptionAction($caption)->getBody(), true, 512, JSON_THROW_ON_ERROR);
        self::assertSame('Foto da família', $result['caption']);
        self::assertSame($rect, Face::mark($person, $file));
        $deleteBody = $request->getParsedBody();
        $deleteBody['fact_id'] = $file->media()->firstImageFile()->factId();
        $delete = $request->withParsedBody($deleteBody + ['remove' => '1']);
        self::assertStringNotContainsString("error", (string) $module->postFaceAction($delete)->getBody(), $person->gedcom());
        self::assertNull(Face::mark($person, $file));
        self::assertNotNull(Face::link($person, $file));
        self::assertStringContainsString('2 NOTE Keep', $person->gedcom());
    }
}
