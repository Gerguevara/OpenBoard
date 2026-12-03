import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'prisma/config';

for (const candidate of [
  path.resolve(__dirname, '.env'),
  path.resolve(__dirname, '../../.env'),
]) {
  if (fs.existsSync(candidate)) {
    process.loadEnvFile(candidate);
  }
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://openboard:openboard_dev@localhost:5432/openboard?schema=public',
  },
});
