<?php
declare(strict_types=1);

namespace FamiliaMelo\Pwa;

use Fisharebest\Webtrees\Auth;
use Fisharebest\Webtrees\Contracts\UserInterface;
use Fisharebest\Webtrees\Session;
use Fisharebest\Webtrees\Tree;

/**
 * Existing webtrees manager sessions and read-only family visitor links are
 * the only PWA principals. Never authorize a public/ordinary guest merely
 * because the tree itself is public. Check the live link on every request.
 */
final class Access
{
    public static function principal(Tree $tree, UserInterface $user): ?string
    {
        if (Auth::check()) {
            return Auth::isManager($tree, $user) ? 'manager:' . $user->id() : null;
        }

        if (!method_exists(Auth::class, 'hasActiveVisitorLink')
            || Session::get('family_visitor_tree_id') !== $tree->id()
            || !Auth::hasActiveVisitorLink()) {
            return null;
        }

        $link = Session::get('family_visitor_link_id');
        return is_int($link) && $link > 0 ? 'visitor:' . $link : null;
    }
}
