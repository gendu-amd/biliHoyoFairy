import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { blockedLog, networkCandidates, clearBlockedTargets, recordBlock, setSessionBlocked } from '../src/stats';
import { makeBlockEvent } from '../src/block-event';

beforeEach(() => {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  blockedLog.length = 0;
  clearBlockedTargets();
  setSessionBlocked(0);
});

describe('blockedTargets：批量拉黑的结构化来源', () => {
  it('只缓存 NET；DOM、评论、账号事件不混入', () => {
    recordBlock('关键词:原神', { up: 'UP甲', uid: '1', bvid: 'BV1' }, 'NET');
    recordBlock('关键词:鸣潮', { up: 'UP甲', uid: '1', bvid: 'BV2' }, 'DOM');
    recordBlock('评论关键词:加群', { up: '评论者', uid: '2' }, 'CMT');
    recordBlock('拉黑', { up: 'UP乙', uid: '3' }, 'BL');

    expect(networkCandidates()).toHaveLength(1);
    expect(networkCandidates()[0]).toMatchObject({uid:'1',up:'UP甲',bvid:'BV1'});
  });

  it('按 BV 去重，缺少可靠身份的记录不进候选', () => {
    recordBlock('关键词:甲', { up: 'UP甲', bvid: 'BV1' }, 'NET');
    recordBlock('关键词:乙', { up: 'UP甲', bvid: 'BV1' }, 'DOM');
    recordBlock('关键词:丙', { up: '只有名字' }, 'DOM');
    expect(networkCandidates().map(t=>t.bvid)).toEqual(['BV1']);
  });

  it('清空时同时清掉去重索引（再次记录同一个目标仍能进来）', () => {
    recordBlock('关键词:甲', { up: 'UP甲', uid: '1' }, 'NET');
    clearBlockedTargets();
    recordBlock('关键词:甲', { up: 'UP甲', uid: '1' }, 'NET');
    expect(networkCandidates()).toHaveLength(1);
  });
});

describe('屏蔽记录', () => {
  it('保留评论者 UID 和正文', () => {
    recordBlock('评论UID:42', { up: '评论者', uid: '42', title: '评论内容' }, 'CMT');
    expect(blockedLog[0]).toMatchObject({ source: 'CMT', uid: '42', up: '评论者', title: '评论内容' });
  });

  it('同一作者的不同视频各自保留来源和 BV 号', () => {
    recordBlock('关键词:甲', { up: 'UP甲', uid: '1', bvid: 'BV1' }, 'NET');
    recordBlock('关键词:甲', { up: 'UP甲', uid: '1', bvid: 'BV2' }, 'DOM');
    expect(blockedLog).toMatchObject([
      { source: 'DOM', uid: '1', bvid: 'BV2' },
      { source: 'NET', uid: '1', bvid: 'BV1' },
    ]);
  });

  it('数字 UID 归一为字符串，账号记录不冒充视频', () => {
    expect(makeBlockEvent('新拉黑', { uid: 9, up: '作者' }, 'BL')).toEqual({
      source: 'BL', reason: '新拉黑', uid: '9', up: '作者', bvid: '', title: '', link: '',
    });
  });

  it('缺失作者和卡片数据时仍能展示命中原因', () => {
    expect(makeBlockEvent('推广', null, 'DOM')).toEqual({
      source: 'DOM', reason: '推广', uid: '', up: '', bvid: '', title: '', link: '',
    });
  });

  it('没有 UID 时保留 BV 号、链接或名称', () => {
    const link = 'https://www.bilibili.com/video/BV1';
    expect(makeBlockEvent('关键词:甲', { bvid: 'BV1', link }, 'DOM')).toMatchObject({ uid: '', bvid: 'BV1', link });
    expect(makeBlockEvent('关键词:甲', { up: 'UP甲' }, 'DOM')).toMatchObject({ uid: '', up: 'UP甲' });
  });
});
