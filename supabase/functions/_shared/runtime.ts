type EdgeRuntime = {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Response | Promise<Response>): void;
};

const edgeRuntime = (globalThis as typeof globalThis & { Deno?: EdgeRuntime }).Deno;

if (!edgeRuntime) throw new Error("This module must run in the Supabase Edge Runtime.");

export const deno = edgeRuntime;
