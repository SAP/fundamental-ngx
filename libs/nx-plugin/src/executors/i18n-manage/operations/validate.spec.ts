import { vol } from 'memfs';
import { validate } from './validate';

jest.mock('fs', () => {
    const memfs = require('memfs');
    return { ...memfs.fs, promises: memfs.fs.promises };
});

jest.mock('fast-glob', () => ({ sync: jest.fn() }));
jest.mock('@nx/devkit', () => ({ workspaceRoot: '/test-workspace' }));

// Keep the real writer so filesystem assertions can detect generation during validation.
jest.mock('../../shared/update-typings', () => ({
    ...jest.requireActual('../../shared/update-typings'),
    extractKeysFromFdLanguageInterface: jest.fn()
}));

import { sync as fastGlobSync } from 'fast-glob';
import { extractKeysFromFdLanguageInterface } from '../../shared/update-typings';

/**
 * Helper to set up glob mocks for properties and TS files
 */
function mockGlobForValidation(propertiesFiles: string[], tsFiles: string[]): void {
    (fastGlobSync as jest.Mock).mockImplementation((pattern: string) => {
        if (pattern.includes('*.properties')) {
            return propertiesFiles;
        }
        if (pattern.includes('translations*.ts')) {
            return tsFiles;
        }
        return [];
    });
}

