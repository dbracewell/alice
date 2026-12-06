/** Shape of `window.alice`, shared by the preload (implementation) and the renderer (consumer). */
export interface AliceApi {
  readonly app: {
    getVersion(): Promise<string>;
  };
}

declare global {
  interface Window {
    readonly alice: AliceApi;
  }
}
