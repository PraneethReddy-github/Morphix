declare module 'utif2' {
  export interface IFD {
    width: number
    height: number
    [key: string]: unknown
  }
  export function decode(buffer: ArrayBuffer | Uint8Array | Buffer): IFD[]
  export function decodeImage(buffer: ArrayBuffer | Uint8Array | Buffer, ifd: IFD): void
  export function toRGBA8(ifd: IFD): Uint8Array
  export function encodeImage(rgba: ArrayBuffer | Uint8Array, width: number, height: number): ArrayBuffer
}
