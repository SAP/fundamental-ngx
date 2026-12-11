import {
    AfterViewInit,
    booleanAttribute,
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    effect,
    ElementRef,
    EventEmitter,
    forwardRef,
    Inject,
    inject,
    Injector,
    input,
    Input,
    OnChanges,
    OnInit,
    Optional,
    Output,
    SimpleChanges,
    TemplateRef,
    untracked,
    ViewChild,
    viewChild,
    ViewEncapsulation
} from '@angular/core';
import { ControlValueAccessor, FormsModule, NG_VALIDATORS, NG_VALUE_ACCESSOR, Validator } from '@angular/forms';

import {
    convertToDesiredFormat,
    DATE_TIME_FORMATS,
    DatetimeAdapter,
    DateTimeFormats,
    TranslateDayPeriodPipe
} from '@fundamental-ngx/core/datetime';
import {
    FormItemControl,
    FormMessageComponent,
    PopoverFormMessageService,
    registerFormItemControl
} from '@fundamental-ngx/core/form';
import { InputGroupComponent, InputGroupInputDirective } from '@fundamental-ngx/core/input-group';
import {
    PopoverBodyComponent,
    PopoverComponent,
    PopoverControlComponent,
    PopoverService
} from '@fundamental-ngx/core/popover';
import { Placement } from '@fundamental-ngx/core/shared';
import { TimeComponent } from '@fundamental-ngx/core/time';

import { NgTemplateOutlet } from '@angular/common';
import { FormStates } from '@fundamental-ngx/cdk/forms';
import { Nullable, onLocaleChange } from '@fundamental-ngx/cdk/utils';
import { FdTranslatePipe } from '@fundamental-ngx/i18n';
import { createMissingDateImplementationError } from './errors';

let timePickerCounter = 0;

/** @hidden Stable empty-array reference so the message popover triggers setter is never fed a fresh array. */
const EMPTY_MESSAGE_TRIGGERS: string[] = [];

