import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Component, type ReactNode, useEffect, useState } from 'react';
import * as ReactNative from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { ThemeProvider } from '@/features/theme/ThemeProvider';

import { HIGHLIGHT_MS, ReorderAnnouncement, ReorderItem, useReorder } from '../ReorderItem';

const mounts = jest.fn();

function Child({ id }: { id: string }) {
  useEffect(() => mounts(id), [id]);
  return null;
}

/** Three exercises with an arrow each way; `collapse` stands for any change of what is open. */
function List() {
  const [blocks, setBlocks] = useState(() =>
    ['a', 'b', 'c'].map((id) => ({ localId: id, exerciseName: id.toUpperCase() })),
  );
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(() => new Set(['a']));
  const reorder = useReorder(expandedIds);

  const move = (index: number, direction: -1 | 1) => {
    reorder.recordMove(blocks, index, direction);
    const next = [...blocks];
    if (!next[index + direction]) return;
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    setBlocks(next);
  };

  return (
    <>
      {blocks.map((block, index) => (
        <ReorderItem key={block.localId} id={block.localId} reorder={reorder}>
          <Child id={block.localId} />
          <ReactNative.Pressable testID={`${block.localId}-up`} onPress={() => move(index, -1)} />
          <ReactNative.Pressable testID={`${block.localId}-down`} onPress={() => move(index, 1)} />
        </ReorderItem>
      ))}
      <ReorderAnnouncement reorder={reorder} />
      <ReactNative.Pressable testID="collapse" onPress={() => setExpandedIds(new Set())} />
    </>
  );
}

const renderList = () =>
  render(
    <ThemeProvider>
      <List />
    </ThemeProvider>,
  );

const item = (id: string) => screen.getByTestId(`reorder-item-${id}`);
const order = () =>
  screen.getAllByTestId(/^reorder-item-/).map((node) => String(node.props.testID).slice(-1));
const lit = (id: string) =>
  ReactNative.StyleSheet.flatten(item(id).props.style).backgroundColor !== undefined;
const slides = (id: string) => item(id).props.layout !== undefined;
const announced = () => screen.getByTestId('reorder-announcement');
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
};
const wait = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  mounts.mockClear();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  animated.View = OriginalView;
  Reflect.deleteProperty(globalThis, 'document');
});

/** Stands for the node of a slide already played, noting its name when Reanimated reads it. */
class PlayedSlide extends Component<{ testID: string; children: ReactNode }> {
  static nodes: Record<string, PlayedSlide> = {};
  style = { animationName: 'REA-LAYOUT-0' };
  seen: string[] = [];

  getSnapshotBeforeUpdate() {
    this.seen.push(this.style.animationName);
    return null;
  }

  componentDidMount() {
    PlayedSlide.nodes[this.props.testID.slice(-1)] = this;
  }

  componentDidUpdate() {}

  render() {
    return <ReactNative.View testID={this.props.testID}>{this.props.children}</ReactNative.View>;
  }
}

// `replaceProperty` refuses a function, which a component is.
const animated = Reanimated.default as unknown as { View: unknown };
const OriginalView = animated.View;

