import { readFile } from 'node:fs/promises';
import { UsageError } from '../errors/exit-codes.js';
export interface Field {
  name: string;
  flag?: string;
  type: string;
  required?: boolean;
  array?: boolean;
  enum?: (string | number | boolean)[];
  target?: 'body' | 'query';
}
export interface CommandInput {
  positionals: Field[];
  flags: Field[];
  bodyRequired?: boolean;
  bodyFields?: Field[];
}
export function optionKey(flag: string) {
  return flag.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}
function convert(value: any, field: Field): any {
  if (field.array)
    return (Array.isArray(value) ? value : [value]).map((v) =>
      convert(v, { ...field, array: false }),
    );
  let result = value;
  if (field.type === 'number') {
    result = Number(value);
    if (!Number.isFinite(result))
      throw new UsageError(`${field.name} must be a number`);
  }
  if (field.type === 'boolean') {
    if (![true, false, 'true', 'false', '1', '0'].includes(value))
      throw new UsageError(`${field.name} must be a boolean`);
    result = [true, 'true', '1'].includes(value);
  }
  if (field.enum && !field.enum.includes(result))
    throw new UsageError(
      `${field.name} must be one of ${field.enum.join(', ')}`,
    );
  return result;
}
export async function flagsToRequest(
  command: CommandInput,
  args: any[],
  flags: Record<string, any>,
): Promise<Record<string, any>> {
  const params: Record<string, any> = {},
    body: Record<string, any> = {};
  if (flags.inputJson !== undefined) {
    let text = flags.inputJson;
    if (text.startsWith('file://'))
      text = await readFile(text.slice(7), 'utf8');
    else if (text === '-') {
      const chunks = [];
      for await (const chunk of process.stdin) chunks.push(chunk);
      text = Buffer.concat(chunks).toString('utf8');
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new UsageError('Invalid --input-json JSON');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new UsageError('--input-json must contain an object');
    Object.assign(body, data);
  }
  command.positionals.forEach((field, i) => {
    if (args[i] === undefined) throw new UsageError(`Missing ${field.name}`);
    params[field.name] = convert(args[i], field);
  });
  for (const field of command.flags) {
    const value = flags[optionKey(field.flag ?? field.name)];
    if (value !== undefined)
      (field.target === 'body' ? body : params)[field.name] = convert(
        value,
        field,
      );
    else if (field.required && field.target !== 'body')
      throw new UsageError(`Missing --${field.flag}`);
  }
  for (const field of command.bodyFields ??
    command.flags.filter((f) => f.target === 'body')) {
    if (
      field.required &&
      (command.bodyRequired || Object.keys(body).length) &&
      body[field.name] === undefined
    )
      throw new UsageError(
        `Missing body field ${field.name}; use --${field.flag ?? field.name} or --input-json`,
      );
    if (body[field.name] !== undefined && field.type !== 'object')
      body[field.name] = convert(body[field.name], field);
  }
  if (command.bodyRequired || Object.keys(body).length) params.body = body;
  return params;
}
