import baseConfig from '../../../jest.config.base.ts';

export default {
    ...baseConfig,
    displayName: 'docs-shared',
    preset: '../../../jest.preset.js',
    testEnvironment: 'jsdom',
    transformIgnorePatterns: ['node_modules/(?!.*\\.mjs$|es-module-lexer/)'],
    setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
    coverageDirectory: '../../../dist/coverage/docs-shared'
};
