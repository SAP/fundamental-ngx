import { fileURLToPath } from 'node:url';

const importMetaUrlPlugin = fileURLToPath(new URL('./jest/import-meta-url.babel.js', import.meta.url));

export default {
    displayName: 'chatbot',
    preset: '../../jest.preset.js',
    testEnvironment: 'node',
    transform: {
        '^.+\\.ts$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
        // NestJS 12 ships ESM only; Jest runs CommonJS, so the @nestjs packages are transpiled for tests.
        '/node_modules/@nestjs/.+\\.js$': [
            'babel-jest',
            {
                configFile: false,
                babelrc: false,
                presets: [['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }]],
                plugins: [importMetaUrlPlugin]
            }
        ]
    },
    transformIgnorePatterns: ['/node_modules/(?!@nestjs/)'],
    moduleFileExtensions: ['ts', 'js', 'json'],
    coverageDirectory: '../../coverage/apps/chatbot'
};