describe('ReorderItem', () => {
  it.each([
    ['web', ['', '', 'REA-LAYOUT-0']],
    ['ios', ['REA-LAYOUT-0', 'REA-LAYOUT-0', 'REA-LAYOUT-0']],
  ] as const)(
    'on %s, drops an earlier slide after its place is read and before it moves',
    async (os, names) => {
      jest.replaceProperty(ReactNative.Platform, 'OS', os);
      Object.assign(globalThis, { document: { activeElement: null } });
      animated.View = PlayedSlide;
      await renderList();

      await press('a-down');

      const nodes = ['a', 'b', 'c'].map((id) => PlayedSlide.nodes[id]);
      expect(nodes.map((node) => node.style.animationName)).toEqual(names);
      expect(nodes.map((node) => node.seen[0])).toEqual(Array(3).fill('REA-LAYOUT-0'));
    },
  );

  it('leaves a running slide alone when nothing moves', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    Object.assign(globalThis, { document: { activeElement: null } });
    animated.View = PlayedSlide;
    await renderList();
    await press('a-down');
    PlayedSlide.nodes.a.style.animationName = 'REA-LAYOUT-1';

    await press('collapse');
    await wait(HIGHLIGHT_MS);

    expect(PlayedSlide.nodes.a.style.animationName).toBe('REA-LAYOUT-1');
  });

  it('slides the two that change place, lights the moved one, and remounts nothing', async () => {
    await renderList();
    expect(['a', 'b', 'c'].some((id) => slides(id) || lit(id))).toBe(false);

    await press('a-down');

    expect(order()).toEqual(['b', 'a', 'c']);
    expect(['a', 'b', 'c'].map(slides)).toEqual([true, true, false]);
    expect(['a', 'b', 'c'].map(lit)).toEqual([true, false, false]);
    expect(announced()).toHaveTextContent('A moved to position 2 of 3');
    expect(mounts).toHaveBeenCalledTimes(3);
  });

  it(`ends the highlight after ${HIGHLIGHT_MS}ms and not before`, async () => {
    await renderList();
    await press('c-up');

    await wait(HIGHLIGHT_MS - 1);
    expect(lit('c')).toBe(true);
    expect(slides('c')).toBe(true);

    await wait(1);
    expect(lit('c')).toBe(false);
    expect(slides('c')).toBe(false);
    expect(announced()).toHaveTextContent('');
  });

  it('starts the time again at another move', async () => {
    await renderList();
    await press('a-down');
    await wait(HIGHLIGHT_MS - 1);
    await press('a-down');

    await wait(HIGHLIGHT_MS - 1);
    expect(lit('a')).toBe(true);
    expect(announced()).toHaveTextContent('A moved to position 3 of 3');

    await wait(1);
    expect(lit('a')).toBe(false);
  });

  it('changes place at once with reduced motion, still lit', async () => {
    jest.spyOn(Reanimated, 'useReducedMotion').mockReturnValue(true);
    await renderList();

    await press('a-down');

    expect(order()).toEqual(['b', 'a', 'c']);
    expect(['a', 'b', 'c'].some(slides)).toBe(false);
    expect(lit('a')).toBe(true);
  });

  it('does not slide when something is collapsed or expanded after a move', async () => {
    await renderList();
    await press('a-down');

    await press('collapse');

    expect(['a', 'b', 'c'].some(slides)).toBe(false);
    expect(lit('a')).toBe(true);
  });

  it.each(['a-up', 'c-down'])('does nothing past an end (%s)', async (testID) => {
    await renderList();

    await press(testID);

    expect(order()).toEqual(['a', 'b', 'c']);
    expect(['a', 'b', 'c'].some((id) => slides(id) || lit(id))).toBe(false);
    expect(announced()).toHaveTextContent('');
  });

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('announces the position by hand on %s: %i times', async (os, times) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', os);
    const announce = jest
      .spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibilityWithOptions')
      .mockImplementation(() => {});
    // Already a mock in React Native's Jest setup, so it holds the calls of the tests above.
    announce.mockClear();
    await renderList();

    await press('a-down');
    await wait(HIGHLIGHT_MS);

    expect(announce).toHaveBeenCalledTimes(times);
    if (times) {
      expect(announce).toHaveBeenCalledWith('A moved to position 2 of 3', { queue: true });
    }
  });

  it.each([
    ['keeps the focus on the pressed arrow', false],
    ['gives it to the other arrow when the pressed one is disabled at an end', true],
  ])('on web, %s', async (_, disabled) => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    const other = { focus: jest.fn() };
    const pressed = {
      focus: jest.fn(),
      matches: () => disabled,
      closest: () => ({ querySelector: () => other }),
    };
    const page = { activeElement: pressed as object };
    Object.assign(globalThis, { document: page });
    await renderList();

    // As a browser does when the node moves.
    const press1 = fireEvent.press(screen.getByTestId('a-down'));
    page.activeElement = {};
    await press1;

    expect((disabled ? other : pressed).focus).toHaveBeenCalled();
    expect((disabled ? pressed : other).focus).not.toHaveBeenCalled();
  });
});
