// Minimal Deno surface used by the Edge entry points (the code itself is runtime-agnostic).
declare namespace Deno {
  function serve(handler: (request: Request) => Response | Promise<Response>): unknown;
  const env: { get(key: string): string | undefined };
}
