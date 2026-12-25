/**
 * cockpit.js type declarations for TypeScript
 *
 * In a real Cockpit deployment, cockpit.js is provided globally by
 * cockpit-bridge at /usr/share/cockpit/cockpit.js. These declarations
 * let TypeScript compile without installing the full cockpit package.
 */
declare module "cockpit" {
  // ─── spawn ────────────────────────────────────────────────────────
  // cockpit.spawn(command, options?) → Process
  // Runs a local command and returns a Promise-like Process stream.
  export function spawn(
    command: string[],
    options?: SpawnOptions
  ): Process;

  export interface SpawnOptions {
    superuser?: "try" | "require" | null;
    err?: "message" | "ignore" | "out";
    environ?: string[];
    directory?: string;
    pty?: boolean;
    binary?: boolean;
  }

  export interface Process extends Promise<string> {
    stream(callback: (data: string) => void): Process;
    input(data: string, stream?: boolean): void;
    close(reason?: string): void;
    then(onFulfilled?: (output: string) => void, onRejected?: (error: SpawnError) => void): Process;
    catch(onRejected: (error: SpawnError) => void): Process;
  }

  export interface SpawnError extends Error {
    problem?: string;
    exit_status?: number;
    exit_signal?: string;
  }

  // ─── file ─────────────────────────────────────────────────────────
  // cockpit.file(path, options?) → FileHandle
  export function file(path: string, options?: FileOptions): FileHandle;

  export interface FileOptions {
    binary?: boolean;
    superuser?: "try" | "require" | null;
  }

  export interface FileHandle {
    read(): Promise<string | null>;
    replace(content: string): Promise<void>;
    modify(callback: (oldContent: string | null) => string | null): Promise<void>;
    watch(callback: (content: string | null) => void, options?: { read?: boolean }): void;
    close(): void;
  }

  // ─── http ─────────────────────────────────────────────────────────
  // cockpit.http(options) → HttpChannel
  export function http(options: HttpOptions): HttpChannel;

  export interface HttpOptions {
    port?: number;
    path?: string;
    address?: string;
    superuser?: "try" | "require" | null;
    tls?: Record<string, unknown>;
  }

  export interface HttpChannel {
    get(path: string, headers?: Record<string, string>): HttpRequest;
    post(path: string, body: string, headers?: Record<string, string>): HttpRequest;
  }

  export interface HttpRequest extends Promise<string> {
    then(onFulfilled?: (data: string) => void, onRejected?: (error: Error) => void): HttpRequest;
    catch(onRejected: (error: Error) => void): HttpRequest;
  }

  // ─── channel ──────────────────────────────────────────────────────
  // cockpit.channel(options) → Channel; used with payload "fsreplace1"
  // to stream a file to the host.
  export function channel(options: Record<string, unknown>): Channel;

  export interface ChannelCloseOptions {
    problem?: string;
    message?: string;
    [key: string]: unknown;
  }

  export interface Channel {
    send(data: string | Uint8Array): void;
    control(options: Record<string, unknown>): void;
    close(options?: string | Record<string, unknown>): void;
    addEventListener(event: "close", cb: (ev: unknown, options: ChannelCloseOptions) => void): void;
    addEventListener(event: "control" | "ready", cb: (ev: unknown, options: Record<string, unknown>) => void): void;
    removeEventListener(event: string, cb: (...args: never[]) => void): void;
  }

  // ─── dbus ─────────────────────────────────────────────────────────
  export function dbus(name: string, options?: DbusOptions): DbusClient;

  export interface DbusOptions {
    bus?: "system" | "session";
    superuser?: "try" | "require" | null;
    track?: boolean;
  }

  export interface DbusClient {
    proxy(interfaceName: string, path: string): DbusProxy;
    call(path: string, interfaceName: string, method: string, args: unknown[]): Promise<unknown[]>;
  }

  export interface DbusProxy {
    wait(): Promise<void>;
    [key: string]: unknown;
  }

  // ─── User info ────────────────────────────────────────────────────
  export function user(): UserInfo;

  export interface UserInfo {
    id: number;
    name: string;
    full_name: string;
    groups: string[];
    home: string;
    shell: string;
  }
}
