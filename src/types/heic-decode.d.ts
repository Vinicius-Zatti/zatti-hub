declare module "heic-decode" {
  type Aberta = { width: number; height: number; data: Uint8ClampedArray<ArrayBuffer> };
  type Fechada = { width: number; height: number; decode: () => Promise<Aberta> };
  const decodificar: {
    (entrada: { buffer: Uint8Array }): Promise<Aberta>;
    all: (entrada: { buffer: Uint8Array }) => Promise<Fechada[] & { dispose: () => void }>;
  };
  export default decodificar;
}
