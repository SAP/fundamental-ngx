import config from './playwright.config';

export default {
    ...config,
    forbidOnly: true,
    retries: 0,
    projects: [
        { name: 'chromium', use: { ...config.use, browserName: 'chromium' } },
        { name: 'firefox', use: { ...config.use, browserName: 'firefox' } },
        { name: 'webkit', use: { ...config.use, browserName: 'webkit' } }
    ]
};
