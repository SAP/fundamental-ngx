/**
 * @hidden Mobile tab bar: whether the labels should be hidden after the main content scrolled from
 * `previousScrollTop` to `scrollTop`, or `null` to keep the current state.
 *
 * - At the top (or iOS overscroll above it): show.
 * - Moving up while still pinned at the end: keep. Hiding the labels shortens the bar, so the scroll
 *   container grows and the browser clamps the position back up. That is a layout effect, not the
 *   user scrolling up; showing the labels would regrow the bar and start the cycle again.
 * - Moving down: hide. Moving up: show. No movement: keep.
 */
export function labelsHiddenAfterScroll(
    previousScrollTop: number,
    scrollTop: number,
    pinnedAtEnd: boolean
): boolean | null {
    if (scrollTop <= 0) {
        return false;
    }
    if (scrollTop < previousScrollTop && pinnedAtEnd) {
        return null;
    }
    if (scrollTop === previousScrollTop) {
        return null;
    }
    return scrollTop > previousScrollTop;
}
