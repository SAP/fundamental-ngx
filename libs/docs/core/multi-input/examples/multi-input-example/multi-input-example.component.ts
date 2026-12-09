import { JsonPipe } from '@angular/common';
import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxComponent } from '@fundamental-ngx/core/checkbox';
import { MultiInputComponent } from '@fundamental-ngx/core/multi-input';

@Component({
    selector: 'fd-multi-input-example',
    templateUrl: './multi-input-example.component.html',
    imports: [MultiInputComponent, FormsModule, JsonPipe, CheckboxComponent]
})
export class MultiInputExampleComponent {
    readonlyMode = signal(true);
    selected = ['Apple', 'Banana', 'Pineapple', 'Tomato', 'Kiwi', 'Strawberry', 'Blueberry'];
    secondSelected = ['Pineapple'];
    thirdSelected = ['Kiwi'];
    selectedDisabledAutoComplete = ['Kiwi'];

    objectValues = [
        { label: 'Apple', value: 'apple_value' },
        { label: 'Banana', value: 'banana_value' },
        { label: 'Pineapple', value: 'pineapple_value' },
        { label: 'Tomato', value: 'tomato_value' },
        { label: 'Kiwi', value: 'kiwi_value' },
        { label: 'Strawberry', value: 'strawberry_value' },
        { label: 'Blueberry', value: 'blueberry_value' },
        { label: 'Orange', value: 'orange_value' },
        { label: 'Mango', value: 'mango_value' },
        { label: 'Grapes', value: 'grapes_value' },
        { label: 'Peach', value: 'peach_value' },
        { label: 'Pear', value: 'pear_value' },
        { label: 'Plum', value: 'plum_value' },
        { label: 'Cherry', value: 'cherry_value' },
        { label: 'Watermelon', value: 'watermelon_value' },
        { label: 'Lemon', value: 'lemon_value' },
        { label: 'Lime', value: 'lime_value' },
        { label: 'Coconut', value: 'coconut_value' },
        { label: 'Pineapple', value: 'pineapple_value' },
        { label: 'Papaya', value: 'papaya_value' }
    ];
    selectedObjectValues = ['apple_value', 'blueberry_value'];
    // A subset of objectValues' values — enough selected items to overflow into the "+N more" indicator.
    readonlySelected = [
        'apple_value',
        'banana_value',
        'pineapple_value',
        'tomato_value',
        'kiwi_value',
        'strawberry_value',
        'blueberry_value',
        'orange_value',
        'mango_value',
        'grapes_value',
        'peach_value',
        'pear_value',
        'plum_value',
        'cherry_value'
    ];
    objectValuesDisplayFn = (v): string => v.label;
    objectValuesValueFn = (v): string => v.value;

    searchTermChange(text: string): void {
        console.log(text);
    }
}
