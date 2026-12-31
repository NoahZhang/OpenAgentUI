import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { UiStore } from '@openagentui/core'
import { cityCatalog } from '../../../examples/city/shared/catalog.ts'
import { sampleCity } from '../../../examples/city/shared/sample/data.ts'
import { drawsWell, play } from '../../../examples/city/test/play.ts'
import { FLIGHTS } from '../flights/kind.ts'
import { arranger, type Drawn } from '../shared/arrange.ts'
import { checkPlaces } from '../shared/places.ts'
import { fit, rowsOf, SIDES, WIDTHS, widthsOf, withMore, without, written } from '../shared/sizes.ts'
import type { Subject } from '../shared/subject.ts'
import { SUBJECTS } from '../subjects.ts'

const handFor = (subject: Subject, language: string) =>
  arranger(cityCatalog((subject.sample ?? sampleCity)(language).ontology, language, subject))

/** What a column shows, by title, as it is on screen. */
const column = (store: UiStore, side: string) => {
  const place = store
    .get('root')!
    .kids.map((id) => store.get(id)!)
    .find((node) => node.type === side)
  return (place?.kids ?? []).map((id) => String(store.get(id)!.props.title ?? store.get(id)!.type))
}
const drawnIn = (store: UiStore): Drawn => ({
  Left: column(store, 'Left').length,
  Right: column(store, 'Right').length,
})

for (const [name, subject] of Object.entries<Subject>(SUBJECTS))
  test(`${name}: an empty screen has its scene, and room for panels on both sides`, () => {
    for (const language of ['en', 'zh-CN']) {
      const hand = handFor(subject, language)
      let { store, problems, program } = play(language, subject.blank!, undefined, subject)
      assert.deepEqual([problems(), checkPlaces(program), drawnIn(store)], [[], [], { Left: 0, Right: 0 }])
      const places = () => store.get('root')!.kids.map((id) => store.get(id)!)
      assert.deepEqual(
        places().map((node) => node.type),
        ['Scene', 'Left', 'Right'],
      )
      assert.equal(places()[0].kids.length, 1)
      let source = subject.blank!
      for (const side of SIDES) source = hand.add(source, drawnIn(store), side, `<Panel title="${side}">x</Panel>\n`)!
      ;({ store, problems, program } = play(language, source, undefined, subject))
      assert.deepEqual([problems(), checkPlaces(program)], [[], []])
      assert.deepEqual([column(store, 'Left'), column(store, 'Right')], [['Left'], ['Right']])
      assert.doesNotMatch(subject.blank!, /\p{Script=Han}/u, 'it is the same in every language')
    }
  })

for (const [name, subject] of Object.entries<Subject>(SUBJECTS))
  test(`${name}: every prepared picture can be arranged by hand, and stays without a single problem`, () => {
    for (const language of ['en', 'zh-CN']) {
      const hand = handFor(subject, language)
      for (const e of subject.examples(language)) {
        const base = e.base && subject.examples(language).find((b) => b.id === e.base)!.answer
        const before = play(language, e.answer, base, subject)
        const { source } = before.result
        const drawn = drawnIn(before.store)
        /** Draws what came of it. */
        const look = (after: string | undefined, left: string[], right: string[]) => {
          assert.ok(after !== undefined && after !== source, e.ask)
          const now = play(language, after, undefined, subject)
          drawsWell(now)
          assert.deepEqual(checkPlaces(now.program), [])
          assert.deepEqual([column(now.store, 'Left'), column(now.store, 'Right')], [left, right], e.ask)
          return after
        }
        const [left, right] = [column(before.store, 'Left'), column(before.store, 'Right')]
        if (!left.length) continue
        // Mostly one. In one picture, a component of its own makes both panels of a side.
        const count = hand.together(source, drawn).Left.filter((at) => at === 0).length
        const [first, others] = [left.slice(0, count), left.slice(count)]
        const other = hand.together(source, drawn).Right.indexOf(1) === 1 ? 1 : right.length
        const heights = left.map((_, i) => 40 - i * 10)
        const sized = look(hand.size(source, drawn, 'Left', { width: 30, rows: heights }), left, right)
        assert.ok(sized.includes(`<Left width={30} rows="${heights.join(':')}">`))
        assert.deepEqual([hand.sized(source), hand.sized(sized)], [false, true])
        assert.equal(hand.unsized(sized), source)

        const top = { side: 'Left', at: 0 } as const
        look(hand.remove(source, drawn, top), others, right)
        look(hand.move(source, drawn, top, { side: 'Right', at: other }), others, right.toSpliced(other, 0, ...first))
        if (others.length) {
          const last = { side: 'Left', at: others.length } as const
          const moved = look(hand.move(source, drawn, top, last), [...others, ...first], right)
          assert.equal(hand.move(moved, drawn, last, top), source, 'there and back again')
        }
        look(
          hand.add(source, drawn, 'Left', '  <Panel title="One more">\n    42\n  </Panel>\n'),
          [...left, 'One more'],
          right,
        )
      }
    }
  })

