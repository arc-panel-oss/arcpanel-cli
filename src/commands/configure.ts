import {
  connect,
  type DetailedPeerCertificate,
  checkServerIdentity,
} from 'node:tls';
import { readFile, mkdir, writeFile, chmod } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { X509Certificate } from 'node:crypto';
import { isIP } from 'node:net';
import {
  resolveProfile,
  saveProfile,
  paths,
  type Profile,
} from '../config/profiles.js';
import { prompt } from '../runtime/prompt.js';
import { clientFor } from '../runtime/client.js';
import { UsageError } from '../errors/exit-codes.js';
export async function inspectTls(
  endpoint: string,
  ca?: Buffer,
): Promise<{
  trusted: boolean;
  certificate?: DetailedPeerCertificate;
  pem?: string;
}> {
  const url = new URL(endpoint);
  if (url.protocol !== 'https:') return { trusted: true };
  const probe = (verify: boolean) =>
    new Promise<DetailedPeerCertificate>((resolve, reject) => {
      const socket = connect(
        {
          host: url.hostname,
          port: Number(url.port || 443),
          servername: isIP(url.hostname) ? undefined : url.hostname,
          rejectUnauthorized: verify,
          ca,
        },
        () => {
          const certificate = socket.getPeerCertificate(true);
          socket.end();
          resolve(certificate);
        },
      );
      socket.setTimeout(10000, () =>
        socket.destroy(new Error('TLS connection timed out')),
      );
      socket.once('error', reject);
    });
  try {
    await probe(true);
    return { trusted: true };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? '';
    if (!/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/.test(code))
      throw error;
    const certificate = await probe(false);
    if (checkServerIdentity(url.hostname, certificate))
      throw new UsageError('Certificate does not match the endpoint hostname');
    const chain: string[] = [];
    let current = certificate;
    const fingerprints = new Set<string>();
    while (current?.raw && !fingerprints.has(current.fingerprint256)) {
      fingerprints.add(current.fingerprint256);
      chain.push(new X509Certificate(current.raw).toString());
      current = current.issuerCertificate;
    }
    return { trusted: false, certificate, pem: chain.join('\n') + '\n' };
  }
}
export async function configure(flags: Record<string, any>) {
  const profile = await resolveProfile(flags);
  const interactive = !flags.nonInteractive;
  if (interactive) {
    profile.endpoint = await prompt('Endpoint', profile.endpoint);
    // Validate endpoint before opening a TLS connection.
  }
  if (!profile.endpoint) throw new UsageError('Endpoint is required');
  try {
    const url = new URL(profile.endpoint);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !['/', '/api/v2', '/api/v2/'].includes(url.pathname)
    )
      throw new Error();
  } catch {
    throw new UsageError('Endpoint must be an HTTP(S) panel origin');
  }
  let pem: string | undefined;
  if (!profile.insecure) {
    const tls = await inspectTls(
      profile.endpoint,
      profile.caBundle ? await readFile(profile.caBundle) : undefined,
    );
    if (!tls.trusted) {
      if (!interactive)
        throw new UsageError(
          'Untrusted panel certificate; run arc configure interactively or pass --ca-bundle',
        );
      const cert = tls.certificate!;
      process.stderr.write(
        `Subject: ${JSON.stringify(cert.subject)}\nIssuer: ${JSON.stringify(cert.issuer)}\nValid: ${cert.valid_from} through ${cert.valid_to}\nSHA-256: ${cert.fingerprint256}\n`,
      );
      if (
        !/^y(es)?$/i.test(
          await prompt('Trust this certificate for this profile? [y/N]'),
        )
      )
        throw new UsageError('Certificate refused; use --ca-bundle');
      pem = tls.pem;
    }
  }
  if (interactive) {
    profile.accessKeyId = await prompt('Access key id', profile.accessKeyId);
    profile.secretKey = await prompt(
      'Secret key (hidden)',
      profile.secretKey,
      true,
    );
    profile.output = await prompt('Default output', profile.output ?? 'table');
  }
  if (
    profile.output &&
    !['table', 'json', 'yaml', 'text'].includes(profile.output)
  )
    throw new UsageError('Output must be table, json, yaml or text');
  const client = await clientFor(profile, flags, pem);
  let result;
  try {
    result = await client.account.getMe();
  } catch (error) {
    if (
      !interactive ||
      !/^y(es)?$/i.test(
        await prompt('Profile validation failed. Save anyway? [y/N]'),
      )
    )
      throw error;
    await persist(profile, pem);
    throw error;
  }
  await persist(profile, pem);
  return { body: result, profile };
}
async function persist(profile: Profile, pem?: string) {
  if (pem) {
    const dir = join(dirname(paths().config), 'certs');
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (process.platform !== 'win32') await chmod(dir, 0o700);
    const path = join(dir, `${profile.name}.pem`);
    await writeFile(path, pem, { mode: 0o600 });
    profile = { ...profile, caBundle: path };
  }
  await saveProfile(profile.name!, profile);
}
