<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Tests\Unit\Module;

use DomainException;
use FamiliaTheme\ParentLink;
use FamiliaTheme\PersonEditor;
use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Clock\SystemClock;
use Fisharebest\Webtrees\Contracts\UserInterface;
use Fisharebest\Webtrees\DB;
use Fisharebest\Webtrees\Individual;
use Fisharebest\Webtrees\Registry;
use Fisharebest\Webtrees\Services\GedcomImportService;
use Fisharebest\Webtrees\Services\TreeService;
use Fisharebest\Webtrees\Services\UserService;
use Fisharebest\Webtrees\Tests\TestCase;
use Fisharebest\Webtrees\Tree;
use PHPUnit\Framework\Attributes\CoversNothing;

#[CoversNothing]
final class FamiliaEditorTest extends TestCase
{
    private Tree $tree;
    private Individual $child;
    private Individual $father;
    private Individual $mother;

    protected function setUp(): void
    {
        parent::setUp();
        self::createDatabase();
        require_once dirname(__DIR__, 3) . '/modules_v4/familia/module.php';
        $user = (new UserService(new SystemClock()))->create('user', 'User', 'user@example.com', 'secret');
        $user->setPreference(UserInterface::PREF_IS_ADMINISTRATOR, '1');
        $user->setPreference(UserInterface::PREF_AUTO_ACCEPT_EDITS, '1');
        Auth::login($user);
        $service = new GedcomImportService();
        $this->tree = (new TreeService($service))->create('test', 'test');
        foreach ([
            "0 @KID@ INDI\n1 NAME Ana /Melo/\n2 TYPE birth\n1 BIRT\n2 DATE 1990\n2 NOTE Teste\n1 SEX F",
            "0 @DAD@ INDI\n1 NAME João /Melo/\n1 SEX M",
            "0 @MOM@ INDI\n1 NAME Lia /Melo/\n1 SEX F",
        ] as $record) $service->importRecord($record, $this->tree, false);
        $this->child = Registry::individualFactory()->make('KID', $this->tree);
        $this->father = Registry::individualFactory()->make('DAD', $this->tree);
        $this->mother = Registry::individualFactory()->make('MOM', $this->tree);
    }

    public function testChartOffersExistingParents(): void
    {
        $module = require dirname(__DIR__, 3) . '/modules_v4/familia/module.php';
        $attrs = ['tree' => $this->tree, 'user' => Auth::user()];
        $query = ['xref' => 'KID', 'mode' => 'both'];
        $result = $module->getTreeDataAction(self::createRequest('GET', $query, attributes: $attrs));
        $data = json_decode((string) $result->getBody(), true, flags: JSON_THROW_ON_ERROR);
        $actions = $data['people'][0]['actions'];
        self::assertSame(['HUSB', 'WIFE'], array_keys($actions['parents']));
        self::assertStringContainsString('PersonEdit', $actions['edit']);
        $query += ['slot' => 'HUSB', 'parent' => 'DAD'];
        $result = $module->getPersonEditAction(self::createRequest('GET', $query, attributes: $attrs));
        self::assertArrayHasKey('new', json_decode((string) $result->getBody(), true)['choices']);
        $result = $module->postPersonEditAction(self::createRequest('POST', $query, ['choice' => 'new'], attributes: $attrs));
        self::assertSame(['saved' => true], json_decode((string) $result->getBody(), true));
        self::assertSame('DAD', Registry::individualFactory()->make('KID', $this->tree)->childFamilies()->first()->husband()->xref());
    }

    public function testSavePanelFact(): void
    {
        $controller = Registry::container()->get(\Fisharebest\Webtrees\Http\Controllers\EditFact::class);
        $return = 'https://webtrees.test/index.php?route=/module/_familia_/FactSaved/test';
        $params = ['levels' => ['1', '2', '2'], 'tags' => ['RESI', 'DATE', 'PLAC'], 'values' => ['', '2020', 'Pelotas'], 'url' => $return];
        $attrs = ['tree' => $this->tree, 'xref' => 'KID', 'fact_id' => 'new', 'user' => Auth::user()];
        foreach (['Pelotas', 'Cachoeira'] as $place) {
            $params['values'][2] = $place;
            $response = $controller->post(self::createRequest('POST', [], $params, attributes: $attrs), $this->tree);
            self::assertSame($return, $response->getHeaderLine('Location'));
            $facts = Registry::individualFactory()->make('KID', $this->tree)->facts(['RESI']);
            self::assertCount(1, $facts);
            self::assertSame($place, $facts->first()->attribute('PLAC'));
            $attrs['fact_id'] = $facts->first()->id();
        }
    }

    public function testAssociatedEventAppearsOnceOnBothProfiles(): void
    {
        $this->child->createFact("1 EVEN\n2 TYPE Formatura\n2 DATE 2010\n2 PLAC Porto Alegre\n2 _ASSO @MOM@\n3 RELA Madrinha\n2 ASSO @MOM@\n2 ASSO @DAD@", true);
        $person = Registry::individualFactory()->make('KID', $this->tree);
        $original = \FamiliaTheme\TreeGraph::profile($person, null)['facts'][1];
        foreach ([$this->mother, $this->father] as $relative) {
            $facts = \FamiliaTheme\TreeGraph::profile($relative, null)['facts'];
            self::assertCount(1, $facts);
            self::assertSame($original['edit'], $facts[0]['edit']);
            self::assertSame('Porto Alegre', $facts[0]['place']);
            self::assertStringContainsString('Ana', $facts[0]['label']);
        }
    }

