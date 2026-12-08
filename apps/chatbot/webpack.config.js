const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');
const { join } = require('node:path');

// Node bundle: workspace libs (assistant-core, mcp-server incl. its components.json catalog) are bundled;
// node_modules stay external and are listed in the generated dist package.json for deployment.
module.exports = {
    output: {
        path: join(__dirname, '../../dist/apps/chatbot')
    },
    plugins: [
        new NxAppWebpackPlugin({
            target: 'node',
            compiler: 'tsc',
            main: './src/main.ts',
            tsConfig: './tsconfig.app.json',
            outputHashing: 'none',
            optimization: false,
            sourceMap: process.env.NODE_ENV !== 'production',
            generatePackageJson: true
        })
    ]
};
