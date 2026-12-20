// @ts-check
export const batchMerge = process.env.EXPO_PUBLIC_RESTORE_MERGE === '1';
export const batchReplace = process.env.EXPO_PUBLIC_RESTORE_REPLACE === '1';

export const focus = process.env.EXPO_PUBLIC_REPO_FOCUS === '1';
export const travel = process.env.EXPO_PUBLIC_REPO_TRAVEL === '1';
export const snapshot = process.env.EXPO_PUBLIC_REPO_SNAPSHOT === '1';
export const backup = process.env.EXPO_PUBLIC_REPO_BACKUP === '1';
