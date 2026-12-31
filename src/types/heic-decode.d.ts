declare module "heic-decode" {
  export default function decodificar(entrada: { buffer: Uint8Array }): Promise<{ width: number; height: number; data: ArrayBuffer }>;
}