    public function testPanelFacts(): void
    {
        $this->child->createFact("1 EVEN\n2 TYPE Formatura\n2 DATE 2010\n2 PLAC Porto Alegre", true);
        $person = Registry::individualFactory()->make('KID', $this->tree);
        $profile = \FamiliaTheme\TreeGraph::profile($person, null);
        self::assertCount(2, $profile['facts']);
        self::assertSame('Porto Alegre', $profile['facts'][1]['place']);
        self::assertStringContainsString('KID', $profile['facts'][1]['edit']);
        self::assertArrayHasKey('Residência', $profile['actions']['facts']);
        self::assertArrayNotHasKey('Nascimento', $profile['actions']['facts']);
        ParentLink::save($person, $this->father, 'HUSB', 'new');
        $parent = Registry::individualFactory()->make('DAD', $this->tree);
        $profile = \FamiliaTheme\TreeGraph::profile($parent, null);
        self::assertStringContainsString('KID', $profile['facts'][0]['edit']);
    }

    public function testEditorRequests(): void
    {
        $module = require dirname(__DIR__, 3) . '/modules_v4/familia/module.php';
        $attrs = ['tree' => $this->tree, 'user' => Auth::user()];
        $query = ['xref' => 'KID'];
        $get = $module->getPersonEditAction(self::createRequest('GET', $query, attributes: $attrs));
        $data = json_decode((string) $get->getBody(), true, flags: JSON_THROW_ON_ERROR);
        $input = ['version' => $data['version'], 'NAME_SURN' => 'Silva', 'BIRT_DATE' => '23/05/1991'];
        $saved = $module->postPersonEditAction(self::createRequest('POST', $query, $input, attributes: $attrs));
        self::assertSame(['saved' => true], json_decode((string) $saved->getBody(), true));
        $fields = PersonEditor::fields(Registry::individualFactory()->make('KID', $this->tree))['fields'];
        self::assertSame('23/05/1991', $fields['BIRT']['DATE']);
        self::assertSame('Silva', $fields['NAME']['SURN']);
    }

    public function testInvalidDateDoesNotPartiallySaveName(): void
    {
        $original = $this->child->gedcom();
        try {
            PersonEditor::save($this->child, ['version' => PersonEditor::fields($this->child)['version'], 'NAME_GIVN' => 'Outra', 'BIRT_DATE' => '31/02/2000']);
            self::fail('Data inválida aceita');
        } catch (DomainException) {
            self::assertSame($original, $this->child->gedcom());
        }
    }

    public function testCombinedEdit(): void
    {
        $data = PersonEditor::fields($this->child);
        self::assertSame('Ana', $data['fields']['NAME']['GIVN']);
        $count = DB::table('change')->count();
        PersonEditor::save($this->child, ['version' => $data['version'], 'NAME_GIVN' => 'Ana Rosa', 'BIRT_DATE' => '12/08/1990', 'BIRT_PLAC' => 'Porto Alegre']);
        $text = $this->child->gedcom();
        foreach (['1 NAME Ana Rosa /Melo/', '2 TYPE birth', '2 DATE 12 AUG 1990', '2 NOTE Teste', '2 PLAC Porto Alegre', '1 SEX F'] as $line) self::assertStringContainsString($line, $text);
        self::assertStringNotContainsString('1 DEAT', $text);
        self::assertSame($count + 1, DB::table('change')->count());
        $this->expectException(DomainException::class);
        PersonEditor::save($this->child, $data);
    }

    public function testExistingParents(): void
    {
        ParentLink::save($this->child, $this->father, 'HUSB', 'new');
        $child = Registry::individualFactory()->make('KID', $this->tree);
        $family = $child->childFamilies()->first();
        self::assertSame('DAD', $family->husband()->xref());
        $slot = 'WIFE:' . $family->xref();
        self::assertSame([$slot], array_keys(ParentLink::slots($child)));
        ParentLink::save($child, $this->mother, $slot, 'complete');
        self::assertStringContainsString('1 WIFE @MOM@', $family->gedcom());
        self::assertStringContainsString('1 FAMS @' . $family->xref() . '@', $this->mother->gedcom());
        self::assertSame(1, DB::table('families')->count());
    }

    public function testExistingCouple(): void
    {
        $family = $this->tree->createFamily("0 @@ FAM\n1 HUSB @DAD@\n1 WIFE @MOM@");
        $id = $family->xref();
        $this->father->createFact("1 FAMS @$id@", true);
        $this->mother->createFact("1 FAMS @$id@", true);
        $father = Registry::individualFactory()->make('DAD', $this->tree);
        self::assertArrayHasKey($id, ParentLink::choices($this->child, $father, 'HUSB'));
        ParentLink::save($this->child, $father, 'HUSB', $id);
        self::assertStringContainsString("1 FAMC @$id@", $this->child->gedcom());
        self::assertStringContainsString('1 CHIL @KID@', Registry::familyFactory()->make($id, $this->tree)->gedcom());
        self::assertSame(1, DB::table('families')->count());
    }

    public function testCycle(): void
    {
        ParentLink::save($this->child, $this->father, 'HUSB', 'new');
        $this->expectException(DomainException::class);
        ParentLink::choices(Registry::individualFactory()->make('DAD', $this->tree), Registry::individualFactory()->make('KID', $this->tree), 'WIFE');
    }
}