// --- What does not stand there as one plain panel after the other --------------------------------

const hand = handFor(FLIGHTS, 'en')
const SCENE = '<Scene>\n  <Globe places={[]} />\n</Scene>\n'
const panels = (...titles: string[]) => titles.map((t) => `  <Panel title="${t}">\n    ${t}\n  </Panel>\n`).join('')
const page = (left: string, right = panels('R')) => `${SCENE}\n<Left>\n${left}</Left>\n\n<Right>\n${right}</Right>\n`
const shown = (source: string | undefined) => {
  assert.ok(source !== undefined)
  const { store, problems } = play('en', source, undefined, FLIGHTS)
  assert.deepEqual(
    problems().filter((p) => p.level === 'error'),
    [],
  )
  return `${column(store, 'Left').join(' ')} | ${column(store, 'Right').join(' ')}`
}

test('panels that come out of one expression go together', () => {
  const loop = `  {['x', 'y'].map(t => <Panel key={t} title={t}>{t}</Panel>)}\n`
  const source = page(panels('A') + loop + panels('B'))
  const drawn = { Left: 4, Right: 1 }
  assert.equal(shown(source), 'A x y B | R')
  assert.deepEqual(hand.together(source, drawn), { Left: [0, 1, 1, 3], Right: [0] })
  for (const at of [1, 2]) {
    assert.equal(shown(hand.move(source, drawn, { side: 'Left', at }, { side: 'Right', at: 0 })), 'A B | x y R')
    assert.equal(shown(hand.remove(source, drawn, { side: 'Left', at })), 'A B | R')
  }
  // There is no place between the two. It gets the one that is closer.
  const from = { side: 'Right', at: 0 } as const
  assert.equal(shown(hand.move(source, drawn, from, { side: 'Left', at: 1 })), 'A R x y B | ')
  assert.equal(shown(hand.move(source, drawn, from, { side: 'Left', at: 2 })), 'A x y R B | ')

  // Their heights go with them.
  const sized = hand.size(source, drawn, 'Left', { rows: [40, 30, 20, 10] })!
  assert.match(hand.move(sized, drawn, { side: 'Left', at: 1 }, { side: 'Left', at: 2 })!, /<Left rows="40:10:30:20">/)
  assert.match(hand.remove(sized, drawn, { side: 'Left', at: 1 })!, /<Left rows="80:20">/)
})

test('where several expressions stand, nobody can tell which one drew what, so they stay together', () => {
  const maybe = (t: string) => `  {[${t === 'x' ? "'x'" : ''}].map(t => <Panel key={t} title={t}>{t}</Panel>)}\n`
  const source = page(panels('A') + maybe('x') + panels('B') + maybe('y') + panels('C'))
  const drawn = { Left: 4, Right: 1 }
  assert.equal(shown(source), 'A x B C | R')
  assert.equal(shown(hand.move(source, drawn, { side: 'Left', at: 1 }, { side: 'Left', at: 2 })), 'A C x B | R')
  assert.equal(shown(hand.move(source, drawn, { side: 'Left', at: 3 }, { side: 'Left', at: 0 })), 'C A x B | R')
})

test('a column can be written on one line, be empty, or not be there yet', () => {
  const line = `${SCENE}\n<Left><Panel title="A">a</Panel><Panel title="B">b</Panel></Left>\n`
  const drawn = { Left: 2, Right: 0 }
  assert.equal(shown(hand.move(line, drawn, { side: 'Left', at: 0 }, { side: 'Left', at: 1 })), 'B A | ')
  const both = hand.move(line, drawn, { side: 'Left', at: 1 }, { side: 'Right', at: 0 })
  assert.equal(shown(both), 'A | B', 'a column that is needed is made')
  assert.ok(both!.trimEnd().endsWith('</Right>'))

  const right = `${SCENE}\n<Right>\n${panels('R')}</Right>\n`
  const added = hand.add(right, { Left: 0, Right: 1 }, 'Left', panels('A'))
  assert.equal(shown(added), 'A | R')
  assert.ok(added!.indexOf('<Left>') < added!.indexOf('<Right>'), 'the left one comes first, as a model writes it')
  for (const empty of ['<Left />', '<Left width={20} />', '<Left></Left>', '<Left width={20}>\n</Left>']) {
    const filled = hand.add(`${SCENE}\n${empty}\n`, { Left: 0, Right: 0 }, 'Left', panels('A'))
    assert.equal(shown(filled), 'A | ')
    assert.equal(filled!.includes('width={20}'), empty.includes('width'))
  }
})

