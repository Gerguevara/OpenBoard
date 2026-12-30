import { describe, expect, it } from 'vitest';
import { createPresignedS3Url } from './s3-presigner.service';

describe('createPresignedS3Url (AWS SigV4)', () => {
  it('matches the official AWS S3 SigV4 presigned GET reference test vector', () => {
    const result = createPresignedS3Url(
      {
        region: 'us-east-1',
        bucket: 'examplebucket',
        accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
        forcePathStyle: false,
      },
      {
        method: 'GET',
        key: 'test.txt',
        expiresInSeconds: 86400,
        now: new Date('2013-05-24T00:00:00.000Z'),
      },
    );

    expect(result.url).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt' +
        '?X-Amz-Algorithm=AWS4-HMAC-SHA256' +
        '&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request' +
        '&X-Amz-Date=20130524T000000Z' +
        '&X-Amz-Expires=86400' +
        '&X-Amz-SignedHeaders=host' +
        '&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  it('generates path-style presigned PUT URLs for local MinIO / RustFS endpoints', () => {
    const result = createPresignedS3Url(
      {
        endpoint: 'http://localhost:9000',
        region: 'us-east-1',
        bucket: 'openboard-attachments',
        accessKeyId: 'openboard_minio',
        secretAccessKey: 'openboard_minio_secret',
        forcePathStyle: true,
      },
      {
        method: 'PUT',
        key: 'org/o1/project/p1/issue/i1/uuid-diagram (v1).png',
        expiresInSeconds: 300,
        now: new Date('2026-12-29T19:00:00.000Z'),
      },
    );

    const parsed = new URL(result.url);
    expect(parsed.origin).toBe('http://localhost:9000');
    expect(parsed.pathname).toBe(
      '/openboard-attachments/org/o1/project/p1/issue/i1/uuid-diagram%20%28v1%29.png',
    );
    expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
  });
});
