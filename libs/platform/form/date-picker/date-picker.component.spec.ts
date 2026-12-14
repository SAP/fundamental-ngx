import { Component, QueryList, ViewChild, ViewChildren } from '@angular/core';
import { ComponentFixture, inject, TestBed, waitForAsync } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';

import { DatetimeAdapter, FdDate, FdDatetimeAdapter, FdDatetimeModule } from '@fundamental-ngx/core/datetime';
import { FormModule } from '@fundamental-ngx/core/form';
import { runValueAccessorTests } from 'ngx-cva-test-suite';
import { FdpFormGroupModule } from '../form-group/fdp-form.module';
import { PlatformDatePickerComponent } from './date-picker.component';
import { PlatformDatePickerModule } from './date-picker.module';

@Component({
    selector: 'fdp-test-date-picker',
    template: `
        <fdp-form-group #ffg [formGroup]="datePickerForm" [object]="datePickerFormData">
            <fdp-form-field
                #ffl1
                id="birthday"
                zone="zLeft"
                rank="1"
                required="true"
                placeholder="Enter your birthday"
                label="Birth Date:"
            >
                <fdp-date-picker name="birthday" type="single" [allowNull]="false" [formControl]="ffl1.formControl">
                </fdp-date-picker>
            </fdp-form-field>
            <fdp-form-field #ffl2 id="journeydate" zone="zRight" rank="3" label="Journey Date:" required="true">
                <fdp-date-picker
                    name="journeydate"
                    type="range"
                    [allowNull]="false"
                    fdCompact
                    placeholder="When are you travelling?"
                    formControlName="journeydate"
                >
                </fdp-date-picker>
            </fdp-form-field>
            <ng-template #i18n let-errors>
                @if (errors.required) {
                    <span>Value is required</span>
                }
            </ng-template>
        </fdp-form-group>
    `,
    imports: [ReactiveFormsModule, FdpFormGroupModule, FormModule, PlatformDatePickerModule, FdDatetimeModule]
})
class TestDatePickerComponent {
    @ViewChildren(PlatformDatePickerComponent)
    datepicker: QueryList<PlatformDatePickerComponent<FdDate>>;

    public birthday: FdDate = new FdDate(1990, 1, 2);
    public journeydate = {
        start: new FdDate(2020, 5, 14),
        end: new FdDate(2020, 5, 24)
    };

    datePickerForm = new FormGroup({
        journeydate: new FormControl(this.journeydate),
        birthday: new FormControl()
    });

    datePickerFormData = { birthday: this.birthday };
}