test('what cannot be read is left alone', () => {
  const place = { side: 'Left', at: 0 } as const
  // Text does not belong into a column. It counts, as it is drawn, but nobody can take hold of it.
  const text = page(`  Just words\n\n${panels('A')}`)
  assert.equal(hand.remove(text, { Left: 2, Right: 1 }, place), undefined)
  assert.equal(hand.remove(text, { Left: 2, Right: 1 }, { ...place, at: 1 })?.includes('title="A"'), false)
  // The screen shows something else than this document.
  assert.equal(hand.remove(page(panels('A', 'B')), { Left: 3, Right: 1 }, place), undefined)
  assert.equal(hand.move(page(panels('A')), { Left: 1, Right: 1 }, { ...place, at: 5 }, place), undefined)
  // A column that only an expression makes cannot be written into, and must not get a second one on top of it.
  const hidden = `${SCENE}\n{true ? <Left><Panel title="A">a</Panel></Left> : null}\n`
  for (const side of SIDES) assert.equal(hand.size(hidden, { Left: 1, Right: 0 }, side, { width: 20 }), undefined)
  assert.equal(hand.add(hidden, { Left: 1, Right: 0 }, 'Left', panels('B')), undefined)
})

test('heights stay in proportion when panels come and go', () => {
  const drawn = { Left: 3, Right: 2 }
  const source = hand.size(page(panels('A', 'B', 'C'), panels('R', 'S')), drawn, 'Left', { rows: [50, 30, 20] })!
  const tag = (s: string | undefined, side = 'Left') => new RegExp(`<${side}[^>]*>`).exec(s ?? '')?.[0]
  assert.equal(
    tag(hand.move(source, drawn, { side: 'Left', at: 0 }, { side: 'Left', at: 2 })),
    '<Left rows="30:20:50">',
  )
  assert.equal(tag(hand.remove(source, drawn, { side: 'Left', at: 0 })), '<Left rows="60:40">')
  assert.equal(tag(hand.add(source, drawn, 'Left', panels('D'))), '<Left rows="38:22:15:25">')
  // Into a column where nobody has said anything about heights, and into one where somebody has.
  const over = hand.move(source, drawn, { side: 'Left', at: 1 }, { side: 'Right', at: 0 })
  assert.deepEqual([tag(over), tag(over, 'Right')], ['<Left rows="71:29">', '<Right>'])
  const back = hand.move(source, drawn, { side: 'Right', at: 0 }, { side: 'Left', at: 1 })
  assert.deepEqual([tag(back), tag(back, 'Right')], ['<Left rows="38:25:22:15">', '<Right>'])
})

// --- Sizes ------------------------------------------------------------------------------------------

test('heights are read whatever a model makes of them', () => {
  assert.deepEqual(rowsOf('60:40', 2), [60, 40])
  assert.deepEqual(rowsOf('60% / 20%', 2), [60, 20], 'what is missing stays free')
  assert.deepEqual(rowsOf('2:1', 2), [67, 33], 'small numbers compare them')
  assert.deepEqual(rowsOf('80:80', 2), [50, 50])
  assert.deepEqual(rowsOf('60:40', 3), [40, 27, 33], 'one more than it says')
  assert.deepEqual(rowsOf('60:40', 1), [60])
  for (const nothing of [undefined, '', 'auto', '0:0', '-:']) assert.equal(rowsOf(nothing, 2), undefined)
  assert.equal(rowsOf('60:40', 0), undefined)
})

test('heights are whole numbers that fit', () => {
  for (const rows of [
    [33.4, 33.4, 33.4],
    [0.5, 0.5, 99],
    [70, 70],
    [12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5, 12.5],
  ]) {
    const all = fit(rows)
    assert.ok(all.every(Number.isInteger) && all.reduce((a, b) => a + b) <= 100, JSON.stringify(all))
  }
  assert.deepEqual(without([50, 30, 20], 1), [71, 29])
  assert.deepEqual(without([40, 20, 20], 0), [40, 40], 'as much as before is taken, and as much stays free')
  assert.deepEqual(without([60, 40], 0), [], 'one alone has nothing to compare it with')
  assert.deepEqual(withMore([60, 40], 1, [50]), [40, 33, 27])
  assert.equal(written({ width: 28, rows: [60, 40] }), ' width={28} rows="60:40"')
  assert.equal(written({ rows: [] }), '')
})

test('two columns leave room for the scene, whatever a document says', () => {
  assert.deepEqual(widthsOf(28, undefined), { left: 28, right: undefined })
  assert.deepEqual(widthsOf(3, 90), { left: WIDTHS.least, right: WIDTHS.most })
  const { left, right } = widthsOf(40, 35)
  assert.equal(left! + right!, WIDTHS.both)
  assert.ok(left! > right!)
  assert.deepEqual(widthsOf(0, 30), { left: 0, right: 30 }, 'one with nothing in it takes nothing')
})
