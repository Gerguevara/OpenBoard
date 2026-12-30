import { createHash, createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema';

export interface PresignS3UrlInput {
  readonly method: 'PUT' | 'GET';
  readonly key: string;
  readonly expiresInSeconds?: number;
  readonly now?: Date;
}

export interface S3ClientConfig {
  readonly endpoint?: string;
  readonly region: string;
  readonly bucket: string;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  readonly forcePathStyle: boolean;
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (ch) =>
    `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function encodeS3Path(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeRfc3986(segment))
    .join('/');
}

function sha256Hex(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function formatAmzDate(date: Date): {
  readonly amzDate: string;
  readonly dateStamp: string;
} {
  const iso = date.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

export function createPresignedS3Url(
  cfg: S3ClientConfig,
  input: PresignS3UrlInput,
): { readonly url: string; readonly expiresInSeconds: number } {
  const expiresInSeconds = Math.min(
    604800,
    Math.max(1, Math.floor(input.expiresInSeconds ?? 300)),
  );
  const now = input.now ?? new Date();
  const { amzDate, dateStamp } = formatAmzDate(now);

  const normalizedKey = input.key.replace(/^\/+/, '');
  let protocol = 'https:';
  let host: string;
  let canonicalUri: string;

  if (cfg.endpoint) {
    const endpointUrl = new URL(cfg.endpoint);
    protocol = endpointUrl.protocol;
    const basePrefix = endpointUrl.pathname.replace(/\/+$/, '');
    if (cfg.forcePathStyle) {
      host = endpointUrl.host;
      canonicalUri = `${basePrefix}/${encodeRfc3986(cfg.bucket)}/${encodeS3Path(normalizedKey)}`;
    } else {
      host = `${cfg.bucket}.${endpointUrl.host}`;
      canonicalUri = `${basePrefix}/${encodeS3Path(normalizedKey)}`;
    }
  } else if (cfg.forcePathStyle) {
    host =
      cfg.region === 'us-east-1'
        ? 's3.amazonaws.com'
        : `s3.${cfg.region}.amazonaws.com`;
    canonicalUri = `/${encodeRfc3986(cfg.bucket)}/${encodeS3Path(normalizedKey)}`;
  } else {
    host =
      cfg.region === 'us-east-1'
        ? `${cfg.bucket}.s3.amazonaws.com`
        : `${cfg.bucket}.s3.${cfg.region}.amazonaws.com`;
    canonicalUri = `/${encodeS3Path(normalizedKey)}`;
  }

  const credentialScope = `${dateStamp}/${cfg.region}/s3/aws4_request`;

  const queryEntries: Array<readonly [string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];

  queryEntries.sort(([a], [b]) => a.localeCompare(b));

  const canonicalQueryString = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';

  const canonicalRequest = [
    input.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, cfg.region);
  const kService = hmacSha256(kRegion, 's3');
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning)
    .update(stringToSign, 'utf8')
    .digest('hex');

  const url = `${protocol}//${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
  return { url, expiresInSeconds };
}

@Injectable()
export class S3PresignerService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  presignPutObject(
    key: string,
    expiresInSeconds = 300,
  ): { readonly url: string; readonly expiresInSeconds: number } {
    return createPresignedS3Url(this.getClientConfig(), {
      method: 'PUT',
      key,
      expiresInSeconds,
    });
  }

  presignGetObject(
    key: string,
    expiresInSeconds = 300,
  ): { readonly url: string; readonly expiresInSeconds: number } {
    return createPresignedS3Url(this.getClientConfig(), {
      method: 'GET',
      key,
      expiresInSeconds,
    });
  }

  private getClientConfig(): S3ClientConfig {
    const endpoint = this.config.get('S3_ENDPOINT', { infer: true });
    return {
      ...(endpoint ? { endpoint } : {}),
      region: this.config.get('S3_REGION', { infer: true }),
      bucket: this.config.get('S3_BUCKET', { infer: true }),
      accessKeyId: this.config.get('S3_ACCESS_KEY_ID', { infer: true }),
      secretAccessKey: this.config.get('S3_SECRET_ACCESS_KEY', { infer: true }),
      forcePathStyle: this.config.get('S3_FORCE_PATH_STYLE', { infer: true }),
    };
  }
}
