import { TestBed } from '@angular/core/testing';
import { ThemingService } from '@fundamental-ngx/core/theming';
import {
    Ui5ThemingService,
    Ui5WebcomponentsThemingService,
    WebcomponentsThemingProvider
} from '@fundamental-ngx/ui5-webcomponents-base/theming';
import { BehaviorSubject } from 'rxjs';
import { provideUi5ThemingBridge } from './index';
import { Ui5ThemingBridgeService } from './ui5-theming-bridge.service';

const mockSetTheme = jest.fn();
jest.mock('@ui5/webcomponents-base/dist/config/Theme.js', () => ({
    setTheme: (...args: unknown[]) => mockSetTheme(...args)
}));

// Make registerThemes() resolve immediately so async effect fires in tests
jest.mock('@ui5/webcomponents-theming/dist/generated/json-imports/Themes.js', () => ({}));

describe('Ui5ThemingBridgeService', () => {
    let currentThemeSubject: BehaviorSubject<{ id: string } | null>;
    let mockThemingService: Partial<ThemingService>;
    let mockUi5ThemingService: Partial<Ui5ThemingService>;

    beforeEach(() => {
        mockSetTheme.mockClear();
        currentThemeSubject = new BehaviorSubject<{ id: string } | null>({ id: 'sap_horizon' });
        mockThemingService = {
            currentTheme: currentThemeSubject.asObservable()
        };
        mockUi5ThemingService = {
            setTheme: jest.fn().mockResolvedValue(true)
        };
    });

    it('should be a no-op when ThemingService is not provided', () => {
        TestBed.configureTestingModule({
            providers: [{ provide: Ui5ThemingService, useValue: mockUi5ThemingService }, Ui5ThemingBridgeService]
        });

        expect(() => TestBed.inject(Ui5ThemingBridgeService)).not.toThrow();
        expect(mockUi5ThemingService.setTheme).not.toHaveBeenCalled();
    });

    it('should filter null theme emissions', () => {
        currentThemeSubject = new BehaviorSubject<{ id: string } | null>(null);
        mockThemingService = {
            currentTheme: currentThemeSubject.asObservable()
        };

        TestBed.configureTestingModule({
            providers: [
                { provide: ThemingService, useValue: mockThemingService },
                { provide: Ui5ThemingService, useValue: mockUi5ThemingService },
                Ui5ThemingBridgeService
            ]
        });

        TestBed.inject(Ui5ThemingBridgeService);

        expect(mockUi5ThemingService.setTheme).not.toHaveBeenCalled();
        currentThemeSubject.next({ id: 'sap_horizon_dark' });
        expect(mockUi5ThemingService.setTheme).toHaveBeenCalledWith('sap_horizon_dark');
    });
});

async function flushAsyncEffects(rounds = 4): Promise<void> {
    for (let i = 0; i < rounds; i++) {
        TestBed.tick();
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
}

describe('provideUi5ThemingBridge public activation guard', () => {
    beforeEach(() => mockSetTheme.mockClear());
    afterEach(() => TestBed.resetTestingModule());

    it('activates the base registry and initial dark theme without service injection', async () => {
        const themeSubject = new BehaviorSubject<{ id: string } | null>({ id: 'sap_horizon_dark' });
        TestBed.configureTestingModule({
            providers: [
                { provide: ThemingService, useValue: { currentTheme: themeSubject.asObservable() } },
                provideUi5ThemingBridge()
            ]
        });
        const registry = TestBed.inject(Ui5ThemingService);
        await flushAsyncEffects();
        expect(registry.getAvailableThemes()).toContain('sap_horizon_dark');
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
    });

    it('applies the latest theme when provider registration finishes after a theme change', async () => {
        const themeSubject = new BehaviorSubject<{ id: string } | null>({ id: 'sap_horizon_dark' });
        let finishRegistration!: () => void;
        const assets = new Promise<void>((resolve) => (finishRegistration = resolve));
        class DelayedProvider extends WebcomponentsThemingProvider {
            readonly name = 'delayed-base';
            constructor() {
                super(() => assets);
            }
        }
        TestBed.configureTestingModule({
            providers: [
                { provide: ThemingService, useValue: { currentTheme: themeSubject.asObservable() } },
                provideUi5ThemingBridge(),
                { provide: Ui5WebcomponentsThemingService, useFactory: () => new DelayedProvider() }
            ]
        });
        const registry = TestBed.inject(Ui5ThemingService);
        await flushAsyncEffects();
        expect(registry.getAvailableThemes()).toEqual([]);
        expect(mockSetTheme).not.toHaveBeenCalled();

        themeSubject.next({ id: 'sap_horizon' });
        await flushAsyncEffects();
        expect(mockSetTheme).not.toHaveBeenCalled();

        finishRegistration();
        await flushAsyncEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon');
        expect(mockSetTheme.mock.calls.every(([theme]) => theme === 'sap_horizon')).toBe(true);

        mockSetTheme.mockClear();
        themeSubject.next({ id: 'sap_horizon_dark' });
        await flushAsyncEffects();
        expect(mockSetTheme).toHaveBeenCalledWith('sap_horizon_dark');
    });

    it('registers themes without Core theming while preserving the optional bridge', async () => {
        TestBed.configureTestingModule({ providers: [provideUi5ThemingBridge()] });
        const registry = TestBed.inject(Ui5ThemingService);
        await flushAsyncEffects();
        expect(registry.getAvailableThemes()).toContain('sap_horizon_dark');
    });
});
