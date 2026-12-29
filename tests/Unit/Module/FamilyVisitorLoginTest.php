<?php

declare(strict_types=1);

namespace Fisharebest\Webtrees\Tests\Unit\Module;

use Fisharebest\Webtrees\Http\Controllers\IndividualPage;
use Fisharebest\Webtrees\Http\Controllers\Login;
use Fisharebest\Webtrees\Http\Exceptions\HttpForbiddenException;
use Fisharebest\Webtrees\Http\Routing\Route;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\Tests\TestCase;
use Fisharebest\Webtrees\Tree;
use PHPUnit\Framework\Attributes\CoversNothing;
use Psr\Http\Server\RequestHandlerInterface;

#[CoversNothing]
final class FamilyVisitorLoginTest extends TestCase
{
    public function testLoginDoesNotLiftBranchRestrictionsBeforeAuthentication(): void
    {
        self::createDatabase();
        $module = require dirname(__DIR__, 3) . '/modules_v4/family-visitor-links/module.php';
        $tree = new Tree(1, 'tree1', 'Tree', '', '', true, false, null, null);
        Session::put('family_visitor_branch', 'all');
        Session::put('family_visitor_tree_id', $tree->id());
        Session::put('family_visitor_link_id', 123456);
        Session::put('family_visitor_default_xref', 'I1');

        $handler = $this->createMock(RequestHandlerInterface::class);
        $handler->expects(self::exactly(2))->method('handle');
        foreach (['GET', 'POST'] as $method) {
            $request = self::createRequest($method, attributes: [
                'tree' => $tree,
                'route' => new Route('/login{/tree}', Login::class),
            ]);
            $module->process($request, $handler);
            self::assertSame('all', Session::get('family_visitor_branch'));
        }

        $this->expectException(HttpForbiddenException::class);
        $module->process(self::createRequest(attributes: [
            'tree' => $tree,
            'route' => new Route('/individual/{xref}', IndividualPage::class),
            'xref' => 'I2',
        ]), $handler);
    }
}
