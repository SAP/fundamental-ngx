import { Component, ViewChild } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { Nullable } from '@fundamental-ngx/cdk/utils';
import { FdDate, FdDatetimeModule } from '@fundamental-ngx/core/datetime';
import { runValueAccessorTests } from 'ngx-cva-test-suite';

import { TimePickerComponent } from './time-picker.component';

describe('TimePickerComponent', () => {
    let component: TimePickerComponent<FdDate>;
    let fixture: ComponentFixture<TimePickerComponent<FdDate>>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [FdDatetimeModule, TimePickerComponent]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent<TimePickerComponent<FdDate>>(TimePickerComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create with default values', () => {
        expect(component).toBeTruthy();
    });

    it('should use displayFormat and set to true _displayHours, _displayMinutes, _meridian', () => {
        component.displayFormat = { hour: 'numeric', minute: 'numeric', hour12: true };
        (<any>component)._calculateTimeOptions();
        expect(component._displayHours).toBe(true);
        expect(component._displayMinutes).toBe(true);
        expect(component._displaySeconds).toBe(false);
        expect(component._meridian).toBe(true);
    });

    it('should use displayFormat and set to true _displayHours, _displayMinutes, _displaySeconds', () => {
        component.displayFormat = { hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false };
        (<any>component)._calculateTimeOptions();
        expect(component._displayHours).toBe(true);
        expect(component._displayMinutes).toBe(true);
        expect(component._displaySeconds).toBe(true);
        expect(component._meridian).toBe(false);
    });

    it('should get time', () => {
        const newTime = new FdDate().setTime(1, 0, 0);
        component.time = newTime;
        const retVal = component.getTime();
        expect(retVal).toEqual(newTime);
    });

    describe('readonly', () => {
        it('should default readonly to false', () => {
            expect(component.readonly()).toBe(false);
        });

        it('should not open the popover on input group click when readonly', () => {
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            component.isOpen = false;
            component._inputGroupClicked(new MouseEvent('click'));
            expect(component.isOpen).toBeFalsy();
        });

        it('should not toggle the popover on add-on button click when readonly', () => {
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            component.isOpen = false;
            component._addOnButtonClicked();
            expect(component.isOpen).toBeFalsy();
        });

        it('should disable the message popover on view init when readonly', () => {
            const messageService = (component as any)._popoverFormMessage;
            const triggersSpy = jest.spyOn(messageService, 'triggers', 'set');
            const disabledSpy = jest.spyOn(messageService, 'setDisabled');
            component.message = 'Some message';
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            expect(disabledSpy).toHaveBeenCalledWith(true);
            expect(triggersSpy).toHaveBeenCalledWith([]);
        });

        it('should disable the message popover when not readonly but there is no message', () => {
            const messageService = (component as any)._popoverFormMessage;
            const triggersSpy = jest.spyOn(messageService, 'triggers', 'set');
            const disabledSpy = jest.spyOn(messageService, 'setDisabled');
            fixture.componentRef.setInput('readonly', false);
            component.message = '';
            fixture.detectChanges();
            expect(disabledSpy).toHaveBeenCalledWith(true);
            expect(triggersSpy).toHaveBeenCalledWith([]);
        });

        it('should enable the message popover when not readonly and a message is present', () => {
            const messageService = (component as any)._popoverFormMessage;
            const triggersSpy = jest.spyOn(messageService, 'triggers', 'set');
            const disabledSpy = jest.spyOn(messageService, 'setDisabled');
            fixture.componentRef.setInput('readonly', false);
            component.message = 'Some message';
            fixture.detectChanges();
            expect(disabledSpy).toHaveBeenCalledWith(false);
            expect(triggersSpy).toHaveBeenCalledWith((component as any)._messageTriggers);
        });

        it('should re-enable the message popover after toggling readonly from true back to false', () => {
            const messageService = (component as any)._popoverFormMessage;
            const disabledSpy = jest.spyOn(messageService, 'setDisabled');
            component.message = 'Some message';
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            expect(disabledSpy).toHaveBeenLastCalledWith(true);

            disabledSpy.mockClear();
            fixture.componentRef.setInput('readonly', false);
            fixture.detectChanges();
            expect(disabledSpy).toHaveBeenLastCalledWith(false);
        });

        it('should close an open popover when switched to readonly', () => {
            component._setIsOpen(true);
            fixture.detectChanges();
            expect(component.isOpen).toBe(true);

            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            expect(component.isOpen).toBe(false);
        });

        it('should report state as default when readonly', () => {
            component.state = 'error';
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            expect(component.state).toBe('default');
        });

        it('should restore the configured state once readonly is turned off', () => {
            component.state = 'error';
            fixture.componentRef.setInput('readonly', true);
            fixture.detectChanges();
            expect(component.state).toBe('default');

            fixture.componentRef.setInput('readonly', false);
            fixture.detectChanges();
            expect(component.state).toBe('error');
        });
    });

    describe('handles input field changes', () => {
        it('should be in valid state if input value can be parsed', () => {
            const newTime = new FdDate().setTime(15, 30, 0);
            component.allowNull = false;
            component._timeInputChanged('3:30 PM');
            expect(component.time?.toTimeString()).toEqual(newTime.toTimeString());
            expect(component.time?.isDateValid()).toBe(true);
            expect(component._isInvalidTimeInput).toBe(false);
        });
        describe('with English day period labels', () => {
            const englishDayPeriodLabels: Record<string, string> = {
                'coreTime.nightLabel': 'at night',
                'coreTime.morningLabel': 'in the morning',
                'coreTime.afternoonLabel': 'in the afternoon',
                'coreTime.eveningLabel': 'in the evening'
            };
            const toDisplayedText = (formatted: string): string =>
                formatted.replace(/coreTime\.\w+Label/, (key) => englishDayPeriodLabels[key]);

            it('should keep the time valid when the displayed value is submitted unchanged', () => {
                component.allowNull = false;
                component.displayFormat = {
                    hour: 'numeric',
                    minute: '2-digit',
                    second: '2-digit',
                    hourCycle: 'h23',
                    dayPeriod: true
                };

                for (const [hour, label] of [
                    [1, 'at night'],
                    [9, 'in the morning'],
                    [15, 'in the afternoon'],
                    [21, 'in the evening']
                ] as const) {
                    const time = new FdDate(2026, 10, 23, hour, 5, 30);
                    component.writeValue(time);
                    const displayedText = toDisplayedText(component._inputTimeValue);
                    expect(displayedText).toContain(label);

                    component._timeInputChanged(displayedText);

                    expect(component._isInvalidTimeInput).toBe(false);
                    expect([component.time?.hour, component.time?.minute, component.time?.second]).toEqual([
                        hour,
                        5,
                        30
                    ]);
                }
            });

            it('should convert a 12-hour time typed with a day period label', () => {
                component.allowNull = false;
                component._timeInputChanged('09:05 in the evening');

                expect(component._isInvalidTimeInput).toBe(false);
                expect([component.time?.hour, component.time?.minute]).toEqual([21, 5]);
            });
        });

        it('should be in invalid state if input value can not be parsed', () => {
            component.allowNull = false;
            component._timeInputChanged('hello');
            expect(component.time?.isDateValid()).toBe(false);
            expect(component._isInvalidTimeInput).toBe(true);
        });

        describe('input field is empty', () => {
            it('should set model to "null"', () => {
                component.time = new FdDate().setTime(15, 40, 0);
                component._timeInputChanged('');
                expect(component.time as Nullable<FdDate>).toBe(null);
            });
            it('should be invalid if "allowNull=false"', () => {
                component.allowNull = false;
                component._timeInputChanged('');
                expect(component._isInvalidTimeInput).toBe(true);
            });
            it('should be valid if "allowNull=true"', () => {
                component.allowNull = true;
                component._timeInputChanged('');
                expect(component._isInvalidTimeInput).toBe(false);
            });
        });
    });

    it('should not fire "onChange" if focus has gone but input field stays the same', () => {
        const onChangeSpy = jest.spyOn(component, 'onChange');
        component._timeInputChanged('1:30 PM');
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
        component._timeInputChanged('1:30 PM');
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
    });

    it('should not fire "onChange" if time component change event brings the same model as the current', () => {
        const onChangeSpy = jest.spyOn(component, 'onChange');
        const time = new FdDate().setTime(8, 15, 0);
        component._timeComponentValueChanged(time);
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
        expect(onChangeSpy).toHaveBeenCalledWith(time);
        component._timeComponentValueChanged(new FdDate().setTime(8, 15, 0));
        expect(onChangeSpy).toHaveBeenCalledTimes(1);
    });

    it('should handle input group click', () => {
        component.isOpen = false;
        component.disabled = false;
        const event = {
            stopPropagation(): void {}
        };
        jest.spyOn(event, 'stopPropagation');
        component._inputGroupClicked(<any>event);
        expect(event.stopPropagation).toHaveBeenCalled();
        expect(component.isOpen).toBe(true);
    });

    it('should handle addon button click', () => {
        component.disabled = false;
        component._addOnButtonClicked();
        expect(component.isOpen).toBe(true);
    });

    it('should handle popover close', () => {
        component.isOpen = true;
        component._popoverClosed();
        expect(component.isOpen).toBe(false);
    });

    it('should get the placeholder', () => {
        component.displayHours = true;
        component.displayMinutes = true;
        component.displaySeconds = true;
        component.meridian = true;
        (<any>component)._calculateTimeOptions();
        let retVal = component._getPlaceholder();
        expect(retVal).toBe('hh:mm:ss am/pm');

        component.displayHours = true;
        component.displayMinutes = true;
        component.displaySeconds = true;
        component.meridian = false;
        (<any>component)._calculateTimeOptions();
        retVal = component._getPlaceholder();
        expect(retVal).toBe('hh:mm:ss');

        component.displayHours = true;
        component.displayMinutes = true;
        component.displaySeconds = false;
        component.meridian = true;
        (<any>component)._calculateTimeOptions();
        retVal = component._getPlaceholder();
        expect(retVal).toBe('hh:mm am/pm');

        component.displayHours = true;
        component.displayMinutes = true;
        component.displaySeconds = false;
        component.meridian = false;
        (<any>component)._calculateTimeOptions();
        retVal = component._getPlaceholder();
        expect(retVal).toBe('hh:mm');
    });

    it('should call onChange when time from time picker changes', () => {
        const time = new FdDate().setTime(12, 0, 0);
        jest.spyOn(component, 'onChange');
        component._timeComponentValueChanged(time);
        expect(component.onChange).toHaveBeenCalledWith(time);
    });

    it('should hide message on open', () => {
        const hideSpy = jest.spyOn((<any>component)._popoverFormMessage, 'hide');
        component._setIsOpen(true);
        expect(hideSpy).toHaveBeenCalled();
    });

    it('should show message on close', () => {
        component.isOpen = true;

        const showSpy = jest.spyOn((<any>component)._popoverFormMessage, 'show');
        component._setIsOpen(false);
        expect(showSpy).toHaveBeenCalled();
    });
});

@Component({
    template: ` <fd-time-picker></fd-time-picker>`,
    standalone: true,
    imports: [FdDatetimeModule, TimePickerComponent]
})
class TimePickerHostComponent {
    @ViewChild(TimePickerComponent) picker: TimePickerComponent<FdDate>;
}

runValueAccessorTests<TimePickerComponent<FdDate>, TimePickerHostComponent>({
    component: TimePickerComponent,
    name: 'Time picker',
    testModuleMetadata: {
        imports: [TimePickerHostComponent]
    },
    hostTemplate: {
        getTestingComponent: (fixture) => fixture.componentInstance.picker,
        hostComponent: TimePickerHostComponent
    },
    supportsOnBlur: true,
    nativeControlSelector: 'fd-time-picker',
    internalValueChangeSetter: (fixture, value) => {
        fixture.componentInstance.picker._timeComponentValueChanged(value);
    },
    getComponentValue: (fixture) => fixture.componentInstance.picker.time,
    getValues: () => [
        new FdDate(2021, 10, 10).setTime(8, 16, 0),
        new FdDate(2021, 10, 10).setTime(8, 17, 0),
        new FdDate(2021, 10, 10).setTime(8, 18, 0)
    ]
});
