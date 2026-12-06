// Editor-only TypeScript ambient declarations for IDEs without the Deno extension.
// Not imported at runtime; Deno and Supabase Edge Runtime ignore tsconfig.json.

declare namespace Deno {
  export const env: {
    get(key: string): string | undefined;
    set(key: string, value: string): void;
  };
  export function serve(
    handler: (req: Request) => Response | Promise<Response>,
  ): unknown;
  export function test(
    name: string,
    fn: () => void | Promise<void>,
  ): void;
}

declare module "npm:@supabase/supabase-js@2" {
  export function createClient(
    supabaseUrl: string,
    supabaseKey: string,
    options?: Record<string, unknown>,
  ): any;
}

declare module "npm:zod@3" {
  export const z: any;
}

declare module "jsr:@std/assert@1" {
  export function assertEquals(actual: unknown, expected: unknown, msg?: string): void;
  export function assertExists<T>(actual: T, msg?: string): asserts actual is NonNullable<T>;
  export function assertFalse(expr: unknown, msg?: string): void;
}