describe('TestDatePickerComponent', () => {
    let host: TestDatePickerComponent;
    let fixture: ComponentFixture<TestDatePickerComponent>;
    let adapter: FdDatetimeAdapter;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [TestDatePickerComponent]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent(TestDatePickerComponent);
        host = fixture.componentInstance;
        fixture.detectChanges();
    });

    beforeEach(inject([DatetimeAdapter], (dateAdapter: FdDatetimeAdapter) => {
        adapter = dateAdapter;
    }));

    async function wait(componentFixture: ComponentFixture<any>): Promise<void> {
        componentFixture.detectChanges();
        await componentFixture.whenStable();
    }

    it('should create', async () => {
        expect(host).toBeTruthy();
    });

    it('should open the calendar', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.fdDatePickerComponent.isOpen = false;
        datepicker.fdDatePickerComponent.openCalendar();
        expect(datepicker.fdDatePickerComponent.isOpen).toBeTruthy();
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBeTruthy();
    });

    it('should not open the calendar if the component is disabled', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.fdDatePickerComponent.isOpen = false;
        datepicker.fdDatePickerComponent.disabled = true;
        datepicker.fdDatePickerComponent.openCalendar();
        expect(datepicker.fdDatePickerComponent.isOpen).toBeFalsy();
    });

    it('should close the calendar', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.fdDatePickerComponent.isOpen = true;
        datepicker.fdDatePickerComponent._isInvalidDateInput = true;
        datepicker.fdDatePickerComponent.closeCalendar();
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBeTruthy();
        expect(datepicker.fdDatePickerComponent.isOpen).not.toBeTruthy();
    });

    it('Should handle single date change and update input', async () => {
        await wait(fixture);
        jest.spyOn(host.datepicker.toArray()[0], 'onChange');

        const datepicker = host.datepicker.toArray()[0];
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toEqual('1/2/1990');

        jest.spyOn(datepicker.selectedDateChange, 'emit');
        const date = FdDate.getToday();
        const dateStr = (<any>datepicker.fdDatePickerComponent)._formatDate(date);
        datepicker.fdDatePickerComponent._inputFieldDate = '';
        datepicker.fdDatePickerComponent.handleSingleDateChange(date);
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toEqual(dateStr);
        expect(datepicker.onChange).toHaveBeenCalledWith(date);
        expect(datepicker.selectedDateChange.emit).toHaveBeenCalledWith(date);
    });

    it('Should handle range date change and update input', async () => {
        await wait(fixture);

        jest.spyOn(host.datepicker.toArray()[1], 'onChange');

        const datepicker = host.datepicker.toArray()[1];

        jest.spyOn(datepicker.selectedRangeDateChange, 'emit');
        const dateStart = FdDate.getToday();
        const dateLast = FdDate.getToday();
        dateLast.month = 12;
        const dateStrStart = (<any>datepicker.fdDatePickerComponent)._formatDate(dateStart);
        const dateStrLast = (<any>datepicker.fdDatePickerComponent)._formatDate(dateLast);
        datepicker.fdDatePickerComponent._inputFieldDate = '';

        datepicker.fdDatePickerComponent.handleRangeDateChange({ start: dateStart, end: dateLast });
        await wait(fixture);

        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBe(
            dateStrStart + datepicker.fdDatePickerComponent._rangeDelimiter + dateStrLast
        );

        expect(datepicker.onChange).toHaveBeenCalledWith({ start: dateStart, end: dateLast });
        expect(datepicker.selectedRangeDateChange.emit).toHaveBeenCalledWith({ start: dateStart, end: dateLast });
    });

    it('Should handle correct write value for single mode', async () => {
        await wait(fixture);

        const date = FdDate.getToday();

        const datepicker = host.datepicker.toArray()[0];
        const dateStr = (<any>datepicker.fdDatePickerComponent)._formatDate(date);

        datepicker.writeValue(date);
        await wait(fixture);
        fixture.detectChanges();

        expect(datepicker.fdDatePickerComponent.selectedDate).toEqual(date);
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBe(dateStr);
    });

    it('Should handle null write value for single mode', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.writeValue(null);

        // prevous input date
        expect(datepicker.fdDatePickerComponent.selectedDate).toEqual(new FdDate(1990, 1, 2));
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBe('1/2/1990');
    });

    it('Should handle correct write value for range mode', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[1];
        datepicker.type = 'range';
        const dateStart = FdDate.getToday();
        const dateStrStart = (<any>datepicker.fdDatePickerComponent)._formatDate(dateStart);

        const dateEnd = FdDate.getToday();
        dateEnd.month = 12;
        const dateStrEnd = (<any>datepicker.fdDatePickerComponent)._formatDate(dateEnd);
        datepicker.writeValue({ start: dateStart, end: dateEnd });

        await wait(fixture);
        fixture.detectChanges();
        expect(datepicker.fdDatePickerComponent.selectedRangeDate).toEqual({ start: dateStart, end: dateEnd });
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBe(
            dateStrStart + datepicker.fdDatePickerComponent._rangeDelimiter + dateStrEnd
        );
    });

    it('Should handle null write value for range mode', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[1];
        const dateStart = null;
        const dateEnd = null;
        datepicker.writeValue({ start: dateStart, end: dateEnd });

        // previous input date
        expect(datepicker.fdDatePickerComponent.selectedRangeDate).toEqual({
            start: null,
            end: null
        });
        datepicker.writeValue({
            start: new FdDate(2020, 5, 10),
            end: new FdDate(2020, 5, 24)
        });
        await wait(fixture);
        expect(datepicker.fdDatePickerComponent._inputFieldDate).toBe('5/10/2020 - 5/24/2020');
    });

    it('Should register invalid string date and not call event for single mode', () => {
        const fdpDatePickerComponent = host.datepicker.toArray()[0];
        const fdDatePickerComponent = fdpDatePickerComponent.fdDatePickerComponent;
        jest.spyOn(fdDatePickerComponent.selectedDateChange, 'emit');
        fdDatePickerComponent.type = 'single';
        fdDatePickerComponent.dateStringUpdate('hello');
        const date = adapter.parse('hello');
        expect(fdDatePickerComponent._isInvalidDateInput).toBe(true);
        expect(fdDatePickerComponent.selectedDateChange.emit).toHaveBeenCalledWith(date);
        expect(fdDatePickerComponent.isModelValid()).toBe(false);
    });

    it('Should register invalid string date and not call event for multiple dates mode', () => {
        const fdpDatePickerComponent = host.datepicker.toArray()[0];
        const fdDatePickerComponent = fdpDatePickerComponent.fdDatePickerComponent;
        jest.spyOn(fdDatePickerComponent.selectedMultipleDatesChange, 'emit');
        fdDatePickerComponent.allowMultipleSelection = true;
        fdDatePickerComponent.type = 'single';

        // Mock the parse method to return an invalid date
        jest.spyOn(adapter, 'parse').mockImplementation((str) => {
            if (str === 'hello') {
                return new FdDate(NaN, NaN, NaN); // Create an invalid FdDate instance
            }
            return null;
        });

        fdDatePickerComponent.dateStringUpdate('hello');

        const invalidDate = adapter.parse('hello');

        expect(fdDatePickerComponent._isInvalidDateInput).toBe(true);

        // Ensure that the array passed to the emit method contains only valid FdDate instances
        const filteredDates = [invalidDate].filter((date): date is FdDate => date !== null);

        expect(fdDatePickerComponent.selectedMultipleDatesChange.emit).toHaveBeenCalledWith(filteredDates);
        expect(fdDatePickerComponent.isModelValid()).toBe(false);
    });

    it('Should register invalid string date and not call event for range mode', () => {
        const fdpDatePickerComponent = host.datepicker.toArray()[1];
        const fdDatePickerComponent = fdpDatePickerComponent.fdDatePickerComponent;

        jest.spyOn(fdDatePickerComponent.selectedRangeDateChange, 'emit');
        fdDatePickerComponent.type = 'range';
        fdDatePickerComponent.dateStringUpdate('start - end');
        const start = adapter.parse('start');
        const end = adapter.parse('end');
        expect(fdDatePickerComponent._isInvalidDateInput).toBe(true);
        expect(fdDatePickerComponent.selectedRangeDateChange.emit).toHaveBeenCalledWith({ start, end });
        expect(fdDatePickerComponent.isModelValid()).toBe(false);
    });

    it('Should handle valid string date', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        jest.spyOn(datepicker.selectedDateChange, 'emit');

        datepicker.writeValue(new FdDate(2018, 10, 10));

        await wait(fixture);
        fixture.detectChanges();

        const date = new FdDate(2000, 10, 10);
        const strDate = (<any>datepicker.fdDatePickerComponent)._formatDate(date);
        datepicker.fdDatePickerComponent.dateStringUpdate(strDate);

        await wait(fixture);
        fixture.detectChanges();
        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.selectedDateChange.emit).toHaveBeenCalledWith(date);
    });

    it('Should handle valid string date for multiple dates mode', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.fdDatePickerComponent.allowMultipleSelection = true;
        jest.spyOn(datepicker.selectedMultipleDatesChange, 'emit');

        datepicker.writeValue([new FdDate(2018, 10, 10)]);

        await wait(fixture);
        fixture.detectChanges();

        const dates = [new FdDate(2000, 10, 10), new FdDate(2000, 10, 11)];
        const strDates = (<any>datepicker.fdDatePickerComponent).formatDateArray(dates);
        datepicker.fdDatePickerComponent.dateStringUpdate(strDates);

        await wait(fixture);
        fixture.detectChanges();

        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.selectedMultipleDatesChange.emit).toHaveBeenCalledWith(dates);
    });

    it('Should handle calendar with valid string date', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.isOpen = true;
        datepicker.fdDatePickerComponent._showPopoverContents = true;
        fixture.detectChanges();
        jest.spyOn(datepicker.selectedDateChange, 'emit');
        jest.spyOn(datepicker, 'onChange');

        const date = new FdDate(2000, 10, 10);
        const strDate = (<any>datepicker.fdDatePickerComponent)._formatDate(date);

        datepicker.fdDatePickerComponent.dateStringUpdate(strDate);
        await wait(fixture);
        fixture.detectChanges();

        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.month).toBe(date.month);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.year).toBe(date.year);
        expect(datepicker.selectedDateChange.emit).toHaveBeenCalledWith(date);
        expect(datepicker.onChange).toHaveBeenCalledWith(date);
    });

    it('Should handle calendar with valid string date for multiple dates mode', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[0];
        datepicker.isOpen = true;
        datepicker.fdDatePickerComponent._showPopoverContents = true;
        datepicker.fdDatePickerComponent.allowMultipleSelection = true;
        fixture.detectChanges();
        jest.spyOn(datepicker.selectedMultipleDatesChange, 'emit');
        jest.spyOn(datepicker, 'onChange');

        const dates = [new FdDate(2000, 10, 10), new FdDate(2000, 10, 11)];
        const strDates = (<any>datepicker.fdDatePickerComponent).formatDateArray(dates);

        datepicker.fdDatePickerComponent.dateStringUpdate(strDates);
        await wait(fixture);
        fixture.detectChanges();

        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.selectedMultipleDatesChange.emit).toHaveBeenCalledWith(dates);
        expect(datepicker.onChange).toHaveBeenCalledWith(dates);
    });

    it('Should handle valid range string date', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[1];
        datepicker.isOpen = true;
        datepicker.fdDatePickerComponent._showPopoverContents = true;
        fixture.detectChanges();
        jest.spyOn(datepicker.selectedRangeDateChange, 'emit');
        jest.spyOn(datepicker, 'onChange');
        const date1 = new FdDate(2000, 10, 10);
        const date2 = new FdDate(2011, 10, 10);

        const strDate1 = (<any>datepicker.fdDatePickerComponent)._formatDate(date1);
        const strDate2 = (<any>datepicker.fdDatePickerComponent)._formatDate(date2);
        datepicker.fdDatePickerComponent.dateStringUpdate(
            strDate1 + datepicker.fdDatePickerComponent._rangeDelimiter + strDate2
        );
        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.month).toBe(date1.month);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.year).toBe(date1.year);
        expect(datepicker.selectedRangeDateChange.emit).toHaveBeenCalledWith({ start: date1, end: date2 });
        expect(datepicker.onChange).toHaveBeenCalledWith({ start: date1, end: date2 });
    });

    it('Should handle valid reversed range string date', async () => {
        await wait(fixture);

        const datepicker = host.datepicker.toArray()[1];
        datepicker.isOpen = true;
        datepicker.fdDatePickerComponent._showPopoverContents = true;
        fixture.detectChanges();
        jest.spyOn(datepicker.selectedRangeDateChange, 'emit');
        jest.spyOn(datepicker, 'onChange');
        const date1 = new FdDate(2011, 10, 10);
        const date2 = new FdDate(2000, 10, 10);
        const strDate1 = (<any>datepicker.fdDatePickerComponent)._formatDate(date1);
        const strDate2 = (<any>datepicker.fdDatePickerComponent)._formatDate(date2);

        datepicker.fdDatePickerComponent.dateStringUpdate(
            strDate1 + datepicker.fdDatePickerComponent._rangeDelimiter + strDate2
        );
        expect(datepicker.fdDatePickerComponent._isInvalidDateInput).toBe(false);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.month).toBe(date2.month);
        expect(datepicker.fdDatePickerComponent._calendarComponent._currentlyDisplayed.year).toBe(date2.year);
        expect(datepicker.selectedRangeDateChange.emit).toHaveBeenCalledWith({ start: date2, end: date1 });
        expect(datepicker.onChange).toHaveBeenCalledWith({ start: date2, end: date1 });
    });

    it('should set form control value on datepicker value change', async () => {
        await wait(fixture);

        const datePickerFormGroup = host.datePickerForm;
        // for single type date picker
        expect(datePickerFormGroup.controls.birthday.valid).toBeTruthy();

        const date = adapter.today();
        const datepicker = host.datepicker.toArray()[0];

        datepicker.value = date;
        fixture.detectChanges();

        expect(datePickerFormGroup.controls.birthday.valid).toBeTruthy();
        expect(datePickerFormGroup.controls.birthday.value).toEqual(date);

        // for single type date picker, set value using control.
        const d1 = new FdDate(2020, 12, 14);
        datePickerFormGroup.controls.birthday.setValue(d1);
        fixture.detectChanges();
        expect(datePickerFormGroup.controls.birthday.valid).toBeTruthy();
        expect(datepicker.value).toEqual(d1);

        // for range type date picker

        expect(datePickerFormGroup.controls.journeydate.valid).toBeFalsy();

        const rangeDate = { start: FdDate.getToday(), end: FdDate.getToday() };
        const rangeDatepicker = host.datepicker.toArray()[1];

        rangeDatepicker.value = rangeDate;
        fixture.detectChanges();

        expect(datePickerFormGroup.controls.journeydate.valid).toBeTruthy();
        expect(datePickerFormGroup.controls.journeydate.value).toEqual(rangeDate);

        // for range type date picker, set value using control.
        datePickerFormGroup.controls.journeydate.setValue(rangeDate);
        fixture.detectChanges();
        expect(datePickerFormGroup.controls.journeydate.valid).toBeTruthy();
        expect(rangeDatepicker.value).toEqual(rangeDate);
    });
});

