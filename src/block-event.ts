// 仅用于本页的屏蔽记录。接口候选另外保留完整卡片，供拉黑前重新匹配。
export type BlockSource = 'NET' | 'DOM' | 'CMT' | 'BL';

export interface BlockEvent {
  source: BlockSource;
  reason: string;
  title: string;
  up: string;
  uid: string;
  bvid: string;
  link: string;
  accountResult?: 'added' | 'already' | 'failed' | 'unknown';
  operation?: number;
}

type EventInfo = Partial<Record<'title' | 'up' | 'uid' | 'bvid' | 'link', unknown>>;

export function makeBlockEvent(reason: string, info: EventInfo | null | undefined, source: BlockSource): BlockEvent {
  return {
    source,
    reason,
    title: String(info?.title ?? ''),
    up: String(info?.up ?? ''),
    uid: String(info?.uid ?? ''),
    bvid: String(info?.bvid ?? ''),
    link: String(info?.link ?? ''),
  };
}
