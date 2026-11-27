import { Component, ContentChildren, QueryList, ViewChild, input } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';
import { FormControlComponent } from '@fundamental-ngx/core/form';

import { DEFAULT_CONTENT_DENSITY, RtlService } from '@fundamental-ngx/cdk/utils';
import { ContentDensityModule } from '@fundamental-ngx/core/content-density';
import { whenStable } from '@fundamental-ngx/core/tests';
import { TokenizerInputDirective } from './token-input.directive';
import { TokenComponent } from './token.component';
import { TokenizerComponent } from './tokenizer.component';

@Component({
    selector: 'fd-tokenizer-test-component',
    template: `
        <fd-tokenizer [fdCompact]="compact()" [externalHiddenCount]="externalHiddenCount()">
            <fd-token>Token 1</fd-token>
            <fd-token>Token 2</fd-token>
            <fd-token>Token 3</fd-token>
            <input fd-tokenizer-input fd-form-control />
        </fd-tokenizer>
    `,
    imports: [TokenComponent, TokenizerComponent, TokenizerInputDirective, FormControlComponent, ContentDensityModule]
})
class HostComponent {
    @ViewChild(TokenizerComponent) tokenizer: TokenizerComponent;
    @ViewChild(FormControlComponent) formControl: FormControlComponent;

    @ContentChildren(TokenComponent, { read: TokenComponent })
    tokenList: QueryList<TokenComponent>;

    readonly compact = input<boolean | undefined>(undefined);
    readonly externalHiddenCount = input(0);
}

@Component({
    selector: 'fd-tokenizer-single-token-test-component',
    template: `
        <fd-tokenizer [fdCompact]="true">
            <fd-token>Extremely Long Token Name That Should Be Moved To Overflow</fd-token>
            <input fd-tokenizer-input fd-form-control />
        </fd-tokenizer>
    `,
    imports: [TokenComponent, TokenizerComponent, TokenizerInputDirective, FormControlComponent, ContentDensityModule]
})
class SingleTokenHostComponent {
    @ViewChild(TokenizerComponent) tokenizer: TokenizerComponent;
}

@Component({
    selector: 'fd-tokenizer-readonly-test-component',
    template: `
        <fd-tokenizer>
            <fd-token [readOnly]="true">Readonly 1</fd-token>
            <fd-token>Editable 2</fd-token>
            <fd-token [readOnly]="true">Readonly 3</fd-token>
            <input fd-tokenizer-input fd-form-control />
        </fd-tokenizer>
    `,
    standalone: true,
    imports: [TokenComponent, TokenizerComponent, TokenizerInputDirective, FormControlComponent, ContentDensityModule]
})
class ReadonlyTokenHostComponent {
    @ViewChild(TokenizerComponent) tokenizer: TokenizerComponent;
}

