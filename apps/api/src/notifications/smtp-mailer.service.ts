import { Socket, createConnection } from 'node:net';
import { connect as createTlsConnection, type TLSSocket } from 'node:tls';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvConfig } from '../config/env.schema';

export interface OutboundEmail {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

@Injectable()
export class SmtpMailerService {
  constructor(private readonly config: ConfigService<EnvConfig, true>) {}

  async sendMail(email: OutboundEmail): Promise<void> {
    const host = this.config.get('SMTP_HOST', { infer: true });
    const port = this.config.get('SMTP_PORT', { infer: true });
    const secure = this.config.get('SMTP_SECURE', { infer: true });
    const user = this.config.get('SMTP_USER', { infer: true });
    const pass = this.config.get('SMTP_PASS', { infer: true });
    const from = this.config.get('MAIL_FROM', { infer: true });

    const socket: Socket | TLSSocket = secure
      ? createTlsConnection({ host, port, timeout: 4000 })
      : createConnection({ host, port, timeout: 4000 });

    const readResponse = (): Promise<string> =>
      new Promise((resolve, reject) => {
        let buffer = '';
        const onData = (chunk: Buffer) => {
          buffer += chunk.toString('utf8');
          const lines = buffer.split('\r\n').filter(Boolean);
          const last = lines[lines.length - 1] ?? '';
          if (/^\d{3} /.test(last)) {
            cleanup();
            const code = Number.parseInt(last.slice(0, 3), 10);
            if (code >= 400) {
              reject(new Error(`SMTP error ${last}`));
            } else {
              resolve(last);
            }
          }
        };
        const onError = (err: Error) => {
          cleanup();
          reject(err);
        };
        const onTimeout = () => {
          cleanup();
          reject(new Error('SMTP connection timed out'));
        };
        const cleanup = () => {
          socket.off('data', onData);
          socket.off('error', onError);
          socket.off('timeout', onTimeout);
        };
        socket.on('data', onData);
        socket.on('error', onError);
        socket.on('timeout', onTimeout);
      });

    const sendCommand = async (cmd: string): Promise<string> => {
      socket.write(`${cmd}\r\n`);
      return readResponse();
    };

    try {
      await readResponse();
      await sendCommand('EHLO openboard.local');

      if (user && pass) {
        await sendCommand('AUTH LOGIN');
        await sendCommand(Buffer.from(user, 'utf8').toString('base64'));
        await sendCommand(Buffer.from(pass, 'utf8').toString('base64'));
      }

      await sendCommand(`MAIL FROM:<${from}>`);
      await sendCommand(`RCPT TO:<${email.to}>`);
      await sendCommand('DATA');

      const safeBody = email.text
        .replace(/\r?\n/g, '\r\n')
        .replace(/^\./gm, '..');
      const rawMessage = [
        `From: OpenBoard <${from}>`,
        `To: <${email.to}>`,
        `Subject: ${email.subject.replace(/[\r\n]+/g, ' ')}`,
        `Date: ${new Date().toUTCString()}`,
        'MIME-Version: 1.0',
        'Content-Type: text/plain; charset=utf-8',
        '',
        safeBody,
        '.',
      ].join('\r\n');

      await sendCommand(rawMessage);
      await sendCommand('QUIT');
    } finally {
      socket.destroy();
    }
  }
}