@Component({
    selector: 'fdp-test-date-picker-legend',
    template: `
        <fdp-date-picker
            [specialDaysRules]="specialDaysRules"
            [showCalendarLegend]="showLegend"
            [legendCol]="legendCol"
        ></fdp-date-picker>
    `,
    standalone: true,
    imports: [PlatformDatePickerModule, FdDatetimeModule]
})
class TestDatePickerLegendComponent {
    @ViewChild(PlatformDatePickerComponent) datepicker: PlatformDatePickerComponent<FdDate>;

    specialDaysRules = [
        {
            specialDayNumber: 1,
            rule: (date: FdDate) => date.getDayOfWeek() === 1,
            legendText: 'Mondays'
        }
    ];
    showLegend = false;
    legendCol = false;
}

describe('TestDatePickerLegendComponent', () => {
    let component: TestDatePickerLegendComponent;
    let fixture: ComponentFixture<TestDatePickerLegendComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [TestDatePickerLegendComponent]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent(TestDatePickerLegendComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    describe('Calendar Legend Feature', () => {
        it('should pass showCalendarLegend signal to underlying date picker', () => {
            // Test default value
            expect(component.datepicker.showCalendarLegend()).toBe(false);
            expect(component.datepicker.fdDatePickerComponent.showCalendarLegend()).toBe(false);

            // Test setting value
            component.showLegend = true;
            fixture.detectChanges();

            expect(component.datepicker.fdDatePickerComponent.showCalendarLegend()).toBe(true);
        });

        it('should pass legendCol signal to underlying date picker', () => {
            // Test default value
            expect(component.datepicker.legendCol()).toBe(false);
            expect(component.datepicker.fdDatePickerComponent.legendCol()).toBe(false);

            // Test setting value
            component.legendCol = true;
            fixture.detectChanges();

            expect(component.datepicker.fdDatePickerComponent.legendCol()).toBe(true);
        });

        it('should pass specialDaysRules to underlying date picker', () => {
            expect(component.datepicker.fdDatePickerComponent.specialDaysRules).toEqual(component.specialDaysRules);

            // Update rules
            const newRules = [
                {
                    specialDayNumber: 2,
                    rule: (date: FdDate) => date.day === 15,
                    legendText: 'Mid-month'
                }
            ];
            component.specialDaysRules = newRules;
            fixture.detectChanges();

            expect(component.datepicker.fdDatePickerComponent.specialDaysRules).toEqual(newRules);
        });

        it('should have default values for legend inputs', () => {
            expect(component.datepicker.showCalendarLegend()).toBe(false);
            expect(component.datepicker.legendCol()).toBe(false);
        });
    });
});

@Component({
    selector: 'fdp-test-date-picker-readonly',
    template: ` <fdp-date-picker [readonly]="readonly"></fdp-date-picker> `,
    imports: [PlatformDatePickerModule, FdDatetimeModule]
})
class TestDatePickerReadonlyComponent {
    @ViewChild(PlatformDatePickerComponent) datepicker: PlatformDatePickerComponent<FdDate>;

    readonly = false;
}

describe('TestDatePickerReadonlyComponent', () => {
    let component: TestDatePickerReadonlyComponent;
    let fixture: ComponentFixture<TestDatePickerReadonlyComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [TestDatePickerReadonlyComponent]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent(TestDatePickerReadonlyComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should default readonly to false', () => {
        expect(component.datepicker.fdDatePickerComponent.readonly()).toBe(false);
    });

    it('should pass readonly to the underlying date picker', () => {
        component.readonly = true;
        fixture.detectChanges();

        expect(component.datepicker.readonly).toBe(true);
        expect(component.datepicker.fdDatePickerComponent.readonly()).toBe(true);
    });

    it('should not open the calendar when readonly', () => {
        component.readonly = true;
        fixture.detectChanges();

        const fdDatePicker = component.datepicker.fdDatePickerComponent;
        fdDatePicker.isOpen = false;
        fdDatePicker.openCalendar();
        expect(fdDatePicker.isOpen).toBeFalsy();
    });
});

