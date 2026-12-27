import { TestBed } from '@angular/core/testing';
import { ThemingService } from '@fundamental-ngx/core/theming';
import { Ui5ThemingService } from '@fundamental-ngx/ui5-webcomponents-base/theming';
import { provideUi5ThemingBridge } from '@fundamental-ngx/ui5-webcomponents-base/theming-bridge';
import { BehaviorSubject } from 'rxjs';
import { provideUi5Webcomponents, Ui5WebcomponentsMainThemingService } from './index';

const mockSetTheme = jest.fn();
jest.mock('@ui5/webcomponents-base/dist/config/Theme.js', () => ({
    setTheme: (...args: unknown[]) => mockSetTheme(...args)
}));
jest.mock('@ui5/webcomponents-theming/dist/generated/json-imports/Themes.js', () => ({}));
jest.mock('@ui5/webcomponents/dist/generated/json-imports/Themes.js', () => ({}));

async function flushAsyncEffects(rounds = 4): Promise<void> {
    for (let i = 0; i < rounds; i++) {
        TestBed.tick();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
}

describe('provideUi5Webcomponents public activation guard', () => {
    beforeEach(() => mockSetTheme.mockClear());
    afterEach(() => {
        jest.restoreAllMocks();
        TestBed.resetTestingModule();
    });

    it('registers the main package through its public initializer without service injection', async () => {
        TestBed.configureTestingModule({ providers: [provideUi5Webcomponents()] });
        const registerProvider = jest.spyOn(Ui5ThemingService.prototype, 'registerProvider');
        const registry = TestBed.inject(Ui5ThemingService);
        await flushAsyncEffects();
        expect(registerProvider).toHaveBeenCalledWith(expect.any(Ui5WebcomponentsMainThemingService));
        expect(registry.getAvailableThemes()).toContain('sap_horizon_dark');
    });

    it('activates both public providers and propagates initial and runtime themes', async () => {
        const themeSubject = new BehaviorSubject<{ id: string } | null>({ id: 'sap_horizon_dark' });
        TestBed.configureTestingModule({
            providers: [
                { provide: ThemingService, useValue: { currentTheme: themeSubject.asObservable() } },
                provideUi5ThemingBridge(),
                provideUi5Webcomponents()
            ]
        });
        const registerProvider = jest.spyOn(Ui5ThemingService.prototype, 'registerProvider');
        TestBed.inject(Ui5ThemingService);
        await flushAsyncEffects();
        expect(registerProvider).toHaveBeenCalledWith(expect.any(Ui5WebcomponentsMainThemingService));
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
        mockSetTheme.mockClear();
        themeSubject.next({ id: 'sap_horizon' });
        await flushAsyncEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon');
    });
});
