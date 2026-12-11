import { AfterViewInit, Component, ElementRef, Renderer2, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlValueAccessor } from '@angular/forms';
import { runValueAccessorTests } from 'ngx-cva-test-suite';
import { CvaDirective } from './cva.directive';

let UNIQUE_ID = 0;

@Component({
    selector: 'fdk-cva-test-control',
    standalone: true,
    template: `
        <input
            #comboboxInput
            class="combobox-input"
            type="text"
            [attr.list]="'inputOptions' + uniqueId"
            autocomplete="off"
            (input)="onInput($event)"
            (blur)="onBlur()"
            fdkCva
        />
    `,
    providers: [CvaDirective]
})
export class TestComponent implements ControlValueAccessor, AfterViewInit {
    @ViewChild('comboboxInput') comboboxInput: ElementRef<HTMLInputElement>;

    readonly uniqueId = ++UNIQUE_ID;

    private _viewInit = false;

    get value(): any {
        return this._directive.value;
    }

    get directive(): CvaDirective {
        return this._directive;
    }

    constructor(
        private readonly _directive: CvaDirective,
        private readonly _renderer: Renderer2
    ) {}

    onInput(event: Event): void {
        this.setValue((<HTMLInputElement>event.target).value ?? '', true);
    }

    onBlur(): void {
        this._directive.onTouched();
    }

    registerOnChange(fn: any): void {
        this._directive.registerOnChange(fn);
    }

    registerOnTouched(fn: any): void {
        this._directive.registerOnTouched(fn);
    }

    setDisabledState(isDisabled: boolean): void {
        this._directive.setDisabledState(isDisabled);
    }

    writeValue(obj: any): void {
        this._directive.writeValue(obj);
    }

    ngAfterViewInit(): void {
        this._viewInit = true;
    }

    setValue(value: any, emitOnChange = true): void {
        if (this._viewInit) {
            this._renderer.setProperty(this.comboboxInput.nativeElement, 'value', value);
        }
        this._directive.setValue(value, emitOnChange);
    }
}

const mockElementRef = {
    nativeElement: document.createElement('input')
};

describe('CvaDirective', () => {
    runValueAccessorTests({
        /** Component, that is being tested */
        component: TestComponent,
        /**
         * All the metadata required for this test to run.
         * Under the hood calls TestBed.configureTestingModule with provided config.
         */
        testModuleMetadata: {
            imports: [TestComponent, CvaDirective],
            providers: [{ provide: ElementRef, useValue: mockElementRef }]
        },
        /** Whether component is able to track "onBlur" events separately */
        supportsOnBlur: true,
        /**
         * CSS selector for the element, that should dispatch `blur` event.
         * Required and used only if `supportsOnBlur` is set to true.
         */
        nativeControlSelector: 'input.combobox-input',
        /**
         * Tests the correctness of an approach that is used to set value in the component,
         * when the change is internal. It's optional and can be omitted by passing "null"
         */
        internalValueChangeSetter: (fixture, value) => {
            fixture.componentInstance.setValue(value, true);
        },
        /** Function to get the value of a component in a runtime. */
        getComponentValue: (fixture) => fixture.componentInstance.value
    });
});

describe('CvaDirective readonly', () => {
    let fixture: ComponentFixture<TestComponent>;
    let component: TestComponent;
    let directive: CvaDirective;

    beforeEach(() => {
        fixture = TestBed.configureTestingModule({
            imports: [TestComponent, CvaDirective]
        }).createComponent(TestComponent);
        component = fixture.componentInstance;
        directive = component.directive;
        fixture.detectChanges();
    });

    // The directive is intentionally readonly-agnostic: the forms model -> view path
    // (writeValue) and the programmatic value path (setValue) always apply. Enforcing
    // readonly is the responsibility of the consuming control's user-interaction layer
    // (e.g. SwitchComponent's isChecked setter), not of this shared CDK directive.
    it('should apply programmatic (writeValue) changes regardless of readonly', () => {
        directive.writeValue('initial');
        directive.readonly = true;

        component.writeValue('updated');

        expect(directive.value).toBe('updated');
    });

    it('should apply setValue changes regardless of readonly', () => {
        directive.readonly = true;
        const onChange = jest.fn();
        directive.registerOnChange(onChange);

        component.setValue('allowed', true);

        expect(directive.value).toBe('allowed');
        expect(onChange).toHaveBeenCalledWith('allowed');
    });
});