@Component({
    selector: 'fd-time-picker',
    templateUrl: './time-picker.component.html',
    host: {
        '(focusout)': '_focusOut($event)',
        '(blur)': 'onTouched()',
        class: 'fd-time-picker fd-timepicker-custom'
    },
    providers: [
        {
            provide: NG_VALUE_ACCESSOR,
            useExisting: forwardRef(() => TimePickerComponent),
            multi: true
        },
        {
            provide: NG_VALIDATORS,
            useExisting: forwardRef(() => TimePickerComponent),
            multi: true
        },
        PopoverFormMessageService,
        PopoverService,
        registerFormItemControl(TimePickerComponent)
    ],
    styleUrl: './time-picker.component.scss',
    encapsulation: ViewEncapsulation.None,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        PopoverComponent,
        PopoverControlComponent,
        InputGroupComponent,
        InputGroupInputDirective,
        PopoverBodyComponent,
        NgTemplateOutlet,
        FormMessageComponent,
        TimeComponent,
        FormsModule,
        FdTranslatePipe,
        TranslateDayPeriodPipe
    ]
})
export class TimePickerComponent<D>
    implements ControlValueAccessor, OnInit, AfterViewInit, OnChanges, Validator, FormItemControl
{
    /**
     * Date time object representation
     */
    @Input()
    time: Nullable<D>;

    /** Id attribute for input element inside TimePicker component */
    @Input()
    inputId: string;

    /** Disables the component. */
    @Input()
    disabled: boolean;

    /** If it is mandatory field */
    @Input()
    required = false;

    /** Whether to show spinner buttons */
    @Input()
    spinnerButtons = true;

    /**
     * When set to false, uses the 24 hour clock (hours ranging from 0 to 23).
     * Default value based on the current locale format option
     */
    @Input()
    meridian: boolean;

    /**
     * When set to false, hides the input for seconds.
     * Default value based on the current locale format option
     * */
    @Input()
    displaySeconds: boolean;

    /**
     * When set to false, hides the input for minutes.
     * Default value based on the current locale format option
     * */
    @Input()
    displayMinutes: boolean;

    /**
     * When set to false, hides the input for hours.
     * Default value based on the current locale format option
     * */
    @Input()
    displayHours: boolean;

    /**
     * Default time picker placeholder which is set dependant on the hours, minutes and seconds.
     * Otherwise It can be set to a default value
     */
    @Input()
    placeholder: string;

    /** Aria label for the time picker input. */
    @Input()
    timePickerInputLabel: string;

    /** Aria label for the time picker toggle button. */
    @Input()
    timePickerButtonLabel: string;

    /** Aria-labelledby for the time picker toggle button. */
    @Input()
    ariaLabelledBy: Nullable<string>;

    /** Whether a null input is considered valid(success). */
    @Input()
    allowNull = true;

    /** Defines if time component should be used with tablet mode */
    @Input()
    tablet = false;

    /** Text displayed in message */
    @Input()
    set message(message: string) {
        this._message = message;
        this._updateMessagePopoverState();
    }

    /** Type of the message. Can be 'success' | 'error' | 'warning' | 'information' */
    @Input()
    set messageType(messageType: FormStates) {
        this._messageType = messageType;
    }

    /**
     * The trigger events that will open/close the message box.
     * Accepts any [HTML DOM Events](https://www.w3schools.com/jsref/dom_obj_event.asp).
     */
    @Input()
    set messageTriggers(triggers: string[]) {
        this._messageTriggers = triggers;
        this._popoverFormMessage.triggers = triggers;
    }

    /**
     *  The placement of the popover. It can be one of: top, top-start, top-end, bottom,
     *  bottom-start, bottom-end, right, right-start, right-end, left, left-start, left-end.
     */
    @Input()
    placement: Placement = 'bottom-start';

    /** Whether to validate the time picker input. */
    @Input()
    useValidation = true;

    /**
     *  The state of the form control - applies css classes.
     *  Also this is applied to message.
     *  Can be `success`, `error`, `warning`, `information` or blank for default.
     */
    @Input()
    set state(state: FormStates) {
        this._state = state;
    }

    get state(): FormStates {
        // Semantic states (error/success/warning/information) are only rendered on editable fields.
        // A readonly field reports 'default' so no state border/message is shown; the configured
        // `state` value is preserved and reappears once `readonly` is turned off.
        if (this.readonly()) {
            return 'default';
        }
        if (this._state == null && this.useValidation && this._isInvalidTimeInput) {
            return 'error';
        }
        return this._state ?? 'default';
    }

    /**
     * Whether AddOn Button should be focusable
     * @default true
     */
    @Input()
    buttonFocusable = true;

    /**
     * When set to true, time inputs won't allow to have 1 digit
     * for example 9 will become 09
     * but 12 will be kept as 12.
     */
    @Input()
    keepTwoDigitsTime = false;

    /**
     * Display format option to customize time format in input control.
     * Must be a format option that is understandable by DatetimeAdapter.
     */
    @Input()
    displayFormat: unknown;

    /**
     * Parse format option to customize time format in input control.
     * Must be a format option that is understandable by DatetimeAdapter.
     */
    @Input()
    parseFormat: unknown;

    /** Event emitted when the state of the isOpen property changes. */
    @Output()
    isOpenChange = new EventEmitter<boolean>();

    /** @hidden */
    @ViewChild(TimeComponent)
    child: TimeComponent<D>;

    /** @hidden */
    @ViewChild(InputGroupInputDirective, { read: ElementRef })
    _inputElement: ElementRef;

    /** @hidden */
    @ViewChild('formMessageTemplate')
    private readonly _formMessageTemplate: TemplateRef<any>;

    /** @hidden */
    readonly _inputGroupElement = viewChild('inputGroupComponent', { read: ElementRef });

    /**
     * The interval between selectable minutes (e.g., 1 for every minute, 5 for 5-minute intervals, 15 for 15-minute intervals).
     * Defaults to 1 (every minute).
     */
    readonly minuteStep = input<number>(1);

    /**
     * Whether the time picker is readonly.
     * When readonly, semantic states (error/success/warning/information) are not rendered:
     * no state border is shown and the validation message popover stays suppressed.
     * The configured `state` is preserved and reappears once `readonly` is turned off.
     */
    readonly readonly = input(false, { transform: booleanAttribute });

    /** @hidden */
    _message: string | null = null;

    /** @hidden */
    _messageType: FormStates | null = null;

    /** @hidden */
    _messageTriggers: string[] = ['focusin', 'focusout'];

    /**
     * @hidden
     * Whether the input time is valid(success). Internal use.
     */
    _isInvalidTimeInput = false;

    /**
     * @hidden
     * Indicates when popover is opened
     */
    isOpen: boolean;

    /** @hidden */
    _meridian: boolean;

    /** @hidden */
    _displaySeconds: boolean;

    /** @hidden */
    _displayMinutes: boolean;

    /** @hidden */
    _displayHours: boolean;

    /**
     * @hidden
     * Input field value
     */
    _inputTimeValue = '';

    /** @hidden */
    _formValueStateMessageId = `fd-time-picker-form-message-${timePickerCounter++}`;

    /** @hidden */
    private _state: FormStates | null = null;

    /** @hidden */
    private readonly _injector = inject(Injector);

    /** @hidden */
    get _placeholder(): string {
        return this.placeholder || this._getPlaceholder();
    }

    /** @hidden */
    constructor(
        private _changeDetectorRef: ChangeDetectorRef,
        private _elementRef: ElementRef,
        // Use @Optional to avoid angular injection error message and throw our own which is more precise one
        @Optional() private _dateTimeAdapter: DatetimeAdapter<D>,
        @Optional() @Inject(DATE_TIME_FORMATS) private _dateTimeFormats: DateTimeFormats,
        private _popoverFormMessage: PopoverFormMessageService
    ) {
        if (!this._dateTimeAdapter) {
            throw createMissingDateImplementationError('DateTimeAdapter');
        }
        if (!this._dateTimeFormats) {
            throw createMissingDateImplementationError('DATE_TIME_FORMATS');
        }

        onLocaleChange(this._dateTimeAdapter, () => {
            this._calculateTimeOptions();
            this._formatTimeInputField();
            this._changeDetectorRef.markForCheck();
        });
    }

    /** @hidden */
    onChange: (_: Nullable<D>) => void = () => {};
    /** @hidden */
    onTouched: () => void = () => {};

    /** @hidden */
    ngOnInit(): void {
        this._calculateTimeOptions();
        this._formatTimeInputField();
    }

    /** @hidden */
    ngOnChanges(changes: SimpleChanges): void {
        if (
            ['displayHours', 'displayMinutes', 'displaySeconds', 'meridian', 'displayFormat'].some(
                (change) => change in changes
            )
        ) {
            this._calculateTimeOptions();
        }
        if (changes.displayFormat) {
            this._formatTimeInputField();
        }
    }

    /** @hidden */
    ngAfterViewInit(): void {
        this._setUpMessageServiceReactivity();
    }

    /**
     * @hidden
     * Function that implements Validator Interface, adds validation support for forms
     */
    validate(): { [key: string]: any } | null {
        if (this._isInvalidTimeInput) {
            return {
                timeValidation: {
                    valid: false
                }
            };
        }

        return null;
    }

    /**
     * Returns the current value of the time input.
     */
    getTime(): Nullable<D> {
        return this.time;
    }

    /**
     * Returns format options to be used during time formatting.
     */
    getDisplayFormat(): unknown {
        return this.displayFormat || this._dateTimeFormats.display.timeInput;
    }

    /**
     * Returns format options to be used during time parsing.
     */
    getParseFormat(): unknown {
        return this.parseFormat || this._dateTimeFormats.parse.timeInput;
    }

    /** @hidden */
    _getFormattedTime(time = this.time): string {
        let formattedTime = '';

        try {
            if (this.allowNull && time === null) {
                return '';
            }
            formattedTime = this._dateTimeAdapter.format(time!, this.getDisplayFormat());
        } catch {}

        return formattedTime;
    }

    /**
     *  @hidden
     *  When the open state is changed, there should be at least one active item, which by default is hour.
     */
    _setIsOpen(isOpen: boolean): void {
        this.isOpen = isOpen;
        this._onOpenStateChanged(isOpen);
    }

    /**
     * @hidden
     * Time input field changes handler
     */
    _timeInputChanged(inputValue: string): void {
        inputValue = inputValue.trim();

        // check if value has been changed
        if (this._inputTimeValue === inputValue) {
            return;
        }

        this._inputTimeValue = inputValue;

        if (inputValue === '') {
            this.time = null;
            this._isInvalidTimeInput = !this.allowNull;
        }

        if (inputValue !== '') {
            // Convert English day period labels ("in the evening", "at night", ...) to a 24-hour time
            inputValue = convertToDesiredFormat(inputValue);

            this.time = this._dateTimeAdapter.parse(inputValue, this.getParseFormat());
            this._isInvalidTimeInput = !this._dateTimeAdapter.isValid(this.time!);
        }

        this.onChange(this.time);

        this._changeDetectorRef.detectChanges();
    }

    /** @hidden */
    _inputGroupClicked($event: MouseEvent): void {
        if (!this.isOpen && !this.disabled && !this.readonly()) {
            $event.stopPropagation();
            this._setIsOpen(true);
        }
    }

    /** @hidden */
    _addOnButtonClicked(): void {
        if (!this.disabled && !this.readonly()) {
            this._setIsOpen(!this.isOpen);
        }
    }

    /** @hidden */
    _popoverClosed(): void {
        this._setIsOpen(false);
    }

    /** @hidden */
    _getPlaceholder(): string {
        let retVal = '';

        if (this._displayHours) {
            retVal = retVal + 'hh';
        }
        if (this._displayMinutes) {
            retVal = retVal + ':mm';
        }
        if (this._displaySeconds) {
            retVal = retVal + ':ss';
        }
        if (this._meridian) {
            retVal = retVal + ' am/pm';
        }

        return retVal;
    }

    /** @hidden */
    _timeComponentValueChanged(time: D): void {
        if (this._dateTimeAdapter.dateTimesEqual(time, this.time!)) {
            return;
        }
        this._inputTimeValue = this._getFormattedTime(time);
        this.time = time;
        this._isInvalidTimeInput = !this._dateTimeAdapter.isValid(time);
        this.onChange(time);
        this._changeDetectorRef.detectChanges();
    }

    // #region ControlValueAccessor

    /** @hidden */
    registerOnChange(fn: (time: Nullable<D>) => void): void {
        this.onChange = fn;
    }

    /** @hidden */
    registerOnTouched(fn: any): void {
        this.onTouched = fn;
    }

    /** @hidden */
    setDisabledState(isDisabled: boolean): void {
        this.disabled = isDisabled;
        this._changeDetectorRef.detectChanges();
    }

    /** @hidden */
    writeValue(time: D): void {
        if (!time) {
            this.time = null;
            this._inputTimeValue = '';
            this._isInvalidTimeInput = !this.allowNull;
        } else {
            this.time = this._dateTimeAdapter.parse(time, this.getParseFormat());
            this._inputTimeValue = this._getFormattedTime(time);
            this._isInvalidTimeInput = !this._dateTimeAdapter.isValid(time);
        }
        this._changeDetectorRef.markForCheck();
    }

    // #endregion ControlValueAccessor

    /** @hidden */
    _formatTimeInputField(time = this.time): string {
        return (this._inputTimeValue = this._getFormattedTime(time));
    }

    /** @hidden */
    _changeMessageVisibility(): void {
        if (this.isOpen) {
            this._popoverFormMessage.hide();
        } else {
            this._popoverFormMessage.show();
        }
    }

    /** @hidden */
    _onOpenStateChanged(isOpen: boolean): void {
        this.isOpenChange.emit(isOpen);
        this._changeMessageVisibility();
        if (isOpen) {
            this._changeDetectorRef.detectChanges();
            this.child.focusActiveColumn();
        }
        // focus input control every time popup is closed
        if (!isOpen && this._inputElement) {
            this._inputElement.nativeElement.focus();
        }
    }

    /** @hidden */
    protected _focusOut(event: FocusEvent): void {
        if (!this._elementRef.nativeElement.contains(event.relatedTarget)) {
            this.onTouched();
        }
    }

    /** @hidden */
    private _calculateTimeOptions(): void {
        const format = this.getDisplayFormat();

        // default meridian option based on format option
        this._meridian =
            this.meridian != null ? this.meridian : this._dateTimeAdapter.isTimeFormatIncludesDayPeriod(format);

        // default seconds option based on format option
        this._displaySeconds =
            this.displaySeconds != null
                ? this.displaySeconds
                : this._dateTimeAdapter.isTimeFormatIncludesSeconds(format);

        // default minutes option based on format option
        this._displayMinutes =
            this.displayMinutes != null
                ? this.displayMinutes
                : this._dateTimeAdapter.isTimeFormatIncludesMinutes(format);

        // default hours option based on format option
        this._displayHours =
            this.displayHours != null ? this.displayHours : this._dateTimeAdapter.isTimeFormatIncludesHours(format);
    }

    /** @hidden */
    private initialiseVariablesInMessageService(inputGroupElement: ElementRef): void {
        this._popoverFormMessage.init(inputGroupElement);
        this._popoverFormMessage.message = this._formMessageTemplate;
    }

    /**
     * @hidden
     * Wires the form message popover and keeps it in sync with the readonly / message state.
     * The popover must be disabled whenever the picker is readonly or has no message, otherwise
     * focusing the input opens an empty message popover whose focus-trap anchor renders as a stray
     * on-screen pixel.
     *
     * Toggling readonly swaps the `@if (readonly())` branch in the template, which destroys and
     * recreates `#inputGroupComponent`. The effect re-reads the `_inputGroupElement` query and
     * re-anchors the popover to the live element so validation messages keep working after a toggle.
     */
    private _setUpMessageServiceReactivity(): void {
        effect(
            () => {
                // Track only the element query and the readonly flag; everything the body touches on
                // the popover service (init() reads isOpen(), the triggers setter reads triggers())
                // runs untracked so those signals can never feed back into this effect.
                const inputGroupElement = this._inputGroupElement();
                const isReadonly = this.readonly();
                untracked(() => {
                    // Toggling to readonly destroys the fd-popover; close it first so isOpen doesn't
                    // stay stale after the overlay is gone.
                    if (isReadonly && this.isOpen) {
                        this._setIsOpen(false);
                    }
                    if (inputGroupElement) {
                        this.initialiseVariablesInMessageService(inputGroupElement);
                    }
                    this._updateMessagePopoverState();
                });
            },
            { injector: this._injector }
        );
    }

    /** @hidden */
    private _updateMessagePopoverState(): void {
        const shouldBeActive = !this.readonly() && !!this._message;
        this._popoverFormMessage.setDisabled(!shouldBeActive);
        this._popoverFormMessage.triggers = shouldBeActive ? this._messageTriggers : EMPTY_MESSAGE_TRIGGERS;
    }
}
