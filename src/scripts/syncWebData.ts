import path from 'node:path';
import { syncDataToWebPublic } from '../output/archive.ts';

syncDataToWebPublic(path.resolve(process.cwd()));
console.log('[sync:web-data] Synced data/ -> web/public/data/');