const DATE_PICKER_IDENTIFIER = 'platform-date-picker-unit-test';

@Component({
    template: `<fdp-date-picker id="${DATE_PICKER_IDENTIFIER}" name="${DATE_PICKER_IDENTIFIER}"></fdp-date-picker>`,
    standalone: true,
    imports: [PlatformDatePickerModule, FdDatetimeModule]
})
class PlatformDatePickerHostComponent {
    @ViewChild(PlatformDatePickerComponent) picker: PlatformDatePickerComponent<FdDate>;
}

runValueAccessorTests<PlatformDatePickerComponent<FdDate>, PlatformDatePickerHostComponent>({
    component: PlatformDatePickerComponent,
    name: 'Date Picker',
    testModuleMetadata: {
        imports: [PlatformDatePickerHostComponent]
    },
    hostTemplate: {
        getTestingComponent: (fixture) => fixture.componentInstance.picker,
        hostComponent: PlatformDatePickerHostComponent
    },
    nativeControlSelector: `fdp-date-picker[id="${DATE_PICKER_IDENTIFIER}"]`,
    supportsOnBlur: true,
    internalValueChangeSetter: (fixture, value: FdDate) => {
        fixture.componentInstance.picker.handleDateChange(value);
    },
    resetCustomValue: { value: null },
    getValues: () => [new FdDate(2021, 9, 5), new FdDate(2021, 10, 5), new FdDate(2021, 11, 5)],
    getComponentValue: (fixture) => fixture.componentInstance.picker.value
});