describe('TokenizerComponent', () => {
    let component: TokenizerComponent;
    let fixture: ComponentFixture<HostComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [HostComponent],
            providers: [RtlService]
        }).compileComponents();
    }));

    beforeEach(async () => {
        fixture = TestBed.createComponent(HostComponent);
        await whenStable(fixture);

        component = fixture.componentInstance.tokenizer;
    });

    describe('single-token overflow behavior', () => {
        let singleTokenFixture: ComponentFixture<SingleTokenHostComponent>;
        let singleTokenComponent: TokenizerComponent;

        beforeEach(async () => {
            singleTokenFixture = TestBed.createComponent(SingleTokenHostComponent);
            await whenStable(singleTokenFixture);
            singleTokenComponent = singleTokenFixture.componentInstance.tokenizer;
        });

        it('moves a single overlong token to overflow and shows the indicator', async () => {
            jest.spyOn(singleTokenComponent.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            const token = singleTokenComponent.tokenList.first;
            jest.spyOn(token.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 100
            } as DOMRect);

            singleTokenComponent.onResize();
            singleTokenFixture.detectChanges();
            await whenStable(singleTokenFixture);

            expect(token.elementRef.nativeElement.style.display).toBe('none');
            expect(singleTokenComponent.moreTokensLeft).toEqual([token]);
            expect(singleTokenComponent._tokensContainerWidth).toBe('auto');

            const moreIndicator = singleTokenFixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(moreIndicator).toBeTruthy();
            // A single hidden token shows the "1 item" label, not "1 more".
            expect(moreIndicator.textContent?.trim()).toBe('1 item');
        });

        it('opens the overflow popover for a single overlong token', async () => {
            jest.spyOn(singleTokenComponent.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            const token = singleTokenComponent.tokenList.first;
            jest.spyOn(token.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 100
            } as DOMRect);

            singleTokenComponent.onResize();
            singleTokenFixture.detectChanges();
            await whenStable(singleTokenFixture);

            const moreIndicator = singleTokenFixture.nativeElement.querySelector('.fd-tokenizer-more') as HTMLElement;
            moreIndicator.click();
            singleTokenFixture.detectChanges();
            await whenStable(singleTokenFixture);

            const popoverBody = document.querySelector('fd-popover-body');
            expect(popoverBody).not.toBeNull();
            expect(popoverBody?.textContent).toContain('Extremely Long Token Name That Should Be Moved To Overflow');
        });
    });

    it('should create', () => {
        expect(component).toBeTruthy();
        expect(component._tokenizerHasFocus).toBeFalsy();
    });

    it('should handle content density when compact input is not provided', () => {
        jest.spyOn(component, 'buildComponentCssClass');
        component.ngOnInit();
        expect(component._contentDensityObserver.isCompact).toBe(DEFAULT_CONTENT_DENSITY !== 'cozy');
        expect(component.buildComponentCssClass).toHaveBeenCalled();
    });

    it('should addEventListener to input during ngAfterViewInit and handle keydown', async () => {
        jest.spyOn(component, 'handleKeyDown');
        await whenStable(fixture);
        component.ngAfterViewInit();

        await whenStable(fixture);

        component.input.nativeElement.focus();
        const event = new KeyboardEvent('keydown', {
            key: 'ArrowLeft'
        });
        component.input.nativeElement.dispatchEvent(event);

        await whenStable(fixture);

        expect(component.handleKeyDown).toHaveBeenCalledWith(event, component.tokenList.length);
    });

    it('should handleKeyDown on ArrowLeft when last token is focused', () => {
        jest.spyOn(component.input.nativeElement, 'focus');
        jest.spyOn(component, 'focusTokenElement');
        const event = new KeyboardEvent('keydown', {
            key: 'ArrowLeft'
        });
        component.handleKeyDown(event, component.tokenList.length - 1);

        expect(component.input.nativeElement.focus).not.toHaveBeenCalled();
        expect(component.focusTokenElement).toHaveBeenCalledWith(component.tokenList.length - 2);
    });

    it('should handleKeyDown on ArrowRight when last token is focused', () => {
        jest.spyOn(component.input.nativeElement, 'focus');
        jest.spyOn(component, 'focusTokenElement');
        const event = new KeyboardEvent('keydown', {
            key: 'ArrowRight'
        });
        component.handleKeyDown(event, component.tokenList.length - 1);

        expect(component.input.nativeElement.focus).toHaveBeenCalled();
        expect(component.focusTokenElement).not.toHaveBeenCalled();
    });

    it('should handleKeyDown on ArrowRight when second to last token is focused', () => {
        jest.spyOn(component, 'focusTokenElement');
        const event = new KeyboardEvent('keydown', {
            key: 'ArrowRight'
        });
        component.handleKeyDown(event, component.tokenList.length - 2);

        expect(component.focusTokenElement).toHaveBeenCalledWith(component.tokenList.length - 1);
    });

    it('should select using control or command', () => {
        const event = new MouseEvent('click', {
            ctrlKey: true
        });
        component.ngAfterViewInit();
        (component.tokenList.first.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );
        (component.tokenList.last.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );

        expect(component.tokenList.first.selected()).toBeTruthy();
        expect(component.tokenList.last.selected()).toBeTruthy();
    });

    it('should deselect using control or command', () => {
        component.ngAfterViewInit();
        const event = new MouseEvent('click', {
            ctrlKey: true
        });
        (component.tokenList.first.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );
        (component.tokenList.last.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );
        (component.tokenList.last.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );

        expect(component.tokenList.first.selected()).toBeTruthy();
        expect(component.tokenList.last.selected()).toBeFalsy();
    });

    it('should select using shift', () => {
        component.ngAfterViewInit();
        const event = new MouseEvent('click', {
            ctrlKey: false,
            shiftKey: true
        });
        (component.tokenList.first.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement).dispatchEvent(
            event
        );

        expect(component.tokenList.first.selected()).toBeTruthy();
    });

    it('should focus a token element', async () => {
        component.tokenList.forEach((token) =>
            jest.spyOn(token.elementRef.nativeElement.querySelector('.fd-token'), 'focus')
        );
        jest.spyOn(component, 'handleKeyDown');

        component.focusTokenElement(1);

        await whenStable(fixture);
        await fixture.whenRenderingDone();

        const elementToCheck = component.tokenList
            .filter((element, index) => index === 1)[0]
            .elementRef.nativeElement.querySelector('.fd-token');
        expect(elementToCheck.focus).toHaveBeenCalled();
    });

    it('should handle resize - getting smaller', () => {
        fixture.componentRef.setInput('compact', true);
        fixture.detectChanges();
        jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({ width: 1 });
        jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(2);
        component.previousElementWidth = 2;
        component.onResize();
        component.moreTokensLeft.length = 0;
        component.onResize();

        const tokenArray = component.tokenList.toArray();
        // All tokens are hidden when combined width always exceeds element width.
        for (let i = 0; i < tokenArray.length; i++) {
            expect(tokenArray[i].elementRef.nativeElement.style.display).toBe('none');
        }
        expect(component.moreTokensLeft.length).toBe(tokenArray.length);
        expect(component.previousElementWidth).toBe(1);
    });

    it('should handle resize - getting bigger', () => {
        fixture.componentRef.setInput('compact', true);
        fixture.detectChanges();
        // need to collapse the tokens before running expand
        jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({ width: 1 });
        jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(2);
        component.onResize();
        component.elementRef.nativeElement.getBoundingClientRect.mockReturnValue({ width: 3 });
        component.previousElementWidth = 1;
        component.onResize();

        expect(component.previousElementWidth).toBe(3);
        component.tokenList.forEach((token) => {
            expect(token.elementRef.nativeElement.style.display).toBe('inline-block');
        });
    });

    it('should handle resize - getting bigger', () => {
        fixture.componentRef.setInput('compact', true);
        fixture.detectChanges();
        // need to collapse the tokens before running expand
        jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({ width: 1 });
        jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(2);
        component.onResize();
        component.elementRef.nativeElement.getBoundingClientRect.mockReturnValue({ width: 3 });
        component.previousElementWidth = 1;
        component.onResize();

        expect(component.previousElementWidth).toBe(3);
        component.tokenList.forEach((token) => {
            expect(token.elementRef.nativeElement.style.display).toBe('inline-block');
        });
        expect(component.moreTokensLeft.length).toBe(0);
    });

    it('should get the combined token width', () => {
        component.tokenList.forEach((token) => {
            jest.spyOn(token.tokenWrapperElement()!.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            });
        });
        jest.spyOn(component.input.nativeElement, 'getBoundingClientRect').mockReturnValue({ width: 1 } as DOMRect);
    });

    it('should handle resize', () => {
        jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({ width: 1 });

        component.onResize();

        expect(component.previousElementWidth).toBe(1);
    });

    it('should get the hidden cozy token count AfterViewChecked', async () => {
        fixture.componentRef.setInput('compact', false);
        fixture.detectChanges();

        jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({ left: 1 });
        component.tokenList.forEach((token) => {
            jest.spyOn(token.tokenWrapperElement()!.nativeElement, 'getBoundingClientRect').mockReturnValue({
                right: 0
            });
        });
        jest.spyOn(component.tokenizerInnerEl.nativeElement, 'scrollWidth', 'get').mockReturnValue(5);

        component.ngAfterViewInit();

        await whenStable(fixture);

        expect(component.hiddenCozyTokenCount).toBe(3);
    });

    describe('externalHiddenCount input', () => {
        it('adds externalHiddenCount to the "+N more" label in compact mode', async () => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();

            // Force width-collapse to hide all 3 tokens (elementWidth=1 < combinedTokenWidth=100)
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Set externalHiddenCount = 100
            fixture.componentRef.setInput('externalHiddenCount', 100);
            fixture.detectChanges();
            await whenStable(fixture);

            const labelElement = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(labelElement).toBeTruthy();
            const labelText = labelElement?.textContent?.trim();
            // Expected: all 3 tokens width-hidden + 100 external = 103
            expect(labelText).toContain('103');
        });

        it('adds externalHiddenCount to the "+N more" label in cozy mode', async () => {
            fixture.componentRef.setInput('compact', false);
            fixture.detectChanges();

            // externalHiddenCount drives the indicator in cozy mode (no width-collapse path)
            jest.spyOn(component.tokenizerInnerEl.nativeElement, 'scrollWidth', 'get').mockReturnValue(50);
            jest.spyOn(component.tokenizerInnerEl.nativeElement, 'clientWidth', 'get').mockReturnValue(10);

            component.ngAfterViewInit();
            await whenStable(fixture);

            // Set externalHiddenCount = 50
            fixture.componentRef.setInput('externalHiddenCount', 50);
            fixture.detectChanges();
            await whenStable(fixture);

            const labelElement = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(labelElement).toBeTruthy();
            const labelText = labelElement?.textContent?.trim();
            // Expected: 0 cozy-hidden (no tokens out of view) + 50 external = 50
            expect(labelText).toContain('50');
        });

        it('renders "+N more" indicator when externalHiddenCount > 0 even with no width-hidden tokens', async () => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();

            // Wide viewport - no tokens width-hidden
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1000
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Set externalHiddenCount = 988
            fixture.componentRef.setInput('externalHiddenCount', 988);
            fixture.detectChanges();
            await whenStable(fixture);

            const indicator = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(indicator).not.toBeNull();
            const labelText = indicator?.textContent?.trim();
            expect(labelText).toContain('988');
        });

        it('does NOT render "+N more" indicator when externalHiddenCount === 0 and no width-hidden tokens', async () => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();

            // Wide viewport - no width-collapse
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1000
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // externalHiddenCount defaults to 0
            const indicator = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(indicator).toBeNull();
        });

        it('does NOT open internal popover when externalHiddenCount > 0 (compact mode)', async () => {
            component.compactCollapse = true;
            component.showOverflowPopover = true;
            fixture.detectChanges();

            // Force width-collapse
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Set externalHiddenCount = 100
            fixture.componentRef.setInput('externalHiddenCount', 100);
            fixture.detectChanges();
            await whenStable(fixture);

            const indicator = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            expect(indicator).not.toBeNull();

            // Click the indicator
            indicator?.click();
            fixture.detectChanges();
            await whenStable(fixture);

            // Popover should NOT open
            const popoverBody = document.querySelector('fd-popover-body');
            expect(popoverBody).toBeNull();
        });

        it('emits moreClickedEvent when externalHiddenCount > 0 and indicator is clicked', async () => {
            component.compactCollapse = true;
            component.showOverflowPopover = true;
            fixture.detectChanges();

            // Force width-collapse
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Set externalHiddenCount = 100
            fixture.componentRef.setInput('externalHiddenCount', 100);
            fixture.detectChanges();
            await whenStable(fixture);

            let emitted = false;
            component.moreClickedEvent.subscribe(() => {
                emitted = true;
            });

            const indicator = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            indicator?.click();
            fixture.detectChanges();

            expect(emitted).toBe(true);
        });

        it('STILL opens internal popover when externalHiddenCount === 0 (default-preserving)', async () => {
            component.compactCollapse = true;
            component.showOverflowPopover = true;
            fixture.detectChanges();

            // Force width-collapse
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // externalHiddenCount defaults to 0 - no setInput call
            const indicator = fixture.nativeElement.querySelector('.fd-tokenizer-more');
            indicator?.click();
            fixture.detectChanges();
            await whenStable(fixture);

            // Popover SHOULD open
            const popoverBody = document.querySelector('fd-popover-body');
            expect(popoverBody).not.toBeNull();
        });

        it('clears _showMoreElement when externalHiddenCount flips back to 0 (no width-collapse)', async () => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();

            // Wide viewport — no width-hidden tokens
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1000
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Set externalHiddenCount = 988 — _showMoreElement flips to true
            fixture.componentRef.setInput('externalHiddenCount', 988);
            fixture.detectChanges();
            await whenStable(fixture);
            expect(component._showMoreElement()).toBe(true);

            // Flip back to 0 — _showMoreElement MUST flip back to false (currently stays stuck)
            fixture.componentRef.setInput('externalHiddenCount', 0);
            fixture.detectChanges();
            await whenStable(fixture);
            expect(component._showMoreElement()).toBe(false);
        });

        it('does NOT show "0 more" when externalHiddenCount drops to 0 and no width-hidden tokens', async () => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();

            // Wide viewport — no width-collapse
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1000
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);
            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            // Start with externalHiddenCount > 0 — indicator shows
            fixture.componentRef.setInput('externalHiddenCount', 5);
            fixture.detectChanges();
            await whenStable(fixture);
            expect(fixture.nativeElement.querySelector('.fd-tokenizer-more')).not.toBeNull();

            // Drop to 0 — indicator must disappear entirely (no "0 more")
            fixture.componentRef.setInput('externalHiddenCount', 0);
            fixture.detectChanges();
            await whenStable(fixture);
            expect(fixture.nativeElement.querySelector('.fd-tokenizer-more')).toBeNull();
        });
    });

    describe('read-only tokens', () => {
        let readonlyFixture: ComponentFixture<ReadonlyTokenHostComponent>;
        let readonlyComponent: TokenizerComponent;

        beforeEach(async () => {
            readonlyFixture = TestBed.createComponent(ReadonlyTokenHostComponent);
            await whenStable(readonlyFixture);
            readonlyComponent = readonlyFixture.componentInstance.tokenizer;
            readonlyComponent.ngAfterViewInit();
            await whenStable(readonlyFixture);
        });

        function tokenEl(index: number): HTMLElement {
            const token = readonlyComponent.tokenList.toArray()[index];
            return token.elementRef.nativeElement.querySelector('.fd-token') as HTMLElement;
        }

        it('does not toggle selection on SPACE for a read-only token', () => {
            const readonlyToken = readonlyComponent.tokenList.first;
            const event = new KeyboardEvent('keydown', { key: ' ' });

            readonlyComponent.handleKeyDown(event, 0);

            expect(readonlyToken.selected()).toBe(false);
        });

        it('toggles selection on SPACE for an editable token', () => {
            const editableToken = readonlyComponent.tokenList.toArray()[1];
            const event = new KeyboardEvent('keydown', { key: ' ' });

            readonlyComponent.handleKeyDown(event, 1);

            expect(editableToken.selected()).toBe(true);
        });

        it('does not select a read-only token on click', () => {
            tokenEl(0).dispatchEvent(new MouseEvent('click'));

            expect(readonlyComponent.tokenList.first.selected()).toBe(false);
        });

        it('selects an editable token on click', () => {
            tokenEl(1).dispatchEvent(new MouseEvent('click'));

            expect(readonlyComponent.tokenList.toArray()[1].selected()).toBe(true);
        });

        it('skips read-only tokens when selecting all with Ctrl+A', () => {
            const event = new KeyboardEvent('keydown', { key: 'KeyA', ctrlKey: true });

            readonlyComponent.handleKeyDown(event, 0);

            const tokens = readonlyComponent.tokenList.toArray();
            expect(tokens[0].selected()).toBe(false);
            expect(tokens[1].selected()).toBe(true);
            expect(tokens[2].selected()).toBe(false);
        });

        it('does not deselect read-only tokens on outside window click', () => {
            const editableToken = readonlyComponent.tokenList.toArray()[1];
            // Pre-select both an editable and a read-only token.
            editableToken.selected.set(true);
            readonlyComponent.tokenList.first.selected.set(true);

            document.body.dispatchEvent(new MouseEvent('click', { bubbles: true }));
            readonlyFixture.detectChanges();

            // Read-only token keeps its (programmatic) selection; editable is cleared.
            expect(editableToken.selected()).toBe(false);
            expect(readonlyComponent.tokenList.first.selected()).toBe(true);
        });
    });

    describe('compact mode overflow (regression: gh#14627)', () => {
        beforeEach(() => {
            fixture.componentRef.setInput('compact', true);
            fixture.detectChanges();
        });

        it('should hide all tokens and show overflow indicator when combined width never fits (long-token disappear)', async () => {
            // Simulate a container that is always narrower than the combined token width — this
            // is the scenario where an overlong token (e.g. a URL) is added. The tokenizer must
            // hide all overflowing tokens and display the "N more" overflow link so the user can
            // still reach all tokens via the popover (per design spec).
            jest.spyOn(component.elementRef.nativeElement, 'getBoundingClientRect').mockReturnValue({
                width: 1
            } as DOMRect);
            jest.spyOn(component, 'getCombinedTokenWidth').mockReturnValue(100);

            component.onResize();
            fixture.detectChanges();
            await whenStable(fixture);

            const tokenArray = component.tokenList.toArray();
            // All tokens must be hidden — none should remain visible.
            expect(component.moreTokensLeft.length).toBe(tokenArray.length);
            tokenArray.forEach((token) => {
                expect(token.elementRef.nativeElement.style.display).toBe('none');
            });
            // Container width must be auto (no leftover CSS constraint).
            expect(component._tokensContainerWidth).toBe('auto');
        });
    });

    describe('_showAllTokens / _hideTokens guards', () => {
        it('_showAllTokens called multiple times does not create duplicate embedded views per token', async () => {
            component._showAllTokens();
            fixture.detectChanges();
            await whenStable(fixture);

            const countAfterFirst = fixture.nativeElement.querySelectorAll('fd-token').length;

            component._showAllTokens();
            fixture.detectChanges();
            await whenStable(fixture);

            expect(fixture.nativeElement.querySelectorAll('fd-token').length).toBe(countAfterFirst);
        });

        it('_showAllTokens cancels an in-flight _hideTokens: tokens remain visible after the timeout fires', async () => {
            jest.useFakeTimers();
            try {
                component._showAllTokens();
                fixture.detectChanges();

                // Start a hide — sets _hideTokensPending = true and schedules a 0ms timeout.
                component._hideTokens();
                expect(component['_hideTokensPending']).toBe(true);

                // Cancel the hide before the timeout fires.
                component._showAllTokens();
                expect(component['_hideTokensPending']).toBe(false);

                // Advance time to fire the previously scheduled timeout.
                jest.runAllTimers();
                fixture.detectChanges();
                await Promise.resolve();
                fixture.detectChanges();

                // _forceAllTokensToDisplay must remain true — the hide was cancelled.
                expect(component['_forceAllTokensToDisplay']).toBe(true);
            } finally {
                jest.useRealTimers();
            }
        });
    });
});
