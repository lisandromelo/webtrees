<?php
declare(strict_types=1);

// Stand-alone unit test; no live database or webtrees installation is needed.
namespace Fisharebest\Webtrees\Contracts {
    interface UserInterface { public function id(): int; }
}

namespace Fisharebest\Webtrees {
    use Fisharebest\Webtrees\Contracts\UserInterface;

    final class Tree {
        public function __construct(private int $id) {}
        public function id(): int { return $this->id; }
    }
    final class Session {
        public static array $values = [];
        public static function get(string $key): mixed { return self::$values[$key] ?? null; }
    }
    final class Auth {
        public static bool $loggedIn = false;
        public static bool $manager = false;
        public static bool $active = false;
        public static int $checks = 0;
        public static function check(): bool { return self::$loggedIn; }
        public static function isManager(Tree $tree, UserInterface $user): bool { return self::$manager; }
        public static function hasActiveVisitorLink(): bool { ++self::$checks; return self::$active; }
    }
}

namespace {
    use FamiliaMelo\Pwa\Access;
    use Fisharebest\Webtrees\Auth;
    use Fisharebest\Webtrees\Contracts\UserInterface;
    use Fisharebest\Webtrees\Session;
    use Fisharebest\Webtrees\Tree;

    require __DIR__ . '/../pwa-integration/melo-pwa/Access.php';
    $tree = new Tree(1);
    $other = new Tree(2);
    $user = new class implements UserInterface { public function id(): int { return 7; } };
    function verify(mixed $actual, mixed $expected, string $label): void {
        if ($actual !== $expected) throw new \RuntimeException($label);
    }
    verify(Access::principal($tree, $user), null, 'Unauthenticated requests cannot access the PWA');
    Auth::$loggedIn = true;
    verify(Access::principal($tree, $user), null, 'Ordinary signed-in users do not acquire manager access');
    Auth::$manager = true;
    verify(Access::principal($tree, $user), 'manager:7', 'Manager access remains available');
    Auth::$loggedIn = false;
    Session::$values = ['family_visitor_tree_id'=>1, 'family_visitor_link_id'=>8];
    Auth::$active = true;
    verify(Access::principal($tree, $user), 'visitor:8', 'Valid link enables only read access');
    verify(Access::principal($other, $user), null, 'Other trees are forbidden');
    verify(Access::principal($tree, $user), 'visitor:8', 'Link rechecked on every call');
    verify(Auth::$checks, 2, 'Two live validity checks');
    Auth::$active = false;
    verify(Access::principal($tree, $user), null, 'Revoked or expired link denied');
    Auth::$active = true;
    Session::$values['family_visitor_link_id'] = 9;
    verify(Access::principal($tree, $user), 'visitor:9', 'Different links have different photo principals');
    Session::$values['family_visitor_link_id'] = '9';
    verify(Access::principal($tree, $user), null, 'Malformed session denied');
    Session::$values['family_visitor_tree_id'] = '1';
    verify(Access::principal($tree, $user), null, 'Malformed tree scope denied');
    echo "PWA access: manager, visitor, invalid/revoked/expired links and cross-tree denial OK.\n";
}
