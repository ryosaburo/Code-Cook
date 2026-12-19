import { run } from './interpreter';
import { ChefError, parse } from './parser';
import type { WorkerRequest, WorkerResponse } from './types';

const post = (message: WorkerResponse) => self.postMessage(message);

self.onmessage = ({ data }: MessageEvent<WorkerRequest>) => {
  try {
    const output = run(parse(data.source), (event) => post({ type: 'event', event }), { inputs: data.inputs });
    post({ type: 'done', output });
  } catch (error) {
    const line = error instanceof ChefError ? error.line : 0;
    post({ type: 'error', line, message: error instanceof Error ? error.message : String(error) });
  }
};
