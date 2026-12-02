import { InputRule, nodeInputRule } from '@tiptap/core';
import { HorizontalRule as TiptapHorizontalRule } from '@tiptap/extension-horizontal-rule';

/**
 * TipTap 기본 HorizontalRule은 문단 전체가 `---`일 때만 구분선으로 바꾼다.
 * Shift+Enter(hard break) 뒤 줄에서 치면 텍스트가 `\n---`라 매칭이 안 되므로,
 * hard break 다음 줄의 `---`도 구분선으로 바뀌게 규칙을 추가한다.
 */
export const HorizontalRule = TiptapHorizontalRule.extend({
  addInputRules() {
    return [
      nodeInputRule({
        find: /^(?:---|—-|___\s|\*\*\*\s)$/,
        type: this.type,
      }),
      new InputRule({
        find: /\n(?:---|—-|___\s|\*\*\*\s)$/,
        handler: ({ chain, range }) => {
          // hard break + --- 를 지우고 문단을 나눈 뒤 구분선 삽입
          chain().deleteRange(range).setHorizontalRule().run();
        },
      }),
    ];
  },
});
