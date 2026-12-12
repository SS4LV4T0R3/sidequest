import path from 'node:path';
import dotenv from 'dotenv';
import { leggiImpostazioni } from './impostazioni';

const backendDirectory = path.resolve(__dirname, '../..');
dotenv.config({ path: path.join(backendDirectory, '.env') });

export const config = leggiImpostazioni(process.env, backendDirectory);
process.env.TZ = config.timezone;
