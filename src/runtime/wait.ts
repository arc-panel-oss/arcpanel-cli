import type { Operation, Client } from '@arcpanel/sdk';
export function waitOptions(flags: Record<string, any>, signal: AbortSignal) {
  return {
    signal,
    timeout:
      flags.timeout === undefined ? 600000 : Number(flags.timeout) * 1000,
    onPoll: (task: any) =>
      process.stderr.write(`Task ${task.id}: ${task.status}\n`),
  };
}
export async function finishOperation(
  result: any,
  flags: Record<string, any>,
  signal: AbortSignal,
): Promise<any> {
  if (!result || typeof result !== 'object' || !('queued' in result))
    return result;
  let operation = result as Operation<any>;
  if (!operation.queued) return operation.data;
  if (!flags.wait) {
    process.stderr.write(
      `Queued task ${operation.task.id}; arc tasks wait ${operation.task.id}\n`,
    );
    return { data: operation.task };
  }
  operation = await operation.wait(waitOptions(flags, signal));
  return operation.queued ? { data: operation.task } : operation.data;
}
export async function waitTask(
  client: Client,
  id: string,
  flags: Record<string, any>,
  signal: AbortSignal,
) {
  const result = await client.waitForTask(id, waitOptions(flags, signal));
  return result.queued ? { data: result.task } : result.data;
}
