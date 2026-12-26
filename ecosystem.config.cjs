const path = require('node:path');

const appName = process.env.APP_NAME || 'horizon-reader';
const port = process.env.PORT || '3000';
const summariesDir = process.env.HORIZON_SUMMARIES_DIR || '/root/Horizon/data/summaries/';
const majorNode = Number(process.versions.node.split('.')[0] || 0);
const minorNode = Number(process.versions.node.split('.')[1] || 0);

// Node.js 22.18+ strips TypeScript types natively; earlier 22.x needs the flag.
const needsStripFlag = majorNode === 22 && minorNode < 18;

module.exports = {
  apps: [
    {
      name: appName,
      cwd: __dirname,
      script: path.join(__dirname, 'server.ts'),
      interpreter: 'node',
      node_args: needsStripFlag ? ['--experimental-strip-types'] : [],
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: port,
        HORIZON_SUMMARIES_DIR: summariesDir,
      },
    },
  ],
};
