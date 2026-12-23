// The package brings no types: only what reach.ts uses.
declare module '@bcoe/v8-coverage' {
  interface RangeCov {
    startOffset: number
    endOffset: number
    count: number
  }
  export interface ScriptCov {
    url: string
    scriptId: string
    functions: { functionName: string; isBlockCoverage: boolean; ranges: RangeCov[] }[]
  }
  export function mergeProcessCovs(runs: { result: ScriptCov[] }[]): { result: ScriptCov[] }
}
