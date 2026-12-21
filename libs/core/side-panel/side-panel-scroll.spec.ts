import { labelsHiddenAfterScroll } from './side-panel-scroll';

describe('labelsHiddenAfterScroll', () => {
    it('shows the labels at the top', () => {
        expect(labelsHiddenAfterScroll(120, 0, false)).toBe(false);
    });

    it('shows the labels on overscroll above the top', () => {
        expect(labelsHiddenAfterScroll(40, -15, false)).toBe(false);
    });

    it('hides the labels when scrolling down', () => {
        expect(labelsHiddenAfterScroll(100, 180, false)).toBe(true);
    });

    it('shows the labels when scrolling up', () => {
        expect(labelsHiddenAfterScroll(180, 100, false)).toBe(false);
    });

    it('keeps the state when the position does not change', () => {
        expect(labelsHiddenAfterScroll(100, 100, false)).toBeNull();
    });

    it('keeps the state when the end-of-content clamp moves the position up', () => {
        expect(labelsHiddenAfterScroll(500, 460, true)).toBeNull();
    });

    it('still hides the labels when scrolling down to the end', () => {
        expect(labelsHiddenAfterScroll(400, 500, true)).toBe(true);
    });
});
