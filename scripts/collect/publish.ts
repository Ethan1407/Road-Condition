/** 強制更新只准用在這個分支 */
export const LIVE_BRANCH = "live-data";
export function checkBranch(refspec: string): string { if (refspec !== `HEAD:refs/heads/${LIVE_BRANCH}`) throw new Error(`不能強制更新：${refspec}`); return refspec; }