describe('Validate Operation', () => {
    beforeEach(() => {
        vol.reset();
        jest.clearAllMocks();
    });

    it.each(['existing', 'missing'])('should validate without writes (%s identifier)', async (state) => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties', 'libs/i18n/translations/translations_de.properties'],
            ['libs/i18n/translations/translations.ts', 'libs/i18n/translations/translations_de.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save', 'coreInput.name']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save

#XFLD: Name field
coreInput.name=Name
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations_de.properties':
                '#XBUT: Save button\ncoreButton.save=Speichern',
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save'
    },
    coreInput: {
        name: 'Name'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations_de.ts': `
export default {
    coreButton: {
        save: 'Speichern'
    },
    coreInput: {
        name: 'Name'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
    };
    coreInput: {
        name: string;
    };
}
            `.trim()
        });

        if (state === 'existing') {
            vol.fromJSON({
                '/test-workspace/libs/i18n/src/lib/models/fd-language-key-identifier.ts':
                    "export type FdLanguageKeyIdentifier = 'coreButton.save';\n"
            });
        }
        const filesBeforeValidation = vol.toJSON();

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(true);
        expect(result.errors).toHaveLength(0);
        expect(result.summary).toContain('✅');
        expect(vol.toJSON()).toEqual(filesBeforeValidation);
    });

    it.each([
        {
            scenario: 'invalid syntax',
            content: '#XBUT: Save button\ncoreButton.save Speichern',
            type: 'properties-syntax',
            line: 2,
            message: 'key=value'
        },
        {
            scenario: 'suspicious content',
            content: '#XBUT: Save button\ncoreButton.save=<script>alert(1)</script>',
            type: 'properties-security',
            line: 2,
            message: 'script tag'
        },
        {
            scenario: 'missing comment',
            content: 'coreButton.save=Speichern',
            type: 'missing-comment',
            line: 1,
            message: 'missing a required SAP UI5 comment'
        },
        {
            scenario: 'invalid comment',
            content: '#XBAD: Save button\ncoreButton.save=Speichern',
            type: 'invalid-comment',
            line: 1,
            message: 'invalid type'
        }
    ])('should reject locale properties with $scenario without writes', async ({ content, type, line, message }) => {
        const propertiesPath = 'libs/i18n/translations';
        const localeFile = propertiesPath + '/translations_de.properties';
        mockGlobForValidation(
            [propertiesPath + '/translations.properties', localeFile],
            [propertiesPath + '/translations.ts', propertiesPath + '/translations_de.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties':
                '#XBUT: Save button\ncoreButton.save=Save',
            '/test-workspace/libs/i18n/translations/translations_de.properties': content,
            '/test-workspace/libs/i18n/translations/translations.ts':
                "export default { coreButton: { save: 'Save' } };",
            '/test-workspace/libs/i18n/translations/translations_de.ts':
                "export default { coreButton: { save: 'Speichern' } };",
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts':
                'export interface FdLanguage { coreButton: { save: string; }; }',
            '/test-workspace/libs/i18n/src/lib/models/fd-language-key-identifier.ts':
                "export type FdLanguageKeyIdentifier = 'coreButton.save';\n"
        });
        const filesBeforeValidation = vol.toJSON();

        const result = await validate(propertiesPath);

        expect(result.success).toBe(false);
        expect(result.errors).toEqual([
            expect.objectContaining({ file: localeFile, line, type, message: expect.stringContaining(message) })
        ]);
        expect(vol.toJSON()).toEqual(filesBeforeValidation);
    });

    it('should reject unbalanced ICU braces in candidate properties even when checked-in TypeScript is valid', async () => {
        const propertiesPath = 'libs/i18n/translations';
        const localeFile = propertiesPath + '/translations_de.properties';
        mockGlobForValidation(
            [propertiesPath + '/translations.properties', localeFile],
            [propertiesPath + '/translations.ts', propertiesPath + '/translations_de.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties':
                '#XBUT: Save button\ncoreButton.save=Save',
            '/test-workspace/libs/i18n/translations/translations_de.properties':
                '#XBUT: Save button\ncoreButton.save=Hello {name',
            '/test-workspace/libs/i18n/translations/translations.ts':
                "export default { coreButton: { save: 'Save' } };",
            '/test-workspace/libs/i18n/translations/translations_de.ts':
                "export default { coreButton: { save: 'Speichern' } };",
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts':
                'export interface FdLanguage { coreButton: { save: string; }; }',
            '/test-workspace/libs/i18n/src/lib/models/fd-language-key-identifier.ts':
                "export type FdLanguageKeyIdentifier = 'coreButton.save';\n"
        });
        const filesBeforeValidation = vol.toJSON();

        const result = await validate(propertiesPath);

        expect(result.success).toBe(false);
        expect(result.errors).toEqual([
            expect.objectContaining({
                file: localeFile,
                type: 'icu-syntax',
                message: expect.stringContaining('unbalanced curly braces')
            })
        ]);
        expect(vol.toJSON()).toEqual(filesBeforeValidation);
    });

    it('should detect missing comment headers', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save', 'coreButton.cancel']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save

coreButton.cancel=Cancel
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save',
        cancel: 'Cancel'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
        cancel: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors[0].type).toBe('missing-comment');
    });

    it('should detect invalid comment format', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XINV: Save button with invalid comment type (4 chars but not in valid list)
coreButton.save=Save
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        // Invalid comment type (4 chars but not in valid list)
        expect(result.errors[0].type).toBe('invalid-comment');
    });

    it('should detect invalid comment type', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBAD: Save button with invalid comment type
coreButton.save=Save
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors[0].type).toBe('invalid-comment');
    });

    it('should detect missing keys across files', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts', 'libs/i18n/translations/translations_de.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save', 'coreButton.cancel']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save

#XBUT: Cancel button
coreButton.cancel=Cancel
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save',
        cancel: 'Cancel'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations_de.ts': `
export default {
    coreButton: {
        save: 'Speichern'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
        cancel: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        const missingKeyError = result.errors.find((e) => e.type === 'missing-keys');
        expect(missingKeyError).toBeDefined();
        expect(missingKeyError?.keys).toContain('coreButton.cancel');
    });

    it('should detect extra keys in files', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts', 'libs/i18n/translations/translations_de.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations_de.ts': `
export default {
    coreButton: {
        save: 'Speichern',
        extra: 'Extra'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        const extraKeyError = result.errors.find((e) => e.type === 'extra-keys');
        expect(extraKeyError).toBeDefined();
        expect(extraKeyError?.keys).toContain('coreButton.extra');
    });

    it('should detect unbalanced curly braces in ICU syntax', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreMessage.greeting']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XMSG: Message with parameter
coreMessage.greeting=Hello {name
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreMessage: {
        greeting: 'Hello {name'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreMessage: {
        greeting: string;
    };
}
            `.trim()
        });

        const filesBeforeValidation = vol.toJSON();

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors[0].type).toBe('icu-syntax');
        expect(result.errors[0].message).toContain('unbalanced curly braces');
        expect(result.errors[0].message).toContain('coreMessage.greeting');
        expect(vol.toJSON()).toEqual(filesBeforeValidation);
    });

    it('should return error if no TypeScript files found', async () => {
        mockGlobForValidation(['libs/i18n/translations/translations.properties'], []);
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue([]);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Test
test.key=Test value
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.summary).toContain('No TypeScript translation files found');
    });

    it('should detect multiple validation errors', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save', 'coreButton.cancel']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save {count

#XBUT: Cancel button
coreButton.cancel=Cancel
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save {count',
        cancel: 'Cancel'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
        cancel: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(false);
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.errors.some((e) => e.type === 'icu-syntax')).toBe(true);
    });

    it('should validate successfully with proper setup', async () => {
        mockGlobForValidation(
            ['libs/i18n/translations/translations.properties'],
            ['libs/i18n/translations/translations.ts']
        );
        (extractKeysFromFdLanguageInterface as jest.Mock).mockReturnValue(['coreButton.save', 'coreButton.cancel']);
        vol.fromJSON({
            '/test-workspace/libs/i18n/translations/translations.properties': `
#XBUT: Save button
coreButton.save=Save

#XBUT: Cancel button
coreButton.cancel=Cancel
            `.trim(),
            '/test-workspace/libs/i18n/translations/translations.ts': `
export default {
    coreButton: {
        save: 'Save',
        cancel: 'Cancel'
    }
};
            `.trim(),
            '/test-workspace/libs/i18n/src/lib/models/fd-language.ts': `
export interface FdLanguage {
    coreButton: {
        save: string;
        cancel: string;
    };
}
            `.trim()
        });

        const result = await validate('libs/i18n/translations');

        expect(result.success).toBe(true);
    });
});
