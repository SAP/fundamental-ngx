import { Component } from '@angular/core';
import { Card } from '@fundamental-ngx/ui5-webcomponents/card';
import { CardHeader } from '@fundamental-ngx/ui5-webcomponents/card-header';
import { Label } from '@fundamental-ngx/ui5-webcomponents/label';

@Component({
    selector: 'e2e-ui5-theme-home',
    imports: [Card, CardHeader, Label],
    templateUrl: './ui5-theme-home.component.html',
    styleUrl: './ui5-theme-home.component.scss'
})
export class Ui5ThemeHomeComponent {}
