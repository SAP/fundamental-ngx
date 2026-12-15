import { Component } from '@angular/core';
import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { ShellbarLogoComponent } from './shellbar-logo.component';

@Component({
    template:
        '<fd-shellbar-logo><a href="/meaningful-logo" data-logo-control="native">Meaningful native logo link</a><img alt="Meaningful custom product image" data-logo-control="image" /></fd-shellbar-logo>',
    imports: [ShellbarLogoComponent]
})
class MeaningfulLogoControlsTestComponent {}

describe('ShellbarLogoComponent', () => {
    let component: ShellbarLogoComponent;
    let fixture: ComponentFixture<ShellbarLogoComponent>;

    beforeEach(waitForAsync(() => {
        TestBed.configureTestingModule({
            imports: [MeaningfulLogoControlsTestComponent, ShellbarLogoComponent]
        }).compileComponents();
    }));

    beforeEach(() => {
        fixture = TestBed.createComponent(ShellbarLogoComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('preserves meaningful projected native link and custom image controls', async () => {
        const consumerFixture = TestBed.createComponent(MeaningfulLogoControlsTestComponent);
        consumerFixture.detectChanges();
        await consumerFixture.whenStable();
        const link = consumerFixture.nativeElement.querySelector('a') as HTMLAnchorElement;
        const image = consumerFixture.nativeElement.querySelector('img') as HTMLImageElement;
        expect(link.getAttribute('href')).toBe('/meaningful-logo');
        expect(link.dataset['logoControl']).toBe('native');
        expect(image.alt).toBe('Meaningful custom product image');
        expect(image.dataset['logoControl']).toBe('image');
    });
});
